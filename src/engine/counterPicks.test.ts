import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { riftData } from "../dev/riftData";
import { banIdeas, counterPicks, enemyNotes, laneAnswers, laneResult, readEnemies } from "./counterPicks";
import { guessRoles, playsRole } from "./enemyRoles";
import { parseOpggMatchups } from "./sources/opgg";
import { parseTierList, type ChampionTierRow, type TierPosition } from "./sources/tierlists";
import { findChampion } from "./staticData";
import type { Champion } from "./types";

const data = makeFixtureStaticData();
const like = (id: string, patch: Partial<Champion>): Champion => ({ ...findChampion(data, "Jinx")!, id, name: id, ...patch });
const traits = (patch: Partial<Champion["traits"]> = {}) => ({ heal: 0, shield: 0, cc: 0, ...patch });
const tank = (id: string) => like(id, { archetype: "tank", ranged: false, tags: ["Tank"], traits: traits({ cc: 3 }) });
const assassin = (id: string) => like(id, { archetype: "ad_assassin", ranged: false, tags: ["Assassin"], traits: traits() });
const mage = (id: string) => like(id, { archetype: "mage_burst", tags: ["Mage"], traits: traits({ cc: 1 }) });
const carry = (id: string) => like(id, { archetype: "adc_crit", tags: ["Marksman"], traits: traits() });

const pool = ["Vayne", "Ezreal", "Jhin", "MissFortune", "Caitlyn", "Jinx", "Yunara"].map(carry);
const withPool = { ...data, championsById: new Map([...data.championsById, ...pool.map((c) => [c.id, c] as const)]) };
const row = (championKey: string, winRate: number, position: TierPosition = "adc", pickRate = 0.1): ChampionTierRow => ({ championKey, tier: "A", winRate, position, pickRate }) as unknown as ChampionTierRow;
const rows = [row("Vayne", 0.505), row("Ezreal", 0.505), row("Jhin", 0.505), row("MissFortune", 0.505), row("Caitlyn", 0.48), row("Lux", 0.53, "support")];
const base = { data: withPool, rows, position: "adc" as const };
const ids = (list: ReturnType<typeof counterPicks>) => list.map((p) => p.champion.id);
const by = (list: ReturnType<typeof counterPicks>, id: string) => list.find((p) => p.champion.id === id)!;

describe("OP.GG matchup table", () => {
  const table = parseOpggMatchups(readFileSync(new URL("../../e2e/fixtures/opgg-sr-caitlyn-counters.html", import.meta.url), "utf8"));

  it("reads every opponent with games and the page champion's win rate", () => {
    expect(table).toHaveLength(40);
    expect(table[0]).toEqual({ championKey: "Jhin", winRate: 0.471, games: 14581 });
    expect(table.find((m) => m.championKey === "Vayne")).toEqual({ championKey: "Vayne", winRate: 0.5031, games: 2868 });
  });

  it("turns it into your side of the lane", () => {
    expect(laneResult(table, "Jhin", withPool)?.winRate).toBeCloseTo(0.529);
    expect(laneResult(table, "Vayne", withPool)?.winRate).toBeCloseTo(0.4969);
    expect(laneResult(table, "Garen", withPool)).toBeUndefined();
    expect(laneResult([{ championKey: "Jhin", winRate: 0.3, games: 40 }], "Jhin", withPool)).toBeUndefined();
  });

  it("gives nothing for another page", () => {
    expect(parseOpggMatchups("<html><body>404</body></html>")).toEqual([]);
  });
});

describe("who counts as a counter", () => {
  const page = (name: string) => readFileSync(new URL(`../../e2e/fixtures/${name}.html`, import.meta.url), "utf8");
  const rift = riftData();
  const real = parseTierList("sr", page("opgg-sr-tierlist"), rift);
  const matchups = parseOpggMatchups(page("opgg-sr-caitlyn-counters"));

  it("answers an ADC with real ADCs, not with mages that won a few games there", () => {
    const answers = (count: number) => laneAnswers({ matchups, data: rift, rows: real, position: "adc", taken: [], count }).map((a) => a.champion.id);
    expect(answers(3)).toEqual(["KogMaw", "Smolder", "Jhin"]);
    for (const id of ["Velkoz", "Xerath", "Ziggs", "Mel", "Yasuo", "Katarina"]) expect(answers(40)).not.toContain(id);
  });

  it("knows who belongs in a lane from where they are played", () => {
    const plays = (id: string, position: TierPosition, rows = real) => playsRole(findChampion(rift, id)!, position, rows);
    for (const id of ["Jinx", "Nilah", "KogMaw", "Vayne", "Corki"]) expect(plays(id, "adc"), id).toBe(true);
    expect(plays("Vayne", "top")).toBe(true);
    expect(plays("Lux", "support")).toBe(true);
    expect(plays("Viktor", "mid")).toBe(true);
    expect(plays("Kennen", "mid")).toBe(false);
    expect(plays("Jinx", "adc", [])).toBe(true);
    expect(plays("Velkoz", "adc", [])).toBe(false);
  });
});

