//! The "hud" window: a transparent, click-through, always-on-top layer that draws the mini HUD and
//! the augment tier badges. It covers the League game window's client area (on whatever monitor,
//! fullscreen or windowed; see gamewin.rs), else the primary monitor. It must never take focus
//! from the game:
//!   * it is created non-focusable (`focusable: false` => WS_EX_NOACTIVATE on Windows, kept by tao
//!     across every later style change), and
//!   * it is only `show()`n when hidden, and if Windows still hands it the foreground, the previous
//!     foreground window (the game) gets it straight back.
//!
//! Layout editor ("edit HUD layout"): while on, the window takes mouse input so every overlay
//! piece (HUD panel, tier badges, level-up arrow, notices) can be dragged / resized, and the
//! arrow keys / Alt are reported to it (`EditKeys`). Click-through is always restored when it ends — via the Done button, the
//! hotkey, Esc (polled, works without focus), a 3-minute timeout, or the foreground window changing
//! (Alt+Tab, opening the overlay…).

use crate::gamewin::GameWindow;
use crate::AppState;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

/// Safety net: edit mode never outlives this, whatever happens to the UI.
pub const EDIT_TIMEOUT: Duration = Duration::from_secs(180);

pub fn window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("hud")
}

/// Make the layer non-activating (also set in tauri.conf.json; repeated in case of an old config).
pub fn init_window(app: &AppHandle) {
    if let Some(w) = window(app) {
        let _ = w.set_focusable(false);
        let _ = w.set_ignore_cursor_events(true);
    }
}

pub fn layer_visible(editing: bool, preview: bool, wanted_in_game: bool, game: Option<GameWindow>, layer_focused: bool) -> bool {
    let game_in_front = game.is_some_and(|g| !g.minimized && (g.foreground || layer_focused));
    editing || preview || (wanted_in_game && game_in_front)
}

pub fn has_focus(hud: &WebviewWindow) -> bool {
    foreground().is_some_and(|fg| hwnd_of(hud) == Some(fg))
}

/// Show without activating; no-op when already visible (every `show()` is a chance to steal focus).
pub fn show_passive(hud: &WebviewWindow) {
    if hud.is_visible().unwrap_or(false) {
        return;
    }
    let before = foreground();
    let _ = hud.show();
    if let (Some(prev), Some(h)) = (before, hwnd_of(hud)) {
        if foreground() == Some(h) && prev != h {
            restore_foreground(prev);
        }
    }
}

/// Click-through unless the layout editor is open.
/// Re-checks after applying: two concurrent syncs (edit toggled from the poller thread while a
/// command or the live loop also syncs) could otherwise apply a stale "take the mouse" last and
/// leave the layer capturing clicks with edit mode already off.
pub fn apply_cursor_mode(app: &AppHandle, hud: &WebviewWindow) {
    let state = app.state::<AppState>();
    for _ in 0..4 {
        let editing = state.hud_edit.load(Ordering::SeqCst);
        let _ = hud.set_ignore_cursor_events(!editing);
        if state.hud_edit.load(Ordering::SeqCst) == editing {
            return;
        }
    }
    // Still flapping: apply the latest state.
    let _ = hud.set_ignore_cursor_events(!state.hud_edit.load(Ordering::SeqCst));
}

/// Enter / leave the layout editor. Idempotent.
pub fn set_edit(app: &AppHandle, on: bool, from_settings: bool) {
    let state = app.state::<AppState>();
    let was = state.hud_edit.swap(on, Ordering::SeqCst);
    let gen = state.hud_edit_gen.fetch_add(1, Ordering::SeqCst) + 1;
    *state.hud_edit_fg.lock().unwrap() = None;
    if on && from_settings {
        state.hud_edit_reopen_main.store(true, Ordering::Relaxed);
        crate::hide_main(app);
    }
    crate::sync_hud_visibility(app);
    let _ = app.emit("hud-edit", on);
    if on {
        // Timeout safety net. (Re)armed on every "on" call: the generation bump above cancels the
        // previous timer, so a repeated "on" (Settings button while already editing) must re-arm.
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(EDIT_TIMEOUT).await;
            let state = app.state::<AppState>();
            if state.hud_edit.load(Ordering::SeqCst) && state.hud_edit_gen.load(Ordering::SeqCst) == gen {
                set_edit(&app, false, false);
            }
        });
    }
    if !on && was && state.hud_edit_reopen_main.swap(false, Ordering::Relaxed) {
        crate::show_main(app);
    }
}

pub fn toggle_edit(app: &AppHandle) {
    let on = !app.state::<AppState>().hud_edit.load(Ordering::SeqCst);
    set_edit(app, on, false);
}

