import { describe, expect, it } from "vitest";
import { parseLiveGame } from "./live";
import { objectives, respawns } from "./objectives";
import type { GameSnapshot, ObjectiveEvent } from "./types";

const at = (gameTime: number, events: ObjectiveEvent[] = [], patch: Partial<GameSnapshot> = {}) =>
  objectives({ gameMode: "CLASSIC", gameTime, events, me: { team: "ORDER" } as GameSnapshot["me"], ...patch });
const down = (gameTime: number, events: ObjectiveEvent[], patch: Partial<GameSnapshot> = {}) =>
  respawns({ gameMode: "CLASSIC", gameTime, events, me: { team: "ORDER" } as GameSnapshot["me"], ...patch });
const timer = (o: ReturnType<typeof at>, id: string) => o?.timers.find((x) => x.id === id);
const drake = (time: number, team: "ORDER" | "CHAOS" = "ORDER"): ObjectiveEvent => ({ kind: "dragon", time, team });

describe("objective timers", () => {
  it("starts with the first spawns of the season", () => {
    expect(at(60)?.timers.map((x) => [x.id, x.at, x.up])).toEqual([
      ["dragon", 300, false],
      ["grubs", 480, false],
      ["herald", 900, false],
      ["baron", 1200, false],
    ]);
  });

  it("counts respawns from the last kill", () => {
    const o = at(1500, [drake(400), drake(800, "CHAOS"), { kind: "baron", time: 1300 }]);
    expect(timer(o, "dragon")).toEqual({ id: "dragon", at: 1100, up: true });
    expect(timer(o, "baron")).toEqual({ id: "baron", at: 1660, up: false });
    expect(o?.dragons).toEqual({ ally: 1, enemy: 1 });
  });

  it("switches to Elder after a team's fourth dragon", () => {
    const four = [drake(300), drake(620), drake(940), drake(1260)];
    expect(timer(at(1300, four), "elder")?.at).toBe(1620);
    const elder = at(2000, [...four, { kind: "dragon", time: 1700, team: "CHAOS", elder: true }]);
    expect(timer(elder, "elder")?.at).toBe(2060);
    expect(elder?.dragons).toEqual({ ally: 4, enemy: 0 });
  });

  it("drops grubs and Herald once taken or gone", () => {
    const grub: ObjectiveEvent = { kind: "grubs", time: 500 };
    expect(timer(at(600, [grub, grub]), "grubs")?.up).toBe(true);
    expect(timer(at(600, [grub, grub, grub]), "grubs")).toBeUndefined();
    expect(timer(at(890), "grubs")).toBeUndefined();
    expect(timer(at(1000, [{ kind: "herald", time: 950 }]), "herald")).toBeUndefined();
    expect(timer(at(1190), "herald")).toBeUndefined();
  });

  it("keeps the Baron and Elder buffs of either team while they last", () => {
    const events: ObjectiveEvent[] = [{ kind: "baron", time: 1300, team: "ORDER" }, { ...drake(1400, "CHAOS"), elder: true }];
    expect(at(1420, events)?.buffs).toEqual([{ id: "baron", ends: 1480, ally: true }, { id: "elder", ends: 1550, ally: false }]);
    expect(at(1500, events)?.buffs.map((b) => b.id)).toEqual(["elder"]);
    expect(at(1550, events)?.buffs).toEqual([]);
    expect(at(1310, [{ kind: "baron", time: 1300 }])?.buffs).toEqual([]);
  });

  it("counts down to a destroyed inhibitor coming back", () => {
    const events: ObjectiveEvent[] = [{ kind: "inhibitor", time: 1500, team: "CHAOS", lane: "mid" }, { kind: "inhibitor", time: 1600, team: "ORDER", lane: "bot" }];
    expect(down(1700, events)).toEqual([{ id: "inhibitor", lane: "mid", back: 1800, ally: false }, { id: "inhibitor", lane: "bot", back: 1900, ally: true }]);
    expect(down(1800, events).map((b) => b.lane)).toEqual(["bot"]);
    expect(down(1700, events, { loading: true })).toEqual([]);
  });

  it("brings Nexus towers back after three minutes, the next one first", () => {
    const events: ObjectiveEvent[] = [{ kind: "inhibitor", time: 1500, team: "CHAOS", lane: "mid" }, { kind: "nexusTower", time: 1530, team: "CHAOS" }, { kind: "nexusTower", time: 1540, team: "CHAOS" }];
    expect(down(1600, events).map((b) => [b.id, b.back])).toEqual([["nexusTower", 1710], ["nexusTower", 1720], ["inhibitor", 1800]]);
    expect(down(1720, events).map((b) => b.id)).toEqual(["inhibitor"]);
  });

  it("knows ARAM's shorter wait, and stays quiet where the wait isn't known", () => {
    const events: ObjectiveEvent[] = [{ kind: "inhibitor", time: 600, team: "ORDER", lane: "mid" }, { kind: "nexusTower", time: 610, team: "ORDER" }];
    for (const gameMode of ["ARAM", "KIWI"]) expect(down(700, events, { gameMode })).toEqual([{ id: "inhibitor", back: 850, ally: true }]);
    expect(down(700, events, { gameMode: "SWIFTPLAY" })).toEqual([]);
  });

  it("only speaks for a normal Rift game that has started", () => {
    expect(at(100, [], { gameMode: "ARAM" })).toBeUndefined();
    expect(at(100, [], { gameMode: "SWIFTPLAY" })).toBeUndefined();
    expect(at(0, [], { loading: true })).toBeUndefined();
  });
});

