import type { TeamBuff } from "./objectives";
import type { GameSnapshot, PlayerState } from "./types";

export type BuffWatch = Record<string, string[]>;

export interface HeldBuff extends TeamBuff {
  mine: boolean;
  holders: Array<{ name: string; icon: string }>;
}

type Teams = Pick<GameSnapshot, "me" | "allies" | "enemies">;

export const NO_BUFFS: BuffWatch = {};

const keyOf = ({ id, ends }: TeamBuff) => `${id}@${ends}`;
const teamOf = (snap: Teams, { ally }: TeamBuff): PlayerState[] => (ally ? [snap.me, ...snap.allies] : snap.enemies);

export function watchBuffs(prev: BuffWatch, snap: Teams, buffs: TeamBuff[]): BuffWatch {
  return Object.fromEntries(
    buffs.map((b) => {
      const dead = teamOf(snap, b).filter((p) => p.dead).map((p) => p.riotId);
      return [keyOf(b), [...new Set([...(prev[keyOf(b)] ?? []), ...dead])]];
    }),
  );
}

export function heldBuffs(watch: BuffWatch, snap: Teams, buffs: TeamBuff[]): HeldBuff[] {
  return buffs.flatMap((b) => {
    const left = teamOf(snap, b).filter((p) => !watch[keyOf(b)]?.includes(p.riotId));
    return left.length ? [{ ...b, mine: left.includes(snap.me), holders: left.map((p) => ({ name: p.champion?.name ?? p.championName, icon: p.champion?.icon ?? "" })) }] : [];
  });
}
