import type { GameSnapshot, ObjectiveEvent } from "./types";

export type ObjectiveId = "dragon" | "elder" | "grubs" | "herald" | "baron";

export interface ObjectiveTimer {
  id: ObjectiveId;
  at: number;
  up: boolean;
  leaves?: number;
}

export interface Objectives {
  timers: ObjectiveTimer[];
  dragons: { ally: number; enemy: number };
}

const MIN = 60;
const DRAGON = { first: 5 * MIN, respawn: 5 * MIN };
const ELDER_RESPAWN = 6 * MIN;
const BARON = { first: 20 * MIN, respawn: 6 * MIN };
const GRUBS = { first: 8 * MIN, leaves: 14 * MIN + 45 };
const HERALD = { first: 15 * MIN, leaves: 19 * MIN + 45 };
const SOUL = 4;

const last = (events: ObjectiveEvent[]) => events[events.length - 1]?.time;

export function objectives(snap: Pick<GameSnapshot, "gameMode" | "gameTime" | "loading" | "events" | "me">): Objectives | undefined {
  if (snap.gameMode !== "CLASSIC" || snap.loading) return undefined;
  const now = snap.gameTime;
  const of = (kind: ObjectiveEvent["kind"]) => (snap.events ?? []).filter((e) => e.kind === kind);
  const drakes = of("dragon");
  const elemental = drakes.filter((e) => !e.elder);
  const ally = elemental.filter((e) => e.team === snap.me.team).length;
  const enemy = elemental.filter((e) => e.team && e.team !== snap.me.team).length;
  const soul = ally >= SOUL || enemy >= SOUL;
  const timer = (id: ObjectiveId, at: number, leaves?: number): ObjectiveTimer => ({ id, at, up: now >= at, ...(leaves ? { leaves } : {}) });
  const lastDrake = last(drakes);
  const lastBaron = last(of("baron"));
  const timers = [timer(soul ? "elder" : "dragon", lastDrake === undefined ? DRAGON.first : lastDrake + (soul ? ELDER_RESPAWN : DRAGON.respawn))];
  if (now < GRUBS.leaves && of("grubs").length < 3) timers.push(timer("grubs", GRUBS.first, GRUBS.leaves));
  if (now < HERALD.leaves && !of("herald").length) timers.push(timer("herald", HERALD.first, HERALD.leaves));
  timers.push(timer("baron", lastBaron === undefined ? BARON.first : lastBaron + BARON.respawn));
  return { timers: timers.sort((a, b) => a.at - b.at), dragons: { ally, enemy } };
}
