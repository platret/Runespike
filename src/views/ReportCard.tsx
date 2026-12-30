import { useMemo, type ReactNode } from "react";
import { actions, useApp } from "../app/store";
import { adviceRecord, type AdviceSplit } from "../engine/adviceLog";
import { AREA_GOAL, foeValues, gradeForm, gradeGame, usualMarks, type Area, type Letter, type Mark } from "../engine/grades";
import { gamePhases, type GamePhase } from "../engine/phases";
import type { Role } from "../engine/pickTypes";
import type { MatchRecord, StaticData } from "../engine/types";
import { t, tf } from "../i18n";
import { Icon } from "../ui/icons";
import { gamesWord } from "./profileParts";
import "./reportCard.css";

const AREA: Record<Area, { name: string; unit: string }> = {
  farm: { name: "Farming", unit: "{n} CS a minute" },
  fights: { name: "Team fights", unit: "In {n} of your team's kills" },
  survival: { name: "Staying alive", unit: "{n} deaths per 10 minutes" },
  damage: { name: "Damage", unit: "{n} of your team's damage" },
  vision: { name: "Vision", unit: "{n} vision score a minute" },
};
const ROLE: Record<Role, string> = { top: "Top", jungle: "Jungle", mid: "Mid", bot: "ADC", support: "Support" };
export const PHASE_NAME: Record<GamePhase, string> = { lane: "Laning", mid: "Mid game", late: "Late game" };
const PHASE_WHEN: Record<GamePhase, string> = { lane: "Up to 14 min", mid: "14 to 25 min", late: "After 25 min" };

const figure = (area: Area, n: number) => (area === "fights" || area === "damage" ? `${Math.round(n * 100)}%` : n.toFixed(1));

function Grade({ letter, title, big = false }: { letter: Letter; title?: string; big?: boolean }) {
  return (
    <span className={`rc-grade ${big ? "is-big" : ""}`} data-letter={letter} title={title} role={title ? "img" : undefined} aria-label={title}>
      {letter}
    </span>
  );
}

export function GradeBadge({ record, data }: { record: MatchRecord; data: StaticData }) {
  const grade = useMemo(() => gradeGame(record, data), [record, data]);
  return <span className="rc-slot">{grade && <Grade letter={grade.letter} title={tf("Report card: {letter}", { letter: grade.letter })} />}</span>;
}

function AreaTile({ mark: { area, value, score, letter }, note, children }: { mark: Omit<Mark, "typical">; note?: string; children?: ReactNode }) {
  return (
    <li className="rc-tile" data-letter={letter}>
      <span className="rc-name">
        {t(AREA[area].name)}
        <Grade letter={letter} />
      </span>
      <b>{tf(AREA[area].unit, { n: figure(area, value) })}</b>
      <span className="rc-track" aria-hidden="true">
        <i style={{ width: `${Math.max(3, score)}%` }} />
      </span>
      {note && <span className="row-note">{note}</span>}
      {children}
    </li>
  );
}

export function ReportCard({ record, history, data }: { record: MatchRecord; history: MatchRecord[]; data: StaticData | null | undefined }) {
  const grade = useMemo(() => gradeGame(record, data), [record, data]);
  const usual = useMemo(() => usualMarks(record, history, data), [record, history, data]);
  const foe = useMemo(() => foeValues(record), [record]);
  if (!grade) return null;
  const foeName = record.foe && (data?.championsById.get(record.foe)?.name ?? record.foe);
  const noteOf = ({ area, typical }: Mark) =>
    [
      tf("Typical {n}", { n: figure(area, typical) }),
      usual[area] !== undefined && tf("your average {n}", { n: figure(area, usual[area]!) }),
      foeName && foe[area] !== undefined && `${foeName} ${figure(area, foe[area]!)}`,
    ]
      .flatMap((x) => (x ? [x.replace(/ /g, "\u00a0")] : []))
      .join(" · ");
  return (
    <section className="section rc" aria-labelledby="report-card">
      <header className="rc-head">
        <Grade letter={grade.letter} big />
        <div>
          <h2 className="section-title" id="report-card">
            {t("Report card")}
          </h2>
          <p className="row-note" title={t("The yardsticks are Runespike's own, not Riot's.")}>
            {record.peers ? tf("Graded as {role}, against players from your own games", { role: t(ROLE[grade.role]) }) : tf("Graded as {role}", { role: t(ROLE[grade.role]) })}
          </p>
        </div>
      </header>
      <ul className="rc-tiles">
        {grade.marks.map((m) => (
          <AreaTile key={m.area} mark={m} note={noteOf(m)} />
        ))}
      </ul>
    </section>
  );
}

