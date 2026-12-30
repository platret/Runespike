import { describe, expect, it } from "vitest";
import type { BuyStep } from "../engine/pickTypes";
import { toFirstItem } from "./BuySteps";

const step = (name: string, kind: BuyStep["kind"]) => ({ id: 1, name, icon: "", price: 100, kind, now: false }) as BuyStep;

describe("toFirstItem", () => {
  it("ends with the first finished item", () => {
    const list = [step("Doran's Blade", "start"), step("Pickaxe", "part"), step("Infinity Edge", "item"), step("Boots", "part"), step("Rapid Firecannon", "item")];
    expect(toFirstItem(list).map((s) => s.name)).toEqual(["Doran's Blade", "Pickaxe", "Infinity Edge"]);
  });
  it("keeps everything without a finished item, and copes with no steps", () => {
    expect(toFirstItem([step("Pickaxe", "part")])).toHaveLength(1);
    expect(toFirstItem()).toEqual([]);
  });
});
