// "?" opens a small dialog listing the app's keyboard shortcuts (in-app keys plus the global hotkeys
// set in Settings → Hotkeys). Also opened from the command palette.

import { useEffect, useRef, useState } from "react";
import { actions, useApp } from "../app/store";
import { t } from "../i18n";
import { openSettingsSection } from "../views/settingsUi";
import { Kbd } from "./controls";
import { useDialogFocus } from "./useDialogFocus";

const OPEN_EVENT = "nexis:shortcuts";

/** Show the shortcut list (e.g. from the command palette). */
export function openShortcuts() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/** A key typed into a field, or while another dialog / menu / the palette is open, isn't ours. */
function busyTarget(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (el?.closest("input, textarea, select, [contenteditable=true], .kb-btn")) return true;
  return !!document.querySelector("[role=dialog], .modal, .cp, [role=menu]");
}

const APP_KEYS: Array<{ keys: string[]; label: string }> = [
  { keys: ["Ctrl+K"], label: "Search champions, pages and settings" },
  { keys: ["/"], label: "Search champions on this page" },
  { keys: ["←", "→"], label: "Move between tabs" },
  { keys: ["Esc"], label: "Close a dialog or menu, otherwise hide this window" },
  { keys: ["?"], label: "Show this list" },
];

export function Shortcuts() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "?" || e.ctrlKey || e.metaKey || e.altKey || e.repeat || busyTarget(e)) return;
      e.preventDefault();
      setOpen(true);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);
  return open ? <ShortcutsDialog onClose={() => setOpen(false)} /> : null;
}

function ShortcutsDialog({ onClose: close }: { onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  const ok = useRef<HTMLButtonElement>(null);
  useDialogFocus(dialog, { initial: ok });
  const s = useApp((st) => st.settings);
  const global: Array<{ combo: string; label: string }> = [
    ...(s.hudBig ? [{ combo: s.hotkeyBig, label: "Hold for the full view" }] : []),
    { combo: s.hotkeyToggle, label: "Show or hide this window" },
    { combo: s.hotkeyBoard, label: "Show or hide the match window" },
    { combo: s.hotkeyPlayers, label: "Show or hide the players" },
    { combo: s.hotkeyScan, label: "Read augment cards" },
    { combo: s.hotkeyHud, label: "Close or open the overlay" },
    { combo: s.hotkeyHudEdit, label: "Move the overlay" },
    { combo: s.hotkeyBuildPrev, label: "Previous build" },
    { combo: s.hotkeyBuildNext, label: "Next build" },
  ];
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={dialog}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sk-title"
        onKeyDown={(e) => {
          if (e.key !== "Escape" && e.key !== "?") return;
          // Close just this dialog; the global Esc would hide the overlay.
          e.preventDefault();
          e.stopPropagation();
          close();
        }}
      >
        <h2 className="dialog-title" id="sk-title">
          {t("Keyboard shortcuts")}
        </h2>
        <section className="sk-group" aria-labelledby="sk-app">
          <h3 id="sk-app">{t("In this window")}</h3>
          <dl className="sk-list">
            {APP_KEYS.map((k) => (
              <div key={k.label} className="sk-row">
                <dt>
                  {k.keys.map((key) => (
                    <Kbd key={key}>{key}</Kbd>
                  ))}
                </dt>
                <dd>{t(k.label)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="sk-group" aria-labelledby="sk-global">
          <h3 id="sk-global">{t("Anywhere, even in game")}</h3>
          <dl className="sk-list">
            {global.map((g) => (
              <div key={g.label} className="sk-row">
                <dt>
                  <Kbd>{g.combo}</Kbd>
                </dt>
                <dd>{t(g.label)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="dialog-foot">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              close();
              openSettingsSection("hotkeys");
              actions.setTab("settings");
            }}
          >
            {t("Change shortcuts")}
          </button>
          <button ref={ok} type="button" className="btn btn-primary" onClick={close}>
            {t("Got it")}
          </button>
        </div>
      </div>
    </div>
  );
}
