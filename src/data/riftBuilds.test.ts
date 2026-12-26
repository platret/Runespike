import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CHAMPION_KB } from "./championKb";
import { RIFT_BUILDS, RIFT_TEMPLATES, SUPPORT_TANK, type RiftBuild } from "./riftBuilds";

interface RawItem {
  name: string;
  description: string;
  gold: { total: number; purchasable: boolean };
  tags: string[];
  maps: Record<string, boolean>;
  from?: string[];
  into?: string[];
  requiredChampion?: string;
  inStore?: boolean;
  specialRecipe?: number;
}

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../dev/ddragon/${name}.json`, import.meta.url), "utf8"));
const items: Record<string, RawItem> = fixture("items");
const champions: Record<string, { stats: { attackrange: number } }> = fixture("champions");

const onRift = (id: string, item: RawItem) =>
  Number(id) < 100000 && item.maps["11"] && item.gold.purchasable && item.inStore !== false && !item.requiredChampion;
const shop = new Map(Object.entries(items).filter(([id, item]) => onRift(id, item)).map(([id, item]) => [item.name, { id, ...item }]));
const get = (name: string) => {
  const item = shop.get(name);
  if (!item) throw new Error(`${name} is not sold on Summoner's Rift`);
  return item;
};

const isBoots = (name: string) => get(name).tags.includes("Boots");
const isLegendary = (name: string) => {
  const item = get(name);
  return !isBoots(name) && !!item.from?.length && !item.into?.length && item.gold.total >= 2200;
};
const isTier2Boots = (name: string) => isBoots(name) && !!get(name).from?.includes("1001");
const isRangedOnly = (name: string) => get(name).description.includes("<passive>Wind's Fury");
const isMelee = (championId: string) => champions[championId].stats.attackrange < 300;

const NAMED_GROUPS = ["Spellblade", "Lifeline", "Manaflow", "Cleave", "Immolate", "Annul", "Quicksilver"];
const groupsOf = (name: string) => {
  const item = get(name);
  const transformed = Object.values(items).find((other) => other.specialRecipe === Number(item.id));
  const html = item.description + (transformed?.description ?? "");
  const groups = NAMED_GROUPS.filter((passive) => new RegExp(`<(passive|active)>${passive}`).test(html));
  if (/%<\/attention> Armor Penetration|<scaleArmor>Armor (Penetration|by )/.test(html)) groups.push("Last Whisper");
  if (/%<\/attention> Magic Penetration|<scaleMR>Magic (Penetration|Resist by )/.test(html)) groups.push("Void Staff");
  return groups;
};
const critOf = (name: string) => {
  const { description } = get(name);
  return /Critical Strike Chance permanently up to (\d+)%/.test(description)
    ? Number(/permanently up to (\d+)%/.exec(description)?.[1])
    : Number(/<attention>(\d+)%<\/attention> Critical Strike Chance/.exec(description)?.[1] ?? 0);
};

const answers: Record<string, RegExp> = {
  "heavy armor": /Armor Penetration|<scaleArmor>Armor by|%<\/attention> Magic Penetration/,
  healing: /% Wounds/,
  "magic burst": /<\/attention> Magic Resist|Spell Shield/,
  "attack damage assassins": /<\/attention> Armor(<|$)|<passive>(Lifeline|Rebirth)/,
  "crowd control": /crowd control|Spell Shield/,
};

const championBuilds: Array<[string, string, RiftBuild]> = Object.entries(RIFT_BUILDS).flatMap(([championId, roles]) =>
  Object.values(roles).flatMap((builds) => builds.map((build): [string, string, RiftBuild] => [championId, `${championId}: ${build.label}`, build])),
);
const templates = Object.entries({ ...RIFT_TEMPLATES, "support tank": SUPPORT_TANK }).map(([archetype, build]): [string, RiftBuild] => [`template ${archetype}`, build]);
const allBuilds = [...championBuilds.map(([, label, build]): [string, RiftBuild] => [label, build]), ...templates];

