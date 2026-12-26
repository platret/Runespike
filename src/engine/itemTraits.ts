export type ItemStat =
  | "ad" | "ap" | "armor" | "mr" | "hp" | "mana" | "haste" | "crit" | "critDamage" | "as"
  | "lethality" | "armorPen" | "magicPen" | "magicPenPct" | "ms" | "msPct" | "lifesteal" | "omnivamp"
  | "tenacity" | "healPower" | "manaRegen" | "hpRegen";

export type ItemGroup =
  | "spellblade" | "lifeline" | "manaflow" | "immolate" | "cleave" | "annul" | "quicksilver"
  | "lastWhisper" | "voidPen";

export type ItemEffect =
  | "wounds" | "shieldReaver" | "spellShield" | "stasis" | "revive" | "lifeline" | "magicLifeline"
  | "cleanse" | "antiCrit" | "healthDamage" | "attackGuard" | "rangedOnly";

export interface ItemTraits {
  stats: Partial<Record<ItemStat, number>>;
  groups: ItemGroup[];
  effects: ItemEffect[];
  legendary: boolean;
  bootsTier: 0 | 1 | 2 | 3;
}

export interface RawItem {
  name: string;
  description?: string;
  gold: { total: number; base?: number; purchasable: boolean };
  tags?: string[];
  from?: string[];
  into?: string[];
  maps?: Record<string, boolean>;
  requiredChampion?: string;
  requiredAlly?: string;
  inStore?: boolean;
  hideFromAll?: boolean;
  specialRecipe?: number;
}

const FLAT: Record<string, ItemStat> = {
  "Attack Damage": "ad",
  "Ability Power": "ap",
  Armor: "armor",
  "Magic Resist": "mr",
  Health: "hp",
  Mana: "mana",
  "Ability Haste": "haste",
  Lethality: "lethality",
  "Magic Penetration": "magicPen",
  "Move Speed": "ms",
  "Movement Speed": "ms",
};

const PERCENT: Record<string, ItemStat> = {
  "Critical Strike Chance": "crit",
  "Critical Strike Damage": "critDamage",
  "Attack Speed": "as",
  "Armor Penetration": "armorPen",
  "Magic Penetration": "magicPenPct",
  "Move Speed": "msPct",
  "Movement Speed": "msPct",
  "Life Steal": "lifesteal",
  Omnivamp: "omnivamp",
  Tenacity: "tenacity",
  "Heal and Shield Power": "healPower",
  "Base Mana Regen": "manaRegen",
  "Base Health Regen": "hpRegen",
};

const PASSIVE_GROUPS: Array<[string, ItemGroup]> = [
  ["Spellblade", "spellblade"],
  ["Lifeline", "lifeline"],
  ["Manaflow", "manaflow"],
  ["Immolate", "immolate"],
  ["Cleave", "cleave"],
  ["Annul", "annul"],
  ["Quicksilver", "quicksilver"],
];

export function parseStats(html: string): Partial<Record<ItemStat, number>> {
  const block = /<stats>([\s\S]*?)<\/stats>/.exec(html)?.[1] ?? "";
  const stats: Partial<Record<ItemStat, number>> = {};
  for (const [, value, percent, label] of block.matchAll(/<attention>\s*([\d.]+)(%?)\s*<\/attention>\s*([^<]+)/g)) {
    const key = (percent ? PERCENT : FLAT)[label.trim()];
    if (key) stats[key] = (stats[key] ?? 0) + Number(value);
  }
  const [, grown, most] = /gain ([\w ]+?) permanently up to (\d+)%/.exec(html) ?? [];
  if (PERCENT[grown]) stats[PERCENT[grown]] = Number(most);
  return stats;
}

function groupsOf(html: string, stats: Partial<Record<ItemStat, number>>): ItemGroup[] {
  const groups = PASSIVE_GROUPS.filter(([name]) => new RegExp(`<(passive|active)>${name}`).test(html)).map(([, group]) => group);
  if (stats.armorPen || /<scaleArmor>Armor (Penetration|by )/.test(html)) groups.push("lastWhisper");
  if (stats.magicPenPct || /<scaleMR>Magic (Penetration|Resist by )/.test(html)) groups.push("voidPen");
  return groups;
}

