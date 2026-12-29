import { TIER_POSITIONS, type ChampionTierRow, type TierPosition } from "./sources/tierlists";
import type { Champion } from "./types";

export interface RoleSlot {
  champion: Champion;
  position?: TierPosition;
}

const UNSEEN = 0.01;

const TAG_ROLE: Record<string, TierPosition> = { Marksman: "adc", Support: "support", Mage: "mid", Assassin: "mid", Fighter: "top", Tank: "top" };

function roleShares(champion: Champion, rows: ChampionTierRow[]): Record<TierPosition, number> {
  const mine = rows.filter((r) => r.championKey === champion.id && r.position);
  const total = mine.reduce((s, r) => s + (r.pickRate ?? 0), 0);
  const usual = TAG_ROLE[champion.tags[0] ?? ""];
  return Object.fromEntries(
    TIER_POSITIONS.map((p) => {
      if (total > 0) return [p, Math.max(UNSEEN, (mine.find((r) => r.position === p)?.pickRate ?? 0) / total)];
      return [p, p === usual ? 0.6 : 0.1];
    }),
  ) as Record<TierPosition, number>;
}

const ROLE_SHARE = 1 / 3;

export function playsRole(champion: Champion, position: TierPosition, rows: ChampionTierRow[]): boolean {
  if (position === "adc" && !champion.archetype.startsWith("adc")) return false;
  return !rows.some((r) => r.championKey === champion.id && r.position) || roleShares(champion, rows)[position] >= ROLE_SHARE;
}

export interface Seat {
  champion?: Champion;
  role?: TierPosition;
}

export function seatRoles<T extends Seat>(seats: T[], rows: ChampionTierRow[]): T[] {
  const picked = seats.filter((s) => s.champion);
  const roles = guessRoles(
    picked.map((s) => ({ champion: s.champion!, position: s.role })),
    rows,
  );
  return seats.map((s) => ({ ...s, role: s.champion ? roles[picked.indexOf(s)] : s.role }));
}

export const laneOpponent = (seats: Seat[], role?: string): Champion | undefined => (role ? seats.find((s) => s.role === role)?.champion : undefined);

export function guessRoles(slots: RoleSlot[], rows: ChampionTierRow[]): TierPosition[] {
  const shares = slots.map((s) => roleShares(s.champion, rows));
  let best: TierPosition[] = [];
  let bestScore = -Infinity;
  const step = (i: number, used: TierPosition[], score: number) => {
    if (i === slots.length) {
      if (score > bestScore) {
        bestScore = score;
        best = used;
      }
      return;
    }
    const fixed = slots[i]!.position;
    for (const p of TIER_POSITIONS) {
      if (used.includes(p) || (fixed && fixed !== p)) continue;
      step(i + 1, [...used, p], score + Math.log(shares[i]![p]));
    }
  };
  step(0, [], 0);
  return best;
}
