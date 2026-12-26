import { assembleStaticData } from "../engine/staticData";
import type { Item, StaticData } from "../engine/types";
import champions from "./ddragon/champions.json";
import items from "./ddragon/items.json";

let cached: StaticData | undefined;

export function riftData(): StaticData {
  return (cached ??= assembleStaticData("16.24.1", champions as never, items as never, [], {}));
}

export function riftItem(name: string): Item {
  const found = [...riftData().items.values()].find((it) => it.name === name && it.sr);
  if (!found) throw new Error(`No Rift item called ${name}`);
  return found;
}
