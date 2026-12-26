import { describe, expect, it } from "vitest";
import { itemRates } from "./itemRates";
import type { ChampionStats } from "./types";

const stats: ChampionStats = {
  source: "opgg",
  games: 10_000,
  wins: 5_000,
  items: { 1: { games: 5000, wins: 2750 }, 2: { games: 4000, wins: 2000 }, 9: { games: 40, wins: 30 } },
  builds: [
    { items: [1, 2, 3], games: 1000, wins: 550 },
    { items: [1, 4, 3], games: 400, wins: 240 },
    { items: [2, 1, 3], games: 600, wins: 300 },
  ],
  later: [
    { slot: 4, id: 7, games: 300, wins: 180 },
    { slot: 4, id: 8, games: 200, wins: 110 },
    { slot: 5, id: 7, games: 150, wins: 96 },
  ],
};
const read = (finished: number[], ids: number[]) => Object.fromEntries([...itemRates(stats, finished, ids)].map(([id, r]) => [id, Math.round(r.winRate * 1000) / 10]));

describe("the win rate shown next to an item", () => {
  it("is for the slot you are buying now", () => {
    expect(read([], [1, 2])).toEqual({ 1: 56.4, 2: 50 });
    expect(read([1], [2, 4])).toEqual({ 2: 55, 4: 60 });
    expect(read([1, 2, 3], [7, 8])).toEqual({ 7: 60, 8: 55 });
  });

  it("never mixes slot numbers and overall numbers in one list", () => {
    expect(read([5], [1, 2])).toEqual({ 1: 55, 2: 50 });
    expect(read([1, 2, 3, 4], [1, 2, 7])).toEqual({ 1: 55, 2: 50 });
  });

  it("stays away when there are too few games or no OP.GG numbers", () => {
    expect(read([], [9])).toEqual({});
    expect(itemRates(undefined, [], [1]).size).toBe(0);
    expect(itemRates({ ...stats, source: "personal" }, [], [1]).size).toBe(0);
  });
});
