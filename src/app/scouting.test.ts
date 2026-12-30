import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AllGameDataRaw } from "../engine/live";
import { assembleStaticData } from "../engine/staticData";
import { devHooks, getState } from "./store";

const file = (name: string) => JSON.parse(readFileSync(new URL(`../../e2e/fixtures/${name}`, import.meta.url), "utf8"));
const answers = new Map<string, number>();
const asked: string[] = [];
const page = `<html><meta name="description" content="Ahri#NA1 / Gold 2 40LP / 60Win 40Lose Win rate 60%"></html>`;

const game = (tag: string, players = 10) => {
  const raw = file("live-game.json") as AllGameDataRaw;
  raw.allPlayers = raw.allPlayers!.map((p) => ({ ...p, riotId: `${p.championName}#${tag}` })).slice(0, players);
  raw.activePlayer!.riotId = `Ahri#${tag}`;
  devHooks.set((s) => ({ settings: { ...s.settings, myRiotId: `Ahri#${tag}` } }));
  return raw;
};
const profile = (id: string) => getState().scout.profiles[id];
const requests = (name: string) => asked.filter((url) => url.includes(`/${name}-`) && !url.endsWith("ai.json")).length;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { dispatchEvent: () => true, addEventListener: () => {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  answers.clear();
  asked.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    const status = answers.get(/euw\/([A-Za-z]+)-/.exec(url)?.[1] ?? "") ?? 200;
    return new Response(status === 200 && !url.endsWith("ai.json") ? page : "", { status: url.endsWith("ai.json") && status === 200 ? 404 : status });
  });
  const dd = (name: string) => file(`ddragon/${name}.json`);
  devHooks.set((s) => ({ data: assembleStaticData("16.23.1", dd("champion").data, dd("item").data, dd("runesReforged"), dd("summoner").data), status: "ready", settings: { ...s.settings, myRegion: "euw", webStats: true } }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks again for the players OP.GG didn't answer for, not for those it doesn't know", async () => {
  answers.set("Jinx", 503).set("Zed", 404);
  devHooks.onLiveGame(game("ONE"));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(profile("Lux#ONE")).toMatchObject({ rank: { tier: "Gold" } });
  expect([profile("Jinx#ONE"), profile("Zed#ONE")]).toEqual(["error", "error"]);
  answers.delete("Jinx");
  await vi.advanceTimersByTimeAsync(130_000);
  expect(profile("Jinx#ONE")).toMatchObject({ rank: { tier: "Gold" } });
  expect([requests("Lux"), requests("Zed")]).toEqual([1, 1]);
});

it("gives up after three more tries", async () => {
  answers.set("Jinx", 503);
  devHooks.onLiveGame(game("TWO"));
  await vi.advanceTimersByTimeAsync(1_000_000);
  expect(requests("Jinx")).toBe(4);
});

it("keeps the cards it has when the rest of the players show up", async () => {
  devHooks.onLiveGame(game("SIX", 6));
  await vi.advanceTimersByTimeAsync(10_000);
  const known = Object.keys(getState().scout.profiles);
  expect(known).toHaveLength(6);
  devHooks.onLiveGame(game("SIX"));
  expect(known.map((id) => typeof profile(id))).toEqual(known.map(() => "object"));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(Object.values(getState().scout.profiles).map((p) => typeof p)).toEqual(Array(10).fill("object"));
  expect(requests("Ahri")).toBe(1);
  devHooks.onLiveGame(game("SIX", 7));
  expect(Object.keys(getState().scout.profiles)).toHaveLength(10);
});

const anonymous = (tag: string) => {
  const raw = game(tag);
  return { ...raw, activePlayer: undefined, gameData: { ...raw.gameData, gameTime: 0 } } as unknown as AllGameDataRaw;
};

it("doesn't turn a guess about who you are into a fact on the next update", () => {
  const raw = anonymous("GUESS");
  devHooks.set((s) => ({ settings: { ...s.settings, myRiotId: "Someone#ELSE", lastChampion: "" }, explore: { ...s.explore, champion: "Lux" } }));
  for (let i = 0; i < 3; i++) {
    devHooks.onLiveGame(raw);
    expect(getState().live?.meUnknown).toBe(true);
  }
  expect(getState().settings.lastChampion).toBe("");
});

it("knows you by your saved Riot ID before the game says who's playing", () => {
  const raw = anonymous("SAVED");
  const mine = raw.allPlayers![3]!;
  devHooks.set((s) => ({ settings: { ...s.settings, myRiotId: mine.riotId!.toUpperCase() }, explore: { ...s.explore, champion: "Lux" } }));
  for (let i = 0; i < 3; i++) {
    devHooks.onLiveGame(raw);
    expect(getState().live?.meUnknown).toBeUndefined();
    expect(getState().live?.me.riotId).toBe(mine.riotId);
  }
});

it("keeps the mastery it has when the League client stops answering", async () => {
  let closed = false;
  const client = {
    puuid: async (id: string) => {
      if (closed) throw new Error("closed");
      return id;
    },
    playerHistory: async () => {
      throw new Error("hidden");
    },
    player: async () => ({ level: 200, mastery: [{ championId: 103, championLevel: 11, championPoints: 240_000 }] }),
  };
  vi.stubGlobal("window", { dispatchEvent: () => true, addEventListener: () => {}, __NEXIS_LCU__: client });
  answers.set("Zed", 404);
  devHooks.onLiveGame(game("KEEP"));
  await vi.advanceTimersByTimeAsync(10_000);
  closed = true;
  await vi.advanceTimersByTimeAsync(300_000);
  for (const id of ["Zed#KEEP", "Lux#KEEP"]) expect(profile(id)).toMatchObject({ mastery: [{ key: "Ahri", level: 11, points: 240_000 }] });
});
