use crate::{lcu::LcuApi, league_import, live, store, AppState};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const PLAYBACK_URL: &str = "https://127.0.0.1:2999/replay/playback";
const INSTALLS: &str = "C:\\ProgramData\\Riot Games\\RiotClientInstalls.json";
const KEY: &str = "EnableReplayApi";
const LOADS_WITHIN: Duration = Duration::from_secs(180);
const DOWNLOADS_WITHIN: Duration = Duration::from_secs(90);
const SEEKS_WITHIN: Duration = Duration::from_secs(20);
const TICK: Duration = Duration::from_millis(1000);
const END_MARGIN_S: f64 = 10.0;
const CLOSE_ENOUGH_S: f64 = 3.0;

const IN_GAME: &str = "You're in a game right now. Watch the replay afterwards.";
const GONE: &str = "This replay isn't available any more.";
const DOWNLOADING: &str = "League is still downloading the replay. Try again in a moment.";
const NO_JUMP: &str = "The replay is open, but League didn't let Runespike jump to the moment.";
const OTHER: &str = "Another replay is open. Close it first.";

static OPEN: AtomicU64 = AtomicU64::new(0);
static OPENED_AT: Mutex<Option<Instant>> = Mutex::new(None);

#[derive(Debug, PartialEq, Clone, Copy)]
enum Stage {
    Ready,
    Download,
    Working,
    Gone,
}

fn stage(state: &str) -> Stage {
    match state {
        "watch" => Stage::Ready,
        "download" | "retryDownload" | "found" => Stage::Download,
        "checking" | "downloading" => Stage::Working,
        _ => Stage::Gone,
    }
}

fn general_key(line: &str) -> Option<&str> {
    line.split_once('=').map(|(k, _)| k.trim()).filter(|k| k.eq_ignore_ascii_case(KEY))
}

pub fn controls_on(cfg: &str) -> bool {
    let mut general = false;
    cfg.lines().map(str::trim).any(|line| {
        if line.starts_with('[') {
            general = line.eq_ignore_ascii_case("[General]");
        }
        general && general_key(line).is_some() && line.split_once('=').is_some_and(|(_, v)| v.trim() == "1")
    })
}

pub fn with_controls(cfg: &str) -> Option<String> {
    let mut out = String::with_capacity(cfg.len() + KEY.len() + 4);
    let mut general = false;
    let mut done = false;
    for line in cfg.split_inclusive('\n') {
        let bare = line.trim_end_matches(['\r', '\n']);
        let ending = &line[bare.len()..];
        if bare.trim_start().starts_with('[') {
            general = bare.trim().eq_ignore_ascii_case("[General]");
        }
        if general && !done && general_key(bare).is_some() {
            out.push_str(&format!("{KEY}=1{ending}"));
            done = true;
        } else {
            out.push_str(line);
        }
    }
    if done {
        return Some(out);
    }
    let start = cfg.split_inclusive('\n').scan(0, |at, line| {
        *at += line.len();
        Some((*at, line))
    });
    let (after, header) = start.into_iter().find(|(_, line)| line.trim().eq_ignore_ascii_case("[General]"))?;
    let ending = if header.ends_with("\r\n") { "\r\n" } else { "\n" };
    Some(format!("{}{KEY}=1{ending}{}", &cfg[..after], &cfg[after..]))
}

fn installed_folders(installs: &Value) -> Vec<String> {
    let clients = installs.get("associated_client").and_then(Value::as_object);
    clients.map(|c| c.keys().filter(|k| k.contains("League of Legends")).cloned().collect()).unwrap_or_default()
}

async fn config_file(app: &AppHandle, api: Option<&LcuApi>) -> Option<PathBuf> {
    let mut folders = vec![app.state::<AppState>().league_path()];
    if let Some(api) = api {
        folders.extend(api.get("/data-store/v1/install-dir").await.ok().and_then(|v| v.as_str().map(str::to_string)));
    }
    let installs = std::fs::read_to_string(INSTALLS).ok().and_then(|s| serde_json::from_str::<Value>(&s).ok());
    folders.extend(installs.as_ref().map(installed_folders).unwrap_or_default());
    folders
        .iter()
        .filter(|f| !f.trim().is_empty())
        .map(|f| PathBuf::from(f.trim()).join("Config").join("game.cfg"))
        .find(|p| p.is_file())
}

fn turn_on_controls(path: &PathBuf) -> bool {
    let Ok(cfg) = std::fs::read_to_string(path) else { return false };
    if controls_on(&cfg) {
        return true;
    }
    let Some(next) = with_controls(&cfg) else { return false };
    let done = store::write_atomic(path, next.as_bytes(), || {}).is_ok();
    if done {
        crate::diag::info("league", "replay controls turned on in game.cfg".to_string());
    }
    done
}

async fn stage_of(api: &LcuApi, game: u64) -> Option<Stage> {
    let found = api.get(&format!("/lol-replays/v1/metadata/{game}")).await.ok()?;
    found.get("state").and_then(Value::as_str).map(stage)
}

