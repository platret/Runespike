import { investedGold } from "./build";
import type { Item, StaticData } from "./types";

const FIRST_PARTS = [3123, 3916, 3076, 3070, 3057, 3802, 3134, 3145, 6660];

export function combine(data: StaticData, item: Item, bag: number[]): number[] {
  const rest = [...bag];
  const use = (it: Item) =>
    it.from.forEach((id) => {
      const at = rest.indexOf(id);
      if (at >= 0) return void rest.splice(at, 1);
      const part = data.items.get(id);
      if (part) use(part);
    });
  use(item);
  return [...rest, item.id];
}

export function bestPart(data: StaticData, item: Item, bag: number[], gold: number, fits: (part: Item) => boolean = () => true): Item | undefined {
  const pool = [...bag];
  const missing: Array<{ part: Item; price: number }> = [];
  const walk = (id: number) => {
    const held = pool.indexOf(id);
    if (held >= 0) return void pool.splice(held, 1);
    const part = data.items.get(id);
    if (!part) return;
    missing.push({ part, price: part.cost - investedGold(data, part, pool) });
    part.from.forEach(walk);
  };
  item.from.forEach(walk);
  const first = ({ part }: { part: Item }) => Number(FIRST_PARTS.includes(part.id));
  return missing.filter((m) => m.price <= gold && fits(m.part)).sort((a, b) => first(b) - first(a) || b.part.cost - a.part.cost || a.part.id - b.part.id)[0]?.part;
}
