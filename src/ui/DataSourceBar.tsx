import { actions, useApp, type Derived } from "../app/store";
import { DATA_SOURCE_LABEL, missingBuildsWarning, type DataSourceId } from "../engine/dataSource";
import { tf, t as tx } from "../i18n";
import { Dropdown, type DropdownOption } from "./Dropdown";
import { gamesText, rateWord } from "./OptionRow";
import { RoleSelect } from "./championControls";
import { pct } from "./format";
import "./build-menu.css";

const HINT: Record<DataSourceId, string> = {
  auto: "Best available: your dataset → public stats → your games → baseline",
  riot: "Your own Riot API stats dataset (Settings → Stats URL)",
  hexmayhem: "Public ARAM: Mayhem stats from hexmayhem.com",
  opgg: "Public champion stats from op.gg",
  personal: "Only your own recorded games on this champion",
  baseline: "The build that ships with Runespike, no stats",
};

const ACTIVE_LABEL: Record<string, string> = { riot: "My dataset", hexmayhem: "HexMayhem", opgg: "OP.GG", personal: "My games", none: "Baseline" };

export function sourceOptions(d: Derived): DropdownOption<DataSourceId>[] {
  return (d.source?.available ?? []).map((id) => ({ value: id, label: DATA_SOURCE_LABEL[id], hint: HINT[id] }));
}

export function SourceWarning({ d }: { d: Derived }) {
  const s = d.source;
  const missing = s && !s.notice ? missingBuildsWarning(s) : undefined;
  const text = s?.notice ?? missing;
  if (!text) return null;
  return (
    <span className="badge ds-warning" title={missing && tx("Settings → Data → Refresh stats now; if it stays, send Diagnostics")}>
      {text}
    </span>
  );
}

export function DataSourceBar({ d }: { d: Derived }) {
  const s = d.source;
  const webStats = useApp((st) => st.settings.webStats);
  if (!s) return null;
  const st = s.stats;
  return (
    <div className="data-source-bar">
      <RoleSelect d={d} align="left" />
      <Dropdown<DataSourceId> label="Data source" value={s.selected} options={sourceOptions(d)} onChange={(id) => void actions.setDataSource(d.gameMode, id)} trigger={`${tx("Data source")}: ${tx(DATA_SOURCE_LABEL[s.selected])}`} />
      <span className="dim">
        {tf("Using {source}", { source: tx(ACTIVE_LABEL[s.active]) })}
        {!!st?.games && ` · ${gamesText(st.games)} ${tx("games")} · ${pct(st.wins / st.games, 1)} ${rateWord(d.gameMode === "arena")}`}
        {!webStats && ` · ${tx("Live stats are off")}`}
      </span>
      <SourceWarning d={d} />
    </div>
  );
}
