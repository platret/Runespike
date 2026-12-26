import type { MouseEvent } from "react";
import { actions, getState, useApp } from "../app/store";
import { minimizeWindow, startDrag, toggleMaximize } from "../bridge";
import { t, tf } from "../i18n";
import { openPalette } from "./CommandPalette";
import { Kbd } from "./controls";
import { Icon } from "./icons";
import { keyLabel } from "./keyLabel";
import { LogoMark, LogoWord } from "./LogoMark";
import { WindowMenu, useMaximized } from "./WindowControls";

export function dragWindow(e: MouseEvent<HTMLElement>) {
  if (e.button !== 0) return;
  if ((e.target as HTMLElement).closest("button, input, select, a, label, [role=radiogroup], [role=dialog], [role=listbox]")) return;
  if (getState().settings.windowLocked) return;
  if (e.detail === 2) return void toggleMaximize();
  void startDrag();
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <LogoWord height={24} />
    </span>
  );
}

function WindowButtons() {
  const hotkey = useApp((s) => s.settings.hotkeyToggle);
  const max = useMaximized();
  const resize = t(max ? "Restore" : "Maximize");
  return (
    <div className="strip-controls" role="group" aria-label={t("Window")}>
      <button type="button" className="icon-btn" onClick={() => void minimizeWindow()} title={t("Minimize")} aria-label={t("Minimize")}>
        <Icon name="minus" size={16} />
      </button>
      <button type="button" className="icon-btn" onClick={() => void toggleMaximize()} title={resize} aria-label={resize}>
        <Icon name={max ? "restore" : "maximize"} size={15} />
      </button>
      <button type="button" className="icon-btn strip-close" onClick={actions.hide} title={tf("Close the window ({key} brings it back). Runespike keeps running for your games.", { key: keyLabel(hotkey) })} aria-label={t("Close")}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

export function TopBar({ bare = false }: { bare?: boolean }) {
  const ready = useApp((s) => s.status === "ready") && !bare;
  return (
    <header className="strip" onMouseDown={dragWindow}>
      {ready && (
        <button type="button" className="strip-search" onClick={openPalette} aria-label={t("Search champions and pages")}>
          <Icon name="search" size={15} />
          <span>{t("Search champions and pages")}</span>
          <Kbd>Ctrl+K</Kbd>
        </button>
      )}
      <div className="strip-window" style={ready ? undefined : { marginLeft: "auto" }}>
        <WindowMenu />
      </div>
      <WindowButtons />
    </header>
  );
}
