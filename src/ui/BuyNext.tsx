import type { ItemPick, PickAdvice } from "../engine/pickTypes";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import { BuySteps, toFirstItem } from "./BuySteps";
import { gold, pct } from "./format";
import { GameIcon } from "./GameIcon";
import { gamesText } from "./OptionRow";
import "./buy-next.css";

export type BuyAdvice = Pick<PickAdvice, "top" | "more" | "steps">;

const REASONS = 2;

function Rate({ p }: { p: ItemPick }) {
  if (p.winRate === undefined) return null;
  return (
    <span className="bn-rate tnum">
      <b>{pct(p.winRate, 1)}</b>
      {p.games !== undefined && <span>{tf("{n} games", { n: gamesText(p.games) })}</span>}
    </span>
  );
}

function Price({ p }: { p: ItemPick }) {
  return <span className={`bn-price tnum ${p.affordable ? "is-ready" : ""}`}>{p.affordable ? t("You can buy it now") : tf("{gold} to finish", { gold: gold(p.remaining) })}</span>;
}

export function BuyNext({ advice, title }: { advice: BuyAdvice; title: string }) {
  const { top, more } = advice;
  const steps = toFirstItem(advice.steps);
  if (!top.length) return null;
  return (
    <section className="bn" aria-label={title}>
      <header className="bn-head">
        <h2>{title}</h2>
        <span className="bn-dim">{t("Changes with what the enemies buy")}</span>
      </header>
      {steps.length > 0 && <BuySteps list={steps} />}
      <ol className="bn-top">
        {top.map((p) => (
          <li key={p.id} className={p.better ? "is-better" : ""}>
            <GameIcon src={p.icon} name={p.name} size={40} />
            <span className="bn-main">
              <span className="bn-name">
                <strong>{p.name}</strong>
                {p.better && <span className="badge badge-gold">{t("Better now")}</span>}
                <Price p={p} />
              </span>
              <span className="bn-why">{(p.reasons.length ? p.reasons : [p.reason]).slice(0, REASONS).map(te).join(" · ")}</span>
            </span>
            <Rate p={p} />
          </li>
        ))}
      </ol>
      {more.length > 0 && (
        <div className="bn-more">
          <span className="bn-dim">{t("Or")}</span>
          <ul>
            {more.map((p) => (
              <li key={p.id} title={te(p.reason)}>
                <GameIcon src={p.icon} name={p.name} size={28} />
                <span>{p.name}</span>
                {p.winRate !== undefined && <b className="tnum">{pct(p.winRate, 1)}</b>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
