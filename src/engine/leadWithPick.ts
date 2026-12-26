import type { BuildPlan, ItemRec } from "./build";
import type { PickAdvice } from "./pickTypes";
import type { StaticData } from "./types";

export function leadWithPick(plan: BuildPlan, picks: PickAdvice | undefined, data: StaticData, gold: number): BuildPlan {
  const first = picks?.top[0];
  const item = first && data.items.get(first.id);
  if (!first || !item) return plan;
  const known = [...plan.order, ...plan.situational].find((r) => r.item.id === item.id);
  const rec: ItemRec = {
    ...(known ?? { item, kind: first.kind === "boots" ? "boots" : first.kind === "core" ? "core" : "flex", owned: false }),
    reasons: first.reasons,
    invested: item.cost - first.remaining,
  } as ItemRec;
  const owned = plan.order.filter((r) => r.owned);
  const planned = plan.order.filter((r) => !r.owned && r.item.id !== item.id && !(rec.kind === "boots" && r.kind === "boots"));
  const component = first.buyNow && data.items.get(first.buyNow.id);
  return {
    ...plan,
    order: [...owned, rec, ...planned].slice(0, Math.max(6, owned.length)),
    next: { rec, costLeft: first.remaining, missingGold: Math.max(0, Math.ceil(first.remaining - gold)), affordable: first.affordable, ...(component ? { component } : {}) },
  };
}
