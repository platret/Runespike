// Main-window size & placement controls: size presets, lock, edge/corner resize grips,
// Esc-to-hide and League's display mode. Placement itself is saved by the backend
// (src-tauri/src/window.rs) — nothing here touches settings.json except the lock toggle.

import { t as tx } from "../i18n";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { actions, gameHasOwnWindow, useApp } from "../app/store";
import {
  WINDOW_PRESETS,
  currentPreset,
  isMaximized,
  isTauri,
  leagueWindowMode,
  resetWindow,
  setMiniMode,
  setWindowPreset,
  startResize,
  type LeagueWindowMode,
  type ResizeDirection,
  type WindowPreset,
} from "../bridge";
import { Toggle } from "./controls";
import { Icon } from "./icons";

// ------------------------------------------------------------------ window size (live)

const subscribeResize = (cb: () => void) => {
  window.addEventListener("resize", cb);
  return () => window.removeEventListener("resize", cb);
};
const sizeKey = () => `${window.innerWidth}x${window.innerHeight}`;

/** Current preset (re-renders on window resize). */
export function useWindowPreset(): WindowPreset | null {
  const key = useSyncExternalStore(subscribeResize, sizeKey, () => "0x0");
  const [w, h] = key.split("x").map(Number);
  return currentPreset(w, h);
}

export function useMaximized(): boolean {
  const [max, setMax] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = () => void isMaximized().then((on) => alive && setMax(on));
    check();
    window.addEventListener("resize", check);
    return () => {
      alive = false;
      window.removeEventListener("resize", check);
    };
  }, []);
  return max;
}

function PresetButtons({ active }: { active: WindowPreset | null }) {
  return (
    <div className="win-presets" role="group" aria-label={tx("Window size")}>
      {WINDOW_PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`win-preset ${active === p.id ? "active" : ""}`}
          aria-pressed={active === p.id}
          onClick={() => void setWindowPreset(p.id)}
          disabled={!isTauri}
          title={isTauri ? `${p.w} × ${p.h}` : "Available in the desktop app"}
        >
          <span className={`win-preset-glyph win-glyph-${p.id}`} aria-hidden="true" />
          <span className="win-preset-label">{tx(p.label)}</span>
          <span className="win-preset-size tnum">
            {p.w}×{p.h}
          </span>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ top bar popover

export function WindowMenu() {
  const [open, setOpen] = useState(false);
  const locked = useApp((s) => s.settings.windowLocked);
  const pickBar = useApp((s) => !!s.champSelect && s.settings.autoShowChampSelect && !s.settings.champSelectFull && !gameHasOwnWindow(s));
  const active = useWindowPreset();
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault(); // handled: don't also hide the overlay
        setOpen(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <div ref={ref} onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button
        ref={trigger}
        type="button"
        className={`icon-btn ${open ? "active" : ""}`}
        onClick={() => setOpen((o) => !o)}
        title={tx("Window size and position")}
        aria-label={tx("Window size and position")}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Icon name={locked ? "lock" : "window"} size={16} />
      </button>
      {open && (
        <div className="pop win-pop" role="dialog" aria-label={tx("Window size and position")}>
          <PresetButtons active={active} />
          <Toggle checked={locked} onChange={(windowLocked) => void actions.updateSettings({ windowLocked })} label="Lock position" sub="No dragging or resizing" />
          <div className="win-pop-foot">
            <button type="button" className="btn btn-sm" disabled={!isTauri} onClick={() => void resetWindow()}>
              {tx("Center window")}
            </button>
            {pickBar && (
              <button type="button" className="btn btn-sm" onClick={() => void setMiniMode(true)}>
                {tx("Shrink to pick bar")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ resize grips

const GRIPS: Array<{ dir: ResizeDirection; cls: string }> = [
  { dir: "North", cls: "n" },
  { dir: "South", cls: "s" },
  { dir: "East", cls: "e" },
  { dir: "West", cls: "w" },
  { dir: "NorthEast", cls: "ne" },
  { dir: "NorthWest", cls: "nw" },
  { dir: "SouthEast", cls: "se" },
  { dir: "SouthWest", cls: "sw" },
];

/** Invisible edge/corner handles (the window has no native frame). */
export function ResizeGrips() {
  const locked = useApp((s) => s.settings.windowLocked);
  const max = useMaximized();
  if (!isTauri || locked || max) return null;
  return (
    <div className="resize-grips" aria-hidden="true">
      {GRIPS.map((g) => (
        <div
          key={g.dir}
          className={`grip grip-${g.cls}`}
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            void startResize(g.dir);
          }}
        />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Esc hides the overlay

/** Esc hides the overlay (focus goes back to the game) unless something else uses it. */
export function useEscToHide() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      // Typing somewhere, a dialog / picker / palette open, or a key being recorded: leave it to them.
      if (t?.closest("input, textarea, select, [contenteditable=true], [role=dialog], .kb-btn")) return;
      if (document.querySelector("[role=dialog], .modal, .cp")) return;
      actions.hide();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

// ------------------------------------------------------------------ League display mode

let modeCache: LeagueWindowMode | null = null;

/** League's display mode, read-only (refreshed each time the row mounts). */
export function useLeagueWindowMode(): LeagueWindowMode | null {
  const [mode, setMode] = useState<LeagueWindowMode | null>(modeCache);
  useEffect(() => {
    let alive = true;
    leagueWindowMode()
      .then((m) => {
        modeCache = m;
        if (alive) setMode(m);
      })
      .catch(() => alive && setMode({ mode: null }));
    return () => {
      alive = false;
    };
  }, []);
  return mode;
}