describe("counter picks", () => {
  it("keeps to your role and leaves out picked and banned champions", () => {
    const list = counterPicks({ ...base, enemies: [pool[4]!], taken: [pool[2]!] });
    expect(ids(list).sort()).toEqual(["Ezreal", "MissFortune", "Vayne"]);
  });

  it("puts the better lane first once their laner is known", () => {
    const matchups = [
      { championKey: "Jhin", winRate: 0.46, games: 9000 },
      { championKey: "Vayne", winRate: 0.53, games: 9000 },
    ];
    const list = counterPicks({ ...base, enemies: [pool[4]!], laner: pool[4], matchups });
    expect(ids(list)[0]).toBe("Jhin");
    expect(ids(list).at(-1)).toBe("Vayne");
    expect(by(list, "Jhin").lane).toEqual({ winRate: 0.54, games: 9000 });
  });

  it("trusts a lane with few games less", () => {
    const score = (n: number) => by(counterPicks({ ...base, enemies: [pool[4]!], laner: pool[4], matchups: [{ championKey: "Jhin", winRate: 0.4, games: n }] }), "Jhin").score;
    expect(score(9000)).toBeGreaterThan(score(200));
    expect(score(200)).toBeGreaterThan(0.505);
  });

  it("prefers tank killers into tanks and says why", () => {
    const list = counterPicks({ ...base, enemies: [tank("Ornn"), tank("Sion"), tank("Leona")] });
    expect(ids(list)[0]).toBe("Vayne");
    expect(by(list, "Vayne").reasons).toContainEqual({ k: "shred", names: ["Ornn", "Sion"], good: true });
    expect(by(list, "Jhin").reasons).toContainEqual({ k: "noShred", names: ["Ornn", "Sion"], good: false });
  });

  it("prefers champions that can get away from assassins", () => {
    const list = counterPicks({ ...base, enemies: [assassin("Zed"), assassin("Talon")] });
    expect(ids(list)[0]).toBe("Ezreal");
    expect(by(list, "Ezreal").reasons).toEqual([{ k: "safe", names: ["Zed", "Talon"], good: true }]);
    expect(by(list, "Jhin").reasons).toEqual([{ k: "exposed", names: ["Zed", "Talon"], good: false }]);
  });

  it("likes burst into a squishy team", () => {
    const list = counterPicks({ ...base, enemies: [mage("Lux"), mage("Ahri"), carry("Ashe")] });
    expect(["Jhin", "MissFortune"]).toContain(ids(list)[0]);
    expect(readEnemies([mage("Lux")]).squishy).toBe(false);
  });

  it("works for champions without lane traits", () => {
    const list = counterPicks({ ...base, rows: [...rows, row("Yunara", 0.52)], enemies: [tank("Ornn"), assassin("Zed")] });
    expect(by(list, "Yunara")).toMatchObject({ score: 0.52, reasons: [] });
  });

  it("notes what to watch for on each enemy", () => {
    expect(enemyNotes(tank("Ornn"))).toEqual(["Tank", "Hard engage"]);
    expect(enemyNotes(assassin("Zed"))).toEqual(["Dives you"]);
    expect(enemyNotes(carry("Jinx"))).toEqual([]);
  });
});

describe("ban ideas", () => {
  const matchups = [
    { championKey: "Jhin", winRate: 0.45, games: 5000 },
    { championKey: "Ezreal", winRate: 0.48, games: 5000 },
    { championKey: "MissFortune", winRate: 0.55, games: 5000 },
    { championKey: "Caitlyn", winRate: 0.3, games: 50 },
  ];
  it("weighs how badly you lose with how often you meet them", () => {
    const list = banIdeas({ ...base, rows: [row("Jhin", 0.5, "adc", 0.02), row("Ezreal", 0.5, "adc", 0.3)], matchups, taken: [] });
    expect(list.map((b) => b.champion.id)).toEqual(["Ezreal", "Jhin"]);
    expect(banIdeas({ ...base, matchups, taken: [pool[1]!] }).map((b) => b.champion.id)).toEqual(["Jhin"]);
  });
});

describe("enemy roles", () => {
  const meta = [row("Caitlyn", 0.5), row("Ornn", 0.5, "top"), row("Lux", 0.5, "support", 0.06), row("Lux", 0.5, "mid", 0.03), row("Ahri", 0.5, "mid", 0.1), row("Vi", 0.5, "jungle")];
  it("gives each pick the role it is played in most, without doubling up", () => {
    const slots = [mage("Lux"), mage("Ahri"), tank("Ornn"), carry("Caitlyn"), like("Vi", { tags: ["Fighter"] })].map((champion) => ({ champion }));
    expect(guessRoles(slots, meta)).toEqual(["support", "mid", "top", "adc", "jungle"]);
  });
  it("moves a flex pick when the other role is taken", () => {
    expect(guessRoles([{ champion: mage("Lux") }, { champion: tank("Leona"), position: "support" }], meta)).toEqual(["mid", "support"]);
  });
  it("falls back to the champion's class without data", () => {
    expect(guessRoles([{ champion: carry("New") }], [])).toEqual(["adc"]);
    expect(guessRoles([], [])).toEqual([]);
  });
});
