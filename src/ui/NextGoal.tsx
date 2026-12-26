import { useMemo } from "react";
import { actions, useApp } from "../app/store";
import { goalResult, nextGoal, type GoalChoice } from "../engine/goals";
import type { MatchRecord } from "../engine/types";
import { t, tf } from "../i18n";
import { Dropdown } from "./Dropdown";
import { goalText, goalValue } from "./goalText";
import { Icon } from "./icons";
import "./next-goal.css";

const CHOICES: Array<{ value: GoalChoice; label: string; hint?: string }> = [
  { value: "auto", label: "Pick for me", hint: "What you can improve most" },
  { value: "cs", label: "Farming" },
  { value: "deaths", label: "Fewer deaths" },
  { value: "fights", label: "Team fights" },
  { value: "vision", label: "Vision" },
  { value: "off", label: "No goal" },
];

export function NextGoal({ history }: { history: MatchRecord[] }) {
  const choice = useApp((s) => s.settings.goal);
  const goal = useMemo(() => nextGoal(history, choice), [history, choice]);
  const ready = useMemo(() => !!goal || !!nextGoal(history), [goal, history]);
  if (!ready) return null;
  const hits = goal?.met.filter(Boolean).length ?? 0;
  return (
    <section className="panel ng" aria-labelledby="next-goal">
      <div className="ng-main">
        <h2 id="next-goal">{t("Goal for your next game")}</h2>
        {goal ? (
          <>
            <strong>{goalText(goal)}</strong>
            <span className="row-note">{tf("You average {value} over your last {n} games", { value: goalValue(goal.kind, goal.average), n: goal.games })}</span>
          </>
        ) : (
          <span className="row-note">{t(choice === "off" ? "No goal set" : "Not enough games with this number yet")}</span>
        )}
      </div>
      {!!goal?.met.length && (
        <div className="ng-met">
          <ol aria-hidden="true">
            {[...goal.met].reverse().map((met, i) => (
              <li key={i} data-met={met} />
            ))}
          </ol>
          <span className="row-note tnum">{tf("Reached in {hits} of {n}", { hits, n: goal.met.length })}</span>
        </div>
      )}
      <Dropdown label="Goal" value={choice} options={CHOICES} onChange={(goal) => void actions.updateSettings({ goal })} align="right" />
    </section>
  );
}

export function GoalCheck({ record }: { record: MatchRecord }) {
  const result = goalResult(record);
  if (!result) return null;
  return (
    <p className="panel ng-check" data-met={result.met}>
      <Icon name={result.met ? "check" : "minus"} size={18} />
      <strong>{t(result.met ? "Goal reached" : "Goal missed")}</strong>
      <span>{goalText(result)}</span>
      <span className="row-note tnum">{tf("This game: {n}", { n: goalValue(result.kind, result.value) })}</span>
    </p>
  );
}
