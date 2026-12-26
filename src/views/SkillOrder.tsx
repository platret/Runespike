import type { Derived } from "../app/store";
import type { SkillKey } from "../engine/guide";
import type { ChampionSpell } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { AbilityTip } from "../ui/GameTips";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import "./skill-order.css";

const KEYS: SkillKey[] = ["Q", "W", "E", "R"];
const SOURCE: Record<"stats" | "curated" | "generic", { label?: string; title: string }> = {
  stats: { title: "Most common order in aggregated match data" },
  curated: { label: "Curated", title: "Hand-curated order for this champion / build style" },
  generic: { label: "Generic", title: "No curated order yet, a safe default" },
};

export function SkillOrder({ d, spells }: { d: Derived; spells: ChampionSpell[] }) {
  const plan = d.skillPlan;
  if (!plan) return null;
  const byKey = new Map(spells.map((s) => [s.key, s]));
  const src = SOURCE[plan.source];
  const live = d.mode === "live" || d.mode === "demo";
  const level = live ? d.game?.me.level ?? 0 : 0;
  const rankOf = (k: string) => (live ? d.game?.skills?.[k as SkillKey] : undefined);
  const rankAt = (k: string, i: number) => d.levelOrder.slice(0, i + 1).filter((x) => x === k).length;
  const note = plan.note ? te(plan.note) : tf("Max {order} · ultimate at 6, 11 and 16.", { order: plan.max.join(" → ") });
  const ability = (k: SkillKey, i: number, rank?: number) => (
    <li key={i} className="so-ability">
      {i > 0 && <Icon name="chevron" size={14} />}
      <AbilityTip spell={byKey.get(k)} rank={rank}>
        <span className="so-key" tabIndex={byKey.get(k) ? 0 : undefined}>
          <GameIcon src={byKey.get(k)?.icon} name={byKey.get(k)?.name ?? k} size={32} />
          <b>{k}</b>
        </span>
      </AbilityTip>
    </li>
  );
  return (
    <section className="section" aria-label={tx("Skill order")}>
      <header className="section-head">
        <h2 className="section-title">{tx("Skill order")}</h2>
        <span className="so-note" title={tx(src.title)}>
          {src.label && <span className="badge">{tx(src.label)}</span>}
          {note}
          {level > 0 && ` · ${tf("You are level {n}", { n: level })}`}
        </span>
      </header>
      <div className="panel so">
        <div className="so-top">
          <div className="so-seq">
            <span className="dim">{tx("Max first")}</span>
            <ol>{plan.max.map((k, i) => ability(k as SkillKey, i, rankOf(k)))}</ol>
          </div>
          <div className="so-seq">
            <span className="dim">{tx("Levels 1 to 3")}</span>
            <ol>{d.levelOrder.slice(0, 3).map((k, i) => ability(k, i, rankAt(k, i)))}</ol>
          </div>
        </div>
        <div className="so-grid" role="table" aria-label={tx("Ability level order")}>
          <div className="so-row so-levels" role="row">
            <span role="columnheader" aria-label={tx("Ability")} />
            {d.levelOrder.map((_, i) => (
              <span key={i} role="columnheader" className={level === i + 1 ? "is-now" : undefined}>
                {i + 1}
              </span>
            ))}
          </div>
          {KEYS.map((k) => (
            <div key={k} className="so-row" role="row">
              <b role="rowheader">{k}</b>
              {d.levelOrder.map((pick, i) => {
                const on = pick === k;
                const cls = `so-cell ${on ? "is-on" : ""} ${level === i + 1 ? "is-now" : ""} ${level > i + 1 ? "is-past" : ""}`;
                if (!on || !byKey.get(k))
                  return (
                    <span key={i} role="cell" className={cls}>
                      {on ? k : ""}
                    </span>
                  );
                return (
                  <AbilityTip key={i} spell={byKey.get(k)} rank={rankAt(k, i)} className="so-tip">
                    <span role="cell" className={cls}>
                      {k}
                    </span>
                  </AbilityTip>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
