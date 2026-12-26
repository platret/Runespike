import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import type { BuildContext } from "./build";
import { recommendBuild } from "./build";
import { buildList, currentBuild, withMatchup } from "./buildList";
import { itemsKey } from "./options";
import { findChampion, findItem } from "./staticData";
import { analyzeEnemies } from "./threat";
import type { ChampionStats } from "./types";

const data = makeFixtureStaticData();
const id = (name: string) => findItem(data, name)!.id;
const [IE, PD, LDR, BT, GA, SHIELDBOW] = ["Infinity Edge", "Phantom Dancer", "Lord Dominik's Regards", "Bloodthirster", "Guardian Angel", "Immortal Shieldbow"].map(id) as [number, number, number, number, number, number];
const champion = findChampion(data, "MissFortune")!;
const stat = (games: number, rate: number) => ({ games, wins: Math.round(games * rate), pickRate: games / 10000 });

const usual = {
  championKey: "MissFortune",
  mode: "ranked",
  source: "opgg",
  games: 10000,
  wins: 5200,
  items: {},
  builds: [
    { items: [IE, PD, LDR], ...stat(2500, 0.52) },
    { items: [BT, IE, LDR], ...stat(900, 0.57) },
    { items: [IE, BT, PD], ...stat(400, 0.5) },
  ],
  later: [
    { slot: 4, id: BT, ...stat(900, 0.55) },
    { slot: 5, id: GA, ...stat(500, 0.6) },
    { slot: 6, id: BT, ...stat(90, 0.55) },
  ],
} as unknown as ChampionStats;
const against = { ...usual, games: 1000, wins: 520, builds: [{ items: [BT, PD, IE], games: 250, wins: 150, pickRate: 0.25 }, { items: [IE, PD, LDR], games: 20, wins: 15, pickRate: 0.02 }], later: undefined } as unknown as ChampionStats;

const ctx = (more: Partial<BuildContext> = {}): BuildContext => ({ data, champion, threat: analyzeEnemies([]), stats: usual, variantIsDefault: true, mode: "sr", ...more });
const keys = (list: Array<{ key: string }>) => list.map((b) => b.key);

describe("builds to switch between", () => {
  it("starts with the most played build, then the ones against your laner, then the rest", () => {
    const list = buildList(ctx(), { id: "Draven", stats: against });
    expect(keys(list)).toEqual([itemsKey([IE, PD, LDR]), itemsKey([BT, PD, IE]), itemsKey([BT, IE, LDR]), itemsKey([IE, BT, PD])]);
    expect(list.map((b) => b.vs)).toEqual([undefined, "Draven", undefined, undefined]);
    expect(list[0]!.tag).toBe("popular");
    expect(list[2]!.tag).toBe("best");
  });

  it("works without a laner or stats", () => {
    expect(buildList(ctx())).toHaveLength(3);
    expect(buildList(ctx({ stats: undefined }))).toEqual([]);
  });

  it("keeps your pick, and drops a matchup pick when the laner is someone else", () => {
    const list = buildList(ctx(), { id: "Draven", stats: against });
    const pick = { core: list[1]!.key, vs: "Draven" };
    expect(currentBuild(list, pick, [])).toBe(1);
    expect(currentBuild(buildList(ctx()), pick, [])).toBe(0);
    expect(currentBuild([], pick, [])).toBe(-1);
  });

  it("follows the items you bought when you picked nothing", () => {
    const list = buildList(ctx());
    expect(currentBuild(list, undefined, [])).toBe(0);
    expect(currentBuild(list, undefined, [BT, IE])).toBe(1);
    expect(currentBuild(list, { core: list[2]!.key }, [BT])).toBe(2);
  });

  it("falls back to the usual tables where the matchup has too few games", () => {
    const mixed = withMatchup(usual, against);
    expect(mixed.builds).toBe(against.builds);
    expect(mixed.later).toBe(usual.later);
    expect(mixed.games).toBe(1000);
  });
});

describe("the build plan with OP.GG's later items", () => {
  const divers = ["Hecarim", "Thresh", "Malphite", "Garen", "Zed"].flatMap((c) => findChampion(data, c) ?? []);
  const plan = recommendBuild(ctx({ threat: analyzeEnemies(divers.map((c) => ({ championName: c.name, champion: c, riotId: c.name, team: "CHAOS", level: 9, items: [], kills: 5, deaths: 0, assists: 0, isMe: false }))) }));
  const order = plan.order.filter((r) => r.kind !== "boots").map((r) => r.item.id);

  it("keeps the core in order and continues with what players build next", () => {
    expect(order.slice(0, 3)).toEqual([IE, PD, LDR]);
    expect(order.slice(3, 5)).toEqual([BT, GA]);
  });

  it("never suggests an item nobody builds on the champion", () => {
    expect([...order, ...plan.situational.map((r) => r.item.id)]).not.toContain(SHIELDBOW);
  });
});
