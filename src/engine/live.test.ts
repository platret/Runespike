import { describe, expect, it } from "vitest";
import { scenarioPayload } from "../dev/scenarios";
import { riftData } from "../dev/riftData";
import { parseLiveGame, type AllGameDataRaw } from "./live";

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