/// Called by the hotkey poller (~every 30 ms) while editing: Esc or a foreground change ends it.
/// `esc_now` is whether Esc is held this tick; `esc_was` the previous tick.
pub fn poll_edit(app: &AppHandle, esc_now: bool, esc_was: bool, since: std::time::Instant) {
    if esc_now && !esc_was {
        set_edit(app, false, false);
        return;
    }
    // Grace period: the foreground may still be settling (main window hiding, etc.).
    if since.elapsed() < Duration::from_millis(600) {
        return;
    }
    let Some(fg) = foreground() else { return };
    let ours: Vec<isize> = ["hud", "main"]
        .iter()
        .filter_map(|l| app.get_webview_window(l))
        .filter_map(|w| hwnd_of(&w))
        .collect();
    let state = app.state::<AppState>();
    let mut rec = state.hud_edit_fg.lock().unwrap();
    match *rec {
        None => *rec = Some(fg),
        Some(first) if first != fg && !ours.contains(&fg) => {
            drop(rec);
            set_edit(app, false, false);
        }
        _ => {}
    }
}

/// Arrow keys (nudge the selected piece) and Alt (move without snapping) for the layout editor.
/// The layer never takes keyboard focus, so while editing the hotkey poller reads these keys'
/// state (GetAsyncKeyState, read-only, like Esc above) and reports them to the layer as events.
/// Nothing is sent to the game or any other window.
#[derive(Default)]
pub struct EditKeys {
    /// Per arrow (Left, Up, Right, Down): when it went down and when it last fired.
    held: [Option<(std::time::Instant, std::time::Instant)>; 4],
    alt: bool,
}

const ARROWS: [(i32, &str); 4] = [(0x25, "ArrowLeft"), (0x26, "ArrowUp"), (0x27, "ArrowRight"), (0x28, "ArrowDown")];
/// Key repeat while an arrow is held: first repeat after this, then every `REPEAT_EVERY`.
const REPEAT_AFTER: Duration = Duration::from_millis(350);
const REPEAT_EVERY: Duration = Duration::from_millis(45);

impl EditKeys {
    /// One poller tick while editing. `down` reads a virtual key's state.
    pub fn poll(&mut self, app: &AppHandle, down: impl Fn(i32) -> bool) {
        let now = std::time::Instant::now();
        let shift = down(0x10);
        for (i, (vk, name)) in ARROWS.iter().enumerate() {
            if !down(*vk) {
                self.held[i] = None;
                continue;
            }
            let fire = match self.held[i] {
                None => {
                    self.held[i] = Some((now, now));
                    true
                }
                Some((since, last)) if now.duration_since(since) >= REPEAT_AFTER && now.duration_since(last) >= REPEAT_EVERY => {
                    self.held[i] = Some((since, now));
                    true
                }
                _ => false,
            };
            if fire {
                let _ = app.emit("hud-edit-key", serde_json::json!({ "key": name, "shift": shift }));
            }
        }
        let alt = down(0x12);
        if alt != self.alt {
            self.alt = alt;
            let _ = app.emit("hud-edit-alt", alt);
        }
    }
}

/// Put the layer back on top of the topmost band (the game, when it comes back to the front, can
/// end up above it). No activation, no move / resize; no-op while hidden.
pub fn reassert_topmost(hud: &WebviewWindow) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOOWNERZORDER, SWP_NOSIZE};
        if !hud.is_visible().unwrap_or(false) {
            return;
        }
        if let Some(h) = hwnd_of(hud) {
            unsafe {
                let _ = SetWindowPos(HWND(h as _), Some(HWND_TOPMOST), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
            }
        }
    }
    #[cfg(not(windows))]
    let _ = hud;
}

pub fn keep_tool_window(app: &AppHandle) {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::UI::WindowsAndMessaging::{SetWindowLongPtrW, GWL_EXSTYLE};
        let Some(hud) = window(app) else { return };
        let (Some(h), Some(ex)) = (hwnd_of(&hud), ex_style(&hud)) else { return };
        let wanted = repaired_ex_style(ex, app.state::<AppState>().hud_edit.load(Ordering::SeqCst));
        if wanted != ex {
            unsafe {
                SetWindowLongPtrW(HWND(h as _), GWL_EXSTYLE, wanted as isize);
            }
        }
    }
    #[cfg(not(windows))]
    let _ = app;
}

const EX_TRANSPARENT: u32 = 0x0000_0020;
const EX_TOOLWINDOW: u32 = 0x0000_0080;
const EX_LAYERED: u32 = 0x0008_0000;
const EX_NOACTIVATE: u32 = 0x0800_0000;

#[cfg_attr(not(windows), allow(dead_code))]
fn repaired_ex_style(current: u32, editing: bool) -> u32 {
    let passive = if editing { 0 } else { EX_TRANSPARENT | EX_LAYERED | EX_NOACTIVATE };
    current | EX_TOOLWINDOW | passive
}

pub fn clicks_pass_through(ex_style: u32) -> bool {
    let both = EX_TRANSPARENT | EX_LAYERED;
    ex_style & both == both
}

