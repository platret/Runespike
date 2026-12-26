use crate::{diag, store};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const MIN_GAP: Duration = Duration::from_secs(5);
const MAX_GAP: Duration = Duration::from_secs(30);
const KEEP_FILES: usize = 5;
const GOLD_BUCKET: f64 = 100.0;

const NAME_FIELDS: [&str; 4] = ["riotId", "summonerName", "riotIdGameName", "riotIdTagLine"];
const NAMELESS_EVENT_FIELDS: [&str; 5] = ["EventName", "DragonType", "Stolen", "AcingTeam", "Result"];
const GAME_OBJECTS: [&str; 5] = ["Minion_", "Turret_", "SRU_", "Barracks_", "Inhib_"];
const UNKNOWN: &str = "Unknown";

#[derive(Default)]
pub struct Recorder {
    path: Option<PathBuf>,
    last: Option<(Value, Instant)>,
    names: Names,
    failed: bool,
}

impl Recorder {
    pub fn observe(&mut self, data_dir: &Path, snapshot: &Value, now: Instant) {
        let state = fingerprint(snapshot);
        let since = self.last.as_ref().map(|(_, at)| now.duration_since(*at));
        let changed = self.last.as_ref().is_none_or(|(prev, _)| *prev != state);
        if !due(since, changed) {
            return;
        }
        self.last = Some((state, now));
        if let Err(e) = self.write(&data_dir.join("recordings"), snapshot) {
            if !std::mem::replace(&mut self.failed, true) {
                diag::warn("live", format!("Couldn't record this game: {e}"));
            }
        }
    }

    fn write(&mut self, dir: &Path, snapshot: &Value) -> Result<(), String> {
        let mut line = serde_json::to_string(&self.names.anonymise(snapshot)).map_err(|e| e.to_string())?;
        line.push('\n');
        let path = match &self.path {
            Some(path) => path.clone(),
            None => {
                std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
                prune(dir, KEEP_FILES - 1);
                let name = format!("{}.jsonl", store::timestamp());
                diag::info("live", format!("Recording this game to recordings/{name}"));
                self.path.insert(dir.join(name)).clone()
            }
        };
        let mut file = std::fs::OpenOptions::new().create(true).append(true).open(path).map_err(|e| e.to_string())?;
        file.write_all(line.as_bytes()).map_err(|e| e.to_string())
    }
}

fn due(since_last: Option<Duration>, changed: bool) -> bool {
    since_last.is_none_or(|gap| gap >= MAX_GAP || (changed && gap >= MIN_GAP))
}

fn list<'a>(v: &'a Value, key: &str) -> impl Iterator<Item = &'a Value> {
    v.get(key).and_then(Value::as_array).into_iter().flatten()
}

fn fingerprint(snapshot: &Value) -> Value {
    let me = &snapshot["activePlayer"];
    let gold = me["currentGold"].as_f64().unwrap_or(0.0);
    let players: Vec<Value> = list(snapshot, "allPlayers")
        .map(|p| {
            let items: Vec<Value> = list(p, "items").map(|i| json!([i["itemID"], i["count"]])).collect();
            let scores = &p["scores"];
            json!([p["level"], scores["kills"], scores["deaths"], scores["assists"], items])
        })
        .collect();
    json!([(gold / GOLD_BUCKET).floor(), me["level"], players])
}

fn is_recording(name: &str) -> bool {
    name.strip_suffix(".jsonl").is_some_and(|stem| stem.len() == 15 && stem.chars().all(|c| c.is_ascii_digit() || c == '-'))
}

fn prune(dir: &Path, keep: usize) {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .filter(|name| is_recording(name))
        .collect();
    names.sort_unstable();
    let extra = names.len().saturating_sub(keep);
    for name in &names[..extra] {
        let _ = std::fs::remove_file(dir.join(name));
    }
}

#[derive(Default)]
struct Names {
    aliases: HashMap<String, String>,
    players: usize,
}

impl Names {
    fn anonymise(&mut self, snapshot: &Value) -> Value {
        let mut out = snapshot.clone();
        for player in out.get_mut("allPlayers").and_then(Value::as_array_mut).into_iter().flatten() {
            let alias = self.alias_for(player);
            rename(player, &alias);
        }
        if let Some(me) = out.get_mut("activePlayer") {
            let alias = names_of(me).iter().find_map(|name| self.known(name)).unwrap_or_else(|| UNKNOWN.into());
            rename(me, &alias);
        }
        if let Some(events) = out.get_mut("events") {
            self.rename_in_events(events);
        }
        out
    }

    fn alias_for(&mut self, player: &Value) -> String {
        let names = names_of(player);
        let Some(main) = names.first() else { return UNKNOWN.into() };
        if let Some(alias) = self.aliases.get(main) {
            return alias.clone();
        }
        self.players += 1;
        let alias = format!("Player{}", self.players);
        for name in &names {
            for key in [name.as_str(), without_tag(name)] {
                self.aliases.entry(key.to_string()).or_insert_with(|| alias.clone());
            }
        }
        alias
    }

