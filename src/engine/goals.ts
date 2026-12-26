import { gameCsPerMin } from "./farm";
import { matchMode } from "./mode";
import { killParticipation } from "./profile";
import type { MatchRecord } from "./types";

export const GOAL_KINDS = ["cs", "deaths", "fights", "vision"] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export type GoalChoice = "auto" | "off" | GoalKind;

export interface Goal {
  kind: GoalKind;
  target: number;
}

export interface NextGoal extends Goal {
  average: number;
  games: number;
  met: boolean[];
}

export interface GoalResult extends Goal {
  value: number;
  met: boolean;
}

interface Metric {
  of(m: MatchRecord): number | undefined;
  good: number;
  scale: number;
  next(average: number): number;
  usable?(average: number): boolean;
}

const GAMES = 10;
const MIN_GAMES = 5;
const SHOWN = 5;
const SHORT = 15 * 60;
const LOWEST_DEATHS = 2;

const to = (n: number, step: number) => Math.round(Math.round(n / step) * step * 100) / 100;

const perMinute = (total: number | undefined, seconds: number) => (total === undefined || seconds <= 0 ? undefined : total / (seconds / 60));

const METRICS: Record<GoalKind, Metric> = {
  cs: { of: gameCsPerMin, good: 7.5, scale: 1.5, next: (a) => to(Math.min(a + 0.4, 10), 0.1), usable: (a) => a >= 4 },
  deaths: { of: (m) => m.deaths, good: 4, scale: 2, next: (a) => Math.max(LOWEST_DEATHS, Math.ceil(a) - 1) },
  fights: { of: killParticipation, good: 0.55, scale: 0.12, next: (a) => to(Math.min(a + 0.05, 0.8), 0.05) },
  vision: { of: (m) => perMinute(m.stats?.visionScore, m.durationSec), good: 0.8, scale: 0.4, next: (a) => to(a + 0.1, 0.1) },
};

export const isGoalChoice = (v: unknown): v is GoalChoice => v === "auto" || v === "off" || GOAL_KINDS.includes(v as GoalKind);

export const reached = ({ kind, target }: Goal, value: number) => (kind === "deaths" ? value <= target : Math.round(value * 100) >= Math.round(target * 100));

const counts = (m: MatchRecord) => matchMode(m) === "sr" && m.durationSec >= SHORT;

export function goalResult(m: MatchRecord): GoalResult | undefined {
  if (!m.goal || !counts(m)) return undefined;
  const value = METRICS[m.goal.kind].of(m);
  return value === undefined ? undefined : { ...m.goal, value, met: reached(m.goal, value) };
}

export function nextGoal(history: MatchRecord[], choice: GoalChoice = "auto"): NextGoal | undefined {
  if (choice === "off") return undefined;
  const games = history.filter(counts).sort((a, b) => b.date.localeCompare(a.date));
  const offers = GOAL_KINDS.flatMap((kind) => {
    const { of, good, scale, next, usable } = METRICS[kind];
    const values = games.slice(0, GAMES).flatMap((m) => of(m) ?? []);
    if (values.length < MIN_GAMES) return [];
    const average = values.reduce((a, b) => a + b, 0) / values.length;
    if (usable && !usable(average)) return [];
    return [{ kind, target: next(average), average, games: values.length, short: ((kind === "deaths" ? average - good : good - average) / scale) }];
  });
  const best = choice === "auto" ? offers.sort((a, b) => b.short - a.short)[0] : offers.find((o) => o.kind === choice);
  if (!best) return undefined;
  const { short: _, ...goal } = best;
  const met = games.flatMap((m) => (m.goal?.kind === goal.kind ? (goalResult(m) ?? []) : [])).slice(0, SHOWN);
  return { ...goal, met: met.map((r) => r.met) };
}

export function liveGoal({ kind }: Goal, now: { cs?: number; deaths: number; share?: number; vision?: number; seconds: number }): number | undefined {
  if (kind === "deaths") return now.deaths;
  if (now.seconds < 120) return undefined;
  if (kind === "fights") return now.share;
  return perMinute(kind === "cs" ? now.cs : now.vision, now.seconds);
}

export function normalizeGoal(raw: unknown): Goal | undefined {
  const o = raw as Partial<Goal> | null | undefined;
  return o && GOAL_KINDS.includes(o.kind as GoalKind) && typeof o.target === "number" && o.target > 0 && o.target < 100 ? { kind: o.kind as GoalKind, target: o.target } : undefined;
}
