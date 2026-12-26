import { describe, expect, it } from "vitest";
import { goalResult, liveGoal, nextGoal, normalizeGoal } from "./goals";
import type { MatchRecord } from "./types";

const game = (i: number, extra: Partial<MatchRecord> = {}): MatchRecord => ({
  id: `g${i}`, date: new Date(2026, 0, i + 1).toISOString(), champion: "Jinx", result: "Win", kills: 6, deaths: 4, assists: 6, teamKills: 20, durationSec: 1800, cs: 225, items: [], augments: [], enemies: [], gameMode: "CLASSIC",
  ...extra,
});
const many = (n: number, extra: Partial<MatchRecord> = {}) => Array.from({ length: n }, (_, i) => game(i, extra));

describe("one goal for the next game", () => {
  it("waits for five full Rift games", () => {
    expect(nextGoal(many(4))).toBeUndefined();
    expect(nextGoal(many(8, { gameMode: "ARAM" }))).toBeUndefined();
    expect(nextGoal(many(8, { durationSec: 600 }))).toBeUndefined();
    expect(nextGoal(many(5))).toBeDefined();
  });

  it("picks what is furthest behind, one step above your own average", () => {
    expect(nextGoal(many(6, { deaths: 9 }))).toMatchObject({ kind: "deaths", target: 8, average: 9 });
    expect(nextGoal(many(6, { cs: 150 }))).toMatchObject({ kind: "cs", target: 5.4, average: 5 });
    expect(nextGoal(many(6, { kills: 2, assists: 3 }))).toMatchObject({ kind: "fights", target: 0.3 });
  });

  it("never asks a support to farm", () => {
    expect(nextGoal(many(6, { cs: 30 }))?.kind).not.toBe("cs");
    expect(nextGoal(many(6, { cs: 30 }), "cs")).toBeUndefined();
  });

  it("follows your choice, or stays quiet", () => {
    expect(nextGoal(many(6, { deaths: 9 }), "cs")?.kind).toBe("cs");
    expect(nextGoal(many(6), "vision")).toBeUndefined();
    expect(nextGoal(many(6, { stats: { visionScore: 15 } }), "vision")).toMatchObject({ target: 0.6 });
    expect(nextGoal(many(6), "off")).toBeUndefined();
  });

  it("remembers which of your last games met it, newest first", () => {
    const list = many(6, { deaths: 7 }).map((m, i) => ({ ...m, deaths: i === 5 ? 5 : 7, goal: { kind: "deaths" as const, target: 6 } }));
    expect(nextGoal(list, "deaths")?.met).toEqual([true, false, false, false, false]);
  });

  it("checks a finished game", () => {
    expect(goalResult(game(1, { goal: { kind: "deaths", target: 4 } }))).toMatchObject({ value: 4, met: true });
    expect(goalResult(game(1, { goal: { kind: "cs", target: 7.6 } }))).toMatchObject({ value: 7.5, met: false });
    expect(goalResult(game(1, { goal: { kind: "vision", target: 1 } }))).toBeUndefined();
    expect(goalResult(game(1))).toBeUndefined();
  });

  it("follows the goal while you play", () => {
    const now = { cs: 70, deaths: 2, share: 0.5, vision: 9, seconds: 600 };
    expect(liveGoal({ kind: "cs", target: 7 }, now)).toBe(7);
    expect(liveGoal({ kind: "deaths", target: 4 }, now)).toBe(2);
    expect(liveGoal({ kind: "fights", target: 0.6 }, now)).toBe(0.5);
    expect(liveGoal({ kind: "cs", target: 7 }, { ...now, seconds: 60 })).toBeUndefined();
  });

  it("drops broken stored goals", () => {
    expect(normalizeGoal({ kind: "cs", target: 7 })).toEqual({ kind: "cs", target: 7 });
    for (const bad of [null, "cs", {}, { kind: "x", target: 1 }, { kind: "cs", target: "7" }, { kind: "cs", target: -1 }]) expect(normalizeGoal(bad)).toBeUndefined();
  });
});
