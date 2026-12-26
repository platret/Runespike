use crate::{diag, startup, store, AppState};
use semver::Version;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const LATEST: &str = "https://api.github.com/repos/platret/Runespike/releases/latest";
const ASSET: &str = "Runespike.exe";
const MARKER: &str = "update.json";
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(300);
const RESTART_WITHIN: Duration = Duration::from_secs(60);
const CHECK_EVERY: Duration = Duration::from_secs(6 * 60 * 60);
const RETRY_AFTER: [Duration; 4] = [Duration::from_secs(15), Duration::from_secs(60), Duration::from_secs(5 * 60), Duration::from_secs(30 * 60)];
const QUIET_CHECK: Duration = Duration::from_secs(30);
const FILE_TRIES: u32 = 20;
const FILE_PAUSE: Duration = Duration::from_millis(250);

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Stage {
    #[default]
    Idle,
    Checking,
    Current,
    Downloading,
    Ready,
    Manual,
    Failed,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    stage: Stage,
    version: Option<String>,
    just_updated: bool,
}

static UPDATE: Mutex<Update> = Mutex::new(Update { stage: Stage::Idle, version: None, just_updated: false });
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<Asset>,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    size: u64,
    digest: Option<String>,
    browser_download_url: String,
}

#[derive(Debug, PartialEq)]
struct Offer {
    version: Version,
    url: String,
    size: u64,
    sha256: String,
}

fn offer(release: Release, current: &Version) -> Result<Option<Offer>, String> {
    let tag = release.tag_name;
    let version = Version::parse(tag.trim_start_matches('v')).map_err(|e| format!("release {tag}: {e}"))?;
    if version <= *current {
        return Ok(None);
    }
    let asset = release.assets.into_iter().find(|a| a.name == ASSET).ok_or_else(|| format!("release {tag} has no {ASSET}"))?;
    let sha256 = asset
        .digest
        .as_deref()
        .and_then(|d| d.strip_prefix("sha256:"))
        .ok_or_else(|| format!("release {tag} has no checksum"))?
        .to_ascii_lowercase();
    if store::https_host(&asset.browser_download_url).as_deref() != Some("github.com") {
        return Err(format!("release {tag} points outside GitHub"));
    }
    Ok(Some(Offer { version, url: asset.browser_download_url, size: asset.size, sha256 }))
}

fn verify(bytes: &[u8], offer: &Offer) -> Result<(), String> {
    let sha256: String = Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect();
    if bytes.len() as u64 != offer.size || sha256 != offer.sha256 || !bytes.starts_with(b"MZ") {
        return Err("the download doesn't match the release".into());
    }
    Ok(())
}

fn beside(exe: &Path, suffix: &str) -> PathBuf {
    let mut name = exe.file_name().unwrap_or_default().to_os_string();
    name.push(suffix);
    exe.with_file_name(name)
}

fn retry(mut action: impl FnMut() -> std::io::Result<()>) -> std::io::Result<()> {
    for _ in 1..FILE_TRIES {
        if action().is_ok() {
            return Ok(());
        }
        std::thread::sleep(FILE_PAUSE);
    }
    action()
}

fn swap(exe: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let (new, old) = (beside(exe, ".new"), beside(exe, ".old"));
    let written = std::fs::File::create(&new).and_then(|mut f| f.write_all(bytes).and_then(|()| f.sync_all()));
    let moved = written.and_then(|()| retry(|| std::fs::rename(exe, &old))).and_then(|()| {
        retry(|| std::fs::rename(&new, exe)).inspect_err(|_| {
            let _ = retry(|| std::fs::rename(&old, exe));
        })
    });
    if moved.is_err() {
        let _ = std::fs::remove_file(&new);
    }
    moved
}

fn clean_up(exe: &Path) {
    for suffix in [".old", ".new"] {
        let path = beside(exe, suffix);
        let _ = retry(|| if path.exists() { std::fs::remove_file(&path) } else { Ok(()) });
    }
}

#[derive(Debug, PartialEq)]
enum LastInstall {
    None,
    Worked,
    StillOld(Version),
}

fn last_install(marker: Option<Value>, current: &Version) -> LastInstall {
    let installed = marker.as_ref().and_then(|m| m["version"].as_str()).and_then(|v| Version::parse(v).ok());
    match installed {
        Some(v) if v == *current => LastInstall::Worked,
        Some(v) if v > *current => LastInstall::StillOld(v),
        _ => LastInstall::None,
    }
}

fn publish(app: &AppHandle, stage: Stage, version: Option<&Version>) -> Update {
    let mut update = UPDATE.lock().unwrap_or_else(|e| e.into_inner());
    update.stage = stage;
    update.version = version.map(Version::to_string);
    let _ = app.emit("update-status", &*update);
    update.clone()
}

