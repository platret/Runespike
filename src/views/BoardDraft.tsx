import { AXIS_HINT, AXIS_LABEL } from "../engine/comp";
import type { Draft, Phase } from "../engine/draft";
import { t, tf } from "../i18n";
import { Icon } from "../ui/icons";
import { Tip } from "../ui/Tip";
import "./boardDraft.css";

const PHASE: Record<Phase, string> = { early: "Early game", mid: "Mid game", late: "Late game" };
const LEAD = { you: "You're stronger", even: "Even", them: "They're stronger" };
const NOTE_ICON = { warn: "warning", good: "check", info: "info" } as const;
const WIDEST = 0.3;

const pct = (n: number) => `${Math.round(n * 100)}%`;
const reach = (diff: number) => Math.min(1, Math.abs(diff) / WIDEST) * 50;

function Axis({ axis, ally, enemy }: Draft["axes"][number]) {
  const name = t(AXIS_LABEL[axis]);
  const label = enemy === undefined ? `${name}: ${pct(ally)}` : tf("{name}: you {ally}, them {enemy}", { name, ally: pct(ally), enemy: pct(enemy) });
  return (
    <li className={enemy === undefined ? "is-solo" : ""}>
      <Tip content={t(AXIS_HINT[axis])} block>
        <span className="dr-track is-us" role="img" aria-label={label}>
          <i style={{ width: pct(ally) }} />
        </span>
        <span className="dr-name">{name}</span>
        {enemy !== undefined && (
          <span className="dr-track is-them" aria-hidden="true">
            <i style={{ width: pct(enemy) }} />
          </span>
        )}
      </Tip>
    </li>
  );
}

export function BoardDraft({ draft: { phases, axes, notes } }: { draft: Draft }) {
  const versus = phases.length > 0;
  const title = t(versus ? "Your team against theirs" : "Your team so far");
  return (
    <section className="dr" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <span className="bd-dim">{t("Judged by the champions alone")}</span>
      </header>
      {versus && (
        <ol className="dr-phases">
          {phases.map(({ phase, diff, lead }) => (
            <li key={phase} className={`is-${lead}`}>
              <span className="bd-dim">{t(PHASE[phase])}</span>
              <b>{t(LEAD[lead])}</b>
              <span className="dr-lean" aria-hidden="true">
                <i style={{ width: `${reach(diff)}%`, [diff >= 0 ? "right" : "left"]: "50%" }} />
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="dr-body">
        <ul className="dr-axes">
          {axes.map((a) => (
            <Axis key={a.axis} {...a} />
          ))}
        </ul>
        {notes.length > 0 && (
          <ul className="dr-notes">
            {notes.map((n) => (
              <li key={n.key} data-tone={n.tone}>
                <Icon name={NOTE_ICON[n.tone]} size={16} />
                <span>{t(n.text)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
