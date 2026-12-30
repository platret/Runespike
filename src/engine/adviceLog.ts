import type { GameTimeline } from "./timeline";
import type { MatchRecord, StaticData } from "./types";

export interface AdviceCall {
  t: number;
  top: number[];
}

export type Followed = "first" | "listed" | "own";

export interface AdviceCheck {
  t: number;
  itemId: number;
  followed: Followed;
}

export interface AdviceSplit {
  games: number;
  wins: number;
}

export const MAX_ADVICE = 120;
const MINOR_CHANGES = 80;
const SETTLE = 10;
const JUDGED_ITEMS = 3;
const MOSTLY = 2 / 3;
const ENOUGH_GAMES = 5;

const same = (a: number[], b: number[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export function logAdvice(calls: AdviceCall[], top: number[], t: number): AdviceCall[] {
  const last = calls[calls.length - 1];
  if (last && same(last.top, top)) return calls;
  if (!last && !top.length) return calls;
  const minor = !!last && last.top[0] === top[0];
  if (minor && (t - last.t < SETTLE || calls.length >= MINOR_CHANGES)) return calls;
  return calls.length >= MAX_ADVICE ? calls : [...calls, { t: Math.round(t), top }];
}

export function checkAdvice(timeline: GameTimeline | undefined, data: StaticData | null | undefined): AdviceCheck[] {
  const calls = timeline?.advice;
  if (!calls?.length || !data) return [];
  return timeline!.items.flatMap(({ t, itemId }): AdviceCheck[] => {
    const traits = data.items.get(itemId)?.traits;
    const before = calls.filter((c) => c.t < t).at(-1);
    if (!before?.top.length || !(traits?.legendary || traits?.bootsTier === 2)) return [];
    const at = before.top.indexOf(itemId);
    return [{ t, itemId, followed: at < 0 ? "own" : at ? "listed" : "first" }];
  });
}

export function adviceRecord(history: MatchRecord[], data: StaticData | null | undefined): { followed: AdviceSplit; own: AdviceSplit } | undefined {
  const out = { followed: { games: 0, wins: 0 }, own: { games: 0, wins: 0 } };
  for (const m of history) {
    const checks = checkAdvice(m.timeline, data);
    if (checks.length < JUDGED_ITEMS) continue;
    const side = checks.filter((c) => c.followed !== "own").length / checks.length >= MOSTLY ? out.followed : out.own;
    side.games++;
    if (m.result === "Win") side.wins++;
  }
  return out.followed.games + out.own.games >= ENOUGH_GAMES ? out : undefined;
}