describe("live events", () => {
  const player = (name: string, team: "ORDER" | "CHAOS") => ({ championName: "Jinx", riotId: `${name}#EUW`, riotIdGameName: name, team, level: 1, items: [], scores: { kills: 0, deaths: 0, assists: 0 } });
  it("keeps objective kills with the team that took them", () => {
    const snap = parseLiveGame(
      {
        activePlayer: { riotId: "Me#EUW", riotIdGameName: "Me", championStats: {} },
        allPlayers: [player("Me", "ORDER"), player("Foe", "CHAOS")],
        gameData: { gameMode: "CLASSIC", gameTime: 700 },
        events: {
          Events: [
            { EventName: "GameStart", EventTime: 0 },
            { EventName: "DragonKill", EventTime: 400, KillerName: "Me", DragonType: "Fire" },
            { EventName: "HordeKill", EventTime: 500, KillerName: "Foe" },
            { EventName: "DragonKill", EventTime: 690, KillerName: "Minion_T200", DragonType: "Elder" },
            { EventName: "InhibKilled", EventTime: 695, KillerName: "Me", InhibKilled: "Inhib_TChaos_L0_P1_2971077479_0" },
            { EventName: "InhibKilled", EventTime: 696, KillerName: "Me", InhibKilled: "Something_New" },
            { EventName: "InhibKilled", EventTime: 697, KillerName: "Foe", InhibKilled: "Inhib_TOrder_L2_P1_2669080337_0" },
            { EventName: "TurretKilled", EventTime: 698, KillerName: "Me", TurretKilled: "Turret_TChaos_L1_P3_2254202041_0" },
            { EventName: "TurretKilled", EventTime: 699, KillerName: "Me", TurretKilled: "Turret_TChaos_L1_P4_392430785_0" },
            { EventName: "TurretKilled", EventTime: 700, KillerName: "Foe", TurretKilled: "Turret_TOrder_L1_P5_3625540808_0" },
          ],
        },
      } as unknown as Parameters<typeof parseLiveGame>[0],
      null,
    );
    expect(snap?.events).toEqual([
      { kind: "dragon", time: 400, team: "ORDER" },
      { kind: "grubs", time: 500, team: "CHAOS" },
      { kind: "dragon", time: 690, elder: true },
      { kind: "inhibitor", time: 695, team: "CHAOS", lane: "bot" },
      { kind: "inhibitor", time: 697, team: "ORDER", lane: "top" },
      { kind: "tower", time: 698, team: "CHAOS", lane: "mid" },
      { kind: "nexusTower", time: 699, team: "CHAOS" },
      { kind: "nexusTower", time: 700, team: "ORDER" },
    ]);
  });
});
