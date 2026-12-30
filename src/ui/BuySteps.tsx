import type { ReactNode } from "react";
import type { BuyStep } from "../engine/pickTypes";
import { t, tf } from "../i18n";
import { gold } from "./format";
import { GameIcon } from "./GameIcon";
import { Icon } from "./icons";
import "./buy-steps.css";

const ICON = 36;

export function Price({ value, className = "" }: { value: number; className?: string }) {
  return (
    <span className={`price tnum ${className}`}>
      <Icon name="coin" size={14} aria-hidden="true" />
      {gold(value)}
    </span>
  );
}

function StepLine({ step }: { step: BuyStep }) {
  if (step.now) return <b className="bs-now">{t("Buy now")}</b>;
  if (step.missing) return <>{tf("{gold} more gold", { gold: gold(step.missing) })}</>;
  return null;
}

export function toFirstItem(steps: BuyStep[] = []): BuyStep[] {
  const item = steps.findIndex((s) => s.kind === "item");
  return item < 0 ? steps : steps.slice(0, item + 1);
}

export function BuySteps({ list, icon }: { list: BuyStep[]; icon?: (step: BuyStep, size: number) => ReactNode }) {
  return (
    <ol className="bs" aria-label={t("Step by step")}>
      {list.map((s, i) => (
        <li key={i} className={s.now ? "is-now" : undefined}>
          {icon?.(s, ICON) ?? <GameIcon src={s.icon} name={s.name} size={ICON} />}
          <span className="bs-step">
            <strong>{s.name}</strong>
            <span className="tnum">
              <Price value={s.price} />
              <StepLine step={s} />
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
