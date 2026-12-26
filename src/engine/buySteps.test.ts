import { describe, expect, it } from "vitest";
import { riftData, riftItem } from "../dev/riftData";
import { scenarioPayload, type ScenarioName } from "../dev/scenarios";
import { buySteps } from "./buySteps";
import { parseLiveGame, type AllGameDataRaw } from "./live";
import { itemsKey } from "./options";
import { settlePicks, type PickInput } from "./picks";
import type { ChampionStats } from "./types";

const data = riftData();
const idOf = (name: string) => [...data.items.values()].find((it) => it.name === name && it.id < 100000)!.id;
const STARTER = ["Doran's Blade", "Health Potion"].map((n) => data.items.get(idOf(n))!);
const COLLECTOR = ["The Collector", "Infinity Edge", "Lord Dominik's Regards"].map((n) => riftItem(n).id);
const BLOODTHIRSTER = ["Bloodthirster", "The Collector", "Infinity Edge"].map((n) => riftItem(n).id);
const stats: ChampionStats = {
  games: 10000,
  wins: 5000,
  source: "opgg",
  items: {},
  builds: [
    { games: 5000, wins: 2600, items: BLOODTHIRSTER },
    { games: 3000, wins: 1600, items: COLLECTOR },
  ],
};

function steps(gold: number, { game = "even", time = 300, items = ["Doran's Blade"], core = COLLECTOR, id = "MissFortune" }: { game?: ScenarioName; time?: number; items?: string[]; core?: number[]; id?: string } = {}) {
  const live = parseLiveGame(scenarioPayload(game) as AllGameDataRaw, data)!;
  const champion = data.championsById.get(id)!;
  const input: PickInput = {
    data,
    me: { ...live.me, champion, championName: champion.name, items: items.map((name) => ({ id: idOf(name), name })) },
    enemies: live.enemies,
    gold,
    gameTime: time,
    ...(id === "MissFortune" ? { stats, choice: { core: itemsKey(core) } } : {}),
  };
  return buySteps(input, settlePicks(undefined, input), STARTER);
}

const names = (list: ReturnType<typeof steps>) => list.map((s) => s.name);
const now = (list: ReturnType<typeof steps>) => names(list.filter((s) => s.now));

describe("the little steps to buy", () => {
  it("begins with the starting items, then the first part of the first item", () => {
    const list = steps(500, { time: 5, items: [] });
    expect(now(list)).toEqual(["Doran's Blade", "Health Potion"]);
    expect(names(list).slice(2, 5)).toEqual(["Serrated Dirk", "The Collector", "Boots of Swiftness"]);
  });

  it("goes from the part to the finished item to the boots", () => {
    const list = steps(1000);
    expect(names(list).slice(0, 3)).toEqual(["Serrated Dirk", "The Collector", "Boots of Swiftness"]);
    expect(list.slice(0, 3).map((s) => [s.price, s.now])).toEqual([[1000, true], [2000, false], [1000, false]]);
  });

  it("says how much gold is missing for the next part", () => {
    expect(steps(300)[0]).toMatchObject({ name: "Serrated Dirk", now: false, missing: 700 });
  });

  it("moves up to the better part as soon as you can pay for it", () => {
    expect(now(steps(875, { core: BLOODTHIRSTER }))).toEqual(["Pickaxe"]);
    expect(now(steps(1300, { core: BLOODTHIRSTER }))).toEqual(["B. F. Sword"]);
  });

  it("spends what is left on Boots once a big part is in the bag", () => {
    expect(now(steps(1300))).toEqual(["Serrated Dirk", "Boots"]);
    expect(steps(1300).find((s) => s.name === "Boots of Swiftness")!.price).toBe(700);
  });

  it("skips the parts when the whole item is affordable", () => {
    expect(steps(3000)[0]).toMatchObject({ name: "The Collector", price: 3000, now: true, kind: "item" });
  });

  it("counts the parts you hold", () => {
    expect(steps(0, { items: ["Doran's Blade", "Serrated Dirk"] })[0]).toMatchObject({ name: "The Collector", price: 2000 });
  });

  it("buys the cheap anti-heal early against a team that heals a lot, but never before the first item", () => {
    expect(now(steps(900, { game: "healing", items: ["The Collector", "Boots"] }))).toEqual(["Executioner's Calling"]);
    expect(names(steps(900, { game: "healing" }))).not.toContain("Executioner's Calling");
  });

  it("starts Ezreal on Sheen and Manamune on the Tear", () => {
    expect(now(steps(900, { id: "Ezreal" }))[0]).toBe("Sheen");
    expect(now(steps(500, { id: "Ezreal", items: ["Trinity Force", "Ionian Boots of Lucidity"] }))[0]).toBe("Tear of the Goddess");
  });

  it("never spends more than you have or fills more than six slots", () => {
    for (const id of ["MissFortune", "Vayne", "Ezreal", "Nilah", "Ahri", "Ornn", "Lulu"])
      for (let gold = 0; gold <= 6000; gold += 125) {
        const list = steps(gold, { id });
        expect(list.filter((s) => s.now).reduce((sum, s) => sum + s.price, 0)).toBeLessThanOrEqual(gold);
        const firstLater = list.findIndex((s) => !s.now);
        expect(list.slice(firstLater).every((s) => !s.now)).toBe(true);
        expect(list.length).toBeLessThanOrEqual(6);
      }
    const full = ["Bloodthirster", "The Collector", "Boots of Swiftness", "Doran's Blade", "Control Ward", "Health Potion"];
    expect(now(steps(1300, { items: full }))).toEqual([]);
  });
});
