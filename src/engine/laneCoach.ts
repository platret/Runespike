import { dives } from "./counterPicks";
import { objectives, type ObjectiveId, type Objectives, type TeamBuff } from "./objectives";
import type { Habits } from "./coachLog";
import type { GameSnapshot, PlayerState } from "./types";

export type CoachReason =
  | "empty"
  | "outnumber"
  | "jungler-dead"
  | "team-down"
  | "hunter-dead"
  | "hunted"
  | "shorthanded"
  | "buff"
  | "their-buff"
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
  status: "dead" | "returning" | "lane" | "team" | "map";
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
  buffs?: TeamBuff[];
  habits?: Habits;
}

export type Lane = "top" | "mid" | "bot";

export const NO_WATCH: LaneWatch = { time: 0, back: {} };

const LANE: Record<string, Lane> = { TOP: "top", MIDDLE: "mid", BOTTOM: "bot", UTILITY: "bot" };
const WALK: Record<Lane, number> = { top: 25, mid: 18, bot: 25 };
export const GOALS: Record<Lane, ObjectiveId[]> = { top: ["grubs", "herald"], mid: ["dragon", "grubs", "herald"], bot: ["dragon"] };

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
export const LOW_HEALTH = 0.35;
const FED = 3;
const FED_EXTRA = -0.5;
const GOLD_PER_LEVEL = 500;
const CANNON = { first: 90, every: 90, inLane: [25, 55] } as const;

