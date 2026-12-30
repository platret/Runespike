import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { gradeForm, gradeGame, letterOf, usualMarks } from "./grades";
import type { MatchPlayer, MatchRecord } from "./types";

const data = makeFixtureStaticData();
const team = (mine: number): MatchPlayer[] => [
  { ch: "Jinx", t: 100, me: 1, dmg: mine },
  { ch: "Garen", t: 100, dmg: 100_000 - mine },
  { ch: "Ahri", t: 200, dmg: 999_999 },
];
const game = (more: Partial<MatchRecord> = {}): MatchRecord => ({
  id: "a",
  date: "2026-01-01T00:00:00Z",
  champion: "Jinx",
  result: "Win",
  kills: 6,
  deaths: 6,
  assists: 6,
  durationSec: 1800,
  items: [],
  augments: [],
  enemies: [],
  gameMode: "CLASSIC",
  role: "bot",
  cs: 198,
  teamKills: 25,
  ...more,
});
const mark = (m: MatchRecord, area: string) => gradeGame(m, data)?.marks.find((x) => x.area === area);

describe("report card", () => {
  it("gives a B for typical numbers and an S for great ones", () => {
    expect(gradeGame(game(), data)).toMatchObject({ role: "bot", score: 50, letter: "B" });
    expect(gradeGame(game({ cs: 258, deaths: 3, kills: 11 }), data)).toMatchObject({ score: 90, letter: "S" });
  });

  it("never goes past 0 or 100", () => {
    expect(mark(game({ deaths: 0 }), "survival")?.score).toBe(100);
    expect(mark(game({ deaths: 20 }), "survival")).toMatchObject({ score: 0, letter: "D" });
    expect(mark(game({ cs: 600 }), "farm")).toMatchObject({ score: 100, letter: "S" });
  });

  it("uses the damage share of your own team", () => {
    expect(mark(game({ players: team(25_000) }), "damage")).toMatchObject({ value: 0.25, letter: "B" });
    expect(mark(game({ players: team(25_000).slice(0, 1).concat({ ch: "Garen", t: 100 }) }), "damage")).toBeUndefined();
  });

  it("asks different things of a support", () => {
    const support = gradeGame(game({ role: "support", cs: 30, stats: { visionScore: 54 } }), data)!;
    expect(support.marks.map((m) => m.area)).toEqual(["fights", "survival", "vision"]);
    expect(support.marks.at(-1)).toMatchObject({ value: 1.8, letter: "B" });
  });

  it("takes the role from the champion in older games", () => {
    expect(gradeGame(game({ role: undefined }), data)?.role).toBe("bot");
    expect(gradeGame(game({ role: undefined, champion: "Leona", cs: 30 }), data)?.role).toBe("support");
  });

  it("only grades full Rift games", () => {
    expect(gradeGame(game({ gameMode: "ARAM" }), data)).toBeUndefined();
    expect(gradeGame(game({ durationSec: 600 }), data)).toBeUndefined();
    expect(gradeGame(game({ cs: undefined, teamKills: undefined }), data)).toBeUndefined();
  });

  it("knows the letters", () => {
    expect([90, 89, 70, 45, 25, 24].map(letterOf)).toEqual(["S", "A", "A", "B", "C", "D"]);
  });
});

describe("strengths and weak spots", () => {
  const days = (n: number, more: Partial<MatchRecord>) => Array.from({ length: n }, (_, i) => game({ id: `${i}`, date: `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`, ...more }));

  it("needs five graded games", () => {
    expect(gradeForm(days(4, {}), data)).toBeUndefined();
    expect(gradeForm(days(5, {}), data)?.games).toBe(5);
  });

  it("names the best and the weakest area when they're apart", () => {
    expect(gradeForm(days(6, { cs: 258, deaths: 9 }), data)).toMatchObject({ best: "farm", weakest: "survival" });
    const even = gradeForm(days(6, {}), data)!;
    expect([even.best, even.weakest]).toEqual([undefined, undefined]);
  });

  it("only looks at the latest twenty games", () => {
    const old = days(10, { cs: 60 });
    const recent = Array.from({ length: 20 }, (_, i) => game({ id: `n${i}`, date: `2026-02-${String(i + 1).padStart(2, "0")}T00:00:00Z`, cs: 258 }));
    expect(gradeForm([...old, ...recent], data)?.areas.find((a) => a.area === "farm")?.score).toBe(90);
  });
});

describe("usualMarks by role", () => {
  it("leaves out games of the same champion in another role", () => {
    const before = (role: MatchRecord["role"]) => [1, 2, 3].map((d) => game({ id: `${role}${d}`, date: `2025-12-0${d}T00:00:00Z`, role, stats: { visionScore: 70 } }));
    const now = game({ role: "mid", stats: { visionScore: 21 } });
    expect(usualMarks(now, before("support"), null)).toEqual({});
    expect(usualMarks(now, before("mid"), null).vision).toBeCloseTo(70 / 30);
  });
});
