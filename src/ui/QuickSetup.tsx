import { actions, useApp } from "../app/store";
import { t, tf } from "../i18n";
import { Toggle } from "./controls";
import { Icon, type IconName } from "./icons";
import { keyLabel } from "./keyLabel";
import { useLeagueWindowMode } from "./WindowControls";

export function QuickToggles() {
  const s = useApp((st) => st.settings);
  const { runes, itemSets, auto } = s.leagueImport;
  return (
    <>
      <Toggle checked={s.hudEnabled} onChange={(hudEnabled) => void actions.updateSettings({ hudEnabled })} label="Overlay in game" sub={s.hotkeyHud ? tf("{key} opens and closes it", { key: keyLabel(s.hotkeyHud) }) : undefined} />
      <Toggle checked={s.matchWindow} onChange={(matchWindow) => void actions.updateSettings({ matchWindow })} label="Match window" sub="Both teams on your second monitor" />
      <Toggle
        checked={auto && (runes || itemSets)}
        onChange={(on) => void actions.updateSettings({ leagueImport: on ? { runes: true, itemSets: true, auto: true } : { runes, itemSets, auto: false } })}
        label="Set runes and items for me"
        sub="When you lock in a champion"
      />
    </>
  );
}

export type CheckState = "ok" | "todo" | "wait";
export interface Check {
  id: string;
  state: CheckState;
  title: string;
  short?: string;
  note?: string;
  action?: { label: string; run: () => void };
}

const CHECK_ICON: Record<CheckState, IconName> = { ok: "check", todo: "warning", wait: "info" };

export function CheckRow({ check: c }: { check: Check }) {
  return (
    <li className="row" data-check={c.id} data-state={c.state}>
      <Icon name={CHECK_ICON[c.state]} size={18} className="play-check" />
      <span className="row-main">
        <span className="row-name">{t(c.title)}</span>
        {c.note && <span className="row-note">{t(c.note)}</span>}
      </span>
      {c.action && (
        <button type="button" className="btn btn-sm" onClick={c.action.run}>
          {t(c.action.label)}
        </button>
      )}
    </li>
  );
}

export function useWindowCheck(): Check {
  const mode = useLeagueWindowMode()?.mode;
  if (mode === "borderless" || mode === "windowed") return { id: "window", state: "ok", title: mode === "borderless" ? "League runs in Borderless" : "League runs in a window", note: "The overlay can show over the game." };
  if (mode === "fullscreen") return { id: "window", state: "todo", title: "League is set to Fullscreen", note: "The overlay can't show over it. In League, press Esc and set Video > Window Mode to Borderless." };
  return { id: "window", state: "wait", title: "Set League to Borderless", note: "In League, press Esc and set Video > Window Mode to Borderless." };
}
