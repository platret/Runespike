import { LANE_TRAITS } from "../data/laneTraits";
import { championAxes } from "./comp";
import { playsRole } from "./enemyRoles";
import type { OpggMatchup } from "./sources/opgg";
import { findTierRow, resolveChampionId, rowsForPosition, type ChampionTierRow, type TierPosition } from "./sources/tierlists";
import type { Champion, StaticData } from "./types";

export interface LaneResult {
  winRate: number;
  games: number;
}

export type PickReason =
  | { k: "shred" | "noShred" | "safe" | "exposed"; names: string[]; good: boolean }
  | { k: "burst"; good: true };

export interface CounterPick {
  champion: Champion;
  row: ChampionTierRow;
  lane?: LaneResult;
  score: number;
  reasons: PickReason[];
}

export interface EnemyRead {
  tanks: Champion[];
  divers: Champion[];
  tankiness: number;
  squishy: boolean;
}

export type EnemyNote = "Tank" | "Dives you" | "Hard engage" | "Heavy CC" | "Heals" | "Poke";

export interface BanIdea {
  champion: Champion;
  winRate: number;
  games: number;
}

const ASSASSINS = new Set(["ad_assassin", "ap_assassin"]);
const LANE_TRUST = 0.7;
const LANE_HALF = 600;
const MIN_LANE_GAMES = 100;
const MIN_BAN_GAMES = 300;

export const dives = (c: Champion) => ASSASSINS.has(c.archetype) || (!c.ranged && championAxes(c).engage >= 2.5);

export function readEnemies(enemies: Champion[]): EnemyRead {
  const tanks = enemies.filter((c) => c.archetype === "tank");
  const bruisers = enemies.filter((c) => c.archetype === "bruiser" || c.archetype === "ap_bruiser");
  const tankiness = tanks.length + bruisers.length / 2;
  return { tanks, divers: enemies.filter(dives), tankiness, squishy: enemies.length >= 3 && tankiness < 1 };
}

export function enemyNotes(c: Champion): EnemyNote[] {
  const axes = championAxes(c);
  const notes: EnemyNote[] = [];
  if (c.archetype === "tank") notes.push("Tank");
  if (ASSASSINS.has(c.archetype)) notes.push("Dives you");
  if (axes.engage >= 2.5) notes.push("Hard engage");
  if (c.traits.cc >= 3) notes.push("Heavy CC");
  if (c.traits.heal >= 2) notes.push("Heals");
  if (axes.poke >= 2.5) notes.push("Poke");
  return notes.slice(0, 2);
}

export function laneResult(matchups: OpggMatchup[] | undefined, championId: string, data: StaticData): LaneResult | undefined {
  const m = matchups?.find((x) => resolveChampionId(x.championKey, data) === championId);
  return m && m.games >= MIN_LANE_GAMES ? { winRate: 1 - m.winRate, games: m.games } : undefined;
}

export interface LaneAnswer extends LaneResult {
  champion: Champion;
}

export function laneAnswers(o: { matchups: OpggMatchup[]; data: StaticData; rows: ChampionTierRow[]; position: TierPosition; taken: Champion[]; count: number }): LaneAnswer[] {
  const gone = new Set(o.taken.map((c) => c.id));
  const trusted = (r: LaneResult) => ((r.winRate - 0.5) * r.games) / (r.games + LANE_HALF);
  return o.matchups
    .flatMap((m) => {
      const champion = o.data.championsById.get(resolveChampionId(m.championKey, o.data) ?? "");
      return champion && !gone.has(champion.id) && playsRole(champion, o.position, o.rows) && m.games >= MIN_LANE_GAMES && m.winRate < 0.5 ? [{ champion, winRate: 1 - m.winRate, games: m.games }] : [];
    })
    .sort((a, b) => trusted(b) - trusted(a))
    .slice(0, o.count)
    .sort((a, b) => b.winRate - a.winRate);
}

export interface CounterPicksInput {
  data: StaticData;
  rows: ChampionTierRow[];
  position: TierPosition;
  enemies: Champion[];
  taken?: Champion[];
  laner?: Champion;
  matchups?: OpggMatchup[];
}

const names = (list: Champion[]) => list.slice(0, 2).map((c) => c.name);

export function counterPicks({ data, rows, position, enemies, taken = [], laner, matchups }: CounterPicksInput): CounterPick[] {
  const read = readEnemies(enemies);
  const gone = new Set([...enemies, ...taken].map((c) => c.id));
  const tankNeed = Math.min(read.tankiness, 3) / 3;
  const diveNeed = Math.min(read.divers.length, 3) / 3;
  const out: CounterPick[] = [];
  for (const row of rowsForPosition(rows, position)) {
    const champion = data.championsById.get(row.championKey);
    if (!champion || gone.has(champion.id)) continue;
    const lane = laner && laneResult(matchups, champion.id, data);
    const weight = lane ? (LANE_TRUST * lane.games) / (lane.games + LANE_HALF) : 0;
    const traits = LANE_TRAITS[champion.id];
    let score = row.winRate * (1 - weight) + (lane?.winRate ?? 0) * weight;
    const reasons: PickReason[] = [];
    if (traits) {
      score += tankNeed * ((traits.shred - 1.5) / 1.5) * 0.012 + diveNeed * ((traits.safe - 1.5) / 1.5) * 0.012;
      if (read.squishy) score += ((traits.burst - 1.5) / 1.5) * 0.006;
      if (read.tanks.length && traits.shred >= 3) reasons.push({ k: "shred", names: names(read.tanks), good: true });
      if (read.divers.length && traits.safe >= 3) reasons.push({ k: "safe", names: names(read.divers), good: true });
      if (read.squishy && traits.burst >= 3) reasons.push({ k: "burst", good: true });
      if (read.divers.length && traits.safe === 0) reasons.push({ k: "exposed", names: names(read.divers), good: false });
      if (read.tanks.length >= 2 && traits.shred === 0) reasons.push({ k: "noShred", names: names(read.tanks), good: false });
    }
    out.push({ champion, row, ...(lane ? { lane } : {}), score, reasons });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function banIdeas(o: { data: StaticData; rows: ChampionTierRow[]; position: TierPosition; matchups: OpggMatchup[]; taken: Champion[]; limit?: number }): BanIdea[] {
  const gone = new Set(o.taken.map((c) => c.id));
  return o.matchups
    .filter((m) => m.games >= MIN_BAN_GAMES && m.winRate < 0.495)
    .map((m) => ({ m, champion: o.data.championsById.get(resolveChampionId(m.championKey, o.data) ?? "") }))
    .filter((x): x is { m: OpggMatchup; champion: Champion } => !!x.champion && !gone.has(x.champion.id))
    .map(({ m, champion }) => ({ champion, winRate: m.winRate, games: m.games, cost: (0.5 - m.winRate) * (findTierRow(o.rows, champion.id, o.position)?.pickRate ?? 0.005) }))
    .sort((a, b) => b.cost - a.cost)
    .slice(0, o.limit ?? 3)
    .map(({ champion, winRate, games }) => ({ champion, winRate, games }));
}
