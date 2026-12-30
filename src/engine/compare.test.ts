import { describe, expect, it } from "vitest";
import { comparison } from "./compare";
import type { RecentGame } from "./sources/opggProfile";
import type { GameSnapshot, Item, PlayerState, StaticData } from "./types";

const data = { items: new Map([[1, { id: 1, cost: 1000, tags: [], completed: true } as unknown as Item]]) } as StaticData;

const player = (over: Partial<PlayerState>): PlayerState => ({ championName: "X", riotId: "X#1", team: "ORDER", level: 10, items: [], kills: 0, deaths: 0, assists: 0, isMe: false, creepScore: 60, ...over }) as PlayerState;
const item = { id: 1, name: "Item", count: 1 } as PlayerState["items"][number];
const me = player({ isMe: true, kills: 4, assists: 2, deaths: 2, creepScore: 80, visionScore: 10, items: [item, item] });
const laner = player({ team: "CHAOS", kills: 2, deaths: 4, creepScore: 70, items: [item] });
const game = (gameTime = 600): GameSnapshot => ({ gameTime, me, allies: [player({ kills: 4 })], enemies: [laner] }) as unknown as GameSnapshot;

const past = (over: Partial<RecentGame> = {}): RecentGame => ({ result: "WIN", champion: "X", championKey: "X", kills: 6, deaths: 3, assists: 6, queue: "SOLORANKED", position: "ADC", cs: 210, durationSec: 1800, vision: 15, ...over });
const times = (n: number, over?: Partial<RecentGame>) => Array.from({ length: n }, () => past(over));
const row = (c: ReturnType<typeof comparison>, key: string) => c.rows.find((r) => r.key === key);

describe("comparison", () => {
  it("puts you next to your lane opponent and the match", () => {
    const c = comparison({ game: game(), data, laner, peers: [] });
    expect(c.lead).toBe(1000);
    expect(row(c, "gold")).toBeUndefined();
    expect(row(c, "csm")).toEqual({ key: "csm", you: 8, laner: 7, match: 6.5 });
    expect(row(c, "kp")).toEqual({ key: "kp", you: 0.75, laner: 1, match: 0.75 });
    expect(row(c, "kda")).toMatchObject({ you: 3, laner: 0.5 });
    expect(row(c, "vis")).toEqual({ key: "vis", you: 1 });
    expect(c.rankGames).toBe(0);
  });

  it("averages your role over the recent Rift games of the others in the match", () => {
    const peers = [times(12), times(30, { position: "SUPPORT", cs: 30 }), times(30, { queue: "ARAM", kills: 30 })];
    const c = comparison({ game: game(), data, laner, peers, position: "ADC" });
    expect(c.rankGames).toBe(12);
    expect(row(c, "csm")?.rank).toBe(7);
    expect(row(c, "kda")?.rank).toBe(4);
    expect(row(c, "vis")?.rank).toBe(0.5);
    expect(row(c, "kp")?.rank).toBeUndefined();
  });

  it("leaves farming out when too few of those games are in your role", () => {
    const c = comparison({ game: game(), data, peers: [times(4), times(20, { position: "TOP" })], position: "ADC" });
    expect(c.rankGames).toBe(24);
    expect(row(c, "csm")?.rank).toBeUndefined();
    expect(row(c, "kda")?.rank).toBe(4);
  });

  it("says nothing per minute in the first two minutes, and nothing about kills before the first one", () => {
    const quiet = { ...game(60), me: player({ isMe: true }), allies: [], enemies: [player({ team: "CHAOS" })] } as GameSnapshot;
    const alone = comparison({ game: quiet, data, peers: [] });
    expect(alone.rows.map((r) => r.key)).toEqual(["kda", "level"]);
    expect(alone.lead).toBeUndefined();
  });
});
