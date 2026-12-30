import { describe, expect, it } from "vitest";
import { riftData, riftItem } from "../dev/riftData";
import { SCENARIOS, scenarioPayload, type ScenarioName } from "../dev/scenarios";
import { parseLiveGame, type AllGameDataRaw } from "./live";
import { REASON_LENGTH } from "./enemyRead";
import { recommendPicks, settlePicks, type PickInput } from "./picks";
import type { ItemPick, PickAdvice } from "./pickTypes";
import type { ChampionStats, GameSnapshot, PlayerState } from "./types";
import { applyVariant, variantsFor } from "./variants";

const data = riftData();

function inputFrom(snapshot: GameSnapshot): PickInput {
  return { data, me: snapshot.me, enemies: snapshot.enemies, gold: snapshot.gold, gameTime: snapshot.gameTime, meUnknown: snapshot.meUnknown };
}

const play = (name: ScenarioName, elapsed = 0) => inputFrom(parseLiveGame(scenarioPayload(name, elapsed) as AllGameDataRaw, data)!);
const withEnemies = (name: ScenarioName, from: ScenarioName): PickInput => ({ ...play(name), enemies: play(from).enemies });
const champion = (id: string) => data.championsById.get(id)!;
const names = (list: ItemPick[]) => list.map((x) => x.name);
const all = (advice: PickAdvice) => [...advice.top, ...advice.more];
const stat = (list: ItemPick[], key: "mr" | "armor") => list.reduce((s, x) => s + (data.items.get(x.id)!.traits!.stats[key] ?? 0), 0);
const answering = (list: ItemPick[], effect: string) => list.filter((x) => (data.items.get(x.id)!.traits!.effects as string[]).includes(effect));
const own = (input: PickInput, ...items: string[]): PickInput => ({ ...input, me: { ...input.me, items: items.map((n) => ({ id: riftItem(n).id, name: n })) } });
const as = (input: PickInput, id: string, ...items: string[]): PickInput => {
  const next = own(input, ...items);
  return { ...next, me: { ...next.me, champion: champion(id), championName: champion(id).name } };
};

const ADCS = ["Vayne", "MissFortune", "Nilah", "Ezreal", "Jinx", "Kaisa", "Caitlyn", "Jhin", "Ashe", "Lucian", "Tristana", "Draven", "Samira", "Xayah", "Zeri", "Sivir", "Twitch"];

describe("reasons", () => {
  it("fit on one line of the small panel for every bot champion in every game", () => {
    const seen = new Set<string>();
    for (const name of (Object.keys(SCENARIOS) as ScenarioName[]).filter((n) => n !== "broken")) {
      for (const id of ADCS) for (const elapsed of [0, 120]) for (const pick of recommendPicks(as(play(name, elapsed), id)).top) seen.add(pick.reason);
    }
    expect(seen.size).toBeGreaterThan(20);
    expect([...seen].filter((reason) => !reason || reason.length > REASON_LENGTH)).toEqual([]);
  });
});

