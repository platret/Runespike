import { describe, expect, it } from "vitest";
import { scenarioPayload } from "../dev/scenarios";
import { riftData } from "../dev/riftData";
import { NO_WATCH, laneCoach, watchDeaths, type CoachInput, type LaneCoach, type LaneWatch } from "./laneCoach";
import { parseLiveGame, type AllGameDataRaw } from "./live";
import type { GameSnapshot } from "./types";

type Deaths = Record<string, number>;

function game(time: number, deaths: Deaths = {}, edit: (raw: AllGameDataRaw) => void = () => {}): GameSnapshot {
  const raw = structuredClone(scenarioPayload("even")) as AllGameDataRaw;
  raw.gameData!.gameTime = time;
  for (const p of raw.allPlayers!) {
    const left = deaths[p.championName] ?? deaths[p.riotIdGameName!];
    if (left !== undefined) Object.assign(p, { isDead: true, respawnTimer: left });
  }
  edit(raw);
  return parseLiveGame(raw, riftData())!;
}

const coach = (snap: GameSnapshot, input: Partial<CoachInput> = {}) => laneCoach(snap, { watch: watchDeaths(NO_WATCH, snap), ...input });
const reasons = (c?: LaneCoach) => c?.notes.map((n) => n.k);
const QUIET = 420;

