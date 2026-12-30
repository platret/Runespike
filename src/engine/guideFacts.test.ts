import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { championProfile, championRecord } from "./guideFacts";
import { findChampion } from "./staticData";
import type { MatchRecord } from "./types";

const data = makeFixtureStaticData();
const c = (id: string) => findChampion(data, id)!;
let n = 0;
const game = (champion: string, result: "Win" | "Lose", date = "2026-11-20T10:00:00Z"): MatchRecord => ({
  id: String(n++),
  date,
  champion,
  result,
  kills: 4,
  deaths: 2,
  assists: 6,
  durationSec: 1200,
  items: [],
  augments: [],
  enemies: [],
  gameMode: "ARAM",
});

describe("champion profile", () => {
  it("derives strengths and weaknesses from the champion knowledge", () => {
    const tank = championProfile(c("Malphite"));
    expect(tank.strengths).toContain("Reliable engage to start fights on your terms");
    expect(tank.weaknesses).not.toContain("Squishy: dies quickly when caught");
    const adc = championProfile(c("Jinx"));
    expect(adc.peak).toBe("late");
    expect(adc.weaknesses).toContain("Squishy: dies quickly when caught");
    for (const p of [tank, adc]) {
      expect(p.strengths.length).toBeGreaterThan(0);
      expect(p.weaknesses.length).toBeGreaterThan(0);
      expect(p.weaknesses.length).toBeLessThanOrEqual(4);
    }
  });
});

describe("your record", () => {
  const history = [game("Ahri", "Win"), game("Ahri", "Lose", "2026-11-22T10:00:00Z"), game("Jinx", "Win")];
  it("sums games, wins and KDA per champion", () => {
    expect(championRecord(history, "Ahri")).toMatchObject({ games: 2, wins: 1, kills: 8, deaths: 4, assists: 12, last: "2026-11-22T10:00:00Z" });
    expect(championRecord(history, "Lux").games).toBe(0);
  });
});
