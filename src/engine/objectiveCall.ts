import { GOALS, LOW_HEALTH, isJungler, laneOf, laningOver, percent, topNotes, type LaneWatch } from "./laneCoach";
import { objectives, type ObjectiveId, type ObjectiveTimer, type TeamBuff } from "./objectives";
import type { GameSnapshot, PlayerState } from "./types";

export type CallReason = "numbers" | "no-smite" | "steal" | "items-ahead" | "items-behind" | "our-soul" | "their-soul" | "buff" | "their-buff" | "low-health" | "even";

export interface CallNote {
  k: CallReason;
  side: "take" | "leave";
  ours?: number;
  theirs?: number;
  gold?: number;
  objective?: ObjectiveId;
}

export interface ObjectiveCall {
  id: ObjectiveId;
  take: number;
  at: number;
  until?: number;
  notes: CallNote[];
}

export interface CallInput {
  watch: LaneWatch;
  teamLead?: number;
  buffs?: TeamBuff[];
}

const VALUE: ObjectiveId[] = ["elder", "baron", "dragon", "herald", "grubs"];
const LASTS: Record<ObjectiveId, number> = { elder: 25, baron: 25, dragon: 15, herald: 15, grubs: 15 };
const RISK: Record<ObjectiveId, number> = { elder: -0.2, baron: -0.6, dragon: 0, herald: 0, grubs: 0 };
const WALK = 20;
const SOON = 40;
const CLEAR = 70;
const SOUL_POINT = 3;
const REAL_LEAD = 1500;
const BIG_LEAD = 3000;
const PER_PLAYER = 0.7;
const WEIGHT = { "no-smite": 0.9, steal: -1.2, items: 0.8, "our-soul": 0.6, "their-soul": 0.6, buff: 0.6, "their-buff": -0.9, "low-health": -0.9 } as const;

type Found = CallNote & { weight: number };

function judge(snap: GameSnapshot, { id, at, up, leaves = Infinity }: ObjectiveTimer, dragons: { ally: number; enemy: number }, { watch, teamLead = 0, buffs = [] }: CallInput): ObjectiveCall | undefined {
  const start = Math.max(snap.gameTime, at);
  if (start + WALK + LASTS[id] > leaves) return undefined;
  const arrives = (p: PlayerState) => (watch.back[p.riotId] ?? -Infinity) + WALK;
  const isAway = (p: PlayerState) => arrives(p) - start >= LASTS[id];
  const team = [snap.me, ...snap.allies];
  const lost = team.filter(isAway);
  const gone = snap.enemies.filter(isAway);
  if (up ? !lost.length && !gone.length : at - snap.gameTime > SOON) return undefined;

  const found: Found[] = [];
  const add = (k: CallReason, weight: number, more: Partial<CallNote> = {}) => found.push({ k, side: weight > 0 ? "take" : "leave", weight, ...more });
  const ours = team.length - lost.length;
  const theirs = snap.enemies.length - gone.length;
  if (ours !== theirs) add("numbers", (ours - theirs) * PER_PLAYER, { ours, theirs });
  if (gone.some(isJungler)) add("no-smite", WEIGHT["no-smite"]);
  if (lost.some(isJungler)) add("steal", WEIGHT.steal);
  if (Math.abs(teamLead) >= REAL_LEAD) add(teamLead > 0 ? "items-ahead" : "items-behind", Math.max(-1, Math.min(1, teamLead / BIG_LEAD)) * WEIGHT.items, { gold: Math.abs(teamLead) });
  if (id === "dragon" && dragons.ally === SOUL_POINT) add("our-soul", WEIGHT["our-soul"]);
  if (id === "dragon" && dragons.enemy === SOUL_POINT) add("their-soul", WEIGHT["their-soul"]);
  for (const b of buffs) if (b.ends > start) add(b.ally ? "buff" : "their-buff", WEIGHT[b.ally ? "buff" : "their-buff"], { objective: b.id });
  if (snap.health !== undefined && snap.health < LOW_HEALTH) add("low-health", WEIGHT["low-health"]);

  const take = percent(found.reduce((sum, n) => sum + n.weight, RISK[id]));
  if (!found.length) add("even", 0);
  return { id, take, at, ...(gone.length ? { until: Math.round(Math.min(leaves, ...gone.map(arrives))) } : {}), notes: topNotes(found, take >= 50 ? "take" : "leave") };
}

export function objectiveCall(snap: GameSnapshot, input: CallInput): ObjectiveCall | undefined {
  const goals = objectives(snap);
  if (!goals || snap.ended || snap.me.dead || snap.meUnknown) return undefined;
  const lane = laneOf(snap.me);
  const mine = lane && !laningOver(snap, lane) ? GOALS[lane] : VALUE;
  const rank = (c: ObjectiveCall) => VALUE.indexOf(c.id);
  const calls = goals.timers
    .filter((x) => mine.includes(x.id))
    .flatMap((x) => judge(snap, x, goals.dragons, input) ?? [])
    .sort((a, b) => rank(a) - rank(b));
  return calls.find((c) => c.take >= CLEAR) ?? calls.filter((c) => c.take >= 50).sort((a, b) => b.take - a.take)[0] ?? calls[0];
}
