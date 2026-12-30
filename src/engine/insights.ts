import { gameCsPerMin } from "./farm";
import { matchMode, type GameModeKind } from "./mode";
import { gamePhases, type GamePhase } from "./phases";
import type { MatchRecord } from "./types";

export type Insight =
  | { kind: "streak"; tone: "good" | "bad"; games: number }
  | { kind: "champion"; tone: "good" | "bad"; champion: string; rate: number; games: number }
  | { kind: "farm"; tone: "good" | "bad"; now: number; before: number; games: number }
  | { kind: "length"; tone: "good" | "bad"; long: number; short: number; games: number }
  | { kind: "phase"; tone: "bad"; phase: GamePhase; deaths: number; rest: number }
  | { kind: "deaths"; tone: "bad"; lost: number; won: number; games: number };

export interface Insights {
  mode: GameModeKind;
  games: number;
  list: Insight[];
}

const SAMPLE = 50;
const MIN_GAMES = 8;
const MIN_CHAMPION = 5;
const MIN_NET = 3;
const MIN_SIDE = 5;
const MIN_LENGTH_SIDE = 8;
const FARM_GAMES = 10;
const LONG = 30 * 60;
const SHOWN = 3;

const rate = (games: MatchRecord[]) => games.filter((m) => m.result === "Win").length / Math.max(1, games.length);
function groupBy<K>(games: MatchRecord[], key: (m: MatchRecord) => K): Map<K, MatchRecord[]> {
  const out = new Map<K, MatchRecord[]>();
  for (const m of games) out.set(key(m), [...(out.get(key(m)) ?? []), m]);
  return out;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

function streak(games: MatchRecord[]): Insight[] {
  const other = games.findIndex((m) => m.result !== games[0].result);
  const run = other < 0 ? games.length : other;
  return run >= 3 ? [{ kind: "streak", tone: games[0].result === "Win" ? "good" : "bad", games: run }] : [];
}

function champions(games: MatchRecord[]): Insight[] {
  const by = groupBy(games, (m) => m.champion);
  const rows = [...by].filter(([, own]) => own.length >= MIN_CHAMPION).map(([champion, own]) => ({ champion, games: own.length, rate: rate(own) }));
  rows.sort((a, b) => b.rate - a.rate || b.games - a.games);
  const clear = rows.filter((r) => Math.round(Math.abs(2 * r.rate - 1) * r.games) >= MIN_NET);
  const best = clear[0];
  const worst = clear[clear.length - 1];
  return [
    ...(best && best.rate >= 0.55 ? [{ kind: "champion", tone: "good", ...best } as const] : []),
    ...(worst && worst.rate <= 0.45 ? [{ kind: "champion", tone: "bad", ...worst } as const] : []),
  ];
}

function farm(games: MatchRecord[], mode: GameModeKind): Insight[] {
  if (mode !== "sr") return [];
  const cs = games.map(gameCsPerMin).filter((n): n is number => n !== undefined && n >= 3);
  if (cs.length < FARM_GAMES * 2) return [];
  const now = mean(cs.slice(0, FARM_GAMES));
  const before = mean(cs.slice(FARM_GAMES, FARM_GAMES * 2));
  return Math.abs(now - before) >= 0.5 ? [{ kind: "farm", tone: now > before ? "good" : "bad", now, before, games: FARM_GAMES }] : [];
}

function length(games: MatchRecord[], mode: GameModeKind): Insight[] {
  if (mode !== "sr") return [];
  const long = games.filter((m) => m.durationSec >= LONG);
  const short = games.filter((m) => m.durationSec > 0 && m.durationSec < LONG);
  if (long.length < MIN_LENGTH_SIDE || short.length < MIN_LENGTH_SIDE) return [];
  const gap = rate(long) - rate(short);
  return Math.abs(gap) >= 0.25 ? [{ kind: "length", tone: gap > 0 ? "good" : "bad", long: rate(long), short: rate(short), games: long.length + short.length }] : [];
}

function phase(games: MatchRecord[]): Insight[] {
  const risky = gamePhases(games)?.risky;
  return risky ? [{ kind: "phase", tone: "bad", ...risky }] : [];
}

function deaths(games: MatchRecord[]): Insight[] {
  const won = games.filter((m) => m.result === "Win").map((m) => m.deaths);
  const lost = games.filter((m) => m.result !== "Win").map((m) => m.deaths);
  if (won.length < MIN_SIDE || lost.length < MIN_SIDE || mean(lost) - mean(won) < 2) return [];
  return [{ kind: "deaths", tone: "bad", lost: mean(lost), won: mean(won), games: games.length }];
}

export function insights(history: MatchRecord[]): Insights | undefined {
  const recent = [...history].sort((a, b) => b.date.localeCompare(a.date)).slice(0, SAMPLE);
  const by = groupBy(recent, matchMode);
  by.delete(undefined);
  const rift = by.get("sr");
  const [mode, games] = rift && rift.length >= MIN_GAMES ? (["sr", rift] as const) : ([...by].sort((a, b) => b[1].length - a[1].length)[0] ?? []);
  if (!mode || !games || games.length < MIN_GAMES) return undefined;
  const list = [...streak(games), ...champions(games), ...farm(games, mode), ...phase(games), ...length(games, mode), ...deaths(games)].slice(0, SHOWN);
  return { mode, games: games.length, list };
}
