import { memo, useMemo } from "react";
import { useApp, type Derived } from "../app/store";
import { powerSpikes } from "../engine/intel";
import { shortGold, signedGold } from "../engine/goldText";
import { CATEGORY_LABEL, LANE_LABEL, type BuildingToward, type EnemyBuild, type LaneMatchup, type PlayerPower, type TeamPower } from "../engine/power";
import type { StaticData } from "../engine/types";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { gold } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { ItemIcon } from "../ui/ItemIcon";
import { RoleTag } from "../ui/RoleIcon";
import { Tip } from "../ui/Tip";
import { Face } from "./liveParts";
import "./power.css";

const EVEN_GOLD = 300;
const EVEN_CS = 10;
const SLOTS = 6;

const signed = (n: number) => (n === 0 ? "±0" : `${n > 0 ? "+" : "−"}${Math.abs(n)}`);

function verdict(diff: number): string {
  if (Math.abs(diff) < EVEN_GOLD) return t("Even item gold");
  return tf(diff > 0 ? "Your team +{gold} item gold" : "Enemy team +{gold} item gold", { gold: shortGold(diff) });
}

function hintText(hint: string): string {
  const m = /^Consider (.+)$/.exec(hint);
  if (!m) return t(hint);
  return tf("Consider {what}", { what: m[1].split(" or ").map(t).join(t(" or ")) });
}

function Diff({ value, even = 1, format = signed }: { value?: number; even?: number; format?: (n: number) => string }) {
  if (value === undefined) return <span className="dim">–</span>;
  if (Math.abs(value) < even) return <span className="dim">{t("Even")}</span>;
  return <span className={value > 0 ? "ok" : "bad"}>{format(value)}</span>;
}

function Total({ label, ally, enemy, format = String, even, sign, tip }: { label: string; ally: number; enemy: number; format?: (n: number) => string; even?: number; sign?: (n: number) => string; tip: string }) {
  return (
    <div className="tp-total" role="group" aria-label={tf("{label}: your team {ally}, enemy team {enemy}", { label: t(label), ally: format(ally), enemy: format(enemy) })}>
      <span title={t(tip)}>
        {t(label)}
      </span>
      <span className="tp-value tnum">{format(ally)}</span>
      <span className="tp-bar" aria-hidden="true">
        <i style={{ flexGrow: ally || 1 }} />
        <i style={{ flexGrow: enemy || 1 }} />
      </span>
      <span className="tp-value tp-value-enemy tnum">{format(enemy)}</span>
      <span className="tp-diff tnum">
        <Diff value={ally - enemy} even={even} format={sign} />
      </span>
    </div>
  );
}

function LaneSide({ p }: { p: PlayerPower }) {
  return (
    <span className="tp-side">
      <Face icon={p.champion?.icon} name={p.championName} level={p.level} size={32} />
      <span className="tp-side-name">
        {p.championName}
        {p.isMe && <span className="badge">{t("You")}</span>}
      </span>
    </span>
  );
}

