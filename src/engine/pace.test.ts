import { describe, expect, it } from "vitest";
import { paceAt, usualPace } from "./pace";
import type { MatchRecord } from "./types";

const game = (id: number, champion: string, csPerMin: number, minutes: number, more: Partial<MatchRecord> = {}) =>
  ({
    id: String(id),
    date: `2026-01-${String(id).padStart(2, "0")}T00:00:00Z`,
    champion,
    durationSec: minutes * 60,
    gameMode: "CLASSIC",
    timeline: { samples: Array.from({ length: minutes * 2 }, (_, i) => ({ t: (i + 1) * 30, cs: ((i + 1) / 2) * csPerMin, itemGold: (i + 1) * 100 })), items: [], levels: [] },
    ...more,
  }) as unknown as MatchRecord;

describe("your usual pace", () => {
  it("reads between two samples and never past the last one", () => {
    const points = [
      { t: 60, cs: 4, gold: 500 },
      { t: 120, cs: 10, gold: 700 },
    ];
    expect(paceAt(points, 90)).toEqual({ t: 90, cs: 7, gold: 600 });
    expect(paceAt(points, 60)).toEqual({ t: 60, cs: 4, gold: 500 });
    expect(paceAt(points, 121)).toBeUndefined();
    expect(paceAt(points, 10)).toBeUndefined();
  });

  it("averages your games on the champion", () => {
    const pace = usualPace([game(1, "Jinx", 6, 30), game(2, "Jinx", 8, 30), game(3, "Jinx", 7, 30), game(4, "Vayne", 1, 30)], "Jinx", "sr")!;
    expect(pace).toMatchObject({ games: 3, champion: true });
    expect(pace.usual.find((p) => p.t === 600)?.cs).toBe(70);
  });

  it("falls back to all your games with a new champion", () => {
    const pace = usualPace([game(1, "Jinx", 6, 30), game(2, "Ezreal", 8, 30), game(3, "Vayne", 7, 30)], "Ashe", "sr")!;
    expect(pace).toMatchObject({ games: 3, champion: false });
  });

  it("stops where fewer than three games got that far", () => {
    const pace = usualPace([game(1, "Jinx", 6, 20), game(2, "Jinx", 8, 30), game(3, "Jinx", 7, 40)], "Jinx", "sr")!;
    expect(pace.usual.at(-1)?.t).toBe(20 * 60);
  });

  it("never drops when the shorter games end", () => {
    const games = [...[1, 2, 3, 4, 5].map((i) => game(i, "Jinx", 9, 25)), ...[6, 7, 8].map((i) => game(i, "Jinx", 4, 40))];
    const { usual } = usualPace(games, "Jinx", "sr")!;
    expect(usual.at(-1)?.t).toBe(40 * 60);
    expect(usual.every((p, i) => !i || p.cs >= usual[i - 1]!.cs)).toBe(true);
  });

  it("leaves out remakes and games it joined late", () => {
    const others = [1, 2, 3, 4].map((i) => game(i, "Ahri", 6, 30));
    const late = game(7, "Jinx", 6, 30);
    late.timeline!.samples = late.timeline!.samples.filter((s) => s.t >= 300);
    const own = [game(5, "Jinx", 6, 30), game(6, "Jinx", 6, 30)];
    for (const odd of [late, game(7, "Jinx", 6, 3)]) expect(usualPace([...others, ...own, odd], "Jinx", "sr")).toMatchObject({ games: 6, champion: false });
  });

  it("doesn't hold a support to a laner's farm", () => {
    const bot = [1, 2, 3].map((i) => game(i, "Jinx", 7, 30, { role: "bot" }));
    const old = [4, 5, 6].map((i) => game(i, "Jinx", 7, 30));
    expect(usualPace([...bot, ...old], "Leona", "sr", "support")).toBeUndefined();
    expect(usualPace([...bot, ...old], "Ashe", "sr", "bot")?.games).toBe(6);
    const support = [7, 8, 9].map((i) => game(i, "Lulu", 1, 30));
    expect(usualPace([...bot, ...support], "Lulu", "sr", "support")).toMatchObject({ games: 3, champion: true });
    expect(usualPace([...bot, ...support], "Ashe", "sr", "bot")?.games).toBe(3);
    expect(usualPace(bot, "Ashe", "sr", "mid")).toBeUndefined();
  });

  it("needs three recorded games in the same mode", () => {
    expect(usualPace([game(1, "Jinx", 6, 30), game(2, "Jinx", 6, 30)], "Jinx", "sr")).toBeUndefined();
    expect(usualPace([1, 2, 3].map((i) => game(i, "Jinx", 6, 30, { gameMode: "ARAM" })), "Jinx", "sr")).toBeUndefined();
  });
});
