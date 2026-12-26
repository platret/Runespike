import { describe, expect, it } from "vitest";
import { riftData, riftItem } from "../dev/riftData";
import { scenarioPayload } from "../dev/scenarios";
import { readEnemies } from "./enemyRead";
import { parseLiveGame, type AllGameDataRaw } from "./live";

const data = riftData();
const enemies = parseLiveGame(scenarioPayload("even") as AllGameDataRaw, data)!.enemies;
const buying = (champion: string, ...items: string[]) =>
  enemies.map((e) => (e.champion?.id === champion ? { ...e, items: items.map((n) => ({ id: riftItem(n).id, name: n })) } : e));
const read = (list = enemies) => readEnemies(list, data, "ad");

describe("what the enemies bought", () => {
  it("raises the need for anti-heal when they buy lifesteal", () => {
    const after = read(buying("Jinx", "Bloodthirster", "Blade of The Ruined King"));
    expect(after.needs.wounds.value).toBeGreaterThan(read().needs.wounds.value);
    expect(after.needs.wounds.seen).toBe("Jinx bought Bloodthirster");
  });

  it("names the armor item behind the need for armor penetration", () => {
    const after = read(buying("Nautilus", "Thornmail", "Frozen Heart"));
    expect(after.needs.armorPen.value).toBeGreaterThan(read().needs.armorPen.value);
    expect(after.needs.armorPen.seen).toMatch(/^Nautilus bought /);
  });

  it("takes a crit carry more seriously than the same carry without crit", () => {
    expect(read(buying("Jinx", "Infinity Edge", "Runaan's Hurricane")).needs.attackGuard.value).toBeGreaterThan(read(buying("Jinx", "Kraken Slayer")).needs.attackGuard.value);
  });

  it("counts an enemy with more items as the bigger threat", () => {
    const share = (champion: string) => read(buying(champion, "Rabadon's Deathcap", "Shadowflame")).team.apShare;
    expect(share("Syndra")).toBeGreaterThan(read().team.apShare);
  });

  it("says nothing about items nobody has", () => {
    expect(Object.values(read().needs).every((n) => !n.seen)).toBe(true);
  });
});
