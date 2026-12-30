import { describe, expect, it } from "vitest";
import { scenarioPayload } from "../dev/scenarios";
import { riftData } from "../dev/riftData";
import { NO_WATCH, watchDeaths } from "./laneCoach";
import { parseLiveGame, type AllGameDataRaw } from "./live";
import { objectiveCall, type CallInput } from "./objectiveCall";
import type { GameSnapshot } from "./types";

type Side = "ORDER" | "CHAOS";
type Down = Partial<Record<Side, Record<string, number>>>;

function game(time: number, down: Down = {}, edit: (raw: AllGameDataRaw) => void = () => {}): GameSnapshot {
  const raw = structuredClone(scenarioPayload("even")) as AllGameDataRaw;
  raw.gameData!.gameTime = time;
  for (const p of raw.allPlayers!) {
    const left = down[p.team as Side]?.[p.position!];
    if (left !== undefined) Object.assign(p, { isDead: true, respawnTimer: left });
  }
  edit(raw);
  return parseLiveGame(raw, riftData())!;
}

const call = (snap: GameSnapshot, input: Partial<CallInput> = {}) => objectiveCall(snap, { watch: watchDeaths(NO_WATCH, snap), ...input });
const reasons = (c: ReturnType<typeof call>) => c?.notes.map((n) => n.k);
const role = (position: string) => (raw: AllGameDataRaw) => {
  const me = raw.allPlayers!.find((p) => p.riotIdGameName === "You")!;
  const other = raw.allPlayers!.find((p) => p.team === me.team && p.position === position)!;
  [me.position, other.position] = [other.position, me.position];
};
const dragons = (killer: string, times: number[]) => (raw: AllGameDataRaw) => (raw.events = { Events: times.map((EventTime) => ({ EventName: "DragonKill", EventTime, KillerName: killer })) });
const foe = game(60).enemies[0]!.riotId;

describe("objective call", () => {
  it("calls Baron with three of them dead, their jungler among them, and says how long it stays free", () => {
    const c = call(game(1500, { CHAOS: { JUNGLE: 40, TOP: 35, MIDDLE: 30 } }))!;
    expect(c.id).toBe("baron");
    expect(c.take).toBeGreaterThanOrEqual(85);
    expect(c.until).toBe(1500 + 30 + 20);
    expect(c.notes).toEqual([
      { k: "numbers", side: "take", ours: 5, theirs: 2 },
      { k: "no-smite", side: "take" },
    ]);
  });

  it("doesn't call Baron on a death that ends before it's killed", () => {
    expect(call(game(1500, { CHAOS: { TOP: 3 } }))).toMatchObject({ id: "dragon" });
    expect(call(game(1500, { CHAOS: { TOP: 3 } }, dragons("Nobody", [1490])))).toBeUndefined();
  });

  it("says leave it while your own team is short", () => {
    const c = call(game(1500, { ORDER: { JUNGLE: 40, TOP: 35 } }))!;
    expect(c.id).toBe("baron");
    expect(c.take).toBeLessThanOrEqual(15);
    expect(reasons(c)).toEqual(["numbers", "steal"]);
    expect(c.until).toBeUndefined();
  });

  it("Baron needs more of an advantage than a dragon", () => {
    const down = { CHAOS: { TOP: 40 } };
    const drake = call(game(1500, down))!;
    const baron = call(game(1500, down, dragons("Nobody", [1490])))!;
    expect([drake.id, baron.id]).toEqual(["dragon", "baron"]);
    expect(baron.take).toBeLessThan(drake.take);
  });

  it("stays quiet with everyone alive, and speaks up right before a spawn", () => {
    expect(call(game(1500))).toBeUndefined();
    expect(call(game(250))).toBeUndefined();
    expect(call(game(270))).toEqual({ id: "dragon", take: 50, at: 300, notes: [{ k: "even", side: "leave" }] });
  });

  it("counts who is there when it spawns, not who is dead right now", () => {
    expect(reasons(call(game(270, { CHAOS: { TOP: 10 } })))).toEqual(["even"]);
    expect(reasons(call(game(270, { CHAOS: { TOP: 30 } })))).toEqual(["numbers"]);
  });

  it("weighs items, souls, buffs and your health", () => {
    const at = (edit?: (raw: AllGameDataRaw) => void, input?: Partial<CallInput>) => call(game(1500, { CHAOS: { TOP: 40 } }, edit), input)!;
    const plain = at().take;
    expect(at(undefined, { teamLead: 4000 }).take).toBeGreaterThan(plain);
    expect(at(undefined, { teamLead: -4000 }).take).toBeLessThan(plain);
    expect(at(undefined, { teamLead: 800 }).take).toBe(plain);
    expect(reasons(at(dragons(foe, [400, 720, 1050])))).toContain("their-soul");
    expect(reasons(at(dragons("You", [400, 720, 1050])))).toContain("our-soul");
    expect(at(undefined, { buffs: [{ id: "elder", ends: 1600, ally: false }] }).take).toBeLessThan(50);
    expect(at((raw) => (raw.activePlayer!.championStats = { currentHealth: 200, maxHealth: 1000 })).take).toBeLessThan(50);
  });

  it("while laning only offers what's near your lane, and everything to a jungler", () => {
    const down = { CHAOS: { JUNGLE: 30, BOTTOM: 30 } };
    const early = (position: string) => call(game(600, down, (raw) => (role(position)(raw), dragons("Nobody", [590])(raw))));
    expect(call(game(600, down))!.id).toBe("dragon");
    expect(early("TOP")!.id).toBe("grubs");
    expect(early("JUNGLE")!.id).toBe("grubs");
    expect(call(game(600, down, dragons("Nobody", [590])))).toBeUndefined();
  });

  it("doesn't send you to grubs or Herald that are about to leave", () => {
    const top = role("TOP");
    const grubs = (time: number) => call(game(time, { CHAOS: { JUNGLE: 45, TOP: 45 } }, (raw) => (top(raw), dragons("Nobody", [time - 5])(raw))));
    expect(grubs(840)).toMatchObject({ id: "grubs", until: 885 });
    expect(grubs(878)?.id).not.toBe("grubs");
    expect(call(game(1178, { CHAOS: { TOP: 35 } }, (raw) => (top(raw), dragons("Nobody", [1170])(raw))))?.id).not.toBe("herald");
  });

  it("ignores a buff that's gone before the objective is there", () => {
    const next = (ends: number, ally: boolean) => call(game(1676, {}, dragons("Nobody", [1415])), { buffs: [{ id: "baron", ends, ally }] })!;
    for (const ally of [true, false]) expect(next(1680, ally)).toMatchObject({ id: "dragon", take: 50 });
    expect(next(1800, false).take).toBeLessThan(50);
  });

  it("says nothing while you're dead or off the Rift", () => {
    expect(call(game(1500, { ORDER: { BOTTOM: 20 }, CHAOS: { JUNGLE: 40 } }))).toBeUndefined();
    expect(call(game(1500, { CHAOS: { JUNGLE: 40 } }, (raw) => (raw.gameData!.gameMode = "ARAM")))).toBeUndefined();
  });
});
