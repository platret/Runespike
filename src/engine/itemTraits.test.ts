import { describe, expect, it } from "vitest";
import { riftData, riftItem } from "../dev/riftData";
import type { ItemEffect, ItemGroup } from "./itemTraits";

const data = riftData();
const legendaries = [...data.items.values()].filter((it) => it.traits?.legendary);
const inGroup = (group: ItemGroup) => legendaries.filter((it) => it.traits!.groups.includes(group)).map((it) => it.name).sort();
const withEffect = (effect: ItemEffect) => legendaries.filter((it) => it.traits!.effects.includes(effect)).map((it) => it.name).sort();

describe("item traits from Riot's descriptions", () => {
  it("finds exactly the 107 finished Rift items, each once", () => {
    expect(legendaries).toHaveLength(107);
    expect(new Set(legendaries.map((it) => it.name)).size).toBe(107);
  });

  it("reads flat and percent stats apart", () => {
    expect(riftItem("Lord Dominik's Regards").traits!.stats).toEqual({ ad: 35, armorPen: 35, crit: 25 });
    expect(riftItem("The Collector").traits!.stats).toEqual({ ad: 50, lethality: 10, crit: 25 });
    expect(riftItem("Wit's End").traits!.stats).toEqual({ as: 50, mr: 45, tenacity: 20 });
  });

  it("counts the crit chance an item grows into", () => {
    expect(riftItem("Yun Tal Wildarrows").traits!.stats).toEqual({ ad: 50, as: 45, crit: 25 });
  });

  it("knows which items can't be bought together", () => {
    expect(inGroup("lastWhisper")).toEqual(["Black Cleaver", "Lord Dominik's Regards", "Mortal Reminder", "Serylda's Grudge", "Terminus"]);
    expect(inGroup("voidPen")).toEqual(["Bloodletter's Curse", "Cryptbloom", "Terminus", "Void Staff"]);
    expect(inGroup("lifeline")).toEqual(["Archangel's Staff", "Immortal Shieldbow", "Maw of Malmortius", "Protoplasm Harness", "Sterak's Gage"]);
    expect(inGroup("annul")).toEqual(["Banshee's Veil", "Edge of Night"]);
    expect(inGroup("manaflow")).toEqual(["Archangel's Staff", "Manamune", "Whispering Circlet", "Winter's Approach"]);
  });

  it("knows what items do", () => {
    expect(withEffect("wounds")).toEqual(["Chempunk Chainsword", "Morellonomicon", "Mortal Reminder", "Thornmail"]);
    expect(withEffect("shieldReaver")).toEqual(["Serpent's Fang"]);
    expect(withEffect("spellShield")).toEqual(["Banshee's Veil", "Edge of Night"]);
    expect(withEffect("magicLifeline")).toEqual(["Maw of Malmortius"]);
    expect(withEffect("cleanse")).toEqual(["Mercurial Scimitar", "Mikael's Blessing"]);
    expect(withEffect("revive")).toEqual(["Guardian Angel"]);
    expect(withEffect("stasis")).toEqual(["Zhonya's Hourglass"]);
    expect(withEffect("rangedOnly")).toEqual(["Runaan's Hurricane"]);
    expect(withEffect("healthDamage")).toEqual(["Blade of The Ruined King", "Liandry's Torment", "Lord Dominik's Regards", "Voltaic Cyclosword"]);
  });

  it("treats every boot upgrade as boots, even without Riot's tag", () => {
    expect(riftItem("Berserker's Greaves").traits!.bootsTier).toBe(2);
    expect(riftItem("Gunmetal Greaves").traits!.bootsTier).toBe(3);
    expect(riftItem("Gunmetal Greaves").tags).toContain("Boots");
  });

  it("maps transformed and Swiftplay items to the item you bought", () => {
    expect(data.itemAliases!.get(3042)).toBe(3004);
    expect(data.itemAliases!.get(3040)).toBe(3003);
    expect(data.itemAliases!.get(3867)).toBe(3865);
    expect(data.itemAliases!.get(323070)).toBe(3070);
    expect(data.itemAliases!.get(2422)).toBe(1001);
  });
});
