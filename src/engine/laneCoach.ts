import { objectives, type ObjectiveId } from "./objectives";
import type { Habits } from "./coachLog";
import type { GameSnapshot, PlayerState } from "./types";

export type CoachReason =
  | "empty"
  | "outnumber"
  | "jungler-dead"
  | "team-down"
  | "objective"
  | "spend"
  | "cannon"
  | "back-soon"
  | "outnumbered"
  | "low-health"
  | "behind"
  | "ahead"
  | "even"
  | "risky"
  | "strong";

export interface CoachNote {
  k: CoachReason;
  side: "push" | "freeze";
  name?: string;
  objective?: ObjectiveId;
  count?: number;
}

export interface LaneCoach {
  push: number;
  status: "dead" | "returning" | "lane" | "team";
  who: { name: string; icon: string };
  count?: number;
  until?: number;
  notes: CoachNote[];
}

export interface LaneWatch {
  time: number;
  back: Record<string, number>;
}

export interface CoachInput {
  watch: LaneWatch;
  lead?: { gold: number; level: number };
  canBuy?: boolean;
  habits?: Habits;
}

type Lane = "top" | "mid" | "bot";

export const NO_WATCH: LaneWatch = { time: 0, back: {} };

const LANE: Record<string, Lane> = { TOP: "top", MIDDLE: "mid", BOTTOM: "bot", UTILITY: "bot" };
const WALK: Record<Lane, number> = { top: 25, mid: 18, bot: 25 };
const GOALS: Record<Lane, ObjectiveId[]> = { top: ["grubs", "herald", "baron"], mid: ["dragon", "elder", "grubs", "herald", "baron"], bot: ["dragon", "elder"] };

const SAME_DEATH = 1.5;
const FORGET_AFTER = 60;
const WAVES_MEET = 60;
const LANING_ENDS = 14 * 60;
const FREE = 15;
const LONG_FREE = 30;
const JUST_BACK = 10;
const STILL_DEAD = 10;
const TEAM_DOWN = 2;
const GOAL_SOON = 90;
const LOW_HEALTH = 0.35;
const GOLD_PER_LEVEL = 500;
const CANNON = { first: 90, every: 90, inLane: [25, 55] } as const;

const WEIGHT: Record<CoachReason, number> = {
  empty: 1.5,
  outnumber: 1,
  "jungler-dead": 0.6,
  "team-down": 1.4,
  objective: 0.8,
  spend: 0.6,
  cannon: 0.4,
  "back-soon": -0.9,
  outnumbered: -1.5,
  "low-health": -1.2,
  behind: -0.9,
  ahead: -0.6,
  even: 0,
  risky: 0,
  strong: 0,
};
const LONG_FREE_BONUS = 0.7;
const HABIT_COUNTS = 0.25;
const HABIT_MAX = 0.9;

export const isReason = (k: unknown): k is CoachReason => typeof k === "string" && Object.hasOwn(WEIGHT, k);

const laneOf = (p: PlayerState): Lane | undefined => LANE[p.position?.toUpperCase() ?? ""];
const nameOf = (p: PlayerState) => p.champion?.name ?? p.championName;
const faceOf = (p: PlayerState) => ({ name: nameOf(p), icon: p.champion?.icon ?? "" });

export function watchDeaths(prev: LaneWatch, snap: Pick<GameSnapshot, "gameTime" | "allies" | "enemies">): LaneWatch {
  const now = snap.gameTime;
  const known = now < prev.time ? {} : prev.back;
  const back: LaneWatch["back"] = {};
  for (const p of [...snap.allies, ...snap.enemies]) {
    const was = known[p.riotId];
    if (p.dead) {
      const at = now + (p.respawnIn ?? 0);
      back[p.riotId] = was !== undefined && Math.abs(was - at) <= SAME_DEATH ? was : at;
    } else if (was !== undefined && now - was < FORGET_AFTER) back[p.riotId] = Math.min(was, now);
  }
  return { time: now, back };
}

const percent = (sum: number) => Math.min(95, Math.max(5, Math.round(20 / (1 + Math.exp(-sum))) * 5));

const cannonInLane = (now: number) => {
  const since = (now - CANNON.first) % CANNON.every;
  return now >= CANNON.first && since >= CANNON.inLane[0] && since <= CANNON.inLane[1];
};

