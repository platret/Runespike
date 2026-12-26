import { useApp, type Derived } from "../app/store";
import { resolveChampionId } from "../engine/sources/tierlists";
import type { Champion, StaticData } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { GameIcon } from "../ui/GameIcon";
import { gamesText } from "../ui/OptionRow";
import { Section } from "../ui/controls";
import { pct } from "../ui/format";

export interface MatchupRow {
  champion: Champion;
  winRate: number;
  games: number;
}

export function resolveRows(counters: NonNullable<Derived["championStats"]>["counters"], data: StaticData): MatchupRow[] {
  const out: MatchupRow[] = [];
  for (const c of counters ?? []) {
    const id = resolveChampionId(c.championKey, data);
    const champion = id ? data.championsById.get(id) : undefined;
    if (champion && !out.some((r) => r.champion.id === champion.id)) out.push({ champion, winRate: c.winRate, games: c.games });
  }
  return out;
}

export function laneOpponent(d: Derived): Champion | undefined {
  const me = d.game?.me;
  if (!me?.position) return undefined;
  return d.game?.enemies.find((e) => e.position === me.position)?.champion;
}

export function MatchupsCard({ d }: { d: Derived }) {
  const data = useApp((s) => s.data);
  const me = d.baseChampion;
  if (!data || !me || d.gameMode !== "sr") return null;
  const rows = resolveRows(d.championStats?.counters, data);
  const opp = laneOpponent(d);
  if (!rows.length && !opp) return null;
  const weak = rows.filter((r) => r.winRate < 0.5).sort((a, b) => a.winRate - b.winRate).slice(0, 3);
  const strong = rows.filter((r) => r.winRate >= 0.5).sort((a, b) => b.winRate - a.winRate).slice(0, 3);
  const oppRow = opp && rows.find((r) => r.champion.id === opp.id);
  const pairs = weak.flatMap((r, i) => [r, strong[i]]).concat(strong.slice(weak.length)).filter((r) => r && r.champion.id !== opp?.id);
  const line = (c: Champion, note: string, r?: MatchupRow, lane = false) => (
    <li key={c.id} className={`row ${lane ? "sit-wide" : ""}`}>
      <GameIcon src={c.icon} name={c.name} size={32} round />
      <span className="row-main">
        <span className="row-name">{c.name}</span>
        <span className="row-note">{note}</span>
      </span>
      {lane && <span className="badge">{tx("Lane opponent")}</span>}
      {r && <b className={r.winRate >= 0.5 ? "ok" : "bad"}>{pct(r.winRate, 1)}</b>}
    </li>
  );
  const note = (r: MatchupRow) => `${tx(r.winRate >= 0.5 ? "Good for you" : "Hard for you")} · ${gamesText(r.games)} ${tx("games")}`;
  return (
    <Section title="Matchups" foldId="build.matchups" className="sit" extra={<span className="bo-note">OP.GG · {tf("{name}'s win rate", { name: me.name })}</span>}>
      <ul className="panel card-flush rows sit-list">
        {opp && line(opp, oppRow ? note(oppRow) : tx("No matchup data"), oppRow, true)}
        {pairs.map((r) => line(r.champion, note(r), r))}
      </ul>
    </Section>
  );
}
