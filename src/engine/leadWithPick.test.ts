import { describe, expect, it } from "vitest";
import { riftData, riftItem } from "../dev/riftData";
import { SCENARIOS, scenarioPayload, type ScenarioName } from "../dev/scenarios";
import { recommendBuild } from "./build";
import { leadWithPick } from "./leadWithPick";
import { parseLiveGame, type AllGameDataRaw } from "./live";
import { recommendPicks } from "./picks";
import { analyzeEnemies } from "./threat";

const data = riftData();

function setup(name: ScenarioName) {
  const game = parseLiveGame(scenarioPayload(name) as AllGameDataRaw, data)!;
  const champion = game.me.champion!;
  const threat = analyzeEnemies(game.enemies);
  const plan = recommendBuild({ data, champion, threat, me: game.me, gold: game.gold, mode: "sr" });
  const picks = recommendPicks({ data, me: game.me, enemies: game.enemies, gold: game.gold, gameTime: game.gameTime });
  return { game, plan, picks, led: leadWithPick(plan, picks, data, game.gold) };
}

describe("the build plan follows the first pick", () => {
  const games = (Object.keys(SCENARIOS) as ScenarioName[]).filter((n) => n !== "broken");

  it.each(games)("%s", (name) => {
    const { game, picks, led } = setup(name);
    const [first] = picks.top;
    const target = led.order.find((r) => !r.owned)!;
    expect(target.item.id).toBe(first.id);
    expect(target.reasons).toEqual(first.reasons);
    expect(led.next!.rec.item.id).toBe(first.id);
    expect(led.next!.costLeft).toBe(first.remaining);
    expect(led.next!.missingGold).toBe(Math.max(0, first.remaining - game.gold));
    expect(led.next!.component?.id).toBe(first.buyNow?.id);
    expect(new Set(led.order.map((r) => r.item.id)).size).toBe(led.order.length);
  });

  it("leaves the plan alone when there is no advice", () => {
    const { plan } = setup("even");
    expect(leadWithPick(plan, undefined, data, 500)).toBe(plan);
  });

  it("keeps items you own in front", () => {
    const { led } = setup("full-ap");
    expect(led.order.filter((r) => r.owned).map((r) => r.item.id)).toContain(riftItem("Blade of The Ruined King").id);
    expect(led.order.findIndex((r) => !r.owned)).toBe(led.order.filter((r) => r.owned).length);
  });
});
