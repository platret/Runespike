import type { ChampionStats, WinStat } from "./types";

export interface ItemRate {
  winRate: number;
  games: number;
}

const ENOUGH_GAMES = 100;
const LAST_SLOT = 6;

const add = (list: WinStat[]): WinStat => list.reduce((s, x) => ({ games: s.games + x.games, wins: s.wins + x.wins }), { games: 0, wins: 0 });

function inThisSlot(stats: ChampionStats, finished: number[], id: number): WinStat {
  const slot = finished.length + 1;
  if (slot > 3) return add((stats.later ?? []).filter((l) => l.id === id && l.slot === Math.min(slot, LAST_SLOT)));
  return add((stats.builds ?? []).filter((b) => b.items[finished.length] === id && finished.every((f) => b.items.slice(0, finished.length).includes(f))));
}

export function itemRates(stats: ChampionStats | undefined, finished: number[], ids: number[]): Map<number, ItemRate> {
  if (stats?.source !== "opgg") return new Map();
  const rates = (of: (id: number) => WinStat | undefined) =>
    new Map(
      ids.flatMap((id): Array<[number, ItemRate]> => {
        const s = of(id);
        return s && s.games >= ENOUGH_GAMES ? [[id, { winRate: s.wins / s.games, games: s.games }]] : [];
      }),
    );
  const now = rates((id) => inThisSlot(stats, finished, id));
  return now.size >= 2 ? now : rates((id) => stats.items[id]);
}
