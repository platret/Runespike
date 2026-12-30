import { describe, expect, it } from "vitest";
import { boardBuy } from "../app/boardBuy";
import { riftData, riftItem } from "../dev/riftData";
import { scenarioPayload } from "../dev/scenarios";
import { recommendBuild } from "./build";
import { buySteps } from "./buySteps";
import { parseLiveGame, withQuestBoots, type AllGameDataRaw } from "./live";
import { shopAdvice } from "./phase";
import { settlePicks, type PickInput } from "./picks";
import { analyzeEnemies } from "./threat";
import type { GameSnapshot } from "./types";

const data = riftData();
const BOOTS = 1001;
const FREE_PAIR = 2422;
const RUNES = [8008, 9111, 9104, 8017, 8304, 8345];
const isBoots = (id: number) => !!data.items.get(id)?.tags.includes("Boots");

function live(itemIds: number[], runes = RUNES): GameSnapshot {
  const raw = structuredClone(scenarioPayload("even")) as AllGameDataRaw;
  raw.activePlayer!.fullRunes = { generalRunes: runes.map((id) => ({ id })) };
  const me = raw.allPlayers!.find((p) => (p.riotId ?? p.summonerName) === (raw.activePlayer!.riotId ?? raw.activePlayer!.summonerName))!;
  me.items = itemIds.map((itemID, slot) => ({ itemID, slot, displayName: "", count: 1 })) as typeof me.items;
  return parseLiveGame(raw, data)!;
}

function advice(game: GameSnapshot, gold: number, gameTime = 600) {
  const champion = data.championsById.get("Yunara") ?? data.championsById.get("Jinx")!;
  const me = { ...game.me, champion, championName: champion.name };
  const input: PickInput = { data, me, champion, enemies: game.enemies, gold, gameTime, bootsFrom: game.bootsFrom };
  const settled = settlePicks(undefined, input);
  const threat = analyzeEnemies(game.enemies);
  const plan = recommendBuild({ data, champion, threat, me, gold, bootsFrom: game.bootsFrom, questBoots: game.questBoots, variantIsDefault: true, mode: "aram" });
  const shop = shopAdvice({ data, plan, game: { ...game, me, gold, gameTime }, mode: "aram", threat });
  return { picks: [...settled.advice.top, ...settled.advice.more], steps: buySteps(input, settled), plan, shop, board: boardBuy(shop, plan, data, "aram")! };
}

