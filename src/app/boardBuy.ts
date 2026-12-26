import type { BuildPlan, ItemRec } from "../engine/build";
import type { GameModeKind } from "../engine/mode";
import type { ShopAdvice } from "../engine/phase";
import type { BuyStep, ItemPick, PickKind } from "../engine/pickTypes";
import type { Item, StaticData } from "../engine/types";
import type { BuyAdvice } from "../ui/BuyNext";

const TOP = 3;
const KIND: Partial<Record<ItemRec["kind"], PickKind>> = { boots: "boots", situational: "counter" };

const base = ({ id, name, icon, cost }: Item) => ({ id, name, icon, cost });

function toPick(rec: ItemRec, gold: number, rates: boolean): ItemPick {
  const remaining = Math.max(0, rec.item.cost - rec.invested);
  const reasons = rates ? rec.reasons : rec.reasons.filter((r) => !r.includes("%"));
  return {
    ...base(rec.item),
    score: 0,
    kind: KIND[rec.kind] ?? "core",
    reason: reasons[0] ?? "",
    reasons,
    remaining,
    affordable: remaining <= gold,
    ...(rates && rec.winRate ? { winRate: rec.winRate.rate, games: rec.winRate.games } : {}),
  };
}

function stepsOf(shop: ShopAdvice, data: StaticData): BuyStep[] {
  const step = (id: string, rest: Pick<BuyStep, "now"> & Partial<BuyStep>): BuyStep[] => {
    const item = data.items.get(Number(id));
    return item ? [{ ...base(item), price: item.cost, kind: item.completed ? "item" : "part", ...rest }] : [];
  };
  return [...shop.buyNow.flatMap((b) => step(b.itemId, { now: true, price: b.cost })), ...(shop.saveFor ? step(shop.saveFor.itemId, { now: false, missing: shop.saveFor.need }) : [])];
}

export function boardBuy(shop: ShopAdvice, plan: BuildPlan | undefined, data: StaticData, mode: GameModeKind): BuyAdvice | undefined {
  if (!plan || shop.phase === "pregame") return undefined;
  const open = (list: ItemRec[]) => list.filter((r) => !r.owned && !r.waits).map((r) => toPick(r, shop.gold ?? 0, mode !== "arena"));
  const order = open(plan.order);
  const planned = new Set(plan.order.map((r) => r.item.id));
  return { top: order.slice(0, TOP), more: open(plan.situational.filter((r) => !planned.has(r.item.id))).slice(0, TOP), steps: stepsOf(shop, data) };
}
