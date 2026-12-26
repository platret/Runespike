// Pure helpers behind the Home tab: recent champions, recent form, top picks.

import type { MatchRecord } from "./types";
import { compareTierRows, rowsForPosition, type ChampionTierRow } from "./sources/tierlists";

export interface RecentChampion {
  id: string;
  /** epoch ms of the most recent game / pick */
  at: number;
  source: "game" | "pick" | "detected";
}

/**
 * Champions you played or looked at recently, newest first and de-duplicated: games from your
 * history, champions you picked by hand to explore, and the last auto-detected champion.
 * `history` is oldest → newest (as stored); `picks` can be in any order.
 */
export function recentChampions(
  history: MatchRecord[],
  picks: Array<{ id: string; at: number }> = [],
  opts: { lastChampion?: string; limit?: number; known?: (id: string) => boolean } = {},
): RecentChampion[] {
  const best = new Map<string, RecentChampion>();
  const add = (id: string, at: number, source: RecentChampion["source"]) => {
    if (!id || (opts.known && !opts.known(id))) return;
    const t = Number.isFinite(at) ? at : 0;
    const cur = best.get(id);
    if (!cur || t > cur.at) best.set(id, { id, at: t, source });
  };
  for (const m of history) add(m.champion, Date.parse(m.date), "game");
  for (const p of picks) add(p.id, p.at, "pick");
  // The last detected champion has no timestamp: keep it, but behind anything dated.
  if (opts.lastChampion && !best.has(opts.lastChampion)) add(opts.lastChampion, -1, "detected");
  return [...best.values()].sort((a, b) => b.at - a.at).slice(0, opts.limit ?? 10);
}

/**
 * Best champions in a tier list: S tier first (falls back to the next tier down when S is short),
 * best-first, one row per champion. On Summoner's Rift, `position` narrows to that role.
 */
export function topPicks(rows: ChampionTierRow[] | undefined, n = 5, position?: string): ChampionTierRow[] {
  if (!rows?.length) return [];
  const seen = new Set<string>();
  const out: ChampionTierRow[] = [];
  for (const r of [...rowsForPosition(rows, position)].sort(compareTierRows)) {
    if (seen.has(r.championKey)) continue;
    seen.add(r.championKey);
    out.push(r);
    if (out.length >= n) break;
  }
  return out;
}