function Lanes({ lanes }: { lanes: LaneMatchup[] }) {
  const creeps = lanes.some((l) => l.cs !== undefined);
  return (
    <table className="table tp-lanes">
      <thead>
        <tr>
          <th scope="col">{t("Lane")}</th>
          <th scope="col">{t("Your team")}</th>
          <th scope="col">{t("Enemy team")}</th>
          <th scope="col" className="num">
            {t("Item gold")}
          </th>
          <th scope="col" className="num">
            {t("Level")}
          </th>
          {creeps && (
            <th scope="col" className="num">
              {t("CS")}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {lanes.map((l) => (
          <tr key={l.lane}>
            <th scope="row">
              <RoleTag position={l.lane}>{t(LANE_LABEL[l.lane])}</RoleTag>
            </th>
            <td>
              <LaneSide p={l.ally} />
            </td>
            <td>
              <LaneSide p={l.enemy} />
            </td>
            <td className="num">
              <Diff value={l.itemGold} even={EVEN_GOLD} format={signedGold} />
            </td>
            <td className="num">
              <Diff value={l.level} />
            </td>
            {creeps && (
              <td className="num">
                <Diff value={l.cs} even={EVEN_CS} />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const TeamPowerCard = memo(function TeamPowerCard({ power }: { power: TeamPower }) {
  const { ally, enemy } = power;
  if (!power.teamsComparable && !power.lanes.length) return null;
  return (
    <section className="section tp-card" aria-labelledby="tp-title">
      <header className="section-head">
        <h2 className="section-title" id="tp-title">
          {t("Team power")}
        </h2>
        {power.teamsComparable && <span className="dim tnum">{verdict(power.diff.itemGold)}</span>}
      </header>
      <div className="panel card-flush">
        {power.teamsComparable && (
          <div className="tp-totals">
            <div className="tp-total tp-heads" aria-hidden="true">
              <span className="tp-value">{t("Your team")}</span>
              <span className="tp-value-enemy">{t("Enemy team")}</span>
              <span className="tp-diff">{t("Difference")}</span>
            </div>
            <Total
              label="Item gold"
              ally={ally.itemGold}
              enemy={enemy.itemGold}
              format={shortGold}
              even={EVEN_GOLD}
              sign={signedGold}
              tip="Value of the items each team holds (completed items and components), from the scoreboard. Unspent gold isn't visible."
            />
            <Total label="Levels" ally={ally.levels} enemy={enemy.levels} tip="Sum of champion levels on each team." />
            <Total label="Kills" ally={ally.kills} enemy={enemy.kills} tip="Team kills from the scoreboard." />
          </div>
        )}
        {power.lanes.length > 0 && <Lanes lanes={power.lanes} />}
      </div>
    </section>
  );
});

function Toward({ b, toward }: { b: EnemyBuild; toward?: BuildingToward }) {
  if (!toward) return <span className="tp-toward dim">{b.completed.length < 5 && t("No components")}</span>;
  const { item, confidence, parts, progress, missing, hint, category } = toward;
  return (
    <Tip
      className="tp-toward"
      content={
        <div className="tt">
          <strong>{item.name}</strong>
          <span>{t(CATEGORY_LABEL[category])}</span>
          <span className="dim">
            {tf("Holds {parts} · {pct}% of the recipe, {gold} gold to go", { parts: parts.map((p) => p.name).join(" + "), pct: Math.round(progress * 100), gold: gold(missing) })}
          </span>
        </div>
      }
    >
      <span className="tp-toward-in" tabIndex={0}>
        <GameIcon src={item.icon} name="" size={28} />
        <span className="tp-toward-text">
          <span>{tf(confidence === "likely" ? "Likely {item}" : "Maybe {item}", { item: item.name })}</span>
          <span className="row-note">{hintText(hint)}</span>
        </span>
      </span>
    </Tip>
  );
}

export function EnemyBuilds({ d, power, data }: { d: Derived; power: TeamPower; data: StaticData }) {
  const intel = useApp((s) => s.intel);
  const { enemies } = d.game!;
  const spikes = useMemo(() => new Map(powerSpikes(enemies, data, intel ?? []).map((s) => [s.riotId || s.championName, s])), [enemies, data, intel]);
  return (
    <section className="section" aria-labelledby="tp-builds">
      <header className="section-head">
        <h2 className="section-title" id="tp-builds">
          {t("Enemy builds")}
        </h2>
        {!power.teamsComparable && <span className="dim">{t("Arena \u00b7 enemy teams aren't shown on the scoreboard")}</span>}
      </header>
      <ul className="panel card-flush rows">
        {power.builds.map((b, i) => {
          const spike = spikes.get(b.riotId || b.championName);
          return (
            <li key={`${b.riotId}-${i}`} className="row tp-build">
              <Face icon={b.champion?.icon} name={b.championName} level={b.level} />
              <span className="tp-build-who">
                <span className="row-name">{b.championName}</span>
                <span className="row-note">{[spike && te(spike.label), tf("{gold} in items", { gold: shortGold(b.itemGold) })].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="tp-build-items">
                {[...b.completed, ...b.components].slice(0, SLOTS).map((it, j) => (
                  <ItemIcon key={`${it.id}-${j}`} item={it} size={28} className={it.id === spike?.newest?.id ? "tp-newest" : ""} note={it.id === spike?.newest?.id ? t("Newest item") : undefined} />
                ))}
              </span>
              <Toward b={b} toward={b.toward} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
