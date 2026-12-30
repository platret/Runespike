import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { scoutTags, type PlayerProfile } from "../engine/sources/opggProfile";
import type { ChampionTierRow } from "../engine/sources/tierlists";
import { findChampion } from "../engine/staticData";
import type { MatchRecord } from "../engine/types";
import { fitSentence, lockedChampion, pickNote, yourChampions } from "./draftModel";

const data = makeFixtureStaticData();
const champ = (id: string) => findChampion(data, id)!;
const row = (championKey: string, winRate: number, position = "adc") => ({ championKey, tier: "A", winRate, position }) as unknown as ChampionTierRow;
const games = (champion: string, wins: number, losses: number) =>
  Array.from({ length: wins + losses }, (_, i) => ({ id: `${champion}${i}`, date: "2026-11-20T10:00:00Z", champion, result: i < wins ? "Win" : "Lose", gameMode: "CLASSIC" }) as unknown as MatchRecord);

describe("fitSentence", () => {
  it("turns a comp change into one plain sentence", () => {
    expect(fitSentence("+Crowd control +Waveclear +Late game")).toBe("Adds crowd control and waveclear");
    expect(fitSentence("+Engage · adds magic damage")).toBe("Adds magic damage and engage");
    expect(fitSentence("+Late game · −Peel")).toBe("Adds late-game power, less peel");
    expect(fitSentence("−Frontline")).toBe("Costs you frontline");
    expect(fitSentence("")).toBe("");
  });
});

describe("pickNote", () => {
  const warn = (key: string, text: string) => ({ key, tone: "warn" as const, text });
  const impact = { deltas: [{ axis: "waveclear" as const, delta: 0.2 }], fixes: [], adds: [], summary: "+Waveclear" };
  it("stays quiet when a pick only fills the empty slot", () => {
    expect(pickNote(impact)).toBe("");
  });
  it("says which gap a pick closes and which one it opens", () => {
    const fixes = [warn("dmg-ad", "All physical damage. Enemies can stack armor."), warn("engage", "Low engage. You rely on the enemy walking in.")];
    const adds = [warn("early", "Weak early game. Expect early pressure.")];
    expect(pickNote({ ...impact, fixes, balance: "adds magic damage" })).toBe("Adds magic damage and engage");
    expect(pickNote({ ...impact, fixes: adds })).toBe("Adds early-game power");
    expect(pickNote({ ...impact, adds })).toBe("Weak early game");
    expect(pickNote({ ...impact, fixes: [fixes[1]!], adds })).toBe("Adds engage. Weak early game");
  });
});

describe("pickNote and peel", () => {
  const warn = { key: "peel", tone: "warn" as const, text: "Little peel. Your carries are on their own." };
  const base = { fixes: [warn], adds: [], summary: "" };
  it("credits peel only when the pick brings some", () => {
    expect(pickNote({ ...base, deltas: [{ axis: "peel", delta: -0.1 }] })).toBe("");
    expect(pickNote({ ...base, deltas: [{ axis: "peel", delta: 0.3 }] })).toBe("Adds peel");
  });
});

describe("yourChampions", () => {
  const rows = [row("Jinx", 0.51), row("MissFortune", 0.52), row("Ezreal", 0.49), row("Lux", 0.53, "support")];
  const base = { data, mode: "sr" as const, rows, position: "bottom", team: [champ("Garen")] };
  it("lists favourites of the role first, played ones with your record on top", () => {
    const list = yourChampions({ ...base, favorites: ["Ezreal", "MissFortune", "Lux"], history: [...games("Ezreal", 3, 1), ...games("Jinx", 4, 0)] });
    expect(list.map((x) => x.champion.id)).toEqual(["Ezreal", "MissFortune", "Jinx"]);
    expect(list.map((x) => x.record)).toEqual(["3W 1L", undefined, "4W 0L"]);
    expect(list[1].row?.winRate).toBe(0.52);
  });
  it("leaves out taken champions, and keeps to the reachable ones when given", () => {
    expect(yourChampions({ ...base, team: [champ("Ezreal")], favorites: ["Ezreal", "Jinx"], history: [] }).map((x) => x.champion.id)).toEqual(["Jinx"]);
    expect(yourChampions({ ...base, mode: "aram", available: [champ("Lux")], favorites: ["Ezreal", "Lux"], history: [] }).map((x) => x.champion.id)).toEqual(["Lux"]);
  });
});

describe("lockedChampion", () => {
  const recent = Array.from({ length: 10 }, (_, i) => ({ result: i % 2 ? "WIN" : "LOSE", champion: `Champ ${i}`, championKey: `Champ${i}`, kills: 5, deaths: 5, assists: 5, queue: "SOLORANKED" }));
  const profile = { ranks: [], topChampions: [], recent, mastery: [{ key: "Zed", level: 9, points: 70_000 }] } as unknown as PlayerProfile;
  const labels = (championName: string, championId?: string) => scoutTags(profile, lockedChampion({ championId, championName })).map((t) => t.label);

  it("gives no champion tag before a champion is picked", () => {
    expect(labels("").filter((l) => /First time|Few games/.test(l))).toEqual([]);
    expect(labels("Lee Sin", "LeeSin")).toContain("First time");
  });
});