    fn known(&self, name: &str) -> Option<String> {
        self.aliases.get(name).or_else(|| self.aliases.get(without_tag(name))).cloned()
    }

    fn rename_in_events(&self, value: &mut Value) {
        match value {
            Value::String(s) if s.is_empty() || (self.known(s).is_none() && GAME_OBJECTS.iter().any(|o| s.starts_with(o))) => {}
            Value::String(s) => *s = self.known(s).unwrap_or_else(|| UNKNOWN.into()),
            Value::Array(list) => list.iter_mut().for_each(|v| self.rename_in_events(v)),
            Value::Object(fields) => fields
                .iter_mut()
                .filter(|(key, _)| !NAMELESS_EVENT_FIELDS.contains(&key.as_str()))
                .for_each(|(_, v)| self.rename_in_events(v)),
            _ => {}
        }
    }
}

fn names_of(player: &Value) -> Vec<String> {
    NAME_FIELDS[..3]
        .iter()
        .filter_map(|field| player.get(field).and_then(Value::as_str))
        .filter(|name| !name.is_empty())
        .map(str::to_string)
        .collect()
}

fn without_tag(name: &str) -> &str {
    name.split('#').next().unwrap_or(name)
}

fn rename(player: &mut Value, alias: &str) {
    for field in NAME_FIELDS {
        if let Some(value) = player.get_mut(field).filter(|v| !v.is_null() && v.as_str() != Some("")) {
            *value = json!(alias);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn player(name: &str, tag: &str, champion: &str) -> Value {
        json!({
            "riotId": format!("{name}#{tag}"), "riotIdGameName": name, "riotIdTagLine": tag, "summonerName": format!("{name}#{tag}"),
            "championName": champion, "level": 3, "team": "ORDER",
            "items": [{ "itemID": 1055, "count": 1 }],
            "scores": { "kills": 1, "deaths": 0, "assists": 2, "creepScore": 40, "wardScore": 1.0 },
        })
    }

    fn snapshot() -> Value {
        json!({
            "activePlayer": { "riotId": "Zoë Real#EUW", "riotIdGameName": "Zoë Real", "riotIdTagLine": "EUW", "summonerName": "Zoë Real#EUW", "currentGold": 512.4, "level": 3 },
            "allPlayers": [player("Zoë Real", "EUW", "Vayne"), player("Twin", "ONE", "Annie"), player("Twin", "TWO", "Zed")],
            "events": { "Events": [
                { "EventID": 0, "EventName": "GameStart", "EventTime": 0.0 },
                { "EventID": 1, "EventName": "ChampionKill", "KillerName": "Zoë Real", "VictimName": "Twin", "Assisters": ["Zoë Real#EUW", "Left The Game"] },
                { "EventID": 2, "EventName": "ChampionKill", "KillerName": "Minion_T200L1S02N0023", "VictimName": "Zoë Real", "Assisters": [] },
                { "EventID": 3, "EventName": "TurretKilled", "TurretKilled": "Turret_T1_C_03_A", "KillerName": "Zoë Real", "Assisters": [] },
                { "EventID": 4, "EventName": "DragonKill", "DragonType": "Fire", "Stolen": "False", "KillerName": "Someone Else", "Assisters": [] },
                { "EventID": 5, "EventName": "Ace", "Acer": "Zoë Real", "AcingTeam": "ORDER" },
            ] },
            "gameData": { "gameMode": "CLASSIC", "gameTime": 100.0, "mapNumber": 11 },
        })
    }

    #[test]
    fn no_real_name_survives() {
        let text = Names::default().anonymise(&snapshot()).to_string();
        for name in ["Zoë", "Real", "Twin", "EUW", "ONE", "TWO", "Left The Game", "Someone Else"] {
            assert!(!text.contains(name), "{name} in {text}");
        }
    }

    #[test]
    fn every_mention_of_a_player_gets_the_same_alias() {
        let out = Names::default().anonymise(&snapshot());
        for field in NAME_FIELDS {
            assert_eq!(out["activePlayer"][field], "Player1", "{field}");
            assert_eq!([&out["allPlayers"][0][field], &out["allPlayers"][1][field], &out["allPlayers"][2][field]], ["Player1", "Player2", "Player3"]);
        }
        let events = &out["events"]["Events"];
        assert_eq!(events[1]["KillerName"], "Player1");
        assert_eq!(events[1]["VictimName"], "Player2");
        assert_eq!(events[1]["Assisters"], json!(["Player1", "Unknown"]));
        assert_eq!(events[2]["KillerName"], "Minion_T200L1S02N0023");
        assert_eq!(events[3]["TurretKilled"], "Turret_T1_C_03_A");
        assert_eq!(events[4]["DragonType"], "Fire");
        assert_eq!(events[4]["KillerName"], "Unknown");
        assert_eq!(events[5]["Acer"], "Player1");
        assert_eq!(events[5]["AcingTeam"], "ORDER");
    }

    #[test]
    fn everything_but_names_is_kept() {
        let (before, after) = (snapshot(), Names::default().anonymise(&snapshot()));
        assert_eq!(after["gameData"], before["gameData"]);
        assert_eq!(after["activePlayer"]["currentGold"], before["activePlayer"]["currentGold"]);
        assert_eq!(after["allPlayers"][1]["championName"], "Annie");
        assert_eq!(after["allPlayers"][1]["items"], before["allPlayers"][1]["items"]);
        assert_eq!(after["allPlayers"][1]["scores"], before["allPlayers"][1]["scores"]);
    }

    #[test]
    fn aliases_last_the_whole_game_even_if_the_order_changes() {
        let mut names = Names::default();
        names.anonymise(&snapshot());
        let mut later = snapshot();
        later["allPlayers"].as_array_mut().unwrap().reverse();
        let out = names.anonymise(&later);
        assert_eq!([&out["allPlayers"][0]["riotId"], &out["allPlayers"][2]["riotId"]], ["Player3", "Player1"]);
        assert_eq!(out["activePlayer"]["riotId"], "Player1");
    }

    #[test]
    fn older_and_broken_payloads_are_handled() {
        let old = json!({
            "activePlayer": { "summonerName": "Old Name" },
            "allPlayers": [{ "summonerName": "Old Name" }, { "summonerName": "" }, { "riotId": "", "riotIdTagLine": "TAG" }, null, 7],
            "events": { "Events": [null, { "EventName": "FirstBlood", "Recipient": "Old Name" }] },
        });
        let out = Names::default().anonymise(&old);
        assert_eq!(out["activePlayer"]["summonerName"], "Player1");
        assert_eq!(out["allPlayers"][0]["summonerName"], "Player1");
        assert_eq!(out["allPlayers"][1]["summonerName"], "");
        assert_eq!(out["allPlayers"][2]["riotIdTagLine"], "Unknown");
        assert_eq!(out["events"]["Events"][1]["Recipient"], "Player1");
        assert_eq!(Names::default().anonymise(&json!({ "activePlayer": { "riotId": "Alone#1" } }))["activePlayer"]["riotId"], "Unknown");
        assert_eq!(Names::default().anonymise(&Value::Null), Value::Null);
    }

    #[test]
    fn lines_are_spaced_and_only_written_for_news() {
        assert!(due(None, true));
        assert!(!due(Some(Duration::from_secs(4)), true));
        assert!(due(Some(Duration::from_secs(5)), true));
        assert!(!due(Some(Duration::from_secs(29)), false));
        assert!(due(Some(Duration::from_secs(30)), false));
    }

    #[test]
    fn news_is_a_kill_an_item_a_level_or_a_gold_step() {
        let base = snapshot();
        let changed = |pointer: &str, value: Value| {
            let mut next = base.clone();
            *next.pointer_mut(pointer).unwrap() = value;
            fingerprint(&next) != fingerprint(&base)
        };
        assert!(changed("/allPlayers/1/scores/kills", json!(2)));
        assert!(changed("/allPlayers/2/items", json!([])));
        assert!(changed("/allPlayers/2/level", json!(4)));
        assert!(changed("/activePlayer/currentGold", json!(600.1)));
        assert!(!changed("/activePlayer/currentGold", json!(599.9)));
        assert!(!changed("/gameData/gameTime", json!(101.5)));
        assert!(!changed("/allPlayers/1/scores/creepScore", json!(41)));
    }

    #[test]
    fn a_game_becomes_one_file_and_only_the_newest_five_stay() {
        let data = std::env::temp_dir().join(format!("runespike-recorder-{}", std::process::id()));
        let dir = data.join("recordings");
        let _ = std::fs::remove_dir_all(&data);
        std::fs::create_dir_all(&dir).unwrap();
        for day in 1..=6 {
            std::fs::write(dir.join(format!("2020010{day}-120000.jsonl")), "{}\n").unwrap();
        }
        std::fs::write(dir.join("my best game.jsonl"), "{}\n").unwrap();

        let start = Instant::now();
        let mut recorder = Recorder::default();
        recorder.observe(&data, &snapshot(), start);
        recorder.observe(&data, &snapshot(), start + Duration::from_secs(10));
        let mut later = snapshot();
        later["allPlayers"][0]["scores"]["kills"] = json!(5);
        recorder.observe(&data, &later, start + Duration::from_secs(12));

        let mut files: Vec<String> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        files.sort_unstable();
        assert_eq!(files[..4], ["20200103-120000.jsonl", "20200104-120000.jsonl", "20200105-120000.jsonl", "20200106-120000.jsonl"]);
        assert_eq!(files[5], "my best game.jsonl");
        assert_eq!(files.len(), 6);

        let text = std::fs::read_to_string(dir.join(&files[4])).unwrap();
        let lines: Vec<Value> = text.lines().map(|l| serde_json::from_str(l).unwrap()).collect();
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[1]["allPlayers"][0]["scores"]["kills"], 5);
        assert!(!text.contains("Zoë"));
        let _ = std::fs::remove_dir_all(&data);
    }
}