const WEIGHT: Record<CoachReason, number> = {
  empty: 1.5,
  outnumber: 1,
  "jungler-dead": 0.6,
  "team-down": 1.4,
  "hunter-dead": 0.9,
  hunted: -0.4,
  shorthanded: -1.3,
  buff: 1.2,
  "their-buff": -1,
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

export const laneOf = (p: PlayerState): Lane | undefined => LANE[p.position?.toUpperCase() ?? ""];
const nameOf = (p: PlayerState) => p.champion?.name ?? p.championName;
const faceOf = (p: PlayerState) => ({ name: nameOf(p), icon: p.champion?.icon ?? "" });

export function watchDeaths(prev: LaneWatch, snap: Pick<GameSnapshot, "gameTime" | "me" | "allies" | "enemies">): LaneWatch {
  const now = snap.gameTime;
  const known = now < prev.time ? {} : prev.back;
  const back: LaneWatch["back"] = {};
  for (const p of [snap.me, ...snap.allies, ...snap.enemies]) {
    const was = known[p.riotId];
    if (p.dead) {
      const at = now + (p.respawnIn ?? 0);
      back[p.riotId] = was !== undefined && Math.abs(was - at) <= SAME_DEATH ? was : at;
    } else if (was !== undefined && now - was < FORGET_AFTER) back[p.riotId] = Math.min(was, now);
  }
  return { time: now, back };
}

export const percent = (sum: number) => Math.min(95, Math.max(5, Math.round(20 / (1 + Math.exp(-sum))) * 5));

const cannonInLane = (now: number) => {
  const since = (now - CANNON.first) % CANNON.every;
  return now >= CANNON.first && since >= CANNON.inLane[0] && since <= CANNON.inLane[1];
};

export function topNotes<T extends { side: string; weight: number }>(found: T[], best: T["side"]): Array<Omit<T, "weight">> {
  const sorted = [...found].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  const lead = sorted.find((n) => n.side === best) ?? sorted[0]!;
  const other = sorted.find((n) => n.side !== lead.side) ?? sorted.find((n) => n !== lead);
  return [lead, ...(other ? [other] : [])].map(({ weight: _, ...note }) => note);
}

type Found = CoachNote & { weight: number };

function collect() {
  const found: Found[] = [];
  const add = (k: CoachReason, more: Partial<CoachNote> = {}, extra = 0) => found.push({ k, side: WEIGHT[k] + extra > 0 ? "push" : "freeze", weight: WEIGHT[k] + extra, ...more });
  return { found, add };
}

function verdict(reasons: Found[], habits?: Habits): Pick<LaneCoach, "push" | "notes"> {
  const { found, add } = collect();
  found.push(...reasons);
  const known = found.flatMap((n) => habits?.[n.k] ?? []).sort((a, b) => a.shift - b.shift);
  const habit = Math.max(-HABIT_MAX, Math.min(HABIT_MAX, known.reduce((sum, h) => sum + h.shift, 0)));
  if (habit <= -HABIT_COUNTS) add("risky", { count: known[0]!.deaths }, habit);
  else if (habit >= HABIT_COUNTS) add("strong", {}, habit);

  const push = percent(found.reduce((sum, n) => sum + n.weight, 0));
  return { push, notes: topNotes(found, push >= 50 ? "push" : "freeze") };
}

export const laningOver = (snap: GameSnapshot, lane: Lane) => snap.gameTime >= LANING_ENDS || (lane === "bot" && !!snap.events?.some((e) => e.kind === "tower" && e.lane === "bot"));
const isLow = (snap: GameSnapshot) => snap.health !== undefined && snap.health < LOW_HEALTH;
const isDown = (p: PlayerState, { back, time }: LaneWatch) => !!p.dead && back[p.riotId]! - time > STILL_DEAD;
export const isJungler = (p: PlayerState) => p.position?.toUpperCase() === "JUNGLE";
const hunts = (p: PlayerState) => isJungler(p) || (p.position?.toUpperCase() !== "UTILITY" && !!p.champion && dives(p.champion));
const killLead = (p: PlayerState) => p.kills - p.deaths;

export const isMapCall = ({ status }: Pick<LaneCoach, "status">) => status === "map" || status === "team";

function mapCoach(snap: GameSnapshot, goals: Objectives, { watch, canBuy, habits, buffs = goals.buffs }: CoachInput): LaneCoach | undefined {
  const backAt = (p: PlayerState) => watch.back[p.riotId]!;
  const down = snap.enemies.filter((p) => isDown(p, watch)).sort((a, b) => backAt(a) - backAt(b));
  const lost = snap.allies.filter((p) => isDown(p, watch));
  const caught = down.filter(hunts).at(-1);
  const hunter = snap.enemies.filter((p) => hunts(p) && !down.includes(p)).sort((a, b) => killLead(b) - killLead(a))[0];
  const goal = goals.timers.find((x) => !x.up && x.at - snap.gameTime <= GOAL_SOON);
  const ours = buffs.find((b) => b.ally);
  const theirs = buffs.find((b) => !b.ally);
  const teamDown = down.length >= TEAM_DOWN && down.length > lost.length;
  const shorthanded = lost.length >= TEAM_DOWN && lost.length > down.length;
  if (!teamDown && !shorthanded && !caught && !goal && !ours && !theirs) return undefined;

  const { found, add } = collect();
  if (teamDown) add("team-down", { count: down.length });
  if (shorthanded) add("shorthanded", { count: lost.length });
  if (caught) add("hunter-dead", { name: nameOf(caught) });
  if (hunter) add("hunted", { name: nameOf(hunter) }, killLead(hunter) >= FED ? FED_EXTRA : 0);
  if (ours) add("buff", { objective: ours.id });
  if (theirs) add("their-buff", { objective: theirs.id });
  if (goal) add("objective", { objective: goal.id });
  if (canBuy) add("spend");
  if (isLow(snap) && down.length < snap.enemies.length) add("low-health");

  const call = verdict(found, habits);
  if (teamDown) return { ...call, status: "team", who: faceOf(down[0]!), count: down.length, until: Math.round(backAt(down[0]!)) };
  return { ...call, status: "map", who: faceOf(caught ?? snap.me), ...(caught ? { until: Math.round(backAt(caught)) } : {}) };
}

export function laneCoach(snap: GameSnapshot, input: CoachInput): LaneCoach | undefined {
  const { watch, lead, canBuy, habits } = input;
  const now = snap.gameTime;
  const lane = laneOf(snap.me);
  const goals = objectives(snap);
  if (!goals || !lane || snap.me.dead || snap.meUnknown || now < WAVES_MEET) return undefined;
  if (laningOver(snap, lane)) return mapCoach(snap, goals, input);

  const foes = snap.enemies.filter((p) => laneOf(p) === lane).sort((a, b) => Number(b.position === snap.me.position) - Number(a.position === snap.me.position));
  if (!foes.length) return undefined;
  const inLaneAt = (p: PlayerState) => (watch.back[p.riotId] ?? -Infinity) + WALK[lane];
  const here = Math.max(now, inLaneAt(snap.me));
  const away = (p: PlayerState) => inLaneAt(p) - here;
  const gone = foes.filter((p) => away(p) >= FREE).sort((a, b) => away(a) - away(b));
  const returning = foes.filter((p) => away(p) < FREE && away(p) > -JUST_BACK);
  const present = foes.filter((p) => !gone.includes(p));
  const ours = 1 + snap.allies.filter((p) => laneOf(p) === lane && away(p) < FREE).length;
  const goal = goals.timers.find((x) => !x.up && x.at - now <= GOAL_SOON && GOALS[lane].includes(x.id));

  const { found, add } = collect();
  if (!present.length) add("empty", {}, away(gone[0]!) >= LONG_FREE ? LONG_FREE_BONUS : 0);
  else if (gone.length && ours > present.length) add("outnumber", { name: nameOf(present[0]!) });
  if (returning.length) add("back-soon", { name: nameOf(returning[0]!) });
  if (ours < present.length) add("outnumbered");
  if (snap.enemies.some((p) => isJungler(p) && isDown(p, watch))) add("jungler-dead");
  if (goal) add("objective", { objective: goal.id });
  if (canBuy) add("spend");
  if (present.length) {
    if (isLow(snap)) add("low-health");
    const edge = lead ? lead.gold / GOLD_PER_LEVEL + lead.level : 0;
    if (edge >= 1) add("ahead", { name: nameOf(foes[0]!) });
    else if (edge <= -1) add("behind");
    if (cannonInLane(now)) add("cannon");
  }
  if (!found.length) add("even");

  const who = returning[0] ?? gone[0] ?? foes[0]!;
  const status = returning.length ? "returning" : gone.length ? "dead" : "lane";
  return { ...verdict(found, habits), status, who: faceOf(who), ...(status === "lane" ? {} : { until: Math.round(inLaneAt(who)) }) };
}
