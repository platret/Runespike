import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { recommendBuild } from "./build";
import { findChampion } from "./staticData";
import { analyzeEnemies } from "./threat";
import { whenToBuy } from "./whenToBuy";

const data = makeFixtureStaticData();
const plan = recommendBuild({ data, champion: findChampion(data, "Ahri")!, threat: analyzeEnemies([]), mode: "sr", startGold: 500 });

describe("when to buy something else", () => {
  it("offers items outside the build, each once and with a reason", () => {
    const rows = whenToBuy(plan, data, "sr");
    const ids = rows.map((r) => r.item.id);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of plan.order) expect(ids).not.toContain(r.item.id);
    for (const r of rows) expect(r.when).not.toBe("");
  });

  it("keeps to the limit", () => {
    expect(whenToBuy(plan, data, "sr", 2).length).toBeLessThanOrEqual(2);
  });
});