fn metadata_body(game: &Value) -> Option<Value> {
    let created = game.get("gameCreation").and_then(Value::as_u64)?;
    let seconds = game.get("gameDuration").and_then(Value::as_u64).unwrap_or(0);
    Some(json!({
        "gameVersion": game.get("gameVersion")?,
        "gameType": game.get("gameType")?,
        "queueId": game.get("queueId")?,
        "gameEnd": game.get("gameEndTimestamp").and_then(Value::as_u64).unwrap_or(created + seconds * 1000),
    }))
}

async fn known_stage(api: &LcuApi, game: u64) -> Stage {
    if let Some(found) = stage_of(api, game).await {
        return found;
    }
    let Ok(record) = api.get(&format!("/lol-match-history/v1/games/{game}")).await else { return Stage::Gone };
    let Some(body) = metadata_body(&record) else { return Stage::Gone };
    if api.post(&format!("/lol-replays/v2/metadata/{game}/create"), &body).await.is_err() {
        return Stage::Gone;
    }
    stage_of(api, game).await.unwrap_or(Stage::Gone)
}

async fn settled_stage(api: &LcuApi, game: u64, within: Duration) -> Stage {
    let until = Instant::now() + within;
    let mut now = known_stage(api, game).await;
    while now == Stage::Working && Instant::now() < until {
        tokio::time::sleep(TICK).await;
        now = stage_of(api, game).await.unwrap_or(Stage::Gone);
    }
    now
}

async fn playback() -> Option<Value> {
    let answer = live::local_client().get(PLAYBACK_URL).send().await.ok()?;
    if !answer.status().is_success() {
        return None;
    }
    answer.json::<Value>().await.ok().filter(|v| v.get("time").is_some())
}

async fn set_playback(body: Value) {
    let _ = live::local_client().post(PLAYBACK_URL).json(&body).send().await;
}

fn number(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(Value::as_f64).unwrap_or(0.0)
}

fn arrived(v: &Value, target: f64) -> bool {
    !v.get("seeking").and_then(Value::as_bool).unwrap_or(false) && (number(v, "time") - target).abs() <= CLOSE_ENOUGH_S
}

async fn jump(from: f64) -> Result<(), String> {
    let until = Instant::now() + LOADS_WITHIN;
    let length = loop {
        if let Some(length) = playback().await.map(|v| number(&v, "length")).filter(|l| *l > 0.0) {
            break length;
        }
        if Instant::now() >= until {
            return Err(NO_JUMP.into());
        }
        tokio::time::sleep(TICK).await;
    };
    let target = from.min(length - END_MARGIN_S).max(0.0);
    let until = Instant::now() + SEEKS_WITHIN;
    let mut waited = 0;
    let mut there = false;
    while !there && Instant::now() < until {
        if waited % 5 == 0 {
            set_playback(json!({ "paused": true, "time": target })).await;
        }
        waited += 1;
        tokio::time::sleep(TICK).await;
        there = playback().await.is_some_and(|v| arrived(&v, target));
    }
    for _ in 0..3 {
        set_playback(json!({ "paused": false })).await;
        tokio::time::sleep(TICK / 2).await;
        if playback().await.is_some_and(|v| v.get("paused").and_then(Value::as_bool) == Some(false)) {
            break;
        }
    }
    if there {
        Ok(())
    } else {
        Err(NO_JUMP.into())
    }
}

pub async fn is_playing() -> bool {
    let just_opened = OPENED_AT.lock().ok().and_then(|at| *at).is_some_and(|at| at.elapsed() < LOADS_WITHIN);
    just_opened || playback().await.is_some()
}

#[tauri::command]
pub async fn replay_state(app: AppHandle, game_id: u64) -> Value {
    let Ok(api) = league_import::api(&app, false).await else {
        return json!({ "status": "offline", "controls": true });
    };
    if api.get("/lol-replays/v1/configuration").await.is_err() {
        return json!({ "status": "offline", "controls": true });
    }
    let status = match settled_stage(&api, game_id, TICK * 4).await {
        Stage::Ready => "ready",
        Stage::Download | Stage::Working => "download",
        Stage::Gone => "gone",
    };
    let cfg = config_file(&app, Some(&api)).await.and_then(|p| std::fs::read_to_string(p).ok());
    json!({ "status": status, "controls": cfg.is_some_and(|c| controls_on(&c)) })
}