async fn find_and_install(app: &AppHandle, skip: Option<&Version>) -> Result<Update, String> {
    let http = app.state::<AppState>().http.clone();
    let text = |e: reqwest::Error| e.to_string();
    let answer = http.get(LATEST).header("Accept", "application/vnd.github+json").send().await.and_then(|r| r.error_for_status()).map_err(text)?;
    let release = answer.json::<Release>().await.map_err(text)?;
    let Some(offer) = offer(release, &app.package_info().version)?.filter(|o| Some(&o.version) != skip) else {
        return Ok(publish(app, Stage::Current, None));
    };
    publish(app, Stage::Downloading, Some(&offer.version));
    let answer = http.get(&offer.url).timeout(DOWNLOAD_TIMEOUT).send().await.and_then(|r| r.error_for_status()).map_err(text)?;
    let bytes = answer.bytes().await.map_err(text)?;
    verify(&bytes, &offer)?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let swapped = tauri::async_runtime::spawn_blocking(move || swap(&exe, &bytes)).await.map_err(|e| e.to_string())?;
    if let Err(e) = swapped {
        diag::warn("update", format!("couldn't replace the app with {}: {e}", offer.version));
        return Ok(publish(app, Stage::Manual, Some(&offer.version)));
    }
    if let Err(e) = store::write_json(app, MARKER, &json!({ "version": offer.version.to_string() })) {
        diag::warn("update", format!("couldn't save {MARKER}: {e}"));
    }
    diag::info("update", format!("{} is installed and starts next", offer.version));
    Ok(publish(app, Stage::Ready, Some(&offer.version)))
}

async fn check(app: &AppHandle, skip: Option<&Version>) -> Update {
    let known = update_status();
    if known.stage == Stage::Ready || BUSY.swap(true, Ordering::SeqCst) {
        return known;
    }
    publish(app, Stage::Checking, None);
    let update = match find_and_install(app, skip).await {
        Ok(update) => update,
        Err(e) => {
            diag::warn("update", e);
            publish(app, Stage::Failed, None)
        }
    };
    BUSY.store(false, Ordering::SeqCst);
    update
}

fn next_check(stage: Stage, failures: usize) -> Duration {
    match stage {
        Stage::Failed => RETRY_AFTER.get(failures).copied().unwrap_or(CHECK_EVERY),
        _ => CHECK_EVERY,
    }
}

async fn restart_when_quiet(app: &AppHandle, started: Instant) {
    loop {
        if startup::in_background(app) || (started.elapsed() < RESTART_WITHIN && startup::quiet(app)) {
            return startup::restart(app);
        }
        tokio::time::sleep(QUIET_CHECK).await;
    }
}

pub fn spawn(app: AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }
    let started = Instant::now();
    tauri::async_runtime::spawn(async move {
        let last = last_install(store::read_json(&app, MARKER), &app.package_info().version);
        if last == LastInstall::Worked {
            UPDATE.lock().unwrap_or_else(|e| e.into_inner()).just_updated = true;
            let _ = std::fs::remove_file(store::data_dir(&app).join(MARKER));
            publish(&app, Stage::Idle, None);
        }
        if let Ok(exe) = std::env::current_exe() {
            let _ = tauri::async_runtime::spawn_blocking(move || clean_up(&exe)).await;
        }
        let skip = if let LastInstall::StillOld(v) = &last { Some(v) } else { None };
        let mut failures = 0;
        loop {
            let mut wait = CHECK_EVERY;
            if app.state::<AppState>().flag("autoUpdate", true) {
                let update = check(&app, skip).await;
                if update.stage == Stage::Ready {
                    return restart_when_quiet(&app, started).await;
                }
                wait = next_check(update.stage, failures);
                failures = if update.stage == Stage::Failed { failures + 1 } else { 0 };
            }
            tokio::time::sleep(wait).await;
        }
    });
}