describe("lane coach", () => {
  it("leans to pushing while both lane opponents are dead, and counts down to their return", () => {
    const c = coach(game(QUIET, { Jinx: 14, Nautilus: 18 }))!;
    expect(c).toMatchObject({ status: "dead", who: { name: "Jinx" }, until: QUIET + 14 + 25 });
    expect(c.push).toBeGreaterThanOrEqual(85);
    expect(c.notes[0]).toEqual({ k: "empty", side: "push" });
  });

  it("pushing gets even better when their jungler is dead as well", () => {
    const deaths = { Jinx: 14, Nautilus: 18 };
    const jungler = coach(game(QUIET, { ...deaths, "Lee Sin": 0 }, (raw) => raw.allPlayers!.filter((p) => p.championName === "Lee Sin" && p.team === "CHAOS").forEach((p) => Object.assign(p, { isDead: true, respawnTimer: 20 }))));
    expect(jungler!.push).toBeGreaterThan(coach(game(QUIET, deaths))!.push);
    expect(reasons(jungler)).toContain("jungler-dead");
  });

  it("only the ADC dead: an advantage, but smaller than an empty lane", () => {
    const one = coach(game(QUIET, { Jinx: 14 }))!;
    expect(one.push).toBeGreaterThan(60);
    expect(one.push).toBeLessThan(coach(game(QUIET, { Jinx: 14, Nautilus: 14 }))!.push);
    expect(one.notes[0]).toEqual({ k: "outnumber", side: "push", name: "Nautilus" });
  });

  it("turns careful while they walk back, and settles once they've been back for a while", () => {
    let watch: LaneWatch = NO_WATCH;
    const at = (time: number, deaths: Deaths = {}) => {
      const snap = game(time, deaths);
      watch = watchDeaths(watch, snap);
      return laneCoach(snap, { watch })!;
    };
    expect(at(400, { Jinx: 10, Nautilus: 10 }).status).toBe("dead");
    expect(at(411).status).toBe("dead");
    const walking = at(425);
    expect(walking).toMatchObject({ status: "returning", until: 435 });
    expect(walking.push).toBeLessThan(50);
    expect(reasons(walking)![0]).toBe("back-soon");
    expect(at(440).status).toBe("returning");
    expect(at(450).status).toBe("lane");
  });

  it("doesn't call the lane empty when you died in the same trade and walk back at the same time", () => {
    const play = (deaths: Deaths, until = 345) => {
      let watch: LaneWatch = NO_WATCH;
      const seen = [];
      for (let time = 300; time <= until; time += 1.5) {
        const left = Object.fromEntries(Object.entries(deaths).flatMap(([who, at]) => (at > time ? [[who, at - time]] : [])));
        const snap = game(time, left);
        watch = watchDeaths(watch, snap);
        const c = laneCoach(snap, { watch });
        if (c) seen.push({ time, status: c.status, push: c.push, why: c.notes[0]!.k });
      }
      return seen;
    };
    const even = play({ You: 312, Lulu: 312, Jinx: 312, Nautilus: 312 });
    expect(even[0]!.time).toBe(312);
    expect(new Set(even.map((c) => c.status))).toEqual(new Set(["returning"]));
    expect(Math.max(...even.map((c) => c.push))).toBeLessThan(50);
    const late = play({ You: 312, Lulu: 312, Jinx: 330, Nautilus: 330 });
    expect(late[0]).toMatchObject({ time: 312, status: "dead", why: "empty" });
    const early = play({ You: 330, Lulu: 330, Jinx: 312, Nautilus: 312 });
    expect(early.some((c) => c.status === "dead")).toBe(false);
  });

  it("keeps the same return time while the death timer jitters, and forgets it in a new game", () => {
    const a = watchDeaths(NO_WATCH, game(400, { Jinx: 10.4 }));
    const b = watchDeaths(a, game(401.5, { Jinx: 9.6 }));
    expect(b.back).toEqual(a.back);
    expect(watchDeaths(b, game(5)).back).toEqual({});
  });

  it("alone against two: hold the wave near the tower", () => {
    const c = coach(game(QUIET, { Lulu: 30 }))!;
    expect(c.push).toBeLessThanOrEqual(25);
    expect(c.notes[0]!.k).toBe("outnumbered");
  });

  it("ahead and behind both lean to freezing, for different reasons", () => {
    const ahead = coach(game(QUIET), { lead: { gold: 900, level: 1 } })!;
    const behind = coach(game(QUIET), { lead: { gold: -900, level: -1 } })!;
    expect(ahead.notes[0]).toEqual({ k: "ahead", side: "freeze", name: "Jinx" });
    expect(behind.notes[0]).toEqual({ k: "behind", side: "freeze" });
    expect(ahead.push).toBeLessThan(50);
    expect(behind.push).toBeLessThan(ahead.push);
    expect(coach(game(QUIET), { lead: { gold: 200, level: 0 } })!.notes).toEqual([{ k: "even", side: "freeze" }]);
  });

  it("low health and a cannon wave count, each on its own side", () => {
    const hurt = game(QUIET, {}, (raw) => (raw.activePlayer!.championStats = { currentHealth: 200, maxHealth: 1000 }));
    expect(hurt.health).toBeCloseTo(0.2);
    expect(reasons(coach(hurt))).toEqual(["low-health"]);
    expect(reasons(coach(game(390)))).toEqual(["cannon"]);
  });

  it("a dragon about to spawn and gold to spend favour pushing first", () => {
    const c = coach(game(240), { canBuy: true })!;
    expect(c.push).toBeGreaterThan(70);
    expect(c.notes).toEqual([
      { k: "objective", side: "push", objective: "dragon" },
      { k: "spend", side: "push" },
    ]);
  });

  it("after the laning phase it only speaks up when something is going on", () => {
    expect(coach(game(1100))).toBeUndefined();
    const down = { Darius: 30, Syndra: 25 };
    expect(coach(game(1100, down))).toMatchObject({ status: "team", count: 2, until: 1125 });
    const drake = game(1100, {}, (raw) => (raw.events = { Events: [{ EventName: "DragonKill", EventTime: 860, KillerName: "Nobody" }] }));
    expect(coach(drake)).toMatchObject({
      status: "map",
      who: { name: "Vayne" },
      notes: [
        { k: "objective", side: "push", objective: "dragon" },
        { k: "hunted", side: "freeze", name: "Lee Sin" },
      ],
    });
  });

  it("stops talking about the bot lane once a bot tower falls or laning is over", () => {
    const fallen = (lane: number) => (raw: AllGameDataRaw) => (raw.events = { Events: [{ EventName: "TurretKilled", EventTime: 600, TurretKilled: `Turret_TOrder_L${lane}_P3_1_0` }] });
    const deaths = { Jinx: 30, Nautilus: 30 };
    expect(coach(game(700, deaths, fallen(1)))!.status).toBe("dead");
    expect(coach(game(700, deaths, fallen(0)))!.status).toBe("team");
    expect(coach(game(700, { Jinx: 30 }, fallen(0)))).toBeUndefined();
    expect(coach(game(1100, { Jinx: 30 }))).toBeUndefined();
  });

  const enemyJungler = (edit: object) => (raw: AllGameDataRaw) => raw.allPlayers!.filter((p) => p.championName === "Lee Sin" && p.team === "CHAOS").forEach((p) => Object.assign(p, edit));

  it("after laning, says any lane is safer while the one who hunts you is dead", () => {
    const c = coach(game(1100, {}, enemyJungler({ isDead: true, respawnTimer: 30 })))!;
    expect(c).toMatchObject({ status: "map", who: { name: "Lee Sin" }, until: 1130 });
    expect(c.push).toBeGreaterThan(60);
    expect(c.notes[0]).toEqual({ k: "hunter-dead", side: "push", name: "Lee Sin" });
  });

  it("after laning, a fed jungler, a dead team and their Baron all call for care", () => {
    const baron = (killer: string) => (raw: AllGameDataRaw) => (raw.events = { Events: [{ EventName: "BaronKill", EventTime: 1400, KillerName: killer }] });
    const foe = game(1430).enemies[0]!.riotId;
    const theirs = coach(game(1430, {}, baron(foe)))!;
    const ours = coach(game(1430, {}, baron("You")))!;
    expect(theirs.notes[0]).toEqual({ k: "their-buff", side: "freeze", objective: "baron" });
    expect(theirs.push).toBeLessThan(35);
    expect(ours.notes[0]).toEqual({ k: "buff", side: "push", objective: "baron" });
    expect(ours.push).toBeGreaterThan(60);
    const fed = coach(game(1430, {}, (raw) => (baron("You")(raw), enemyJungler({ scores: { kills: 9, deaths: 1, assists: 2 } })(raw))))!;
    expect(fed.push).toBeLessThan(ours.push);
    const alone = coach(game(1430, { Ornn: 30, Lulu: 25 }))!;
    expect(alone.notes[0]).toEqual({ k: "shorthanded", side: "freeze", count: 2 });
    expect(alone.push).toBeLessThan(35);
  });

  it("says nothing without a lane, before the waves meet, while you're dead or outside the Rift", () => {
    const junglers = game(QUIET, {}, (raw) => raw.allPlayers!.forEach((p) => p.riotIdGameName === "You" && (p.position = "JUNGLE")));
    expect(coach(junglers)).toBeUndefined();
    expect(coach(game(30))).toBeUndefined();
    expect(coach(game(QUIET, { You: 10 }))).toBeUndefined();
    expect(coach(game(QUIET, {}, (raw) => (raw.gameData!.gameMode = "ARAM")))).toBeUndefined();
  });

  it("always gives a share between 5 and 95 in steps of 5, and at most two reasons", () => {
    for (let time = 60; time < 2000; time += 35)
      for (const deaths of [{}, { Jinx: 5 }, { Jinx: 40, Nautilus: 40 }, { Lulu: 20 }] as Deaths[])
        for (const gold of [-3000, 0, 3000]) {
          const c = coach(game(time, deaths), { lead: { gold, level: 0 }, canBuy: gold > 0 });
          if (!c) continue;
          expect(c.push % 5).toBe(0);
          expect(c.push).toBeGreaterThanOrEqual(5);
          expect(c.push).toBeLessThanOrEqual(95);
          expect(c.notes.length).toBeGreaterThan(0);
          expect(c.notes.length).toBeLessThanOrEqual(2);
        }
  });

  it("adds what your own games say, as a note of its own", () => {
    const snap = game(QUIET, { Jinx: 14, Nautilus: 18 });
    const plain = coach(snap)!;
    const habit = { deaths: 7, takedowns: 0, minutes: 20 };
    const burnt = coach(snap, { habits: { empty: { shift: -0.5, ...habit } } })!;
    expect(burnt.push).toBeLessThan(plain.push);
    expect(burnt.notes).toContainEqual({ k: "risky", side: "freeze", count: 7 });
    const bold = coach(game(QUIET, { Jinx: 14 }), { habits: { outnumber: { shift: 0.5, ...habit } } })!;
    expect(reasons(bold)).toEqual(["outnumber", "strong"]);
    expect(coach(snap, { habits: { empty: { shift: -0.1, ...habit } } })).toEqual(plain);
  });
});