describe("the eight games", () => {
  it("1. full AP: magic resist rises and armor drops", () => {
    const ap = recommendPicks(play("full-ap"));
    const even = recommendPicks(withEnemies("full-ap", "even"));
    expect(ap.team.apShare).toBeGreaterThan(0.95);
    expect(stat(ap.top, "mr")).toBeGreaterThan(0);
    expect(stat(ap.top, "mr")).toBeGreaterThan(stat(even.top, "mr"));
    expect(stat(ap.top, "armor")).toBe(0);
    expect(ap.top.some((x) => /Syndra/.test(x.reason))).toBe(true);
  });

  it("2. full AD: armor rises and magic resist drops", () => {
    const ad = recommendPicks(play("full-ad"));
    const ap = recommendPicks(withEnemies("full-ad", "full-ap"));
    expect(ad.team.apShare).toBeLessThan(0.05);
    expect(stat(ad.top, "armor")).toBeGreaterThan(stat(ap.top, "armor"));
    expect(stat(all(ad), "mr")).toBe(0);
  });

  it("3. three tanks: armor penetration leads and names a tank", () => {
    const { top } = recommendPicks(play("three-tanks"));
    expect(data.items.get(top[0].id)!.traits!.groups).toContain("lastWhisper");
    expect(top[0].reason).toMatch(/Ornn|Sejuani|Leona/);
    expect(top[0].reason).toContain("est.");
  });

  it("4. heavy healing: anti-heal is in the top 3 and names the healers", () => {
    const { top, team } = recommendPicks(play("healing"));
    const antiHeal = answering(top, "wounds");
    expect(antiHeal).toHaveLength(1);
    expect(antiHeal[0].reasons.join(" ")).toMatch(/Aatrox|Vladimir|Soraka|Warwick/);
    expect(team.notes.join(" ")).toContain("Heavy healing");
  });

  it("5. one fed assassin: a survival item is in the top 3 and names the assassin", () => {
    const { top, team } = recommendPicks(play("fed-assassin"));
    const survival = top.filter((x) => x.reasons.some((r) => r.includes("Zed")));
    expect(survival.length).toBeGreaterThan(0);
    expect(team.enemies[0].name).toBe("Zed");
    expect(team.enemies[0].fedLevel).toBe("fed");
  });

  it("6. an enemy is seen with new items: the order changes once, then stays", () => {
    const after = SCENARIOS["enemy-buys"].later.after;
    let settled = settlePicks(undefined, play("enemy-buys", 0));
    const orders = [settled.order.join()];
    for (let t = 1.5; t < after * 3; t += 1.5) {
      settled = settlePicks(settled, play("enemy-buys", t));
      if (settled.order.join() !== orders.at(-1)) orders.push(settled.order.join());
    }
    expect(orders).toHaveLength(2);
    expect(orders[0].split(",")[0]).toBe(String(riftItem("Bloodthirster").id));
    expect(data.items.get(settled.advice.top[0].id)!.traits!.groups).toContain("lastWhisper");
  });

  it("7. the same game gives the same answer, in any enemy order", () => {
    for (const name of Object.keys(SCENARIOS) as ScenarioName[]) {
      if (name === "broken") continue;
      const input = play(name);
      const first = JSON.stringify(recommendPicks(input));
      expect(JSON.stringify(recommendPicks(play(name)))).toBe(first);
      expect(JSON.stringify(recommendPicks({ ...input, enemies: [...input.enemies].reverse() }))).toBe(first);
    }
  });

  it("8. missing or broken data never crashes, and gives no advice when it can't tell who you are", () => {
    for (let elapsed = 0; elapsed < 60; elapsed += 2.5) {
      const snapshot = parseLiveGame(scenarioPayload("broken", elapsed) as AllGameDataRaw, data);
      if (!snapshot) continue;
      const advice = recommendPicks(inputFrom(snapshot));
      if (snapshot.meUnknown || !snapshot.me.champion) expect(advice).toMatchObject({ status: "unknown-me", top: [] });
      else expect(advice.top).toHaveLength(3);
      expect(JSON.stringify(advice)).not.toMatch(/NaN|undefined|null/);
    }
    for (const raw of [null, undefined, {}, { allPlayers: null }, { allPlayers: [null] }, { allPlayers: [{ team: "ORDER" }] }]) {
      expect(parseLiveGame(raw as never, data)).toBeNull();
    }
  });
});

