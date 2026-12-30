import { roleGames } from "./compare";
import type { RecentGame } from "./sources/opggProfile";

export const PEER_AREAS = ["farm", "survival", "vision"] as const;
export type PeerArea = (typeof PEER_AREAS)[number];

export interface Norm {
  n: number;
  mean: number;
  sq: number;
}

export type Peers = Partial<Record<PeerArea, Norm>>;

const PER_PLAYER = 15;
const FADE = 0.9;
const MAX_GAMES = 2000;

const OF: Record<PeerArea, (g: RecentGame, minutes: number) => number | undefined> = {
  farm: (g, minutes) => (g.cs === undefined ? undefined : g.cs / minutes),
  survival: (g, minutes) => (g.deaths * 10) / minutes,
  vision: (g, minutes) => (g.vision === undefined ? undefined : g.vision / minutes),
};

const round = (n: number) => Math.round(n * 1000) / 1000;

const merge = (a: Norm, b: Norm): Norm => {
  const n = a.n + b.n;
  return { n: round(n), mean: round((a.mean * a.n + b.mean * b.n) / n), sq: round((a.sq * a.n + b.sq * b.n) / n) };
};

export function peersOf(recent: RecentGame[][], position: string, before?: Peers): Peers | undefined {
  const games = recent.flatMap((list) => roleGames(list, position).slice(0, PER_PLAYER));
  const out: Peers = {};
  for (const area of PEER_AREAS) {
    const values = games.flatMap((g) => OF[area](g, g.durationSec! / 60) ?? []);
    const old = before?.[area];
    const parts = [
      ...(values.length ? [{ n: values.length, mean: values.reduce((a, b) => a + b, 0) / values.length, sq: values.reduce((a, b) => a + b * b, 0) / values.length }] : []),
      ...(old ? [{ ...old, n: old.n * FADE }] : []),
    ];
    if (parts.length) out[area] = parts.reduce(merge, { n: 0, mean: 0, sq: 0 });
  }
  return Object.keys(out).length ? out : undefined;
}

export const spread = ({ mean, sq }: Norm) => Math.sqrt(Math.max(0, sq - mean * mean));

export function normalizePeers(raw: unknown): Peers | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Peers = {};
  for (const area of PEER_AREAS) {
    const v = (raw as Record<string, unknown>)[area] as Partial<Norm> | undefined;
    if (v && [v.n, v.mean, v.sq].every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0) && v.n! > 0) out[area] = { n: Math.min(MAX_GAMES, v.n!), mean: v.mean!, sq: v.sq! };
  }
  return Object.keys(out).length ? out : undefined;
}