#[tauri::command]
pub async fn watch_replay(app: AppHandle, game_id: u64, from: Option<f64>) -> Result<(), String> {
    let state = app.state::<AppState>();
    if state.in_game.load(Ordering::Relaxed) || state.loading.load(Ordering::Relaxed) {
        return Err(IN_GAME.into());
    }
    let api = league_import::api(&app, true).await?;
    let config = api.get("/lol-replays/v1/configuration").await?;
    let flag = |key: &str| config.get(key).and_then(Value::as_bool).unwrap_or(false);
    if flag("isPlayingReplay") {
        return match from {
            Some(from) if OPEN.load(Ordering::Relaxed) == game_id => jump(from).await,
            _ => Err(OTHER.into()),
        };
    }
    if flag("isPlayingGame") {
        return Err(IN_GAME.into());
    }

    let mut stage = settled_stage(&api, game_id, DOWNLOADS_WITHIN).await;
    if stage == Stage::Download {
        let body = json!({ "componentType": "replay-button_match-history" });
        api.post(&format!("/lol-replays/v1/rofls/{game_id}/download"), &body).await?;
        let until = Instant::now() + DOWNLOADS_WITHIN;
        while stage != Stage::Ready && Instant::now() < until {
            tokio::time::sleep(TICK).await;
            stage = stage_of(&api, game_id).await.unwrap_or(stage);
            if stage == Stage::Gone {
                break;
            }
        }
    }
    match stage {
        Stage::Ready => {}
        Stage::Gone => return Err(GONE.into()),
        _ => return Err(DOWNLOADING.into()),
    }

    let controls = from.is_some() && config_file(&app, Some(&api)).await.is_some_and(|p| turn_on_controls(&p));
    if let Ok(mut at) = OPENED_AT.lock() {
        *at = Some(Instant::now());
    }
    let opened = api.post(&format!("/lol-replays/v1/rofls/{game_id}/watch"), &json!({ "componentType": "replay-button_match-history" })).await;
    if let Err(e) = opened {
        if let Ok(mut at) = OPENED_AT.lock() {
            *at = None;
        }
        return Err(e);
    }
    OPEN.store(game_id, Ordering::Relaxed);
    match from {
        None => Ok(()),
        Some(_) if !controls => Err(NO_JUMP.into()),
        Some(from) => jump(from).await,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switches_only_the_replay_line() {
        let cfg = "[HUD]\r\nEnableReplayApi=0\r\n[General]\r\nEnableReplayApi=0\r\nHeight=1440\r\n\r\n[Voice]\r\nA=1\r\n";
        let on = with_controls(cfg).unwrap();
        assert_eq!(on, "[HUD]\r\nEnableReplayApi=0\r\n[General]\r\nEnableReplayApi=1\r\nHeight=1440\r\n\r\n[Voice]\r\nA=1\r\n");
        assert!(!controls_on(cfg));
        assert!(controls_on(&on));
        assert_eq!(with_controls(&on).as_deref(), Some(on.as_str()));
    }

    #[test]
    fn adds_the_line_when_it_is_missing() {
        assert_eq!(with_controls("[General]\nWidth=1\n[HUD]\nB=2").as_deref(), Some("[General]\nEnableReplayApi=1\nWidth=1\n[HUD]\nB=2"));
        assert_eq!(with_controls("[HUD]\nB=2\n"), None);
        assert_eq!(with_controls(""), None);
    }

    #[test]
    fn reads_replay_states() {
        assert_eq!(stage("watch"), Stage::Ready);
        assert_eq!(stage("retryDownload"), Stage::Download);
        assert_eq!(stage("downloading"), Stage::Working);
        for gone in ["incompatible", "missingOrExpired", "lost", "unsupported", "error", "maxLimitReached", ""] {
            assert_eq!(stage(gone), Stage::Gone);
        }
    }

    #[test]
    fn describes_a_game_for_the_client() {
        let game = json!({ "gameVersion": "16.24.1", "gameType": "MATCHED_GAME", "queueId": 420, "gameCreation": 1000, "gameDuration": 60 });
        assert_eq!(metadata_body(&game).unwrap(), json!({ "gameVersion": "16.24.1", "gameType": "MATCHED_GAME", "queueId": 420, "gameEnd": 61000 }));
        assert_eq!(metadata_body(&json!({ "gameCreation": 1 })), None);
    }

    #[test]
    fn knows_when_the_jump_is_done() {
        assert!(arrived(&json!({ "time": 601.2, "seeking": false }), 600.0));
        assert!(!arrived(&json!({ "time": 600.0, "seeking": true }), 600.0));
        assert!(!arrived(&json!({ "time": 30.0, "seeking": false }), 600.0));
    }

    #[test]
    #[ignore]
    fn changes_one_line_of_a_real_config() {
        let path = PathBuf::from(std::env::var("GAME_CFG_COPY").unwrap());
        let before = std::fs::read_to_string(&path).unwrap();
        assert!(turn_on_controls(&path));
        let after = std::fs::read_to_string(&path).unwrap();
        let changed: Vec<_> = before.lines().zip(after.lines()).filter(|(a, b)| a != b).collect();
        assert_eq!(changed, vec![("EnableReplayApi=0", "EnableReplayApi=1")]);
        assert_eq!(before.len(), after.len());
    }

    #[test]
    fn finds_league_folders() {
        let installs = json!({ "associated_client": { "D:/Games/Riot Games/League of Legends/": "x", "C:/Riot Games/VALORANT/live/": "x" } });
        assert_eq!(installed_folders(&installs), vec!["D:/Games/Riot Games/League of Legends/"]);
    }
}