describe("rules that hold in every game", () => {
  const games = (Object.keys(SCENARIOS) as ScenarioName[]).filter((n) => n !== "broken");
  const cases = games.flatMap((game) => ADCS.map((id) => ({ game, id })));

  it.each(cases)("$id in $game: three different, legal options with a reason", ({ game, id }) => {
    const input = as(play(game), id);
    const inventory: string[] = [];
    for (let bought = 0; bought < 6; bought++) {
      const step = own(input, ...inventory);
      const advice = recommendPicks({ ...step, gameTime: 300 + bought * 300 });
      if (advice.status === "full") break;
      expect(advice.top).toHaveLength(3);
      expect(new Set(all(advice).map((x) => x.id)).size).toBe(all(advice).length);
      const groups = advice.top.flatMap((x) => data.items.get(x.id)!.traits!.groups);
      expect(new Set(groups).size).toBe(groups.length);
      expect(advice.top.filter((x) => x.kind === "boots").length).toBeLessThanOrEqual(1);
      for (const x of all(advice)) {
        const item = data.items.get(x.id)!;
        const owned = inventory.map((n) => riftItem(n));
        expect(inventory).not.toContain(x.name);
        expect(owned.some((o) => o.traits!.groups.some((g) => item.traits!.groups.includes(g)))).toBe(false);
        expect(x.reason.length).toBeGreaterThan(5);
        expect(x.score).toBeGreaterThanOrEqual(0);
        expect(x.score).toBeLessThanOrEqual(100);
        if (!champion(id).ranged) expect(x.name).not.toBe("Runaan's Hurricane");
      }
      inventory.push(advice.top.find((x) => x.kind !== "boots")!.name);
    }
  });

  it.each(ADCS)("%s starts with a core item whatever the enemy team is", (id) => {
    const firsts = games.map((game) => recommendPicks({ ...as(play(game), id), gameTime: 120, gold: 500 }).top[0]);
    expect(new Set(names(firsts)).size).toBe(1);
    expect(firsts[0].kind).toBe("core");
  });

  it("never pushes resist items at a team that doesn't deal that damage", () => {
    const tank = as(play("full-ad"), "Malphite");
    const advice = recommendPicks({ ...tank, me: { ...tank.me, position: "TOP" } });
    expect(stat(advice.top, "mr")).toBe(0);
    expect(stat(advice.top, "armor")).toBeGreaterThan(0);
  });
});

