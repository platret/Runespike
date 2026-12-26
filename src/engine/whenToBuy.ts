import { COUNTER_ITEMS, type Counter } from "../data/itemKb";
import type { BuildPlan } from "./build";
import { findItem, getItemMap, itemMapFor, setItemMap } from "./staticData";
import type { Item, StaticData } from "./types";

const WHEN: Array<[Counter, string]> = [
  ["antiheal", "When they heal a lot"],
  ["armorpen", "When their front line stacks armor"],
  ["magicpen", "When they stack magic resist"],
  ["mr", "Against mostly magic damage"],
  ["antiburst_ad", "When an assassin keeps jumping on you"],
  ["antiburst_ap", "When a mage can burst you down"],
  ["cleanse", "When crowd control keeps you locked down"],
  ["antitank", "When they stack health"],
  ["armor", "Against mostly physical damage"],
  ["antishield", "When they rely on shields"],
  ["anticrit", "Against a crit carry"],
  ["antias", "Against a carry who lives on auto attacks"],
];

export interface WhenToBuy {
  item: Item;
  when: string;
}

export function whenToBuy(plan: Pick<BuildPlan, "family" | "order">, data: StaticData, mode: string, limit = 6): WhenToBuy[] {
  const seen = new Set(plan.order.map((r) => r.item.id));
  const out: WhenToBuy[] = [];
  const map = getItemMap();
  setItemMap(itemMapFor(mode));
  try {
    for (const [counter, when] of WHEN) {
      if (out.length >= limit) break;
      const item = (COUNTER_ITEMS[counter][plan.family] ?? []).flatMap((name) => findItem(data, name) ?? []).find((it) => !seen.has(it.id));
      if (!item) continue;
      seen.add(item.id);
      out.push({ item, when });
    }
  } finally {
    setItemMap(map);
  }
  return out;
}
