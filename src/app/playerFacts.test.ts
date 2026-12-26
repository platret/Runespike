import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import type { RecentGame } from "../engine/sources/opggProfile";
import { findChampion } from "../engine/staticData";
import { averageOn, latelyOf } from "./playerFacts";

const NOW = Date.UTC(2026, 11, 26, 20);
const HOUR = 3_600_000;
const jinx = findChampion(makeFixtureStaticData(), "Jinx")!;
const game = (hoursAgo: number, result: RecentGame["result"], more: Partial<RecentGame> = {}): RecentGame => ({
  result,
  champion: "Jinx",
  championKey: "Jinx",
  kills: 6,
  deaths: 3,
  assists: 9,
  queue: "SOLORANKED",
  playedAt: new Date(NOW - hoursAgo * HOUR).toISOString(),
  ...more,
});

describe("how someone is doing lately", () => {
  it("counts the last 12 hours and leaves remakes out", () => {
    const { today } = latelyOf([game(1, "WIN"), game(2, "REMAKE"), game(5, "LOSE"), game(13, "WIN")], NOW);
    expect(today).toEqual({ games: 2, wins: 1 });
  });

  it("only says a month when the games known go back that far", () => {
    expect(latelyOf([game(1, "WIN"), game(100, "LOSE")], NOW).last).toEqual({ games: 2, wins: 1, month: false });
    expect(latelyOf([game(1, "WIN"), game(100, "LOSE"), game(24 * 40, "WIN")], NOW).last).toEqual({ games: 2, wins: 1, month: true });
    expect(latelyOf([], NOW)).toEqual({ today: { games: 0, wins: 0 }, last: { games: 0, wins: 0, month: false } });
  });
});

describe("average score on a champion", () => {
  it("looks at that champion's games alone", () => {
    const games = [game(1, "WIN"), game(2, "LOSE", { kills: 3, deaths: 8 }), game(3, "WIN", { champion: "Lux", championKey: "Lux", kills: 30 })];
    expect(averageOn(games, jinx)).toEqual([4.5, 5.5, 9]);
    expect(averageOn(games.slice(2), jinx)).toBeUndefined();
  });
});
