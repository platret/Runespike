import { describe, expect, it } from "vitest";
import { scenarioPayload } from "../dev/scenarios";
import { riftData } from "../dev/riftData";
import { parseLiveGame, withArenaTeam, type AllGameDataRaw } from "./live";
import type { GameSnapshot } from "./types";

const JUNK = [undefined, null, "text", "", -1, {}, [], [null]];

describe("live game data with broken fields", () => {
  it("never throws and always gives usable values", () => {
    const good = scenarioPayload("full-ap") as Record<string, unknown>;
    const paths: string[][] = [];
    const walk = (value: unknown, path: string[]) => {
      if (path.length) paths.push(path);
      if (value && typeof value === "object") for (const k of Object.keys(value)) walk((value as Record<string, unknown>)[k], [...path, k]);
    };
    walk(good, []);
    for (const path of paths)
      for (const junk of JUNK) {
        const copy = structuredClone(good);
        const parent = path.slice(0, -1).reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, copy);
        parent[path.at(-1)!] = junk;
        const snap = parseLiveGame(copy as AllGameDataRaw, riftData());
        if (!snap) continue;
        expect([snap.gameTime, snap.gold].every(Number.isFinite), path.join(".")).toBe(true);
        for (const p of [snap.me, ...snap.allies, ...snap.enemies]) {
          expect([p.level, p.kills, p.deaths, p.assists].every(Number.isFinite), path.join(".")).toBe(true);
          expect([p.championName, p.riotId, p.position ?? ""].every((x) => typeof x === "string"), path.join(".")).toBe(true);
        }
      }
  });

  it("knows everyone's summoner spells, whatever language the game runs in", () => {
    const raw = scenarioPayload("even") as AllGameDataRaw;
    raw.allPlayers![0]!.summonerSpells = {
      summonerSpellOne: { displayName: "Destello", rawDisplayName: "GeneratedTip_SummonerSpell_SummonerFlash_DisplayName" },
      summonerSpellTwo: { displayName: "???", rawDisplayName: "GeneratedTip_SummonerSpell_SummonerUnknown_DisplayName" },
    };
    const data = riftData();
    data.spells.set(4, { id: 4, name: "Flash", icon: "https://example.test/img/spell/SummonerFlash.png" });
    const snap = parseLiveGame(raw, data)!;
    expect([snap.me, ...snap.allies, ...snap.enemies].map((p) => p.spells).filter(Boolean)).toEqual([[4]]);
  });

  it("finds the end of the game in a list with broken events", () => {
    const raw = scenarioPayload("even") as AllGameDataRaw;
    raw.events = { Events: [null, 5, { EventName: "GameEnd", Result: "Win" }] as never };
    expect(parseLiveGame(raw, riftData())?.ended).toEqual({ result: "Win" });
  });
});

describe("Arena teammates", () => {
  const someone = (id: string) => ({ championName: id, champion: { id }, riotId: id });
  const arena = (allies: string[], enemies: string[], gameMode = "CHERRY") => ({ gameMode, me: someone("Twitch"), allies: allies.map(someone), enemies: enemies.map(someone) }) as unknown as GameSnapshot;
  const sides = (s: GameSnapshot) => [s.allies.map((p) => p.riotId), s.enemies.map((p) => p.riotId)];

  it("are the ones from champ select, however the game splits the lobby", () => {
    const picks = ["Sett", "Twitch", "Lulu"];
    expect(sides(withArenaTeam(arena(["Zed", "Lulu", "Ashe"], ["Sett", "Jinx"]), picks))).toEqual([["Sett", "Lulu"], ["Zed", "Ashe", "Jinx"]]);
    expect(sides(withArenaTeam(arena([], ["Sett", "Lulu", "Jinx"]), picks))).toEqual([["Sett", "Lulu"], ["Jinx"]]);
  });

  it("stay empty when they can't be told apart from the enemies", () => {
    expect(sides(withArenaTeam(arena(["Zed", "Lulu", "Ashe"], ["Jinx"]), []))).toEqual([[], ["Zed", "Lulu", "Ashe", "Jinx"]]);
    expect(sides(withArenaTeam(arena(["Sett", "Lulu"], ["Jinx"]), ["Ahri", "Zed"]))).toEqual([["Sett", "Lulu"], ["Jinx"]]);
  });

  it("leaves every other mode alone", () => {
    const rift = arena(["Zed"], ["Sett"], "CLASSIC");
    expect(withArenaTeam(rift, ["Twitch", "Sett"])).toBe(rift);
  });
});

describe("your fights", () => {
  const raw = structuredClone(scenarioPayload("even")) as AllGameDataRaw;
  const mine = raw.allPlayers!.find((p) => p.riotId === raw.activePlayer!.riotId)!;
  const foe = raw.allPlayers!.find((p) => p.team !== mine.team)!;
  const friend = raw.allPlayers!.find((p) => p.team === mine.team && p !== mine)!;
  const kill = (EventTime: number, killer: string, victim: string, Assisters: string[] = []) => ({ EventName: "ChampionKill", EventTime, KillerName: killer, VictimName: victim, Assisters });
  const name = (p: typeof mine) => p.riotIdGameName!;

  it("lists when you died, to whom, and the kills you had a part in", () => {
    raw.gameData!.gameTime = 900;
    raw.events = { Events: [kill(200, name(foe), name(mine)), kill(300, name(mine), name(foe)), kill(400, name(friend), name(foe), [name(mine)]), kill(500, name(friend), name(foe)), kill(600, "Turret_T2_L_03_A", name(mine))] } as never;
    const { fights } = parseLiveGame(raw, riftData())!;
    const by = parseLiveGame(raw, riftData())!.enemies.find((p) => p.riotId.startsWith(name(foe)))!.champion!.id;
    expect(fights).toEqual({ deaths: [{ t: 200, by }, { t: 600 }], takedowns: [300, 400] });
  });
});

describe("Arena copies of items", () => {
  const owned = (...itemIDs: number[]) => {
    const raw = structuredClone(scenarioPayload("even")) as AllGameDataRaw;
    raw.gameData!.gameMode = "CHERRY";
    raw.allPlayers![0]!.items = itemIDs.map((itemID) => ({ itemID, displayName: "" }));
    const snap = parseLiveGame(raw, riftData())!;
    return [snap.me, ...snap.allies].find((p) => p.riotId === raw.allPlayers![0]!.riotId)!.items.map((i) => i.name);
  };

  it("are the regular item, also once a tear item has transformed", () => {
    expect(owned(223003, 223040, 223042, 223121, 222530)).toEqual(["Archangel's Staff", "Archangel's Staff", "Manamune", "Winter's Approach", "Whispering Circlet"]);
    expect(owned(223031, 222422, 323042)).toEqual(["Infinity Edge", "Boots", "Manamune"]);
  });
});
