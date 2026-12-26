import { MODE_LABEL, actions, useApp, type Derived, type GameModeKind } from "../app/store";
import { t } from "../i18n";
import { Dropdown, type DropdownOption } from "./Dropdown";

const OPTIONS: DropdownOption<"auto" | GameModeKind>[] = [
  { value: "auto", label: "Automatic", hint: "Follows the queue you're in" },
  { value: "sr", label: MODE_LABEL.sr },
  { value: "aram", label: MODE_LABEL.aram },
  { value: "mayhem", label: MODE_LABEL.mayhem },
  { value: "arena", label: MODE_LABEL.arena },
];

export function ModeSelect({ mode, align = "right" }: { mode: Derived["gameMode"]; align?: "left" | "right" }) {
  const pref = useApp((s) => s.settings.mode);
  return <Dropdown label="Game mode" value={pref} align={align} options={OPTIONS} onChange={(v) => void actions.setMode(v)} trigger={t(MODE_LABEL[mode])} />;
}
