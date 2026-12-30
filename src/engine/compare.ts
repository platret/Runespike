import { inventoryValue } from "./intel";
import type { RecentGame } from "./sources/opggProfile";
import type { GameSnapshot, PlayerState, StaticData } from "./types";

export type CompareKey = "csm" | "kp" | "kda" | "vis" | "level";

export interface CompareRow {
  key: CompareKey;
  you: number;
  laner?: number;
  match?: number;
  rank?: number;
}

export interface Comparison {
  rows: CompareRow[];
  rankGames: number;
  lead?: number;
}

const STARTED = 120;
const FULL_GAME = 600;
const ENOUGH = 10;
const RIFT = new Set(["SOLORANKED", "FLEXRANKED", "NORMAL", "CLASH"]);

const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : undefined);
const total = (list: RecentGame[], of: (g: RecentGame) => number) => list.reduce((sum, g) => sum + of(g), 0);
const kda = (p: { kills: number; deaths: number; assists: number }) => (p.kills + p.assists) / Math.max(1, p.deaths);
const killsOf = (team: PlayerState[]) => team.reduce((sum, p) => sum + p.kills, 0);

const onRift = (list: RecentGame[]) => list.filter((g) => RIFT.has(g.queue) && g.result !== "REMAKE" && (g.durationSec ?? 0) >= FULL_GAME);

export const roleGames = (list: RecentGame[], position: string) => onRift(list).filter((g) => g.position === position);

function atYourRank(peers: RecentGame[][], position?: string): Partial<Record<CompareKey, number>> & { games: number } {
  const rift = onRift(peers.flat());
  const role = position ? rift.filter((g) => g.position === position) : [];
  const list = role.length >= ENOUGH ? role : rift;
  if (list.length < ENOUGH) return { games: 0 };
  const minutes = total(list, (g) => g.durationSec! / 60);
  const seen = list.filter((g) => g.vision !== undefined);
  return {
    games: list.length,
    ...(list === role ? { csm: total(list, (g) => g.cs ?? 0) / minutes } : {}),
    kda: total(list, (g) => g.kills + g.assists) / Math.max(1, total(list, (g) => g.deaths)),
    ...(seen.length >= ENOUGH ? { vis: total(seen, (g) => g.vision!) / total(seen, (g) => g.durationSec! / 60) } : {}),
  };
}

export function comparison(o: { game: GameSnapshot; data: StaticData; laner?: PlayerState; peers: RecentGame[][]; position?: string }): Comparison {
  const { game, data, laner } = o;
  const { me, allies, enemies, gameTime } = game;
  const others = [...allies, ...enemies];
  const minutes = gameTime / 60;
  const teamKills = { ally: killsOf([me, ...allies]), enemy: killsOf(enemies) };
  const rank = atYourRank(o.peers, o.position);
  const share = (p: PlayerState) => {
    const kills = enemies.includes(p) ? teamKills.enemy : teamKills.ally;
    return kills ? Math.min(1, (p.kills + p.assists) / kills) : undefined;
  };
  const rows: CompareRow[] = [];
  const add = (key: CompareKey, of: (p: PlayerState) => number | undefined) => {
    const you = of(me);
    if (you === undefined) return;
    const theirs = laner && of(laner);
    const match = mean(others.map(of).filter((v): v is number => v !== undefined));
    rows.push({ key, you, ...(theirs !== undefined ? { laner: theirs } : {}), ...(match !== undefined ? { match } : {}), ...(rank[key] !== undefined ? { rank: rank[key] } : {}) });
  };
  if (gameTime >= STARTED) add("csm", (p) => (p.creepScore === undefined ? undefined : p.creepScore / minutes));
  add("kp", share);
  add("kda", kda);
  if (gameTime >= STARTED) add("vis", (p) => (p.visionScore === undefined ? undefined : p.visionScore / minutes));
  add("level", (p) => p.level);
  return { rows, rankGames: rank.games, ...(laner ? { lead: inventoryValue(me, data) - inventoryValue(laner, data) } : {}) };
}
