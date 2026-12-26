import type { ReactNode } from "react";
import { winRateOf } from "../engine/options";
import type { WinStat } from "../engine/types";
import { t as tx } from "../i18n";
import { pct } from "./format";
import "./option-row.css";

export const gamesText = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 10000 ? `${(n / 1000).toFixed(0)}k` : n.toLocaleString("en-US"));

export const rateWord = (top3?: boolean) => tx(top3 ? "top 3" : "win rate");

export function Rates({ stat, top3 }: { stat: WinStat; top3?: boolean }) {
  return (
    <span className="opt-rates">
      <span>
        <b>{pct(winRateOf(stat), 1)}</b> {rateWord(top3)}
      </span>
      <small>
        {stat.pickRate !== undefined && `${pct(stat.pickRate, 1)} ${tx("picked")} · `}
        {gamesText(stat.games)} {tx("games")}
      </small>
    </span>
  );
}

export function OptionList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul className="panel card-flush rows opts" role="radiogroup" aria-label={tx(label)}>
      {children}
    </ul>
  );
}

export function OptionRow({
  on,
  onPick,
  label,
  title,
  stat,
  top3,
  testId,
  children,
}: {
  on: boolean;
  onPick?: () => void;
  label: string;
  title?: string;
  stat: WinStat;
  top3?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <li
      className={`row opt ${onPick ? "opt-pick" : ""}`}
      role="radio"
      aria-checked={on}
      aria-label={label}
      title={title}
      tabIndex={onPick ? 0 : undefined}
      onClick={onPick}
      onKeyDown={(e) => {
        if (!onPick || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        onPick();
      }}
      data-testid={testId}
    >
      <span className="opt-dot" aria-hidden="true" />
      <span className="opt-main">{children}</span>
      <Rates stat={stat} top3={top3} />
    </li>
  );
}
