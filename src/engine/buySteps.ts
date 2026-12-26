import { investedGold } from "./build";
import { pickItem } from "./enemyRead";
import { settlePicks, type PickInput, type SettledPicks } from "./picks";
import type { BuyStep, PickAdvice } from "./pickTypes";
import type { Item, StaticData } from "./types";
import { bestPart, combine } from "./parts";

const STARTERS_UNTIL_S = 120;
const MAX_STEPS = 6;
const BIG_PART = 700;
const BASIC_BOOTS = 1001;
const HEAVY_HEALING = 0.6;
const BAG = 6;

const isTrinket = (it: Item | undefined) => !!it?.tags.includes("Trinket");
const isConsumable = (it: Item | undefined) => !!it?.tags.includes("Consumable");
const bootsTier = (it: Item | undefined) => it?.traits?.bootsTier ?? 0;
const hasWounds = (it: Item | undefined) => !!it?.traits?.effects.includes("wounds");

function woundsPart(data: StaticData, items: number[]): Item | undefined {
  const goal = items.flatMap((id) => data.items.get(id) ?? []).find(hasWounds);
  return goal?.from.flatMap((id) => data.items.get(id) ?? []).find(hasWounds);
}

export function buySteps(input: PickInput, settled: SettledPicks, starter: Item[] = settled.start): BuyStep[] {
  const { data, me } = input;
  const steps: BuyStep[] = [];
  let bag = me.items.map((i) => i.id).filter((id) => !isTrinket(data.items.get(id)));
  let left = Math.max(0, Math.floor(input.gold) || 0);
  let saving = false;
  const price = (it: Item) => it.cost - investedGold(data, it, bag);
  const fits = (it: Item) => combine(data, it, bag).length <= BAG;
  const leader = (ids: number[]) => {
    const first = settlePicks(settled, { ...input, me: { ...me, items: ids.map((id) => ({ id, name: data.items.get(id)?.name ?? "" })) } }).advice.top[0];
    return first && data.items.get(first.id);
  };
  const add = (it: Item, kind: BuyStep["kind"]) => {
    const cost = price(it);
    const now = !saving && cost <= left;
    steps.push({ ...pickItem(it), price: cost, kind, now, ...(now || saving ? {} : { missing: cost - left }) });
    left = now ? left - cost : 0;
    saving ||= !now;
    if (!isConsumable(it)) bag = combine(data, it, bag);
  };

  const starting = (input.gameTime ?? 0) < STARTERS_UNTIL_S && !bag.length;
  if (starting) for (const it of starter) if (!(input.bootsFrom && bootsTier(it))) add(it, "start");

  const { top, more } = settled.advice;
  let target = top[0] && data.items.get(top[0].id);
  const wounds = settled.owned && settled.wounds >= HEAVY_HEALING && !hasWounds(target) && !bag.some((id) => hasWounds(data.items.get(id)));
  const early = wounds ? woundsPart(data, [...top, ...more].map((p) => p.id)) : undefined;
  if (early && price(early) <= left && fits(early)) add(early, "part");

  while (target && steps.length < MAX_STEPS) {
    let started = target.from.some((id) => bag.includes(id) && data.items.get(id)!.cost >= BIG_PART);
    const boots = data.items.get(BASIC_BOOTS);
    const wantsBoots = !!boots && !bootsTier(target) && !bag.some((id) => bootsTier(data.items.get(id))) && bootsTier(leader(combine(data, target, bag))) > 0;
    let bootsBought = !wantsBoots;
    while (!saving && price(target) > left) {
      const part = bestPart(data, target, bag, left, fits);
      if (started && !bootsBought && boots && (part?.cost ?? 0) < BIG_PART) {
        bootsBought = true;
        if (boots.cost <= left && fits(boots)) {
          add(boots, "part");
          continue;
        }
      }
      if (!part) break;
      started ||= part.cost >= BIG_PART;
      add(part, "part");
    }
    const aim = saving || started || bootsTier(target) || price(target) <= left ? undefined : bestPart(data, target, bag, Infinity, fits);
    if (aim) add(aim, "part");
    add(target, "item");
    target = leader(bag);
  }
  return steps.slice(0, MAX_STEPS);
}

export function withSteps(input: PickInput, settled: SettledPicks, starter?: Item[]): PickAdvice {
  const { advice } = settled;
  const [first, ...rest] = advice.top;
  if (!first) return advice;
  const steps = buySteps(input, settled, starter);
  const { buyNow: _, ...lead } = first;
  const part = first.affordable ? undefined : steps.find((s) => s.now && s.kind !== "item");
  return { ...advice, steps, top: [{ ...lead, ...(part ? { buyNow: { id: part.id, name: part.name, icon: part.icon, cost: part.price } } : {}) }, ...rest] };
}
