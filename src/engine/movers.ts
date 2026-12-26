// A compact per-patch snapshot of each tier list, kept in the data dir as tierHistory.json.
// Everything here is pure; persistence lives in src/app/tierHistory.ts.

import type { ChampionTierRow, Tier, TierPosition } from "./sources/tierlists";

/** One champion (in one role on Summoner's Rift) in a snapshot. Short keys keep the file small. */
export interface SnapshotRow {
  id: string;
  tier: Tier;
  /** win rate 0..1 */
  wr: number;
  /** pick rate 0..1 */
  pr?: number;
  pos?: TierPosition;
}

export interface TierSnapshot {
  /** "16.23" */
  patch: string;
  /** epoch ms of the last update of this snapshot */
  at: number;
  rows: SnapshotRow[];
}

/** tierHistory.json: snapshots per mode, oldest patch → newest. */
export interface TierHistory {
  v: 1;
  modes: Record<string, TierSnapshot[]>;
}

export const MAX_PATCHES = 3;
export const emptyHistory = (): TierHistory => ({ v: 1, modes: {} });

/** "16.23.1" / "16.23" → [16, 23]; undefined when it isn't a patch. */
export function patchParts(p: string | undefined): [number, number] | undefined {
  const m = /^(\d+)\.(\d+)/.exec(p ?? "");
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}

/** "16.23.1" → "16.23" */
export const majorPatch = (p: string | undefined): string | undefined => {
  const x = patchParts(p);
  return x ? `${x[0]}.${x[1]}` : undefined;
};

/** <0 when a is an older patch than b. */
export function comparePatch(a: string, b: string): number {
  const x = patchParts(a) ?? [0, 0];
  const y = patchParts(b) ?? [0, 0];
  return x[0] - y[0] || x[1] - y[1];
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** Tier list rows → compact snapshot rows (one per champion / role). */
export function compactRows(rows: ChampionTierRow[]): SnapshotRow[] {
  const seen = new Set<string>();
  const out: SnapshotRow[] = [];
  for (const r of rows) {
    const k = `${r.championKey}|${r.position ?? ""}`;
    if (seen.has(k) || !Number.isFinite(r.winRate)) continue;
    seen.add(k);
    out.push({
      id: r.championKey,
      tier: r.tier,
      wr: r4(r.winRate),
      ...(r.pickRate !== undefined && Number.isFinite(r.pickRate) ? { pr: r4(r.pickRate) } : {}),
      ...(r.position ? { pos: r.position } : {}),
    });
  }
  return out;
}

/** Loose validation of a loaded file (anything unexpected → empty history). */
export function normalizeHistory(raw: unknown): TierHistory {
  if (!raw || typeof raw !== "object" || (raw as TierHistory).v !== 1) return emptyHistory();
  const modes: TierHistory["modes"] = {};
  for (const [mode, snaps] of Object.entries((raw as TierHistory).modes ?? {})) {
    if (!Array.isArray(snaps)) continue;
    const ok = snaps.filter((s): s is TierSnapshot => !!s && typeof s.patch === "string" && !!patchParts(s.patch) && Array.isArray(s.rows));
    if (ok.length) modes[mode] = ok.sort((a, b) => comparePatch(a.patch, b.patch)).slice(-MAX_PATCHES);
  }
  return { v: 1, modes };
}

/**
 * Store this patch's tier list for a mode: replaces the snapshot of the same patch (so it holds
 * the latest numbers of the patch), keeps the last `MAX_PATCHES` patches. Returns the same object
 * when nothing changed (no save needed).
 */
export function recordSnapshot(history: TierHistory, mode: string, patch: string | undefined, rows: ChampionTierRow[], now = Date.now()): TierHistory {
  const p = majorPatch(patch);
  if (!p || !rows.length) return history;
  const compact = compactRows(rows);
  const list = history.modes[mode] ?? [];
  const cur = list.find((s) => s.patch === p);
  if (cur && JSON.stringify(cur.rows) === JSON.stringify(compact)) return history;
  const next = [...list.filter((s) => s.patch !== p), { patch: p, at: now, rows: compact }]
    .sort((a, b) => comparePatch(a.patch, b.patch))
    .slice(-MAX_PATCHES);
  return { v: 1, modes: { ...history.modes, [mode]: next } };
}

/** The newest snapshot of a patch older than `patch` (the one to compare against). */
export function previousSnapshot(history: TierHistory | undefined, mode: string, patch: string | undefined): TierSnapshot | undefined {
  const p = majorPatch(patch);
  if (!history || !p) return undefined;
  const older = (history.modes[mode] ?? []).filter((s) => comparePatch(s.patch, p) < 0);
  return older.sort((a, b) => comparePatch(a.patch, b.patch))[older.length - 1];
}

