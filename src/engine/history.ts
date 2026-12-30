import { normalizePeers } from "./peers";
import { patchOf, STAT_KEYS } from "./profile";
import { normalizePlayers } from "./eogStats";
import { normalizeGoal } from "./goals";
import { isRole } from "./riftBaseline";
import { normalizeTimeline } from "./timeline";
import type { ChampionStats, MatchRecord, WinStat } from "./types";

/** Win stats per augment across your history (optionally for a single champion). */
export function augmentStats(history: MatchRecord[], champion?: string): Record<string, WinStat> {
  const out: Record<string, WinStat> = {};
  for (const m of history) {
    if (champion && m.champion !== champion) continue;
    for (const a of m.augments) {
      const s = (out[a] ??= { games: 0, wins: 0 });
      s.games++;
      if (m.result === "Win") s.wins++;
    }
  }
  return out;
}

/** Turn personal history into a ChampionStats-like object (used when no global dataset). */
export function personalChampionStats(history: MatchRecord[], champion: string): ChampionStats | undefined {
  const games = history.filter((m) => m.champion === champion);
  if (!games.length) return undefined;
  const items: Record<string, WinStat> = {};
  for (const m of games)
    for (const id of m.items) {
      const s = (items[String(id)] ??= { games: 0, wins: 0 });
      s.games++;
      if (m.result === "Win") s.wins++;
    }
  return {
    games: games.length,
    wins: games.filter((m) => m.result === "Win").length,
    items,
    augments: augmentStats(history, champion),
  };
}

/** Win stats per item id across your history (optionally for a single champion). */
export function itemStats(history: MatchRecord[], champion?: string): Record<string, WinStat> {
  const out: Record<string, WinStat> = {};
  for (const m of history) {
    if (champion && m.champion !== champion) continue;
    for (const id of new Set(m.items)) {
      const s = (out[String(id)] ??= { games: 0, wins: 0 });
      s.games++;
      if (m.result === "Win") s.wins++;
    }
  }
  return out;
}

export interface HistoryImport {
  records: MatchRecord[];
  /** Entries that weren't recognizable match records. */
  invalid: number;
}

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

/**
 * Validate + normalize an imported history file. Accepts a bare array (our export format)
 * or `{ history: [...] }` / `{ records: [...] }`. Throws if the file isn't a history at all.
 */
/** Matches kept in history.json. */
export const HISTORY_MAX = 500;
/** Only the most recent matches keep their game timeline (a few KB each) in history.json. */
export const HISTORY_TIMELINES = 100;

/** What gets saved: the last `HISTORY_MAX` matches, timelines only on the last `HISTORY_TIMELINES`. */
export function trimHistory(history: MatchRecord[]): MatchRecord[] {
  const kept = history.slice(-HISTORY_MAX);
  const cut = kept.length - HISTORY_TIMELINES;
  return kept.map((m, i) => {
    if (i >= cut || !m.timeline) return m;
    const { timeline: _drop, ...rest } = m;
    return rest;
  });
}

/** Known end-of-game stats in an imported record (others are dropped). */
function statsOf(raw: unknown): { stats?: Record<string, number> } {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, number> = {};
  for (const k of STAT_KEYS) {
    const v = num((raw as Record<string, unknown>)[k]);
    if (v !== undefined) out[k] = v;
  }
  return Object.keys(out).length ? { stats: out } : {};
}

export function parseHistoryImport(raw: unknown): HistoryImport {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { history?: unknown }).history)
      ? (raw as { history: unknown[] }).history
      : raw && typeof raw === "object" && Array.isArray((raw as { records?: unknown }).records)
        ? (raw as { records: unknown[] }).records
        : undefined;
  if (!list) throw new Error("This file isn't a Runespike match history export.");
  const records: MatchRecord[] = [];
  let invalid = 0;
  for (const r of list) {
    if (!r || typeof r !== "object") {
      invalid++;
      continue;
    }
    const o = r as Record<string, unknown>;
    const champion = typeof o.champion === "string" ? o.champion.trim() : "";
    const result = o.result === "Win" || o.result === "Lose" ? o.result : undefined;
    const date = typeof o.date === "string" && !Number.isNaN(Date.parse(o.date)) ? new Date(o.date).toISOString() : undefined;
    const kills = num(o.kills);
    const deaths = num(o.deaths);
    const assists = num(o.assists);
    if (!champion || !result || !date || kills === undefined || deaths === undefined || assists === undefined) {
      invalid++;
      continue;
    }
    const timeline = normalizeTimeline(o.timeline);
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);
    records.push({
      id: typeof o.id === "string" && o.id ? o.id : `${Date.parse(date)}-${champion}`,
      date,
      champion,
      result,
      kills: Math.round(kills),
      deaths: Math.round(deaths),
      assists: Math.round(assists),
      durationSec: Math.round(num(o.durationSec) ?? 0),
      items: Array.isArray(o.items) ? o.items.filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x > 0) : [],
      augments: strings(o.augments),
      enemies: strings(o.enemies),
      gameMode: typeof o.gameMode === "string" ? o.gameMode : "",
      ...(timeline ? { timeline } : {}),
      ...(o.source === "client" ? { source: "client" as const } : {}),
      ...(num(o.cs) !== undefined ? { cs: Math.round(num(o.cs)!) } : {}),
      ...(typeof o.patch === "string" && patchOf(o.patch) ? { patch: patchOf(o.patch) } : {}),
      ...(num(o.queue) ? { queue: Math.round(num(o.queue)!) } : {}),
      ...(typeof o.account === "string" ? { account: o.account } : {}),
      ...(num(o.teamKills) !== undefined && num(o.teamKills)! > 0 ? { teamKills: Math.round(num(o.teamKills)!) } : {}),
      ...(num(o.gameId) ? { gameId: num(o.gameId) } : {}),
      ...(normalizeGoal(o.goal) ? { goal: normalizeGoal(o.goal) } : {}),
      ...(isRole(o.role) ? { role: o.role } : {}),
      ...(typeof o.foe === "string" && o.foe ? { foe: o.foe } : {}),
      ...(normalizePeers(o.peers) ? { peers: normalizePeers(o.peers) } : {}),
      ...statsOf(o.stats),
      ...(normalizePlayers(o.players) ? { players: normalizePlayers(o.players) } : {}),
    });
  }
  return { records, invalid };
}
