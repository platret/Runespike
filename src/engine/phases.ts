import { matchMode } from "./mode";
import type { TimelineSample } from "./timeline";
import type { MatchRecord } from "./types";

export const GAME_PHASES = [
  { id: "lane", from: 0, to: 14 * 60 },
  { id: "mid", from: 14 * 60, to: 25 * 60 },
  { id: "late", from: 25 * 60, to: Infinity },
] as const;
export type GamePhase = (typeof GAME_PHASES)[number]["id"];

export interface PhaseRow {
  phase: GamePhase;
  games: number;
  csPerMin: number;
  deaths: number;
  takedowns: number;
  gold: number;
}

export interface Phases {
  games: number;
  rows: PhaseRow[];
  risky?: { phase: GamePhase; deaths: number; rest: number };
}

const RECENT = 20;
const MIN_GAMES = 5;
const MIN_SECONDS = 180;
const WORSE = 0.8;
const GAP = 120;

interface Slice {
  minutes: number;
  cs: number;
  deaths: number;
  takedowns: number;
  gold: number;
}

const START: TimelineSample = { t: 0, level: 1, cs: 0, kills: 0, deaths: 0, assists: 0, itemGold: 0, teamItemGold: 0, enemyItemGold: 0 };

function slice(samples: TimelineSample[], from: number, to: number): Slice | undefined {
  const upTo = (t: number) => samples.filter((s) => s.t <= t).at(-1);
  const a = from === 0 ? START : upTo(from);
  const b = upTo(to);
  if (!a || !b || from - a.t > GAP || b.t - a.t < MIN_SECONDS) return undefined;
  const ahead = (s: TimelineSample) => s.itemGold - s.enemyItemGold;
  return {
    minutes: (b.t - a.t) / 60,
    cs: b.cs - a.cs,
    deaths: b.deaths - a.deaths,
    takedowns: b.kills + b.assists - a.kills - a.assists,
    gold: ahead(b) - ahead(a),
  };
}

const sum = (list: Slice[], key: keyof Slice) => list.reduce((n, s) => n + s[key], 0);
const perTen = (list: Slice[], key: keyof Slice) => (sum(list, key) / sum(list, "minutes")) * 10;

export function gamePhases(history: MatchRecord[]): Phases | undefined {
  const games = history
    .filter((m) => matchMode(m) === "sr" && (m.timeline?.samples.length ?? 0) > 2)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT);
  if (games.length < MIN_GAMES) return undefined;
  const parts = GAME_PHASES.map(({ id, from, to }) => ({ id, list: games.flatMap((m) => slice(m.timeline!.samples, from, to) ?? []) })).filter((p) => p.list.length >= MIN_GAMES);
  const rows = parts.map(({ id, list }): PhaseRow => ({
    phase: id,
    games: list.length,
    csPerMin: perTen(list, "cs") / 10,
    deaths: perTen(list, "deaths"),
    takedowns: perTen(list, "takedowns"),
    gold: sum(list, "gold") / list.length,
  }));
  const worst = rows.length > 1 ? [...rows].sort((a, b) => b.deaths - a.deaths)[0] : undefined;
  const rest = worst && perTen(parts.filter((p) => p.id !== worst.phase).flatMap((p) => p.list), "deaths");
  return {
    games: games.length,
    rows,
    ...(worst && rest !== undefined && worst.deaths - rest >= WORSE ? { risky: { phase: worst.phase, deaths: worst.deaths, rest } } : {}),
  };
}
