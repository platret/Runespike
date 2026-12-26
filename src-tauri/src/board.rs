use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewWindow, WebviewWindowBuilder, WindowEvent};

use crate::window::{self, Geometry, Placement, Screen};
use crate::{capture_privacy, diag, hud, store, AppState};

const LABEL: &str = "board";
const FILE: &str = "window-match.json";
const SIZE: (f64, f64) = (1240.0, 970.0);
const TOP_GAP: f64 = 16.0;

pub const MATCH: &str = "match";
pub const PLAYERS: &str = "players";
const PAGE_EVENT: &str = "board-page";

static OPENING: AtomicBool = AtomicBool::new(false);
static MOVES: AtomicU64 = AtomicU64::new(0);
static PLACED: Mutex<Option<Placement>> = Mutex::new(None);
static PHASE: Mutex<String> = Mutex::new(String::new());
static WANTED_PAGE: Mutex<Option<&str>> = Mutex::new(None);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Want {
    Open,
    Keep,
    Close,
}

fn in_match(phase: &str) -> bool {
    matches!(phase, "ChampSelect" | "GameStart" | "InProgress" | "Reconnect")
}

pub fn wanted(before: &str, now: &str, stay_in_game: bool) -> Want {
    let just_started = before.is_empty();
    if now == "ChampSelect" {
        Want::Open
    } else if in_match(now) {
        if stay_in_game && (just_started || before == "ChampSelect") {
            Want::Open
        } else if stay_in_game {
            Want::Keep
        } else {
            Want::Close
        }
    } else if in_match(before) {
        Want::Close
    } else {
        Want::Keep
    }
}

fn top_of(s: &Screen) -> Placement {
    let scale = if s.scale.is_finite() { s.scale.max(0.5) } else { 1.0 };
    let gap = (TOP_GAP * scale).round() as i32;
    let w = ((SIZE.0 * scale).round() as i32).min(s.w - gap * 2).max(1);
    let h = ((SIZE.1 * scale).round() as i32).min(s.h - gap * 2).max(1);
    Placement { x: s.x + (s.w - w) / 2, y: s.y + gap, w: w as u32, h: h as u32 }
}

pub fn spot(saved: Option<Geometry>, screens: &[Screen], league: Option<usize>) -> Option<Placement> {
    if let Some(g) = saved.filter(|g| screens.iter().any(|s| window::overlap((g.x, g.y, (g.w * s.scale) as i32, (g.h * s.scale) as i32), s) > 0)) {
        return window::place(Some(g), screens, 0);
    }
    let busy = league.unwrap_or(0);
    screens.iter().enumerate().find(|(i, _)| *i != busy).map(|(_, s)| s).or_else(|| screens.first()).map(top_of)
}

fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(LABEL)
}

fn build(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let mut cfg = app.config().app.windows.iter().find(|w| w.label == LABEL).cloned().ok_or(tauri::Error::WindowNotFound)?;
    cfg.create = true;
    let w = WebviewWindowBuilder::from_config(app, &cfg)?.build()?;
    capture_privacy::apply(app);
    let handle = app.clone();
    w.on_window_event(move |e| match e {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            hide(&handle);
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => remember(&handle),
        _ => {}
    });
    Ok(w)
}

fn remember(app: &AppHandle) {
    let turn = MOVES.fetch_add(1, Ordering::Relaxed) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(600)).await;
        if MOVES.load(Ordering::Relaxed) != turn {
            return;
        }
        let Some(w) = window(&app).filter(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(true)) else { return };
        let (Some(p), Ok(scale)) = (window::current(&w), w.scale_factor()) else { return };
        if PLACED.lock().is_ok_and(|placed| *placed == Some(p)) || p.x <= -30_000 || p.w == 0 || p.h == 0 {
            return;
        }
        if let Ok(v) = serde_json::to_value(Geometry { x: p.x, y: p.y, w: p.w as f64 / scale, h: p.h as f64 / scale }) {
            let _ = store::write_json(&app, FILE, &v);
        }
    });
}

fn put(w: &WebviewWindow, p: Placement) {
    if let Ok(mut placed) = PLACED.lock() {
        *placed = Some(p);
    }
    let _ = w.set_position(PhysicalPosition::new(p.x, p.y));
    let _ = w.set_size(PhysicalSize::new(p.w, p.h));
    let _ = w.set_position(PhysicalPosition::new(p.x, p.y));
}

async fn show(app: &AppHandle, by_itself: bool) -> tauri::Result<()> {
    let Some(main) = app.get_webview_window("main") else { return Ok(()) };
    let screens = window::screens(&main);
    if by_itself && screens.len() < 2 {
        return Ok(());
    }
    let w = match window(app) {
        Some(w) => w,
        None => build(app)?,
    };
    if visible(app) {
        return Ok(());
    }
    if w.is_minimized().unwrap_or(false) {
        if !by_itself {
            let _ = w.unminimize();
        }
        return Ok(());
    }
    let saved = store::read_json(app, FILE).and_then(|v| serde_json::from_value(v).ok());
    if let Some(p) = spot(saved, &screens, window::league_screen(&screens)) {
        put(&w, p);
    }
    let _ = w.set_focusable(false);
    crate::resume_webview(&w);
    hud::show_passive(&w);
    let _ = w.set_always_on_top(true);
    let _ = w.set_always_on_top(false);
    diag::info("app", if by_itself { "match window opened by itself" } else { "match window opened" });
    if let Some(page) = board_page() {
        let _ = app.emit_to(LABEL, PAGE_EVENT, json!({ "page": page }));
    }
    tokio::time::sleep(Duration::from_millis(400)).await;
    let _ = w.set_focusable(true);
    let _ = w.set_skip_taskbar(false);
    Ok(())
}

