import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { recommendBuild } from "../engine/build";
import { buildList } from "../engine/buildList";
import { findChampion, findItem } from "../engine/staticData";
import { analyzeEnemies } from "../engine/threat";
import type { ChampionStats } from "../engine/types";
import { boardBuilds } from "./boardBuilds";
import { DEFAULT_SETTINGS } from "./store";

const data = makeFixtureStaticData();
const id = (name: string) => findItem(data, name)!.id;
const champion = findChampion(data, "MissFortune")!;
const [IE, PD, LDR, BT, GA] = ["Infinity Edge", "Phantom Dancer", "Lord Dominik's Regards", "Bloodthirster", "Guardian Angel"].map(id) as [number, number, number, number, number];
const stats = {
  championKey: "MissFortune",
  source: "opgg",
  patch: "16.24",
  games: 1000,
  wins: 520,
  items: {},
  builds: [{ items: [IE, PD, LDR], games: 300, wins: 160, pickRate: 0.3 }],
  later: [
    { slot: 4, id: BT, games: 90, wins: 50 },
    { slot: 5, id: GA, games: 50, wins: 30 },
  ],
} as unknown as ChampionStats;

function board(owned: number[], gameMode: "sr" | "arena" = "sr") {
  const items = owned.map((i, slot) => ({ id: i, name: data.items.get(i)!.name, slot, count: 1 }));
  const me = { championName: champion.name, champion, riotId: "Me", team: "ORDER" as const, level: 9, items, kills: 0, deaths: 0, assists: 0, isMe: true };
  const ctx = { data, champion, threat: analyzeEnemies([]), stats, variantIsDefault: true, mode: "sr", me };
  return boardBuilds({ builds: buildList(ctx), buildIndex: 0, champion, championStats: stats, plan: recommendBuild(ctx), choice: undefined, skillPlan: undefined, laner: undefined, matchup: "none", gameMode }, data, DEFAULT_SETTINGS);
}

describe("builds in the match window", () => {
  it("names the source and patch, and lists what comes after the core", () => {
    const b = board([])!;
    expect(b).toMatchObject({ source: "OP.GG", patch: "26.24", index: 0, keys: ["Alt+Shift+Left", "Alt+Shift+Right"] });
    expect(b.list[0]).toMatchObject({ tag: "popular", games: 300 });
    expect(b.kit!.later.map((i) => i.id).slice(0, 2)).toEqual([BT, GA]);
  });

  it("leaves out bought items and never calls a core item a later one", () => {
    const later = board([BT, IE])!.kit!.later.map((i) => i.id);
    expect(later).toContain(GA);
    for (const core of [IE, PD, LDR, BT]) expect(later).not.toContain(core);
  });

  it("shows one build without win rates in Arena", () => {
    const b = board([], "arena")!;
    expect(b.list).toEqual([]);
    expect(b.kit!.later.map((i) => i.id).slice(0, 3)).toEqual([IE, PD, LDR]);
  });
});
