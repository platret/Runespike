//! League's own "Enable All Camp Timers" setting: exact respawn times of every camp on the minimap,
//! drawn by the game. Read and changed through the League client only when the user flips the
//! switch or confirms the introduction. Without a running client the wish is kept and applied once
//! when it opens.

use crate::{diag, lcu::LcuApi, league_import, store};
use serde_json::{json, Value};
use std::time::Duration;
use tauri::AppHandle;

const SETTINGS: &str = "/lol-game-settings/v1/game-settings";
const FIELD: &str = "/HUD/MinimapEnableAllTimers";
const WISH: &str = "camp-timers.json";
const TRIES: u32 = 30;
const PAUSE: Duration = Duration::from_secs(10);

fn wish(app: &AppHandle) -> Option<bool> {
    store::read_json(app, WISH)?.get("on").and_then(Value::as_bool)
}

fn forget_wish(app: &AppHandle) {
    let _ = std::fs::remove_file(store::data_dir(app).join(WISH));
}

async fn read(api: &LcuApi) -> Option<bool> {
    api.get(SETTINGS).await.ok()?.pointer(FIELD).and_then(Value::as_bool)
}

async fn apply(app: &AppHandle, on: bool) -> bool {
    let Ok(api) = league_import::api(app, false).await else { return false };
    match read(&api).await {
        Some(now) if now == on => true,
        Some(_) => api.patch(SETTINGS, &json!({ "HUD": { "MinimapEnableAllTimers": on } })).await.is_ok() && read(&api).await == Some(on),
        None => false,
    }
}

#[tauri::command]
pub async fn get_camp_timers(app: AppHandle) -> Option<bool> {
    if let Some(on) = wish(&app) {
        return Some(on);
    }
    read(&league_import::api(&app, false).await.ok()?).await
}

#[tauri::command]
pub async fn set_camp_timers(app: AppHandle, on: bool) -> Result<bool, String> {
    if apply(&app, on).await {
        forget_wish(&app);
        return Ok(true);
    }
    store::write_json(&app, WISH, &json!({ "on": on }))?;
    Ok(false)
}

pub fn on_league_opened(app: &AppHandle) {
    if wish(app).is_none() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        for _ in 0..TRIES {
            tokio::time::sleep(PAUSE).await;
            let Some(on) = wish(&app) else { return };
            if apply(&app, on).await {
                diag::info("league", format!("camp timers on the minimap turned {}", if on { "on" } else { "off" }));
                return forget_wish(&app);
            }
        }
    });
}