#[tauri::command]
pub fn update_status() -> Update {
    UPDATE.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Update {
    check(&app, None).await
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    startup::restart(&app);
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &[u8] = b"MZ new version";

    #[test]
    fn a_failed_check_is_tried_again_soon_and_then_every_six_hours() {
        let waits: Vec<_> = (0..6).map(|n| next_check(Stage::Failed, n).as_secs()).collect();
        assert_eq!(waits, [15, 60, 300, 1800, 21600, 21600]);
        assert_eq!(next_check(Stage::Current, 0), CHECK_EVERY);
        assert_eq!(next_check(Stage::Manual, 0), CHECK_EVERY);
    }

    fn release(tag: &str, asset: Value) -> Release {
        serde_json::from_value(json!({ "tag_name": tag, "assets": [{ "name": "Runespike.zip", "size": 1, "digest": null, "browser_download_url": "" }, asset] })).unwrap()
    }

    fn asset() -> Value {
        json!({
            "name": "Runespike.exe",
            "size": EXE.len(),
            "digest": "sha256:0B8F8DE6EF1E92B8E3D7A62C9BC4B3E8C2A3D9A0B8A2D6F6A9A7A0C5C4B3A2F1",
            "browser_download_url": "https://github.com/platret/Runespike/releases/download/v2.1.0/Runespike.exe",
        })
    }

    fn version(v: &str) -> Version {
        Version::parse(v).unwrap()
    }

    fn folder(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("runespike-update-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("data")).unwrap();
        dir
    }

    #[test]
    fn only_a_newer_release_is_offered() {
        let found = |tag: &str, current: &str| offer(release(tag, asset()), &version(current)).unwrap().map(|o| o.version.to_string());
        assert_eq!(found("v2.1.0", "2.0.0").as_deref(), Some("2.1.0"));
        assert_eq!(found("v2.10.0", "2.9.9").as_deref(), Some("2.10.0"));
        assert_eq!(found("v2.1.0", "2.1.0"), None);
        assert_eq!(found("v2.0.9", "2.1.0"), None);
        assert_eq!(found("v2.1.0-beta.1", "2.1.0"), None);
    }

    #[test]
    fn a_release_without_a_safe_download_is_refused() {
        let refused = |key: &str, value: Value| {
            let mut a = asset();
            a[key] = value;
            offer(release("v2.1.0", a), &version("2.0.0")).is_err()
        };
        assert!(refused("name", json!("Other.exe")));
        assert!(refused("digest", json!(null)));
        assert!(refused("digest", json!("md5:abc")));
        assert!(refused("browser_download_url", json!("https://github.com.evil.com/Runespike.exe")));
        assert!(refused("browser_download_url", json!("http://github.com/Runespike.exe")));
        assert!(offer(release("nightly", asset()), &version("2.0.0")).is_err());
    }

    #[test]
    fn a_changed_or_cut_off_download_is_refused() {
        let sha256: String = Sha256::digest(EXE).iter().map(|b| format!("{b:02x}")).collect();
        let good = Offer { version: version("2.1.0"), url: String::new(), size: EXE.len() as u64, sha256 };
        assert!(verify(EXE, &good).is_ok());
        assert!(verify(b"MZ new versioN", &good).is_err());
        assert!(verify(&EXE[..5], &good).is_err());
        let page = b"<html>";
        let sha256: String = Sha256::digest(page).iter().map(|b| format!("{b:02x}")).collect();
        assert!(verify(page, &Offer { size: page.len() as u64, sha256, ..good }).is_err());
    }

    #[test]
    fn installing_replaces_the_exe_and_nothing_else() {
        let dir = folder("swap");
        let (exe, settings) = (dir.join("My Runespike.exe"), dir.join("data").join("settings.json"));
        std::fs::write(&exe, b"MZ old").unwrap();
        std::fs::write(&settings, b"{\"hotkeyHud\":\"Alt+Shift+X\"}").unwrap();
        swap(&exe, EXE).unwrap();
        assert_eq!(std::fs::read(&exe).unwrap(), EXE);
        assert_eq!(std::fs::read(dir.join("My Runespike.exe.old")).unwrap(), b"MZ old");
        clean_up(&exe);
        let mut left: Vec<_> = std::fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name()).collect();
        left.sort();
        assert_eq!(left, ["My Runespike.exe", "data"]);
        assert_eq!(std::fs::read(&settings).unwrap(), b"{\"hotkeyHud\":\"Alt+Shift+X\"}");
    }

    #[test]
    fn a_failed_install_leaves_the_old_exe_in_place() {
        let dir = folder("rollback");
        let exe = dir.join("Runespike.exe");
        std::fs::write(&exe, b"MZ old").unwrap();
        std::fs::create_dir(dir.join("Runespike.exe.new")).unwrap();
        assert!(swap(&exe, EXE).is_err());
        assert_eq!(std::fs::read(&exe).unwrap(), b"MZ old");
    }

    #[test]
    fn a_release_that_reports_an_old_version_is_not_installed_forever() {
        let marker = |v: &str| Some(json!({ "version": v }));
        assert_eq!(last_install(None, &version("2.0.0")), LastInstall::None);
        assert_eq!(last_install(marker("2.0.0"), &version("2.0.0")), LastInstall::Worked);
        assert_eq!(last_install(marker("2.1.0"), &version("2.0.0")), LastInstall::StillOld(version("2.1.0")));
        assert_eq!(last_install(marker("1.9.0"), &version("2.0.0")), LastInstall::None);
        assert_eq!(last_install(marker("junk"), &version("2.0.0")), LastInstall::None);
    }
}