function GoalButton({ area }: { area: Area }) {
  const choice = useApp((s) => s.settings.goal);
  const goal = AREA_GOAL[area];
  if (!goal) return null;
  const chosen = choice === goal;
  return (
    <button type="button" className={`rc-goal ${chosen ? "row-note is-chosen" : "btn btn-sm"}`} aria-disabled={chosen} onClick={() => !chosen && void actions.updateSettings({ goal })}>
      {chosen && <Icon name="check" size={16} />}
      {chosen ? t("This is your goal") : t("Make it your goal")}
    </button>
  );
}

export function Strengths({ games, data }: { games: MatchRecord[]; data: StaticData }) {
  const form = useMemo(() => gradeForm(games, data), [games, data]);
  if (!form?.areas.length) return null;
  return (
    <section className="section" aria-labelledby="strengths">
      <header className="section-head">
        <h2 className="section-title" id="strengths">
          {t("Strengths and weak spots")}
        </h2>
        <span className="row-note">{tf("Your last {n} Rift games", { n: form.games })}</span>
      </header>
      <ul className="rc-tiles">
        {form.areas.map((a) => (
          <AreaTile key={a.area} mark={a} note={form.best === a.area ? t("Your best area") : form.weakest === a.area ? t("Work on this one") : undefined}>
            {form.weakest === a.area && <GoalButton area={a.area} />}
          </AreaTile>
        ))}
      </ul>
    </section>
  );
}

export function PhaseTable({ games }: { games: MatchRecord[] }) {
  const phases = useMemo(() => gamePhases(games), [games]);
  if (!phases?.rows.length) return null;
  return (
    <section className="section" aria-labelledby="game-phases">
      <header className="section-head">
        <h2 className="section-title" id="game-phases">
          {t("Phases of the game")}
        </h2>
        <span className="row-note">{tf("Your last {n} Rift games with a timeline", { n: phases.games })}</span>
      </header>
      <div className="panel card-flush">
        <table className="table rc-phases">
          <thead>
            <tr>
              <th>{t("Phase")}</th>
              <th className="num">CS/min</th>
              <th className="num" title={t("Kills and assists per 10 minutes")}>
                {t("Takedowns")}
              </th>
              <th className="num" title={t("Deaths per 10 minutes")}>
                {t("Deaths")}
              </th>
              <th className="num" title={t("Item gold you gain or lose in this phase against the average enemy")}>
                {t("Gold vs enemy")}
              </th>
            </tr>
          </thead>
          <tbody>
            {phases.rows.map((r) => (
              <tr key={r.phase}>
                <td>
                  {t(PHASE_NAME[r.phase])}
                  <span className="row-note">{t(PHASE_WHEN[r.phase])}</span>
                </td>
                <td className="num">{r.csPerMin.toFixed(1)}</td>
                <td className="num">{r.takedowns.toFixed(1)}</td>
                <td className={`num ${phases.risky?.phase === r.phase ? "bad" : ""}`}>{r.deaths.toFixed(1)}</td>
                <td className={`num ${r.gold > 0 ? "ok" : r.gold < 0 ? "bad" : ""}`}>
                  {r.gold > 0 ? "+" : r.gold < 0 ? "−" : ""}
                  {Math.round(Math.abs(r.gold)).toLocaleString("en-US")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AdviceSide({ name, split }: { name: string; split: AdviceSplit }) {
  return (
    <li className="rc-tile">
      <span className="rc-name">{name}</span>
      <b>{split.games ? tf("{wr} win rate", { wr: `${Math.round((split.wins / split.games) * 100)}%` }) : t("No games yet")}</b>
      {split.games > 0 && <span className="row-note">{gamesWord(split.games)}</span>}
    </li>
  );
}

export function AdviceRecord({ games, data }: { games: MatchRecord[]; data: StaticData }) {
  const record = useMemo(() => adviceRecord(games, data), [games, data]);
  if (!record) return null;
  return (
    <section className="section" aria-labelledby="advice-record">
      <header className="section-head">
        <h2 className="section-title" id="advice-record">
          {t("Does the item advice work for you?")}
        </h2>
        <span className="row-note">{t("Few games prove nothing, give it time")}</span>
      </header>
      <ul className="rc-tiles">
        <AdviceSide name={t("You mostly followed it")} split={record.followed} />
        <AdviceSide name={t("You mostly bought your own thing")} split={record.own} />
      </ul>
    </section>
  );
}
