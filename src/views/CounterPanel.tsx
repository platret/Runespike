import { useApp, useSpellBook, type Derived } from "../app/store";
import { counterCard } from "../engine/counterplay";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { ChampionSearch } from "../ui/ChampionSearch";
import { CounterCard } from "../ui/CounterCard";
import { GameIcon } from "../ui/GameIcon";
import { gamesText } from "../ui/OptionRow";
import { Section } from "../ui/controls";
import type { MatchupRow } from "./Matchups";
import { fmtPct } from "./TierList";

const HARDEST = 5;

export function CounterPanel({ d, rows, lane, picked, onPick }: { d: Derived; rows: MatchupRow[]; lane?: Champion; picked?: Champion; onPick: (c: Champion) => void }) {
  const data = useApp((s) => s.data);
  const foes = useApp((s) => s.champSelect?.foes);
  const me = d.champion ?? d.baseChampion;
  const seen: Array<{ champion?: Champion }> = foes ?? (d.mode === "explore" ? [] : (d.game?.enemies ?? []));
  const team = [...new Set(seen.flatMap((p) => p.champion ?? []))];
  const faces = team.length ? team : [...rows].sort((a, b) => a.winRate - b.winRate).slice(0, HARDEST).map((r) => r.champion);
  const enemy = picked ?? lane ?? faces[0];
  const book = useSpellBook(me && enemy ? [me.id, enemy.id] : []);
  if (!data || !me) return null;
  const card = enemy && counterCard(me, enemy, book);
  const row = rows.find((r) => r.champion.id === enemy?.id);
  return (
    <Section
      title="How to counter"
      extra={
        <div className="vs">
          {faces.map((c) => (
            <button key={c.id} type="button" className="ch-face" aria-pressed={c.id === enemy?.id} title={c.name} onClick={() => onPick(c)}>
              <GameIcon src={c.icon} name={c.name} size={32} round />
            </button>
          ))}
          <ChampionSearch className="vs-search" champions={data.champions} onPick={onPick} placeholder="Choose an enemy" label="Choose an enemy" />
        </div>
      }
    >
      <div className="panel">
        {enemy && (
          <div className="ch-foe">
            <GameIcon src={enemy.icon} name={enemy.name} size={40} round />
            <strong>{enemy.name}</strong>
            {enemy.id === lane?.id && <span className="badge">{tx("Lane opponent")}</span>}
            {row && (
              <span className="row-note tnum">
                {tf("{name}'s win rate", { name: me.name })} <b className={row.winRate >= 0.5 ? "ok" : "bad"}>{fmtPct(row.winRate)}</b> · {gamesText(row.games)} {tx("games")}
              </span>
            )}
          </div>
        )}
        {card ? (
          <CounterCard card={card} />
        ) : (
          <p className="ch-foot">{enemy ? tf("No tips for {name} yet.", { name: enemy.name }) : tx("Choose an enemy to see what to dodge and when to go in.")}</p>
        )}
      </div>
    </Section>
  );
}
