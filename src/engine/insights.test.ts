import { describe, expect, it } from "vitest";
import { insights } from "./insights";
import type { MatchRecord } from "./types";

let n = 0;
const game = (o: Partial<MatchRecord> & { win: boolean }): MatchRecord => {
  const { win, ...rest } = o;
  n++;
  return { id: String(n), date: new Date(1_800_000_000_000 - n * 3_600_000).toISOString(), champion: "Vayne", result: win ? "Win" : "Lose", kills: 5, deaths: 5, assists: 5, durationSec: 1500, items: [], augments: [], enemies: [], gameMode: "CLASSIC", ...rest };
};
const kinds = (games: MatchRecord[]) => insights(games)?.list.map((i) => `${i.kind}:${i.tone}`);
const swap = (count: number, o: Partial<MatchRecord> = {}) => Array.from({ length: count }, (_, i) => game({ win: i % 2 === 0, ...o }));

describe("what stands out", () => {
  it("says nothing with too few games or when nothing differs", () => {
    expect(insights(swap(7))).toBeUndefined();
    expect(kinds(swap(20))).toEqual([]);
  });

  it("finds a streak and stops counting at the first other result", () => {
    const games = [game({ win: false }), game({ win: false }), game({ win: false }), game({ win: true }), ...swap(8)];
    expect(insights(games)?.list[0]).toEqual({ kind: "streak", tone: "bad", games: 3 });
  });

  it("needs five games and three more wins than losses (or the reverse) before it calls a champion strong or weak", () => {
    const strong = [true, false, true, true, true].map((win) => game({ win, champion: "Jinx" }));
    const weak = [false, true, false, false, false].map((win) => game({ win, champion: "Ezreal" }));
    const few = [true, false, true, true].map((win) => game({ win, champion: "Nilah" }));
    const close = [true, false, true, false, true].map((win) => game({ win, champion: "Sivir" }));
    const list = insights([...few, ...strong, ...weak, ...close])!.list.filter((i) => i.kind === "champion");
    expect(list).toEqual([
      { kind: "champion", tone: "good", champion: "Jinx", rate: 0.8, games: 5 },
      { kind: "champion", tone: "bad", champion: "Ezreal", rate: 0.2, games: 5 },
    ]);
  });

  it("compares farming, game length and deaths", () => {
    expect(kinds([...swap(10, { cs: 200 }), ...swap(10, { cs: 150 })])).toEqual(["farm:good"]);
    const long = [true, false, true, true, true, false, true, true].map((win) => game({ win, durationSec: 2100 }));
    const short = [false, true, false, false, false, true, false, false].map((win) => game({ win }));
    expect(kinds(long.flatMap((g, i) => [g, short[i]]))).toContain("length:good");
    expect(kinds(Array.from({ length: 12 }, (_, i) => game({ win: i % 2 === 0, deaths: i % 2 ? 9 : 4 })))).toEqual(["deaths:bad"]);
  });

  it("looks at one mode only, Summoner's Rift first", () => {
    const aram = swap(30, { gameMode: "ARAM" });
    expect(insights([...aram, ...swap(8)])?.mode).toBe("sr");
    expect(insights([...aram, ...swap(3)])).toMatchObject({ mode: "aram", games: 30 });
  });
});