describe("item groups read from the descriptions", () => {
  it.each([
    ["Essence Reaver", "Spellblade"],
    ["Archangel's Staff", "Lifeline"],
    ["Immortal Shieldbow", "Lifeline"],
    ["Terminus", "Last Whisper"],
    ["Terminus", "Void Staff"],
    ["Black Cleaver", "Last Whisper"],
    ["Bloodletter's Curse", "Void Staff"],
    ["Manamune", "Manaflow"],
    ["Profane Hydra", "Cleave"],
    ["Edge of Night", "Annul"],
    ["Mercurial Scimitar", "Quicksilver"],
    ["Sunfire Aegis", "Immolate"],
  ])("%s is in %s", (name, group) => expect(groupsOf(name)).toContain(group));

  it("leaves unrelated items out", () => {
    expect(groupsOf("Infinity Edge")).toEqual([]);
    expect(groupsOf("Shadowflame")).toEqual([]);
    expect(groupsOf("The Collector")).toEqual([]);
  });
});

describe.each(allBuilds)("%s", (_label, build) => {
  it("uses items sold on Summoner's Rift, each once", () => {
    const names = [...build.core, ...build.flex, ...build.boots, ...build.start];
    expect(names.filter((name) => !shop.has(name))).toEqual([]);
    expect(new Set(names).size).toBe(names.length);
  });

  it("has three finished core items and six to nine finished situational items", () => {
    expect(build.core).toHaveLength(3);
    expect(build.flex.length).toBeGreaterThanOrEqual(6);
    expect(build.flex.length).toBeLessThanOrEqual(9);
    expect([...build.core, ...build.flex].filter((name) => !isLegendary(name))).toEqual([]);
  });

  it("lists tier-2 boots and affordable starting items", () => {
    expect(build.boots.length).toBeGreaterThan(0);
    expect(build.boots.filter((name) => !isTier2Boots(name))).toEqual([]);
    expect(build.start.length).toBeGreaterThan(0);
    expect(build.start.reduce((sum, name) => sum + get(name).gold.total, 0)).toBeLessThanOrEqual(500);
  });

  it("has a core the shop allows", () => {
    const groups = build.core.flatMap(groupsOf);
    expect(new Set(groups).size, groups.join(", ")).toBe(groups.length);
  });

  it("never plans more than 100% critical strike chance", () => {
    const crit = [...build.core, ...build.flex.slice(0, 3)].reduce((sum, name) => sum + critOf(name), 0);
    expect(crit).toBeLessThanOrEqual(100);
  });
});

describe("champion builds", () => {
  it("use known champions and give each build its own name and core", () => {
    expect(Object.keys(RIFT_BUILDS).filter((id) => !champions[id] || !CHAMPION_KB[id])).toEqual([]);
    for (const roles of Object.values(RIFT_BUILDS))
      for (const builds of Object.values(roles)) {
        expect(new Set(builds.map((build) => build.label)).size).toBe(builds.length);
        expect(new Set(builds.map((build) => [...build.core].sort().join())).size).toBe(builds.length);
      }
  });

  it.each(["Vayne", "MissFortune", "Nilah", "Ezreal"])("%s has a bot build", (id) => {
    expect(RIFT_BUILDS[id].bot?.length).toBeGreaterThan(0);
  });

  it("keep ranged-only items off melee champions", () => {
    expect(isRangedOnly("Runaan's Hurricane")).toBe(true);
    expect(isMelee("Nilah")).toBe(true);
    const wrong = championBuilds.filter(([id, , build]) => isMelee(id) && [...build.core, ...build.flex].some(isRangedOnly));
    expect(wrong.map(([, label]) => label)).toEqual([]);
  });

  it.each(championBuilds)("%s can answer every kind of enemy team (%s)", (_id, _label, build) => {
    const pool = [...build.core, ...build.flex].map((name) => get(name).description);
    const missing = Object.entries(answers).filter(([, pattern]) => !pool.some((html) => pattern.test(html)));
    expect(missing.map(([threat]) => threat)).toEqual([]);
  });
});

describe("templates", () => {
  it("cover every archetype a champion has", () => {
    const used = new Set(Object.values(CHAMPION_KB).map((entry) => entry.a));
    expect([...used].filter((archetype) => !RIFT_TEMPLATES[archetype])).toEqual([]);
    expect(Object.keys(RIFT_TEMPLATES)).toHaveLength(13);
  });

  it("hold no ranged-only item, because melee champions share them", () => {
    expect(templates.filter(([, build]) => [...build.core, ...build.flex].some(isRangedOnly))).toEqual([]);
  });
});
