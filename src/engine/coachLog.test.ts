import { describe, expect, it } from "vitest";
import { callAt, coachMemory, logCall, type CoachCall } from "./coachLog";
import type { CoachReason, LaneCoach } from "./laneCoach";
import type { MatchRecord } from "./types";

const coach = (push: number, ...why: CoachReason[]): Pick<LaneCoach, "push" | "notes" | "status"> => ({ status: "lane", push, notes: why.map((k) => ({ k, side: push >= 50 ? "push" : "freeze" })) });

const game = (i: number, coachCalls: CoachCall[], deaths: number[] = [], takedowns: number[] = [], extra: Partial<MatchRecord> = {}): MatchRecord => ({
  id: `g${i}`, date: new Date(2026, 0, i + 1).toISOString(), champion: "Jinx", result: "Win", kills: 0, deaths: deaths.length, assists: 0, durationSec: 1800, items: [], augments: [], enemies: [], gameMode: "CLASSIC",
  timeline: { samples: [], items: [], levels: [], coach: coachCalls, fights: { deaths: deaths.map((t) => ({ t })), takedowns } },
  ...extra,
});

describe("what the coach said", () => {
  it("is kept once a minute, sooner when the call changes, and without the learned notes", () => {
    let calls = logCall([], coach(80, "empty", "risky"), 100);
    expect(calls).toEqual([{ t: 100, push: 80, why: ["empty"] }]);
    expect(logCall(calls, coach(85, "empty"), 130)).toBe(calls);
    expect(logCall(calls, coach(20, "outnumbered"), 105)).toBe(calls);
    calls = logCall(calls, coach(20, "outnumbered"), 112);
    expect(calls).toHaveLength(2);
    expect(logCall(calls, coach(20, "outnumbered"), 172)).toHaveLength(3);
  });

  it("remembers whether it was about a lane or the whole map", () => {
    expect(logCall([], { ...coach(30, "their-buff"), status: "map" }, 1500)).toEqual([{ t: 1500, push: 30, why: ["their-buff"], map: true }]);
  });

  it("belongs to a death only within the next minute", () => {
    const calls: CoachCall[] = [{ t: 100, push: 80, why: ["empty"] }, { t: 200, push: 20, why: ["behind"] }];
    expect(callAt(calls, 99)).toBeUndefined();
    expect(callAt(calls, 150)?.push).toBe(80);
    expect(callAt(calls, 180)).toBeUndefined();
    expect(callAt(calls, 215)?.push).toBe(20);
    expect(callAt(undefined, 215)).toBeUndefined();
  });
});

describe("what the coach learns", () => {
  const calls: CoachCall[] = Array.from({ length: 20 }, (_, i) => ({ t: 60 + i * 60, push: i % 2 ? 80 : 40, why: [i % 2 ? "objective" : "even"] }));
  const objectives = calls.filter((c) => c.why[0] === "objective").map((c) => c.t + 30);

  it("needs five Rift games before it says anything", () => {
    const few = coachMemory([1, 2, 3, 4].map((i) => game(i, calls, objectives.slice(0, 4))));
    expect(few).toEqual({ games: 4, habits: {} });
    const aram = [1, 2, 3, 4, 5].map((i) => game(i, calls, objectives, [], { gameMode: "ARAM" }));
    expect(coachMemory(aram).games).toBe(0);
  });

  it("turns careful where you keep dying and bolder where you win fights", () => {
    const games = [1, 2, 3, 4, 5, 6].map((i) => game(i, calls, objectives.slice(0, 5), calls.filter((c) => c.why[0] === "even").map((c) => c.t + 20).slice(0, 5)));
    const { habits } = coachMemory(games);
    expect(habits.objective!.shift).toBeLessThan(-0.25);
    expect(habits.objective!.deaths).toBe(30);
    expect(habits.even!.shift).toBeGreaterThan(0.25);
  });

  it("stays out of it when nothing stands out", () => {
    const { habits } = coachMemory([1, 2, 3, 4, 5, 6].map((i) => game(i, calls)));
    expect(Object.values(habits).every((h) => Math.abs(h.shift) < 0.01)).toBe(true);
  });
});