function effectsOf(html: string, groups: ItemGroup[]): ItemEffect[] {
  const text = html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  const found: Array<[ItemEffect, boolean]> = [
    ["wounds", /\d+% Wounds/.test(text)],
    ["shieldReaver", text.includes("Shield Reaver")],
    ["spellShield", text.includes("Spell Shield")],
    ["revive", /<passive>Rebirth/.test(html)],
    ["stasis", text.includes("Stasis") && !/<passive>Rebirth/.test(html)],
    ["lifeline", groups.includes("lifeline") && !/Taking magic damage that would/.test(text)],
    ["magicLifeline", groups.includes("lifeline") && /Taking magic damage that would/.test(text)],
    ["cleanse", /removes? all crowd control/i.test(text)],
    ["antiCrit", text.includes("less damage from Critical Strikes")],
    ["healthDamage", /(enemy's|target's) current health|\d% max health (magic|physical) damage per|based on their bonus health/i.test(text)],
    ["attackGuard", /Reduces incoming damage from Attacks/i.test(text)],
    ["rangedOnly", /<passive>Wind's Fury/.test(html)],
  ];
  return found.filter(([, on]) => on).map(([effect]) => effect);
}

const onRift = (id: number, it: RawItem) =>
  id < 100000 && it.maps?.["11"] === true && it.gold.purchasable && !it.hideFromAll && !it.requiredChampion && !it.requiredAlly;

const BASIC_BOOTS = "1001";
const FREE_BOOTS = "2422";

export function itemAliases(raw: Record<string, RawItem>): Map<number, number> {
  const aliases = new Map<number, number>();
  for (const [key, it] of Object.entries(raw)) {
    const id = Number(key);
    if (id < 100000 && it.specialRecipe && raw[it.specialRecipe] && !(it.gold.purchasable && it.inStore !== false)) aliases.set(id, it.specialRecipe);
    const copyOf = id >= 320000 && id < 330000 ? id - 320000 : 0;
    if (copyOf && raw[copyOf]?.name === it.name) aliases.set(id, raw[copyOf].inStore === false && raw[copyOf].specialRecipe ? raw[copyOf].specialRecipe! : copyOf);
  }
  if (raw[FREE_BOOTS] && raw[BASIC_BOOTS]) aliases.set(Number(FREE_BOOTS), Number(BASIC_BOOTS));
  for (const [id, base] of aliases) if (aliases.has(base)) aliases.set(id, aliases.get(base)!);
  return aliases;
}

export function bootsTier(id: number, raw: Record<string, RawItem>): 0 | 1 | 2 | 3 {
  const it = raw[id];
  const from = (it?.from ?? []).map(Number);
  if (!it) return 0;
  if (!from.length) return it.tags?.includes("Boots") ? 1 : 0;
  const parent = Math.max(...from.map((f) => bootsTier(f, raw)));
  return parent === 0 ? 0 : parent === 1 ? 2 : 3;
}

export function itemTraits(id: number, raw: Record<string, RawItem>, transformed?: RawItem): ItemTraits {
  const it = raw[id];
  const html = it.description ?? "";
  const stats = parseStats(html);
  const boots = bootsTier(id, raw);
  const groups = boots ? [] : groupsOf(html + (transformed?.description ?? ""), stats);
  const upgrades = (it.into ?? []).map(Number).some((next) => raw[next] && onRift(next, raw[next]) && raw[next].specialRecipe !== id);
  return {
    stats,
    groups,
    effects: effectsOf(html, groups),
    legendary: boots === 0 && onRift(id, it) && !!it.from?.length && (it.gold.base ?? 0) > 0 && it.gold.total >= 1500 && !upgrades,
    bootsTier: boots,
  };
}
