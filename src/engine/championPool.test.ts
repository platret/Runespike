import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { bestSwap, laneFoes, poolCandidates, poolReport, startPool, usualPosition } from "./championPool";
import type { OpggMatchup } from "./sources/opgg";
import type { ChampionTierRow, TierPosition } from "./sources/tierlists";
import { findChampion } from "./staticData";
import type { Champion, MatchRecord } from "./types";

const fixture = makeFixtureStaticData();
const champ = (id: string, archetype: Champion["archetype"] = "adc_crit"): Champion => ({ ...findChampion(fixture, "Jinx")!, id, name: id, archetype });
const all = [...["Vayne", "Ezreal", "Jhin", "MissFortune", "Caitlyn", "Jinx", "Draven"].map((id) => champ(id)), champ("Veigar", "mage_burst"), champ("Ahri", "mage_burst")];
const data = { ...fixture, champions: all, championsById: new Map(all.map((c) => [c.id, c])) };
const row = (championKey: string, winRate: number, pickRate: number, position: TierPosition = "adc"): ChampionTierRow => ({ championKey, tier: "A", winRate, position, pickRate }) as ChampionTierRow;
const rows = [row("Vayne", 0.5, 0.1), row("Ezreal", 0.5, 0.2), row("Jhin", 0.52, 0.3), row("Draven", 0.5, 0.4), row("Caitlyn", 0.53, 0.05), row("Veigar", 0.56, 0.03), row("Jinx", 0.5, 0.001), row("Ahri", 0.52, 0.1, "mid")];
const base = { data, rows, position: "adc" as const };
const table = (wr: Record<string, number>, games = 100_000): OpggMatchup[] => Object.entries(wr).map(([championKey, winRate]) => ({ championKey, winRate, games }));
const by = (id: string) => data.championsById.get(id)!;
const game = (champion: string, role: MatchRecord["role"], n: number): MatchRecord => ({ id: `${champion}${n}`, date: new Date(1e12 + n * 1e6).toISOString(), champion, result: "Win", kills: 1, deaths: 1, assists: 1, durationSec: 1800, items: [], augments: [], enemies: [], gameMode: "CLASSIC", role });

describe("champion pool", () => {
  it("weighs the lane by how often each champion is picked", () => {
    const foes = laneFoes(base);
    expect(foes.map((f) => f.champion.id).slice(0, 2)).toEqual(["Draven", "Jhin"]);
    expect(foes.some((f) => ["Jinx", "Ahri"].includes(f.champion.id))).toBe(false);
    expect(foes.reduce((sum, f) => sum + f.share, 0)).toBeCloseTo(1);
  });

  it("counts an enemy as covered when one champion beats it", () => {
    const report = poolReport([by("Vayne"), by("Ezreal")], { ...base, matchups: { Vayne: table({ Draven: 0.45, Jhin: 0.54 }), Ezreal: table({ Draven: 0.52, Jhin: 0.49 }) } });
    const draven = report.foes.find((f) => f.champion.id === "Draven")!;
    expect(draven.covered).toBe(true);
    expect(draven.answers.map((a) => a.champion.id)).toEqual(["Ezreal", "Vayne"]);
    expect(report.coverage).toBe(1);
  });

  it("does not trust a rare matchup", () => {
    const report = poolReport([by("Vayne")], { ...base, matchups: { Vayne: table({ Draven: 0.6 }, 10) } });
    expect(report.foes.find((f) => f.champion.id === "Draven")).toMatchObject({ covered: false });
  });

  it("never answers a champion with itself", () => {
    const report = poolReport([by("Jhin")], { ...base, matchups: { Jhin: table({ Jhin: 0.6, Draven: 0.52 }) } });
    expect(report.foes.find((f) => f.champion.id === "Jhin")!.answers).toEqual([]);
  });

  it("finds the swap that closes the biggest hole, and stays quiet when nothing helps", () => {
    const matchups = {
      Vayne: table({ Draven: 0.45, Jhin: 0.45, Ezreal: 0.45 }),
      Ezreal: table({ Draven: 0.45, Jhin: 0.54, Vayne: 0.54 }),
      MissFortune: table({ Jhin: 0.54, Draven: 0.45, Vayne: 0.45 }),
      Caitlyn: table({ Draven: 0.54, Jhin: 0.45, Ezreal: 0.54, Vayne: 0.45 }),
    };
    const pool = [by("Vayne"), by("Ezreal"), by("MissFortune")];
    const swap = bestSwap(pool, [by("Caitlyn")], { ...base, matchups })!;
    expect(swap.in.id).toBe("Caitlyn");
    expect(swap.out!.id).not.toBe("Ezreal");
    expect(swap.gains.map((c) => c.id)).toContain("Draven");
    expect(bestSwap([by("Caitlyn"), by("Ezreal"), by("MissFortune")], [by("Vayne")], { ...base, matchups })).toBeUndefined();
    expect(bestSwap([by("Ezreal")], [by("Caitlyn")], { ...base, matchups })).toMatchObject({ in: { id: "Caitlyn" } });
    expect(bestSwap([by("Ezreal")], [by("Caitlyn")], { ...base, matchups })!.out).toBeUndefined();
  });

  it("starts with what you play in that role, then your favorites", () => {
    const history = [game("Jhin", "bot", 1), game("Jhin", "bot", 2), game("Ahri", "mid", 3), game("Vayne", "bot", 4)];
    expect(startPool({ ...base, history, favorites: ["Ezreal", "Ahri"] })).toEqual(["Jhin", "Vayne", "Ezreal"]);
    expect(usualPosition(history, data)).toBe("adc");
    expect(usualPosition([], data)).toBe("adc");
  });

  it("suggests only champions that really play the role", () => {
    const found = poolCandidates({ ...base, history: [], favorites: [], pool: [by("Vayne")] }).map((c) => c.id);
    expect(found).toContain("Caitlyn");
    expect(found).not.toContain("Veigar");
    expect(found).not.toContain("Vayne");
  });
});