export function laneCoach(snap: GameSnapshot, { watch, lead, canBuy, habits }: CoachInput): LaneCoach | undefined {
  const now = snap.gameTime;
  const lane = laneOf(snap.me);
  const goals = objectives(snap);
  if (!goals || !lane || snap.me.dead || snap.meUnknown || now < WAVES_MEET) return undefined;

  const laning = now < LANING_ENDS;
  const foes = snap.enemies.filter((p) => laneOf(p) === lane).sort((a, b) => Number(b.position === snap.me.position) - Number(a.position === snap.me.position));
  const down = snap.enemies.filter((p) => p.dead && watch.back[p.riotId]! - now > STILL_DEAD);
  const inLaneAt = (p: PlayerState) => (watch.back[p.riotId] ?? -Infinity) + WALK[lane];
  const away = (p: PlayerState) => inLaneAt(p) - now;
  const gone = foes.filter((p) => away(p) >= FREE).sort((a, b) => away(a) - away(b));
  const returning = foes.filter((p) => away(p) < FREE && away(p) > -JUST_BACK);
  const present = foes.filter((p) => !gone.includes(p));
  const ours = 1 + snap.allies.filter((p) => laneOf(p) === lane && away(p) < FREE).length;
  const goal = goals.timers.find((x) => !x.up && x.at - now <= GOAL_SOON && GOALS[lane].includes(x.id));
  const teamDown = !laning && down.length >= TEAM_DOWN;
  if (!teamDown && (!foes.length || (!laning && !gone.length && !goal))) return undefined;

  const found: Array<CoachNote & { weight: number }> = [];
  const add = (k: CoachReason, more: Partial<CoachNote> = {}, extra = 0) => found.push({ k, side: WEIGHT[k] + extra > 0 ? "push" : "freeze", weight: WEIGHT[k] + extra, ...more });

  if (teamDown) add("team-down", { count: down.length });
  if (foes.length && !present.length) add("empty", {}, away(gone[0]!) >= LONG_FREE ? LONG_FREE_BONUS : 0);
  else if (gone.length && ours > present.length) add("outnumber", { name: nameOf(present[0]!) });
  if (returning.length) add("back-soon", { name: nameOf(returning[0]!) });
  if (laning && ours < present.length) add("outnumbered");
  if (down.some((p) => p.position?.toUpperCase() === "JUNGLE")) add("jungler-dead");
  if (goal) add("objective", { objective: goal.id });
  if (canBuy) add("spend");
  if (present.length && snap.health !== undefined && snap.health < LOW_HEALTH) add("low-health");
  if (laning && present.length) {
    const edge = lead ? lead.gold / GOLD_PER_LEVEL + lead.level : 0;
    if (edge >= 1) add("ahead", { name: nameOf(foes[0]!) });
    else if (edge <= -1) add("behind");
    if (cannonInLane(now)) add("cannon");
  }
  if (!found.length) add("even");
  const known = found.flatMap((n) => habits?.[n.k] ?? []).sort((a, b) => a.shift - b.shift);
  const habit = Math.max(-HABIT_MAX, Math.min(HABIT_MAX, known.reduce((sum, h) => sum + h.shift, 0)));
  if (habit <= -HABIT_COUNTS) add("risky", { count: known[0]!.deaths }, habit);
  else if (habit >= HABIT_COUNTS) add("strong", {}, habit);

  const push = percent(found.reduce((sum, n) => sum + n.weight, 0));
  found.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const best = push >= 50 ? "push" : "freeze";
  const lead1 = found.find((n) => n.side === best) ?? found[0]!;
  const other = found.find((n) => n.side !== lead1.side) ?? found.find((n) => n !== lead1);
  const notes = [lead1, ...(other ? [other] : [])].map(({ weight: _, ...note }) => note);

  if (teamDown && !gone.length) {
    const first = [...down].sort((a, b) => watch.back[a.riotId]! - watch.back[b.riotId]!)[0]!;
    return { push, status: "team", who: faceOf(first), count: down.length, until: Math.round(watch.back[first.riotId]!), notes };
  }
  const who = returning[0] ?? gone[0] ?? foes[0]!;
  const status = returning.length ? "returning" : gone.length ? "dead" : "lane";
  return { push, status, who: faceOf(who), ...(status === "lane" ? {} : { until: Math.round(inLaneAt(who)) }), notes };
}
