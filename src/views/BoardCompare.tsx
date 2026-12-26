import type { CompareKey, CompareRow, Comparison } from "../engine/compare";
import { t, tf } from "../i18n";
import { gold } from "../ui/format";
import { Tip } from "../ui/Tip";
import { Face, signed } from "./boardParts";
import type { BoardChampion } from "./boardView";
import "./board-compare.css";

interface Stat {
  label: string;
  text: (n: number) => string;
  even: number;
}

const whole = (n: number) => String(Math.round(n));
const one = (n: number) => n.toFixed(1);
const percent = (n: number) => `${Math.round(n * 100)}%`;

const STATS: Record<CompareKey, Stat> = {
  gold: { label: "Item gold", text: gold, even: 100 },
  csm: { label: "CS a minute", text: one, even: 0.3 },
  kp: { label: "Kill participation", text: percent, even: 0.05 },
  kda: { label: "KDA", text: one, even: 0.2 },
  vis: { label: "Vision a minute", text: one, even: 0.1 },
  level: { label: "Level", text: whole, even: 0.5 },
};

function Cell({ row, other }: { row: CompareRow; other?: number }) {
  if (other === undefined) return <td className="bd-dim">–</td>;
  const { text, even } = STATS[row.key];
  const lead = row.you - other;
  return (
    <td>
      <span>{text(other)}</span>
      <b className={Math.abs(lead) < even ? "bv-even" : lead > 0 ? "is-good" : "is-bad"}>{signed(lead, text(Math.abs(lead)))}</b>
    </td>
  );
}

export function BoardCompare({ data: { rows, rankGames }, laner }: { data: Comparison; laner?: BoardChampion }) {
  const lead = rows.find((r) => r.key === "gold");
  const ahead = lead?.laner === undefined ? undefined : lead.you - lead.laner;
  return (
    <section className="bv-card" aria-label={t("How you're doing")}>
      <header className="bd-head">
        <h2>{t("How you're doing")}</h2>
        {ahead !== undefined && laner && (
          <span className={`bv-lead tnum ${ahead >= 0 ? "is-good" : "is-bad"}`}>
            {ahead >= 0 ? tf("{gold} gold ahead of {name}", { gold: gold(ahead), name: laner.name }) : tf("{gold} gold behind {name}", { gold: gold(-ahead), name: laner.name })}
          </span>
        )}
      </header>
      <table className="tnum">
        <thead>
          <tr>
            <th />
            <th>{t("You")}</th>
            {laner && (
              <th>
                <span className="bv-foe">
                  <Face c={laner} size={22} />
                  {laner.name}
                </span>
              </th>
            )}
            <th>
              <Tip content={t("The average of the other nine players in this match")}>
                <span tabIndex={0}>{t("This match")}</span>
              </Tip>
            </th>
            {rankGames > 0 && (
              <th>
                <Tip content={tf("The average of {n} recent games by the other players here. League matched them to your rank.", { n: rankGames })}>
                  <span tabIndex={0}>{t("Your rank")}</span>
                </Tip>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-stat={r.key}>
              <th scope="row">{t(STATS[r.key].label)}</th>
              <td className="bv-you">{STATS[r.key].text(r.you)}</td>
              {laner && <Cell row={r} other={r.laner} />}
              <Cell row={r} other={r.match} />
              {rankGames > 0 && <Cell row={r} other={r.rank} />}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
