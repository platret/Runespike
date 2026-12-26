use crate::{store, AppState};
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

pub const HIDDEN_ARG: &str = "--hidden";
const RESTART_FILE: &str = "restart.json";
const CLIENT_GONE_AFTER: Duration = Duration::from_secs(45);

pub fn asks_for_hidden(args: &[String]) -> bool {
    args.iter().skip(1).any(|a| a == HIDDEN_ARG)
}

fn main_hidden(app: &AppHandle) -> bool {
    !app.get_webview_window("main").is_some_and(|w| w.is_visible().unwrap_or(false))
}

pub fn quiet(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let busy = [&state.in_game, &state.loading, &state.in_champ_select, &state.hud_edit].iter().any(|f| f.load(Ordering::SeqCst));
    !busy && crate::gamewin::current(app).is_none()
}

pub fn in_background(app: &AppHandle) -> bool {
    main_hidden(app) && quiet(app)
}

pub fn restart(app: &AppHandle) {
    let _ = store::write_json(app, RESTART_FILE, &json!({ "hidden": main_hidden(app) }));
    app.request_restart();
}

pub fn starts_hidden(app: &AppHandle) -> bool {
    let left = store::read_json(app, RESTART_FILE);
    if left.is_some() {
        let _ = std::fs::remove_file(store::data_dir(app).join(RESTART_FILE));
    }
    let before = left.and_then(|v| v.get("hidden").and_then(Value::as_bool));
    before.unwrap_or_else(|| asks_for_hidden(&std::env::args().collect::<Vec<_>>()) || app.state::<AppState>().flag("startHidden", false))
}

#[derive(Default)]
pub struct ClientWatch {
    seen: Option<Instant>,
}

impl ClientWatch {
    pub fn just_opened(&mut self, running: bool, now: Instant) -> bool {
        if !running {
            return false;
        }
        let before = self.seen.replace(now);
        before.is_none_or(|t| now.duration_since(t) >= CLIENT_GONE_AFTER)
    }
}

pub fn on_league_opened(app: &AppHandle) {
    crate::camp_timers::on_league_opened(app);
    let state = app.state::<AppState>();
    if state.flag("openWithLeague", !state.flag("startHidden", false)) && in_background(app) {
        crate::show_main_quietly(app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_windows_start_entry_asks_for_a_hidden_start() {
        let args = |list: &[&str]| list.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(asks_for_hidden(&args(&["Runespike.exe", HIDDEN_ARG])));
        assert!(!asks_for_hidden(&args(&["Runespike.exe"])));
        assert!(!asks_for_hidden(&args(&[HIDDEN_ARG])));
    }

    #[test]
    fn league_opening_counts_once_until_it_was_closed_for_a_while() {
        let start = Instant::now();
        let at = |s: u64| start + Duration::from_secs(s);
        let mut client = ClientWatch::default();
        assert!(!client.just_opened(false, at(0)));
        assert!(client.just_opened(true, at(3)));
        assert!(!client.just_opened(true, at(6)));
        assert!(!client.just_opened(false, at(9)));
        assert!(!client.just_opened(true, at(12)));
        assert!(!client.just_opened(false, at(40)));
        assert!(client.just_opened(true, at(120)));
        assert!(!client.just_opened(true, at(123)));
    }
}
