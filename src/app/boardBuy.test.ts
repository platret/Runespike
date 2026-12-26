import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { recommendBuild } from "../engine/build";
import type { GameModeKind } from "../engine/mode";
import { shopAdvice } from "../engine/phase";
import { findChampion } from "../engine/staticData";
import { analyzeEnemies } from "../engine/threat";
import type { GameSnapshot } from "../engine/types";
import { boardBuy } from "./boardBuy";

const data = makeFixtureStaticData();
const champion = findChampion(data, "Jinx")!;

function buy(gold: number, mode: GameModeKind = "mayhem", loading = false) {
  const me = { championName: champion.name, champion, riotId: "Me", team: "ORDER" as const, level: 9, items: [], kills: 0, deaths: 0, assists: 0, isMe: true };
  const threat = analyzeEnemies([]);
  const game = { source: "live", gameMode: "KIWI", gameTime: 400, gold, me, allies: [], enemies: [], loading } as GameSnapshot;
  const built = recommendBuild({ data, champion, threat, me, gold, variantIsDefault: true, mode });
  const plan = { ...built, order: built.order.map((r) => ({ ...r, winRate: { rate: 0.55, games: 900, source: "global" as const }, reasons: ["Most built boots for this champion (55% top 3)", "Core item"] })) };
  return { plan, advice: boardBuy(shopAdvice({ data, plan, game, mode, threat }), plan, data, mode) };
}

describe("what to buy next outside Summoner's Rift", () => {
  it("lists the next items of your build with what is left to pay", () => {
    const { plan, advice } = buy(300);
    expect(advice!.top.map((p) => p.id)).toEqual(plan.order.slice(0, 3).map((r) => r.item.id));
    expect(advice!.top[0]).toMatchObject({ affordable: false, remaining: plan.order[0]!.item.cost, winRate: 0.55, games: 900 });
    expect(advice!.steps!.at(-1)).toMatchObject({ now: false, id: plan.order[0]!.item.id, missing: expect.any(Number) });
  });

  it("says so once you can pay for the whole item", () => {
    const { plan, advice } = buy(6000);
    expect(advice!.top[0]!.affordable).toBe(true);
    expect(advice!.steps![0]).toMatchObject({ now: true, kind: "item", id: plan.order[0]!.item.id });
  });

  it("adds no item win rates in Arena and waits for the game to start", () => {
    const { top } = buy(3000, "arena").advice!;
    expect(top.map((p) => [p.winRate, p.reasons])).toEqual(top.map(() => [undefined, ["Core item"]]));
    expect(buy(3000, "mayhem", true).advice).toBeUndefined();
  });
});
