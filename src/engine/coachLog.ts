import { isMapCall, type CoachReason, type LaneCoach } from "./laneCoach";
import { matchMode } from "./mode";
import type { MatchRecord } from "./types";

export interface CoachCall {
  t: number;
  push: number;
  why: CoachReason[];
  map?: boolean;
}

export interface Habit {
  shift: number;
  deaths: number;
  takedowns: number;
  minutes: number;
}

export type Habits = Partial<Record<CoachReason, Habit>>;

export interface CoachMemory {
  games: number;
  habits: Habits;
}

const LASTS = 60;
const SETTLE = 10;
export const MAX_CALLS = 150;
const GAMES = 40;
const MIN_GAMES = 5;
const MIN_MINUTES = 6;
const PRIOR_MINUTES = 15;
const GAIN = 2;
const MAX_SHIFT = 0.5;
const LEARNED: CoachReason[] = ["risky", "strong"];

const side = (push: number) => push >= 50;

export function logCall(calls: CoachCall[], coach: Pick<LaneCoach, "push" | "notes" | "status">, t: number): CoachCall[] {
  const last = calls[calls.length - 1];
  const why = coach.notes.map((n) => n.k).filter((k) => !LEARNED.includes(k));
  if (last) {
    const since = t - last.t;
    const same = side(last.push) === side(coach.push) && last.why[0] === why[0];
    if (since < (same ? LASTS : SETTLE) || calls.length >= MAX_CALLS) return calls;
  }
  return [...calls, { t: Math.round(t), push: coach.push, why, ...(isMapCall(coach) ? { map: true } : {}) }];
}

export function callAt(calls: CoachCall[] | undefined, t: number): CoachCall | undefined {
  const call = calls?.filter((c) => c.t <= t).at(-1);
  return call && t - call.t <= LASTS ? call : undefined;
}

export function coachMemory(history: MatchRecord[]): CoachMemory {
  const games = history
    .filter((m) => matchMode(m) === "sr" && m.timeline?.coach?.length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, GAMES);
  const all = { seconds: 0, deaths: 0, takedowns: 0 };
  const by = new Map<CoachReason, typeof all>();
  for (const { timeline, durationSec } of games) {
    const calls = timeline!.coach!;
    const { deaths = [], takedowns = [] } = timeline!.fights ?? {};
    calls.forEach((call, i) => {
      const until = Math.min(call.t + LASTS, calls[i + 1]?.t ?? Infinity, Math.max(durationSec, call.t));
      const died = deaths.find((d) => d.t > call.t && d.t <= until);
      const end = died?.t ?? until;
      const won = takedowns.filter((t) => t > call.t && t <= end).length;
      const add = (sum: typeof all) => {
        sum.seconds += end - call.t;
        sum.deaths += died ? 1 : 0;
        sum.takedowns += won;
      };
      add(all);
      for (const k of new Set(call.why)) {
        if (!by.has(k)) by.set(k, { seconds: 0, deaths: 0, takedowns: 0 });
        add(by.get(k)!);
      }
    });
  }
  const habits: Habits = {};
  if (games.length < MIN_GAMES) return { games: games.length, habits };
  const net = (s: typeof all) => (s.takedowns - s.deaths) / (s.seconds / 60);
  for (const [k, sum] of by) {
    const minutes = sum.seconds / 60;
    if (minutes < MIN_MINUTES) continue;
    const shift = (net(sum) - net(all)) * GAIN * (minutes / (minutes + PRIOR_MINUTES));
    habits[k] = { shift: Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, shift)), deaths: sum.deaths, takedowns: sum.takedowns, minutes };
  }
  return { games: games.length, habits };
}
