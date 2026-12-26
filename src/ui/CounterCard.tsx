import type { CounterAbility, CounterCard as Card, CounterCue } from "../engine/counterplay";
import { t, tf } from "../i18n";
import { GameIcon } from "./GameIcon";
import "./counterCard.css";

export function AbilityChip({ a, size = 28 }: { a: CounterAbility; size?: number }) {
  return (
    <span className="cc-chip" style={{ width: size, height: size }} title={[a.key === "P" ? t("Passive") : a.key, a.name].filter(Boolean).join(" · ")}>
      {a.icon && <GameIcon src={a.icon} name={a.key} size={size} />}
      <b className={a.icon ? "" : "is-alone"} aria-hidden={!!a.icon}>
        {a.key}
      </b>
    </span>
  );
}

function Cue({ cue, cooldown = false }: { cue: CounterCue; cooldown?: boolean }) {
  return (
    <>
      <AbilityChip a={cue.ability} />
      <span className="cc-text">
        {cue.ability.name && (
          <strong>
            {cue.ability.name}
            {cooldown && cue.ability.cooldown && <span className="cc-dim tnum">{tf("{n}s cooldown", { n: cue.ability.cooldown })}</span>}
          </strong>
        )}
        <span>{cue.text}</span>
      </span>
    </>
  );
}

export function CounterCard({ card }: { card: Card }) {
  const edges = [
    card.early && t(card.early === "you" ? "You're stronger early" : "They're stronger early"),
    card.late && t(card.late === "you" ? "You're stronger late" : "They're stronger late"),
  ].filter(Boolean);
  return (
    <div className="cc">
      <section>
        <h3>{t("Avoid")}</h3>
        <ul>
          {card.dodge.map((d) => (
            <li key={d.ability.key + d.text}>
              <Cue cue={d} />
              {d.answer && (
                <span className="cc-answer">
                  <AbilityChip a={d.answer.ability} size={20} />
                  <span>{tf("Your {key}: {how}", { key: d.answer.ability.key === "P" ? t("Passive") : d.answer.ability.key, how: d.answer.text })}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3>{t("Wait until they use this")}</h3>
        <ul>
          <li>
            <Cue cue={card.wait} cooldown />
          </li>
        </ul>
      </section>
      <section>
        <h3>{t("Good to know")}</h3>
        <p>{card.tip}</p>
        {edges.length > 0 && <p className="cc-dim">{edges.join(" · ")}</p>}
      </section>
    </div>
  );
}
