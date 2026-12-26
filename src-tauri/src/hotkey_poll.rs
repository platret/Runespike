//! Hotkeys that keep working while League has focus.
//!
//! League registers its keyboard as a Raw Input device with `RIDEV_NOHOTKEYS`, which makes
//! Windows drop application hotkeys (`RegisterHotKey`) while the game window is focused.
//! So, in addition to normal global shortcuts, we poll the physical key state with
//! `GetAsyncKeyState` every 16 ms while League (game or client) or Nexis is in front (lib.rs
//! `spawn_hotkey_poller`; nothing is polled otherwise). This reads nothing from the game, installs
//! no hooks and sends no input — it only asks Windows whether the configured keys are currently held.

#[allow(unused_imports)] // Modifiers is only used by the Windows key check and tests.
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

/// Windows virtual-key code for a key in a shortcut (None = unsupported key).
pub fn vk_for(code: &Code) -> Option<i32> {
    let name = format!("{code:?}");
    if let Some(c) = name.strip_prefix("Key") {
        let ch = c.chars().next()?;
        if c.len() == 1 && ch.is_ascii_uppercase() {
            return Some(ch as i32);
        }
    }
    if let Some(d) = name.strip_prefix("Digit") {
        return d.parse::<i32>().ok().filter(|n| (0..=9).contains(n)).map(|n| 0x30 + n);
    }
    if let Some(d) = name.strip_prefix("Numpad") {
        if let Ok(n) = d.parse::<i32>() {
            return (0..=9).contains(&n).then_some(0x60 + n);
        }
    }
    if let Some(f) = name.strip_prefix('F') {
        if let Ok(n) = f.parse::<i32>() {
            return (1..=24).contains(&n).then_some(0x6F + n);
        }
    }
    Some(match name.as_str() {
        "Space" => 0x20,
        "Tab" => 0x09,
        "Enter" => 0x0D,
        "Escape" => 0x1B,
        "Backspace" => 0x08,
        "Backquote" => 0xC0,
        "Minus" => 0xBD,
        "Equal" => 0xBB,
        "BracketLeft" => 0xDB,
        "BracketRight" => 0xDD,
        "Backslash" => 0xDC,
        "Semicolon" => 0xBA,
        "Quote" => 0xDE,
        "Comma" => 0xBC,
        "Period" => 0xBE,
        "Slash" => 0xBF,
        "ArrowLeft" => 0x25,
        "ArrowUp" => 0x26,
        "ArrowRight" => 0x27,
        "ArrowDown" => 0x28,
        "Home" => 0x24,
        "End" => 0x23,
        "PageUp" => 0x21,
        "PageDown" => 0x22,
        "Insert" => 0x2D,
        "Delete" => 0x2E,
        "Pause" => 0x13,
        "ScrollLock" => 0x91,
        _ => return None,
    })
}

#[cfg(windows)]
fn down(vk: i32) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    unsafe { (GetAsyncKeyState(vk) as u16 & 0x8000) != 0 }
}

/// Is exactly this combination held right now (required modifiers down, others up)?
#[cfg(windows)]
pub fn is_held(sc: &Shortcut) -> bool {
    let Some(vk) = vk_for(&sc.key) else { return false };
    if !down(vk) {
        return false;
    }
    let want = |m: Modifiers| sc.mods.contains(m);
    let ctrl = down(0x11);
    let shift = down(0x10);
    let alt = down(0x12);
    let win = down(0x5B) || down(0x5C);
    ctrl == want(Modifiers::CONTROL) && shift == want(Modifiers::SHIFT) && alt == want(Modifiers::ALT) && win == (want(Modifiers::SUPER) || want(Modifiers::META))
}

#[cfg(not(windows))]
pub fn is_held(_sc: &Shortcut) -> bool {
    false
}

#[cfg(windows)]
pub fn hold_state(sc: &Shortcut) -> (bool, bool) {
    let alt = down(0x12);
    let modifier_down = |m: Modifiers, is_down: bool| !sc.mods.contains(m) || is_down;
    let held = vk_for(&sc.key).is_some_and(down)
        && modifier_down(Modifiers::CONTROL, down(0x11))
        && modifier_down(Modifiers::SHIFT, down(0x10))
        && modifier_down(Modifiers::ALT, alt)
        && modifier_down(Modifiers::SUPER, down(0x5B) || down(0x5C));
    (held, alt && !sc.mods.contains(Modifiers::ALT))
}

#[cfg(not(windows))]
pub fn hold_state(_sc: &Shortcut) -> (bool, bool) {
    (false, false)
}

pub fn big_view_open(held: bool, alt: bool, foreground: bool, enabled: bool) -> bool {
    enabled && foreground && held && !alt
}

pub fn parse_hold_key(raw: &str) -> Result<Option<Shortcut>, String> {
    let raw = raw.trim();
    if raw.is_empty() {
        return Ok(None);
    }
    match raw.parse::<Shortcut>() {
        Ok(sc) if vk_for(&sc.key).is_some() => Ok(Some(sc)),
        Ok(_) => Err(format!("{raw}: this key can't be held to open the big view")),
        Err(e) => Err(format!("{raw}: {e}")),
    }
}

/// Is this virtual key held right now (used for Esc while the HUD layout editor is open)?
#[cfg(windows)]
pub fn vk_down(vk: i32) -> bool {
    down(vk)
}
#[cfg(not(windows))]
pub fn vk_down(_vk: i32) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn maps_common_keys() {
        assert_eq!(vk_for(&Code::KeyX), Some(0x58));
        assert_eq!(vk_for(&Code::Space), Some(0x20));
        assert_eq!(vk_for(&Code::Digit7), Some(0x37));
        assert_eq!(vk_for(&Code::F9), Some(0x78));
        assert_eq!(vk_for(&Code::Numpad3), Some(0x63));
        assert_eq!(vk_for(&Code::Backquote), Some(0xC0));
        let sc: Shortcut = "Ctrl+Shift+Space".parse().unwrap();
        assert!(sc.mods.contains(Modifiers::CONTROL) && sc.mods.contains(Modifiers::SHIFT));
        assert_eq!(vk_for(&sc.key), Some(0x20));
    }

    #[test]
    fn big_view_opens_only_while_the_key_is_held_in_the_game() {
        assert!(big_view_open(true, false, true, true));
        assert!(!big_view_open(false, false, true, true));
        assert!(!big_view_open(true, true, true, true));
        assert!(!big_view_open(true, false, false, true));
        assert!(!big_view_open(true, false, true, false));
    }

    #[test]
    fn hold_key_setting_is_parsed() {
        let tab = parse_hold_key("Tab").unwrap().unwrap();
        assert_eq!(vk_for(&tab.key), Some(0x09));
        assert!(tab.mods.is_empty());
        assert_eq!(parse_hold_key("  ").unwrap(), None);
        assert!(parse_hold_key("Nonsense").is_err());
        assert!(parse_hold_key("CapsLock").is_err());
    }
}