describe("boots with the Magical Footwear rune", () => {
  it("knows from your runes that a free pair is on its way", () => {
    expect(live([1055]).bootsFrom).toBe("rune");
    expect(live([1055], [8008, 9111]).bootsFrom).toBeUndefined();
    expect(live([1055, FREE_PAIR]).bootsFrom).toBeUndefined();
    expect(live([1055, riftItem("Berserker's Greaves").id]).bootsFrom).toBeUndefined();
  });

  it("never tells you to buy boots before the free pair is there, or after the bot lane quest hid your pair", () => {
    const core = riftItem("Kraken Slayer").id;
    const at = (snap: GameSnapshot, gameTime: number) => ({ ...snap, me: { ...snap.me, position: "BOTTOM" }, gameTime });
    const hidden = withQuestBoots(at(live([core, FREE_PAIR], []), 700), at(live([core], []), 760), data);
    expect(hidden.bootsFrom).toBe("quest");
    expect(withQuestBoots(hidden, at(live([core]), 800), data).bootsFrom).toBe("quest");
    for (const game of [live([1055]), live([1055, core]), hidden])
      for (let gold = 0; gold <= 5000; gold += 250) {
        const { picks, steps, plan, shop, board } = advice(game, gold);
        const told = [...picks.map((p) => p.id), ...steps.map((s) => s.id), ...shop.buyNow.map((b) => Number(b.itemId)), ...board.top.map((p) => p.id), ...board.steps!.map((s) => s.id)];
        expect(told.filter(isBoots)).toEqual([]);
        expect(plan.next && isBoots(plan.next.rec.item.id)).toBeFalsy();
        expect(shop.saveFor && isBoots(Number(shop.saveFor.itemId))).toBeFalsy();
        expect(shop.tips.join()).not.toMatch(/boots/i);
      }
  });

  it("ticks your boots off once the bot lane quest took them", () => {
    const at = (snap: GameSnapshot, gameTime: number) => ({ ...snap, me: { ...snap.me, position: "BOTTOM" }, gameTime });
    const core = riftItem("Kraken Slayer").id;
    const swift = riftItem("Boots of Swiftness");
    const { plan } = advice(withQuestBoots(at(live([core, swift.id], []), 700), at(live([core], []), 760), data), 2000);
    expect(plan.boots).toMatchObject({ item: { id: swift.id }, owned: true });
    const basic = advice(withQuestBoots(at(live([core, FREE_PAIR]), 700), at(live([core]), 760), data), 2000);
    expect(basic.plan.boots!.owned).toBe(true);
    expect(basic.plan.boots!.reasons).toEqual(["Your boots moved to the extra slot from the bot lane quest"]);
  });

  it("only trusts the quest for a bot laner who had boots in this game", () => {
    const at = (snap: GameSnapshot, position: string, gameTime: number) => ({ ...snap, me: { ...snap.me, position }, gameTime });
    const without = live([1055], []);
    expect(withQuestBoots(null, at(without, "BOTTOM", 700), data).bootsFrom).toBeUndefined();
    expect(withQuestBoots(at(without, "BOTTOM", 600), at(without, "BOTTOM", 700), data).bootsFrom).toBeUndefined();
    expect(withQuestBoots(at(live([BOOTS], []), "MIDDLE", 600), at(without, "MIDDLE", 700), data).bootsFrom).toBeUndefined();
    expect(withQuestBoots(at(live([BOOTS], []), "BOTTOM", 1500), at(without, "BOTTOM", 5), data).bootsFrom).toBeUndefined();
  });

  it("doesn't take an undo or a sale of boots for the quest", () => {
    const core = riftItem("Kraken Slayer").id;
    const swift = riftItem("Boots of Swiftness");
    const at = (itemIds: number[], gold: number, gameTime = 700) => {
      const snap = live(itemIds, []);
      return { ...snap, me: { ...snap.me, position: "BOTTOM" }, gold, gameTime };
    };
    const source = (from: GameSnapshot, to: GameSnapshot) => withQuestBoots(from, { ...to, gameTime: 703 }, data).bootsFrom;
    const worn = at([core, swift.id], 200);
    expect(source(worn, at([core], 200 + swift.cost))).toBeUndefined();
    expect(source(worn, at([core], 200 + swift.cost * 0.7))).toBeUndefined();
    expect(source(worn, at([core, 1038], 200 + swift.cost - 1300 + 300))).toBeUndefined();
    expect(source(at([core, BOOTS], 100), at([core], 400))).toBeUndefined();
    expect(source(at([core, BOOTS], 100), at([core], 310))).toBeUndefined();
    expect(source(worn, at([core], 206))).toBe("quest");
    expect(source(worn, at([core], 550))).toBe("quest");
    expect(source(at([core, BOOTS], 100), at([core], 160))).toBe("quest");
    expect(source(at([core, swift.id], 1500), at([core, 1038], 200))).toBe("quest");
  });

  it("still tells everyone else to buy boots", () => {
    const { picks, plan } = advice(live([1055, riftItem("Kraken Slayer").id], []), 1100);
    expect(picks.some((p) => isBoots(p.id))).toBe(true);
    expect(isBoots(plan.next!.rec.item.id)).toBe(true);
  });

  it("counts the free pair as your boots, so only the upgrade is left to pay", () => {
    const { picks, steps, plan, shop } = advice(live([riftItem("Kraken Slayer").id, FREE_PAIR]), 5000);
    const upgrade = picks.find((p) => isBoots(p.id))!;
    expect(upgrade.remaining).toBe(upgrade.cost - 300);
    expect([...steps.map((s) => s.id), ...shop.buyNow.map((b) => Number(b.itemId))]).not.toContain(BOOTS);
    expect(steps.find((s) => isBoots(s.id))!.price).toBe(upgrade.cost - 300);
    expect(plan.boots!.invested).toBe(300);
    expect(plan.boots!.waits).toBeUndefined();
  });
});