#[cfg(windows)]
pub fn ex_style(hud: &WebviewWindow) -> Option<u32> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{GetWindowLongPtrW, GWL_EXSTYLE};
    let ex = unsafe { GetWindowLongPtrW(HWND(hwnd_of(hud)? as _), GWL_EXSTYLE) };
    (ex != 0).then_some(ex as u32)
}
#[cfg(not(windows))]
pub fn ex_style(_hud: &WebviewWindow) -> Option<u32> {
    None
}

#[cfg(windows)]
fn hwnd_of(w: &WebviewWindow) -> Option<isize> {
    w.hwnd().ok().map(|h| h.0 as isize)
}
#[cfg(not(windows))]
fn hwnd_of(_w: &WebviewWindow) -> Option<isize> {
    None
}

#[cfg(windows)]
pub fn foreground() -> Option<isize> {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let h = unsafe { GetForegroundWindow() };
    (!h.0.is_null()).then_some(h.0 as isize)
}
#[cfg(not(windows))]
pub fn foreground() -> Option<isize> {
    None
}

#[cfg(windows)]
fn restore_foreground(prev: isize) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow;
    unsafe {
        let _ = SetForegroundWindow(HWND(prev as _));
    }
}
#[cfg(not(windows))]
fn restore_foreground(_prev: isize) {}

/// Mouse position relative to the HUD window in CSS pixels, so the click-through HUD can fade
/// or hide its panel while the cursor is over it. Read-only (GetCursorPos); None off Windows.
#[tauri::command]
pub fn hud_cursor(app: AppHandle) -> Option<(f64, f64)> {
    #[cfg(windows)]
    {
        use tauri::Manager;
        use windows::Win32::Foundation::POINT;
        use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;
        let w = app.get_webview_window("hud")?;
        let mut p = POINT::default();
        unsafe { GetCursorPos(&mut p) }.ok()?;
        let pos = w.outer_position().ok()?;
        let sf = w.scale_factor().ok()?.max(0.1);
        Some(((p.x - pos.x) as f64 / sf, (p.y - pos.y) as f64 / sf))
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const IN_FRONT: GameWindow = GameWindow {
        hwnd: 1,
        pid: 1,
        client: crate::geom::PxRect::new(0, 0, 1920, 1080),
        monitor: crate::geom::PxRect::new(0, 0, 1920, 1080),
        dpi: 96,
        minimized: false,
        foreground: true,
    };

    #[test]
    fn layer_shows_only_over_a_game_in_front() {
        assert!(layer_visible(false, false, true, Some(IN_FRONT), false));
        assert!(!layer_visible(false, false, false, Some(IN_FRONT), false));
        assert!(!layer_visible(false, false, true, None, false));
        assert!(!layer_visible(false, false, true, Some(GameWindow { foreground: false, ..IN_FRONT }), false));
        assert!(!layer_visible(false, false, true, Some(GameWindow { minimized: true, ..IN_FRONT }), false));
        assert!(!layer_visible(false, false, true, Some(GameWindow { minimized: true, foreground: false, ..IN_FRONT }), false));
    }

    #[test]
    fn editor_and_preview_show_the_layer_without_a_game() {
        assert!(layer_visible(true, false, false, None, false));
        assert!(layer_visible(false, true, false, None, false));
        assert!(layer_visible(true, false, true, Some(GameWindow { foreground: false, ..IN_FRONT }), false));
    }

    #[test]
    fn layer_holding_the_focus_counts_as_the_game_in_front() {
        let behind = GameWindow { foreground: false, ..IN_FRONT };
        assert!(layer_visible(false, false, true, Some(behind), true));
        assert!(!layer_visible(false, false, true, Some(GameWindow { minimized: true, ..behind }), true));
        assert!(!layer_visible(false, false, true, None, true));
    }

    #[test]
    fn lost_click_through_is_restored_unless_editing() {
        let topmost = 0x0000_0008;
        let repaired = repaired_ex_style(topmost, false);
        assert!(clicks_pass_through(repaired));
        assert_eq!(repaired, topmost | EX_TOOLWINDOW | EX_TRANSPARENT | EX_LAYERED | EX_NOACTIVATE);
        assert_eq!(repaired_ex_style(repaired, false), repaired);
        assert_eq!(repaired_ex_style(topmost, true), topmost | EX_TOOLWINDOW);
        assert!(!clicks_pass_through(EX_LAYERED));
        assert!(!clicks_pass_through(EX_TRANSPARENT));
    }

    #[cfg(windows)]
    #[test]
    fn style_bits_match_windows() {
        use windows::Win32::UI::WindowsAndMessaging::{WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT};
        assert_eq!([EX_TRANSPARENT, EX_TOOLWINDOW, EX_LAYERED, EX_NOACTIVATE], [WS_EX_TRANSPARENT.0, WS_EX_TOOLWINDOW.0, WS_EX_LAYERED.0, WS_EX_NOACTIVATE.0]);
    }
}
