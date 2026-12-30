import { describe, expect, it } from "vitest";
import { gamePhases } from "./phases";
import type { MatchRecord } from "./types";

const game = (id: number, minutes: number, deathsAt: number[] = [], more: Partial<MatchRecord> = {}) =>
  ({
    id: String(id),
    date: `2026-01-${String(id).padStart(2, "0")}T00:00:00Z`,
    gameMode: "CLASSIC",
    durationSec: minutes * 60,
    timeline: {
      samples: Array.from({ length: minutes * 2 }, (_, i) => {
        const t = (i + 1) * 30;
        return { t, level: 1, cs: Math.round(t / 10), kills: 0, deaths: deathsAt.filter((m) => m * 60 <= t).length, assists: 0, itemGold: t * 7, teamItemGold: t * 7, enemyItemGold: t * 6 };
      }),
      items: [],
      levels: [],
    },
    ...more,
  }) as unknown as MatchRecord;
const five = (minutes: number, deaths?: number[]) => [1, 2, 3, 4, 5].map((i) => game(i, minutes, deaths));

describe("phases of the game", () => {
  it("splits farming, deaths and gold by phase", () => {
    const { rows } = gamePhases(five(35, [20, 21, 22, 23]))!;
    expect(rows.map((r) => r.phase)).toEqual(["lane", "mid", "late"]);
    expect(rows.every((r) => Math.abs(r.csPerMin - 6) < 0.01)).toBe(true);
    expect(rows[1]!.deaths).toBeCloseTo(40 / 11);
    expect(rows[0]!.gold).toBe(14 * 60);
  });

  it("points at the phase where you die most", () => {
    expect(gamePhases(five(35, [20, 21, 22, 23]))?.risky).toMatchObject({ phase: "mid", rest: 0 });
    expect(gamePhases(five(35, [10, 20, 30]))?.risky).toBeUndefined();
  });

  it("leaves out phases your games didn't reach", () => {
    expect(gamePhases(five(20))?.rows.map((r) => r.phase)).toEqual(["lane", "mid"]);
  });

  it("needs five Rift games with a timeline", () => {
    expect(gamePhases(five(30).slice(1))).toBeUndefined();
    expect(gamePhases([1, 2, 3, 4, 5].map((i) => game(i, 30, [], { gameMode: "ARAM" })))).toBeUndefined();
  });
});
