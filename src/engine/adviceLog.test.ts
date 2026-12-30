import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { MAX_ADVICE, adviceRecord, checkAdvice, logAdvice, type AdviceCall } from "./adviceLog";
import { normalizeTimeline, type GameTimeline } from "./timeline";
import type { MatchRecord } from "./types";

const data = makeFixtureStaticData();
const legendary = [...data.items.values()].filter((i) => i.traits?.legendary).map((i) => i.id);
const [a, b, c, d] = legendary;
const line = (advice: AdviceCall[], items: GameTimeline["items"]): GameTimeline => ({ samples: [], items, levels: [], advice });

describe("the advice log", () => {
  it("only grows when the advice changes, small changes at most every 10 seconds", () => {
    let calls = logAdvice([], [], 5);
    expect(calls).toEqual([]);
    calls = logAdvice(calls, [a, b, c], 100);
    expect(logAdvice(calls, [a, b, c], 200)).toBe(calls);
    expect(logAdvice(calls, [a, c, b], 105)).toBe(calls);
    expect(logAdvice(calls, [a, c, b], 111)).toHaveLength(2);
    expect(logAdvice(calls, [b, a, c], 101)).toHaveLength(2);
    expect(logAdvice(calls, [], 101)).toHaveLength(2);
  });

  it("stops at its limit", () => {
    const calls = Array.from({ length: 300 }, (_, i) => i).reduce<AdviceCall[]>((list, i) => logAdvice(list, [i % 2 ? a : b], i), []);
    expect(calls).toHaveLength(MAX_ADVICE);
  });

  it("judges a purchase by the advice before it, not by the one it caused", () => {
    const checks = checkAdvice(line([{ t: 100, top: [a, b, c] }, { t: 600, top: [b, c, d] }, { t: 900, top: [a, c, b] }], [{ t: 600, itemId: a }, { t: 900, itemId: d }, { t: 1200, itemId: 1001 }, { t: 1300, itemId: b }]), data);
    expect(checks.map((x) => x.followed)).toEqual(["first", "listed", "listed"]);
    expect(checkAdvice(line([{ t: 100, top: [a] }], [{ t: 200, itemId: d }]), data)[0].followed).toBe("own");
  });

  it("says nothing without advice before it, or in older games", () => {
    expect(checkAdvice(line([{ t: 500, top: [a] }], [{ t: 400, itemId: a }]), data)).toEqual([]);
    expect(checkAdvice(line([{ t: 100, top: [] }], [{ t: 400, itemId: a }]), data)).toEqual([]);
    expect(checkAdvice({ samples: [], items: [{ t: 400, itemId: a }], levels: [] }, data)).toEqual([]);
  });

  it("survives saving, without broken entries", () => {
    const saved = { ...line([{ t: 100, top: [a, b, c, d] }], [{ t: 400, itemId: a }]), advice: [{ t: 100, top: [a, b, c, d] }, { t: -1, top: [a] }, { t: 5, top: ["x"] }] };
    expect(normalizeTimeline(saved)?.advice).toEqual([{ t: 100, top: [a, b, c] }]);
  });

  it("compares the games where you followed it with the others", () => {
    const game = (i: number, bought: number, result: "Win" | "Lose"): MatchRecord => ({ id: `${i}`, date: "2026-01-01T00:00:00Z", champion: "Jinx", result, kills: 0, deaths: 0, assists: 0, durationSec: 1800, items: [], augments: [], enemies: [], gameMode: "CLASSIC", timeline: line([{ t: 1, top: [a] }], [1, 2, 3].map((n) => ({ t: n * 300, itemId: bought }))) });
    const games = [game(1, a, "Win"), game(2, a, "Win"), game(3, a, "Lose"), game(4, b, "Lose"), game(5, b, "Win")];
    expect(adviceRecord(games, data)).toEqual({ followed: { games: 3, wins: 2 }, own: { games: 2, wins: 1 } });
    expect(adviceRecord(games.slice(1), data)).toBeUndefined();
  });
});