pub fn open(app: &AppHandle, by_itself: bool) {
    want_page(None);
    open_window(app, by_itself);
}

fn want_page(page: Option<&'static str>) {
    if let Ok(mut wanted) = WANTED_PAGE.lock() {
        *wanted = page;
    }
}

#[tauri::command]
pub fn board_page() -> Option<&'static str> {
    WANTED_PAGE.lock().ok().and_then(|p| *p)
}

fn open_window(app: &AppHandle, by_itself: bool) {
    if OPENING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(e) = show(&app, by_itself).await {
            diag::warn("app", format!("match window: {e}"));
        }
        OPENING.store(false, Ordering::SeqCst);
    });
}

pub fn hide(app: &AppHandle) {
    if let Some(w) = window(app) {
        let _ = w.hide();
        crate::suspend_webview(&w);
    }
}

fn visible(app: &AppHandle) -> bool {
    window(app).is_some_and(|w| w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false))
}

pub fn has_focus(app: &AppHandle) -> bool {
    window(app).is_some_and(|w| w.is_focused().unwrap_or(false))
}

pub fn press(app: &AppHandle, page: &'static str) {
    if visible(app) {
        let _ = app.emit_to(LABEL, PAGE_EVENT, json!({ "page": page, "pressed": true }));
    } else {
        want_page(Some(page));
        open_window(app, false);
    }
}

pub fn toggle(app: &AppHandle) {
    if visible(app) {
        hide(app);
    } else {
        open(app, false);
    }
}

pub fn on_phase(app: &AppHandle, now: &str) {
    let before = match PHASE.lock() {
        Ok(mut p) => std::mem::replace(&mut *p, now.to_string()),
        Err(_) => return,
    };
    let state = app.state::<AppState>();
    match wanted(&before, now, state.flag("matchWindowInGame", true)) {
        Want::Open if state.flag("matchWindow", true) => open(app, true),
        Want::Close => hide(app),
        _ => {}
    }
}

pub fn opens_by_itself(app: &AppHandle) -> bool {
    app.state::<AppState>().flag("matchWindow", true) && second_screen(app.clone())
}

#[tauri::command]
pub fn second_screen(app: AppHandle) -> bool {
    app.get_webview_window("main").is_some_and(|main| window::screens(&main).len() > 1)
}

#[tauri::command]
pub fn set_match_window(app: AppHandle, on: bool) {
    if on {
        open(&app, false);
    } else {
        hide(&app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAIN: Screen = Screen { x: 0, y: 0, w: 2560, h: 1392, scale: 1.0 };
    const SECOND: Screen = Screen { x: -1920, y: 216, w: 1920, h: 1032, scale: 1.0 };

    #[test]
    fn opens_at_the_top_of_the_monitor_league_is_not_on() {
        let p = spot(None, &[MAIN, SECOND], Some(0)).unwrap();
        assert_eq!(p, Placement { x: -1580, y: 232, w: 1240, h: 970 });
        let other = spot(None, &[MAIN, SECOND], Some(1)).unwrap();
        assert!(other.x >= 0 && other.y == 16);
        assert_eq!(spot(None, &[MAIN, SECOND], None), Some(p));
    }

    #[test]
    fn stays_inside_small_and_scaled_monitors() {
        let small = Screen { x: 2560, y: 0, w: 1920, h: 1032, scale: 1.5 };
        let p = spot(None, &[MAIN, small], Some(0)).unwrap();
        assert!(p.x >= small.x && p.x + p.w as i32 <= small.x + small.w);
        assert!(p.y >= small.y && p.y + p.h as i32 <= small.y + small.h);
        assert!(spot(None, &[MAIN], Some(0)).is_some());
        assert_eq!(spot(None, &[], None), None);
    }

    #[test]
    fn goes_back_where_it_was_left_unless_that_monitor_is_gone() {
        let g = Geometry { x: -1800, y: 300, w: 1000.0, h: 700.0 };
        assert_eq!(spot(Some(g), &[MAIN, SECOND], Some(0)), Some(Placement { x: -1800, y: 300, w: 1000, h: 700 }));
        assert_eq!(spot(Some(g), &[MAIN], Some(0)), spot(None, &[MAIN], Some(0)));
    }

    #[test]
    fn opens_for_champ_select_and_closes_after_the_match() {
        assert_eq!(wanted("Lobby", "ChampSelect", true), Want::Open);
        assert_eq!(wanted("ChampSelect", "GameStart", true), Want::Open);
        assert_eq!(wanted("GameStart", "InProgress", true), Want::Keep);
        assert_eq!(wanted("ChampSelect", "GameStart", false), Want::Close);
        assert_eq!(wanted("InProgress", "WaitingForStats", true), Want::Close);
        assert_eq!(wanted("ChampSelect", "Lobby", true), Want::Close);
        assert_eq!(wanted("Lobby", "Matchmaking", true), Want::Keep);
    }

    #[test]
    fn opens_when_the_app_starts_during_a_match() {
        assert_eq!(wanted("", "InProgress", true), Want::Open);
        assert_eq!(wanted("", "InProgress", false), Want::Close);
        assert_eq!(wanted("", "Lobby", true), Want::Keep);
    }
}
