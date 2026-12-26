import type { LanePlan } from "../engine/botLane";
import type { LaneResult } from "../engine/counterPicks";
import { t, tf } from "../i18n";
import { Face, games, pct1, tone } from "./boardParts";
import type { BoardBotLane as Lane, BoardChampion } from "./boardView";
import "./boardBotLane.css";

const PHASES = ["Early", "Mid game", "Late"];

function planText(p: LanePlan): string {
  const mine = p.side === "you";
  switch (p.k) {
    case "early":
      return t(mine ? "You're stronger early. Look for a fight at level 2 and 3." : "They're stronger early. Give up minions before you give up health.");
    case "later":
      return t(mine ? "You get stronger later, so a quiet lane is fine." : "They get stronger later, so use the early minutes.");
    case "engage":
      return tf(mine ? "{name} can start a fight. Follow right away." : "{name} starts their fights. Stay out of reach until that's used.", { name: p.name });
    case "poke":
      return tf(mine ? "You win with short trades from range. Don't get caught." : "{name} pokes from range. Keep moving, and go in when it misses.", { name: p.name });
    case "sustain":
      return tf(mine ? "{name} heals small trades, so a long lane suits you." : "{name} heals small trades back. Go for full fights.", { name: p.name });
  }
}

function Rate({ faces, text, rate }: { faces: BoardChampion[]; text: string; rate?: LaneResult }) {
  if (!rate) return null;
  return (
    <li>
      <span className="bl-faces">
        {faces.map((c) => (
          <Face key={c.id} c={c} size={24} />
        ))}
      </span>
      <span>{text}</span>
      <b className={`tnum ${tone(rate.winRate)}`}>{pct1(rate.winRate)}</b>
      <span className="bd-dim tnum">{tf("{n} games", { n: games(rate.games) })}</span>
    </li>
  );
}

export function BoardBotLane({ lane: l }: { lane: Lane }) {
  const [adc, support] = l.mine;
  const [theirAdc, theirSupport] = l.theirs;
  const uneven = l.phases.some(Boolean);
  const title = t("Bot lane, two against two");
  const against = (me: BoardChampion, them: BoardChampion) => tf("{me} against {them}", { me: me.name, them: them.name });
  const together = (a: BoardChampion, b: BoardChampion) => tf("{a} with {b}", { a: a.name, b: b.name });
  return (
    <section className="bd-center bl" aria-label={title}>
      <header className="bd-head">
        <h2>{title}</h2>
        {l.chance !== undefined ? (
          <span className="bl-chance">
            <span className="bd-dim">{t("Your chance, estimated")}</span>
            <b className={`tnum ${tone(l.chance)}`}>{Math.round(l.chance * 100)}%</b>
          </span>
        ) : (
          l.loading && <span className="bd-dim">{t("Loading win rates…")}</span>
        )}
      </header>
      {uneven && (
        <ol className="bl-phases">
          {PHASES.map((name, i) => {
            const side = l.phases[i];
            return (
              <li key={name} className={side === "you" ? "is-us" : side === "them" ? "is-them" : ""}>
                <span className="bd-dim">{t(name)}</span>
                <b>{t(side === "you" ? "You" : side === "them" ? "Them" : "Even")}</b>
              </li>
            );
          })}
        </ol>
      )}
      <ul className="bl-plan">
        {!uneven && <li>{t("Neither side is clearly stronger at any point.")}</li>}
        {l.plan.map((p) => (
          <li key={`${p.k}-${p.side}`} className={p.side === "you" ? "is-good" : "is-warn"}>
            {planText(p)}
          </li>
        ))}
      </ul>
      <ul className="bl-rates">
        <Rate faces={[adc, theirAdc]} text={against(adc, theirAdc)} rate={l.adc} />
        <Rate faces={[support, theirSupport]} text={against(support, theirSupport)} rate={l.support} />
        <Rate faces={[adc, support]} text={together(adc, support)} rate={l.together.you} />
        <Rate faces={[theirAdc, theirSupport]} text={together(theirAdc, theirSupport)} rate={l.together.them} />
      </ul>
    </section>
  );
}
