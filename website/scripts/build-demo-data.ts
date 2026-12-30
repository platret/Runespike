// Writes advice-data.json: the smallest item/champion set that gives the SAME answers as the full patch data.
import { writeFileSync } from "node:fs";
import { riftData, riftItem } from "../../src/dev/riftData";
import { RIFT_BUILDS } from "../../src/data/riftBuilds";
import { fitFor } from "../../src/engine/picks";
import { CHAMPIONS, ENEMY_ITEMS, ME } from "../src/demo/situations";

const data = riftData();
const me = data.championsById.get(ME)!;
const keep = new Set<number>();
const add = (id: number) => {
  const it = data.items.get(id);
  if (!it || keep.has(id)) return;
  keep.add(id);
  it.from.forEach(add); // recipes: prices and "buy this part now" need every component
};
// 1. everything the shipped builds name  2. every other legendary the scorer lets in (fit >= 0.7)  3. all boots
for (const b of Object.values(RIFT_BUILDS[ME]).flat()) for (const n of [...b!.core, ...b!.flex, ...b!.boots, ...b!.start]) add(riftItem(n).id);
for (const it of data.items.values()) {
  if (it.traits!.legendary && fitFor(it, me.archetype) >= 0.7) add(it.id);
  if (it.traits!.bootsTier === 2 && it.sr) add(it.id);
}
const pool = keep.size;
ENEMY_ITEMS.forEach((n) => add(riftItem(n).id));

const STATS = ["FlatPhysicalDamageMod", "FlatCritChanceMod", "FlatMagicDamageMod"]; // read by builtDamage.ts
const TAGS = ["Trinket", "Consumable", "Boots", "ArmorPenetration", "MagicPenetration"]; // the only tags read
const items = [...keep].sort((a, b) => a - b).map((id) => {
  const it = data.items.get(id)!;
  const stats = Object.fromEntries(Object.entries(it.stats).filter(([k]) => STATS.includes(k)));
  return { id, name: it.name, cost: it.cost, from: it.from, sr: it.sr, tags: it.tags.filter((t) => TAGS.includes(t)), stats, statLines: it.statLines.slice(0, 2), traits: it.traits };
});
const champions = CHAMPIONS.map((id) => {
  const { icon: _, tags: __, ...c } = data.championsById.get(id)!;
  return c;
});
const json = JSON.stringify({ version: data.version, items, champions });
writeFileSync(new URL("../src/demo/advice-data.json", import.meta.url), json);
console.log(`items ${items.length} (${pool} for ${ME}, ${items.length - pool} only on enemies), champions ${champions.length}, ${json.length} bytes`);
