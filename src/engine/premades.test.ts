import { describe, expect, it } from "vitest";
import { premades } from "./premades";
import type { RecentGame } from "./sources/opggProfile";

const game = (hour: number, result: RecentGame["result"] = "WIN", queue = "SOLORANKED"): RecentGame => ({
  result,
  champion: "Vayne",
  championKey: "Vayne",
  kills: 1,
  deaths: 1,
  assists: 1,
  queue,
  playedAt: new Date(Date.UTC(2026, 11, 1, hour)).toISOString(),
});
const player = (id: string, ...recent: RecentGame[]) => ({ id, recent });

describe("premades", () => {
  it("finds two teammates who keep playing the same games", () => {
    const team = [player("A", game(1), game(2, "LOSE"), game(3)), player("B", game(1), game(9), game(3)), player("C", game(5))];
    expect(premades(team)).toEqual([{ members: ["A", "B"], games: 2 }]);
  });

  it("doesn't take one shared game, or games on opposite teams, for a duo", () => {
    expect(premades([player("A", game(1), game(2)), player("B", game(1), game(7))])).toEqual([]);
    expect(premades([player("A", game(1), game(2)), player("B", game(1, "LOSE"), game(2, "LOSE"))])).toEqual([]);
  });

  it("joins pairs into one group and keeps two groups apart", () => {
    const ab = [game(1), game(2), game(3)];
    const bc = [game(4), game(5)];
    const de = [game(6), game(7)];
    expect(premades([player("A", ...ab), player("B", ...ab, ...bc), player("C", ...bc), player("D", ...de), player("E", ...de)])).toEqual([
      { members: ["A", "B", "C"], games: 3 },
      { members: ["D", "E"], games: 2 },
    ]);
  });

  it("ignores games without a time", () => {
    const old = { ...game(1), playedAt: undefined };
    expect(premades([player("A", old, old), player("B", old, old)])).toEqual([]);
  });
});