describe("what you own", () => {
  it("counts the item a transformed one came from", () => {
    const raw = scenarioPayload("fed-assassin") as AllGameDataRaw;
    const me = raw.allPlayers!.find((x) => x.riotIdGameName === "You")!;
    me.items = me.items.map((i) => (i.displayName === "Manamune" ? { ...i, itemID: 3042, displayName: "Muramana" } : i));
    const advice = recommendPicks(inputFrom(parseLiveGame(raw, data)!));
    expect(names(all(advice))).not.toContain("Manamune");
  });

  it("subtracts components from the price and names an affordable part", () => {
    const base = as(play("even"), "MissFortune");
    const [first] = recommendPicks({ ...base, gold: 1300 }).top;
    expect(first.affordable).toBe(false);
    expect(first.buyNow!.cost).toBeLessThanOrEqual(1300);
    const held = recommendPicks({ ...own(base, first.buyNow!.name), gold: 0 }).top.find((x) => x.id === first.id)!;
    expect(held.remaining).toBe(first.cost - first.buyNow!.cost);
  });

  it("doesn't push a second anti-heal item", () => {
    const { top } = recommendPicks(own(play("healing"), "The Collector", "Infinity Edge", "Mortal Reminder"));
    expect(answering(top, "wounds")).toHaveLength(0);
    const ezreal = recommendPicks(as(play("healing"), "Ezreal", "Trinity Force", "Manamune", "Chempunk Chainsword", "Spear of Shojin"));
    expect(answering(ezreal.top, "wounds")).toHaveLength(0);
  });

  it("never offers boots again once you had a pair, even after the bot quest hides them", () => {
    const start = own(play("even"), "Berserker's Greaves", "Blade of The Ruined King");
    const withBoots = settlePicks(undefined, start);
    const hidden = settlePicks(withBoots, { ...own(start, "Blade of The Ruined King"), gameTime: start.gameTime! + 60 });
    expect(all(hidden.advice).filter((x) => x.kind === "boots")).toHaveLength(0);
    const restarted = recommendPicks({ ...own(start, "Blade of The Ruined King"), gameTime: 1200 });
    expect(all(restarted).filter((x) => x.kind === "boots")).toHaveLength(0);
  });

  it("offers boots again after an undo or a sale, but not to a bot laner whose quest took them", () => {
    const garen = as({ ...play("even"), position: "TOP", gameTime: 800, gold: 1300 }, "Garen", "Stridebreaker");
    const input = { ...garen, me: { ...garen.me, position: "TOP" } };
    const bought = settlePicks(undefined, own({ ...input, gold: 200 }, "Stridebreaker", "Plated Steelcaps"));
    expect(all(bought.advice).some((x) => x.kind === "boots")).toBe(false);
    const undone = settlePicks(bought, { ...input, gameTime: 806 });
    expect(undone.advice).toEqual(settlePicks(undefined, { ...input, gameTime: 806 }).advice);
    expect(undone.advice.top[0].kind).toBe("boots");
    const jinx = as({ ...play("even"), gold: 200, gameTime: 700 }, "Jinx", "Kraken Slayer", "Berserker's Greaves");
    const boots = (gold: number) => {
      const then = settlePicks(settlePicks(undefined, jinx), { ...own(jinx, "Kraken Slayer"), gameTime: 702, gold });
      return [then, settlePicks(then, { ...own(jinx, "Kraken Slayer"), gameTime: 704, gold })].map((s) => all(s.advice).some((x) => x.kind === "boots"));
    };
    expect(boots(1300)).toEqual([true, true]);
    expect(boots(970)).toEqual([true, true]);
    expect(boots(230)).toEqual([false, false]);
    expect(all(recommendPicks({ ...play("even"), gameTime: 700, bootsFrom: "quest" })).some((x) => x.kind === "boots")).toBe(false);
  });

  it.each([880, 905, 1200])("tells a bot laner who still holds Boots at %i seconds to upgrade them", (gameTime) => {
    const input = { ...as(play("even"), "Jinx", "Kraken Slayer", "Boots"), gameTime, gold: 1200 };
    expect(recommendPicks(input).top[0]).toMatchObject({ kind: "boots", affordable: true });
  });

  it.each(ADCS)("%s gets boots right after the first item, and only one pair", (id) => {
    const input = as(play("even"), id);
    const [first] = recommendPicks({ ...input, gameTime: 120 }).top;
    const next = recommendPicks({ ...own(input, first.name), gameTime: 500 });
    expect(next.top[0].kind).toBe("boots");
    const after = recommendPicks({ ...own(input, first.name, next.top[0].name), gameTime: 560 });
    expect(all(after).filter((x) => x.kind === "boots")).toHaveLength(0);
  });

  it("never offers boots to Cassiopeia, who can't buy them", () => {
    const input = as(play("even"), "Cassiopeia", "Liandry's Torment");
    expect(all(recommendPicks(input)).filter((x) => x.kind === "boots")).toHaveLength(0);
  });

  it("says when the build is complete", () => {
    const six = ["Blade of The Ruined King", "Guinsoo's Rageblade", "Wit's End", "Guardian Angel", "Bloodthirster", "Mortal Reminder"];
    expect(recommendPicks(own(play("even"), ...six))).toMatchObject({ status: "full", top: [] });
  });

  it("counts the support item as a taken slot, and only that one of the small items", () => {
    const at = (id: string, position: string, ...items: string[]) => {
      const input = as({ ...play("even"), gold: 3000, gameTime: 2400 }, id, ...items);
      return recommendPicks({ ...input, me: { ...input.me, position } }).status;
    };
    const lulu = ["Ionian Boots of Lucidity", "Ardent Censer", "Staff of Flowing Water", "Redemption"];
    expect(at("Lulu", "UTILITY", "Dream Maker", ...lulu, "Mikael's Blessing")).toBe("full");
    expect(at("Lulu", "UTILITY", "World Atlas", ...lulu, "Mikael's Blessing")).toBe("full");
    expect(at("Lulu", "UTILITY", "Dream Maker", ...lulu)).toBe("ok");
    expect(at("Lulu", "UTILITY", "Doran's Ring", ...lulu, "Mikael's Blessing")).toBe("ok");
    const senna = ["The Collector", "Infinity Edge", "Rapid Firecannon", "Lord Dominik's Regards"];
    expect(at("Senna", "UTILITY", "Bloodsong", "Boots of Swiftness", ...senna)).toBe("full");
    expect(at("Senna", "BOTTOM", "Bloodsong", "Boots of Swiftness", ...senna)).toBe("ok");
    expect(at("Senna", "BOTTOM", "Bloodsong", ...senna, "Bloodthirster")).toBe("full");
    expect(at("Ahri", "MIDDLE", "Stormsurge", "Sorcerer's Shoes", "Luden's Echo", "Shadowflame", "Rabadon's Deathcap")).toBe("ok");
  });
});

