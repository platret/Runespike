import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { foeValues, gradeGame } from "./grades";
import { parseHistoryImport } from "./history";
import { normalizePeers, peersOf, spread } from "./peers";
import type { RecentGame } from "./sources/opggProfile";
import type { MatchRecord } from "./types";

const past = (over: Partial<RecentGame> = {}): RecentGame => ({ result: "WIN", champion: "X", championKey: "X", kills: 6, deaths: 3, assists: 6, queue: "SOLORANKED", position: "ADC", cs: 150, durationSec: 1800, vision: 30, ...over });
const times = (n: number, over?: Partial<RecentGame>) => Array.from({ length: n }, () => past(over));
const game = (more: Partial<MatchRecord> = {}): MatchRecord => ({ id: "a", date: "2026-01-01T00:00:00.000Z", champion: "Jinx", result: "Win", kills: 6, deaths: 6, assists: 6, durationSec: 1800, items: [], augments: [], enemies: [], gameMode: "CLASSIC", role: "bot", cs: 198, teamKills: 25, ...more });
const data = makeFixtureStaticData();

describe("players of your lobbies", () => {
  it("count per role, without remakes, ARAM or short games", () => {
    const peers = peersOf([[...times(4), past({ position: "TOP", cs: 900 }), past({ queue: "ARAM", cs: 900 }), past({ result: "REMAKE", cs: 900 }), past({ durationSec: 300, cs: 900 })]], "ADC");
    expect(peers).toEqual({ farm: { n: 4, mean: 5, sq: 25 }, survival: { n: 4, mean: 1, sq: 1 }, vision: { n: 4, mean: 1, sq: 1 } });
    expect(peersOf([times(5, { position: "TOP" })], "ADC")).toBeUndefined();
  });

  it("take at most 15 games of one player", () => {
    expect(peersOf([times(20)], "ADC")?.farm?.n).toBe(15);
  });

  it("carry the earlier lobbies on, a little lighter each time", () => {
    const before = peersOf([times(10)], "ADC");
    const now = peersOf([times(9, { cs: 210 })], "ADC", before)!;
    expect(now.farm).toMatchObject({ n: 18, mean: 6 });
    expect(spread(now.farm!)).toBeCloseTo(1, 2);
    expect(peersOf([], "ADC", before)?.farm?.n).toBe(9);
  });

  it("move the yardsticks of the report card toward them", () => {
    const strong = peersOf([times(15, { cs: 270 }), times(15, { cs: 270 }), times(10, { cs: 270 })], "ADC");
    const farm = (m: MatchRecord) => gradeGame(m, data)!.marks.find((x) => x.area === "farm")!;
    expect(farm(game()).score).toBe(50);
    expect(farm(game({ peers: strong })).typical).toBeCloseTo(7.8);
    expect(farm(game({ peers: strong })).score).toBeLessThan(20);
  });

  it("survive saving and loading, and broken numbers don't", () => {
    const peers = peersOf([times(4)], "ADC");
    const { records } = parseHistoryImport([game({ peers, foe: "Ashe" })]);
    expect(records[0]).toMatchObject({ peers, foe: "Ashe" });
    expect(normalizePeers({ farm: { n: 0, mean: 1, sq: 1 }, vision: { n: 3, mean: "x", sq: 1 } })).toBeUndefined();
  });
});

describe("your lane opponent on the report card", () => {
  it("is measured by the same yardsticks", () => {
    const players = [
      { ch: "Jinx", t: 100, me: 1 as const, k: 6, d: 6, a: 6, cs: 198 },
      { ch: "Ashe", t: 200, k: 5, d: 3, a: 5, cs: 240, dmg: 30, vision: 60 },
      { ch: "Lulu", t: 200, k: 15, d: 3, a: 5, dmg: 70 },
    ];
    expect(foeValues(game({ players, foe: "Ashe" }))).toEqual({ farm: 8, fights: 0.5, survival: 1, damage: 0.3, vision: 2 });
    expect(foeValues(game({ players }))).toEqual({});
    expect(foeValues(game({ foe: "Ashe" }))).toEqual({});
  });
});
