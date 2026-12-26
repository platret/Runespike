import type { Goal, GoalKind } from "../engine/goals";
import { tf } from "../i18n";

export function goalValue(kind: GoalKind, value: number): string {
  if (kind === "fights") return `${Math.round(value * 100)}%`;
  return Number.isInteger(value) && kind === "deaths" ? String(value) : value.toFixed(1);
}

export function goalText({ kind, target }: Goal): string {
  const n = goalValue(kind, target);
  if (kind === "cs") return tf("{n} CS a minute", { n });
  if (kind === "deaths") return tf("At most {n} deaths", { n });
  if (kind === "fights") return tf("Part of {n} of your team's kills", { n });
  return tf("{n} vision score a minute", { n });
}