describe("the first buy", () => {
  const start = (id: string, position: string, style?: PickInput["style"]) => {
    const input = as(play("even"), id);
    return settlePicks(undefined, { ...input, me: { ...input.me, position }, style }).start.map((it) => it.name);
  };

  it("is a pet for a jungler and World Atlas for a support, whatever they play", () => {
    for (const id of ["Vi", "LeeSin", "Diana", "Rammus"]) expect(start(id, "JUNGLE")).toEqual(["Scorchclaw Pup", "Health Potion"]);
    for (const id of ["Lux", "Brand", "Pyke", "Senna", "Lulu", "Leona"]) expect(start(id, "UTILITY")).toEqual(["World Atlas", "Health Potion"]);
    const diana = champion("Diana");
    for (const style of variantsFor(diana)) expect(start("Diana", "JUNGLE", style)[0]).toBe("Scorchclaw Pup");
  });

  it("stays a Doran's item in a lane, also for an enchanter", () => {
    expect(start("Garen", "TOP")[0]).toBe("Doran's Blade");
    expect(start("Ahri", "MIDDLE")[0]).toBe("Doran's Ring");
    expect(start("Lulu", "MIDDLE")[0]).toBe("Doran's Ring");
    expect(start("Jinx", "BOTTOM")[0]).toBe("Doran's Bow");
  });
});

