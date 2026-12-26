import { DEMO_STAGES, actions, useApp, type DemoStage } from "../app/store";
import { Dropdown, type DropdownOption } from "./Dropdown";

const DEMO_STAGE_LABELS: Record<DemoStage, string> = {
  champselect: "Champ select",
  loading: "Loading screen",
  game: "In game",
  augments: "Augment offer",
  stats: "Stat Anvil offer",
  dead: "Dead / shopping",
  postgame: "Post-game",
};

const OPTIONS: DropdownOption<DemoStage | "off">[] = [{ value: "off", label: "Off" }, ...DEMO_STAGES.map((s) => ({ value: s, label: DEMO_STAGE_LABELS[s] }))];

export function DemoStages() {
  const stage = useApp((s) => s.demoStage);
  const busy = useApp((s) => !!s.live || (!!s.champSelect && !s.demoStage));
  if (busy) return null;
  return <Dropdown<DemoStage | "off"> label="Stage" value={stage ?? "off"} align="right" options={OPTIONS} onChange={(v) => actions.setDemoStage(v === "off" ? null : v)} />;
}