describe("the baseline", () => {
  const played = (ids: string[], games: number) => ({ games, wins: games / 2, items: ids.map((n) => riftItem(n).id) });
  const stats: ChampionStats = {
    games: 10000,
    wins: 5000,
    source: "opgg",
    items: {},
    builds: [played(["Kraken Slayer", "Infinity Edge", "Phantom Dancer"], 4000), played(["Blade of The Ruined King", "Guinsoo's Rageblade", "Terminus"], 3000)],
  };

  it("follows what most players build when that data is there", () => {
    const input = as(play("even"), "Vayne");
    const advice = recommendPicks({ ...input, stats });
    expect(advice.baseline).toBe("opgg");
    expect(advice.top[0].name).toBe("Kraken Slayer");
  });

  it("switches to the build that matches what you already bought", () => {
    const input = as(play("even"), "Vayne", "Blade of The Ruined King");
    expect(names(recommendPicks({ ...input, stats }).top)).toContain("Guinsoo's Rageblade");
  });

  it("ignores samples that are too small", () => {
    const tiny = { ...stats, builds: [played(["Kraken Slayer", "Infinity Edge"], 5)] };
    expect(recommendPicks({ ...as(play("even"), "Vayne"), stats: tiny }).baseline).toBe("bundled");
  });

  const styled = (id: string, style: string, ...items: string[]): PickInput => {
    const picked = variantsFor(champion(id)).find((v) => v.id === style)!;
    return { ...as(play("even"), id, ...items), champion: applyVariant(champion(id), picked), style: picked };
  };

  it("follows the build style you chose, even when most players build something else", () => {
    expect(names(recommendPicks({ ...styled("Kaisa", "ap"), stats }).top)[0]).toBe("Nashor's Tooth");
    expect(names(recommendPicks(styled("MissFortune", "lethality")).top)[0]).toBe("Hubris");
    expect(names(recommendPicks(styled("KogMaw", "ap")).top)[0]).toBe("Blackfire Torch");
    const later = names(all(recommendPicks(styled("Kaisa", "ap", "Nashor's Tooth", "Sorcerer's Shoes", "Stormsurge", "Rabadon's Deathcap"))));
    expect(later).toContain("Shadowflame");
    expect(later).not.toContain("Kraken Slayer");
  });

  it("follows the core build and boots you chose", () => {
    const withBoots: ChampionStats = { ...stats, boots: { [riftItem("Berserker's Greaves").id]: { games: 6000, wins: 3000 }, [riftItem("Boots of Swiftness").id]: { games: 1000, wins: 500 } } };
    const input = { ...as(play("even"), "Vayne"), stats: withBoots };
    const core = stats.builds![1].items.join(",");
    expect(recommendPicks({ ...input, choice: { core } }).top[0].name).toBe("Blade of The Ruined King");
    expect(recommendPicks({ ...input, choice: { core: "1,2,3" } }).top[0].name).toBe("Kraken Slayer");
    const boots = (choice?: PickInput["choice"]) => all(recommendPicks({ ...input, choice })).find((x) => x.kind === "boots")!.name;
    expect(boots()).toBe("Berserker's Greaves");
    expect(boots({ boots: String(riftItem("Boots of Swiftness").id) })).toBe("Boots of Swiftness");
  });

  it("puts what players really buy ahead of the general build", () => {
    const nidalee: ChampionStats = { ...stats, builds: [played(["Lich Bane", "Shadowflame"], 4000)], items: { [riftItem("Cosmic Drive").id]: { games: 4000, wins: 2000, pickRate: 0.4 } } };
    const input = as(play("even"), "Nidalee", "Lich Bane", "Shadowflame", "Sorcerer's Shoes");
    const jungle = { ...input, me: { ...input.me, position: "JUNGLE" } };
    expect(names(all(recommendPicks({ ...jungle, stats: nidalee })))).toContain("Cosmic Drive");
  });

  it("shows how often each option wins, and puts a counter first once the enemies make it better", () => {
    const rate = (name: string, wins: number, pickRate = 0.1) => ({ [riftItem(name).id]: { games: 1000, wins, pickRate } });
    const known = { ...stats, items: { ...rate("Infinity Edge", 560), ...rate("Phantom Dancer", 540), ...rate("Lord Dominik's Regards", 580, 0.3), ...rate("Bloodthirster", 550), ...rate("Guardian Angel", 570), ...rate("Mortal Reminder", 520) } };
    const vayne = (name: ScenarioName) => recommendPicks({ ...as(play(name), "Vayne", "Kraken Slayer", "Infinity Edge", "Berserker's Greaves"), stats: known });
    const even = vayne("even");
    expect(even.top[0]).toMatchObject({ name: "Phantom Dancer", winRate: 0.54, games: 1000 });
    expect(even.top.some((x) => x.better)).toBe(false);
    const tanks = vayne("three-tanks");
    expect(tanks.top[0]).toMatchObject({ name: "Lord Dominik's Regards", better: true, winRate: 0.58 });
    expect(tanks.top[0].reason).toMatch(/Ornn|Sejuani|Leona/);
    expect(tanks.top[1].name).toBe("Phantom Dancer");
  });

  it("keeps a carry on its core until two items are finished, then lets a counter lead", () => {
    for (const id of ADCS) {
      const first = recommendPicks(as(play("even"), id)).top.find((x) => x.kind === "core")!;
      const second = recommendPicks(as(play("fed-assassin"), id, first.name, "Boots")).top.find((x) => x.kind !== "boots")!;
      expect([id, second.kind]).toEqual([id, "core"]);
    }
    expect(names(recommendPicks(as(play("fed-assassin"), "Jinx", "Hexoptics C44", "Runaan's Hurricane", "Berserker's Greaves")).top)[0]).toBe("Guardian Angel");
  });

  it("ranks later items by how often players buy them in that slot", () => {
    const row = (name: string, slot: number, games: number) => ({ id: riftItem(name).id, slot, games, wins: games / 2 });
    const later = [row("Lord Dominik's Regards", 4, 24000), row("Rapid Firecannon", 4, 6600), row("Guardian Angel", 5, 7300), row("Guardian Angel", 6, 4300)];
    const missFortune: ChampionStats = { ...stats, builds: [played(["Bloodthirster", "The Collector", "Infinity Edge"], 14000)], later, items: { [riftItem("Randuin's Omen").id]: { games: 200, wins: 120, pickRate: 0.02 } } };
    const at = (game: ScenarioName, ...more: string[]) => names(all(recommendPicks({ ...as(play(game), "MissFortune", "Bloodthirster", "The Collector", "Infinity Edge", "Boots of Swiftness", ...more), stats: missFortune })));
    expect(at("even")[0]).toBe("Lord Dominik's Regards");
    expect(at("even", "Lord Dominik's Regards")[0]).toBe("Guardian Angel");
    expect(at("full-ad")).not.toContain("Randuin's Omen");
  });

  it("gives a tank support team items first, and a tank in the jungle its own armor", () => {
    const leona = as(play("even"), "Leona");
    const first = (position: string) => recommendPicks({ ...leona, enemies: [], me: { ...leona.me, position } }).top[0].name;
    expect(first("UTILITY")).toBe("Locket of the Iron Solari");
    expect(first("JUNGLE")).toBe("Sunfire Aegis");
  });

  it.each(ADCS)("%s starts with the style of the build that ships with the app", (id) => {
    expect(variantsFor(champion(id))[0].archetype).toBe(champion(id).archetype);
  });

  it("still helps with no enemies in the game (Practice Tool)", () => {
    const advice = recommendPicks({ ...play("even"), enemies: [] });
    expect(advice.status).toBe("no-enemies");
    expect(advice.top).toHaveLength(3);
    expect(advice.top[0].reason).toContain("Vayne");
  });
});

describe("the score", () => {
  it("counts crit chance from Yun Tal Wildarrows", () => {
    const input = as(play("even"), "Jinx", "Yun Tal Wildarrows", "Berserker's Greaves", "Runaan's Hurricane");
    const infinityEdge = recommendPicks(input).top.find((x) => x.name === "Infinity Edge")!;
    expect(infinityEdge.reasons).toContain("Brings you to 75% crit");
  });

  it("falls from the first pick to the third, and a top pick never looks bad", () => {
    for (const name of Object.keys(SCENARIOS) as ScenarioName[]) {
      if (name === "broken") continue;
      const scores = recommendPicks(play(name)).top.map((x) => x.score);
      expect([...scores].sort((a, b) => b - a)).toEqual(scores);
      expect(scores[0]).toBeGreaterThanOrEqual(55);
    }
  });
});

describe("no flicker", () => {
  it("keeps the order while enemy kills move back and forth by one", () => {
    const base = play("full-ap");
    const shift = (kills: number): PlayerState[] => base.enemies.map((e) => (e.champion?.id === "Diana" ? { ...e, kills } : e));
    let settled = settlePicks(undefined, { ...base, enemies: shift(3) });
    const first = settled.order.join();
    for (let i = 0; i < 20; i++) {
      settled = settlePicks(settled, { ...base, enemies: shift(3 + (i % 2)), gameTime: base.gameTime! + i });
      expect(settled.order.join()).toBe(first);
    }
  });
});
