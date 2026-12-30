import { matchMode, type GameModeKind } from "./mode";
import type { TimelineSample } from "./timeline";
import type { MatchRecord } from "./types";

export interface PacePoint {
  t: number;
  cs: number;
  gold: number;
}

export interface Pace {
  games: number;
  champion: boolean;
  usual: PacePoint[];
}

const STEP = 60;
const MIN_GAMES = 3;
const MOST_GAMES = 10;
const GAP = 90;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export const pacePoints = (samples: TimelineSample[]): PacePoint[] => samples.map(({ t, cs, itemGold }) => ({ t, cs, gold: itemGold }));

export function paceAt(points: PacePoint[], t: number): PacePoint | undefined {
  const next = points.findIndex((p) => p.t >= t);
  const b = points[next];
  if (!b) return undefined;
  const a = points[next - 1];
  if (b.t === t || !a) return b.t - t <= STEP / 2 ? { ...b, t } : undefined;
  if (b.t - a.t > GAP * 2) return undefined;
  const f = (t - a.t) / (b.t - a.t);
  return { t, cs: a.cs + (b.cs - a.cs) * f, gold: a.gold + (b.gold - a.gold) * f };
}

export function usualPace(history: MatchRecord[], champion: string | undefined, mode: GameModeKind): Pace | undefined {
  const recorded = history.filter((m) => matchMode(m) === mode && (m.timeline?.samples.length ?? 0) > 2).sort((a, b) => b.date.localeCompare(a.date));
  const own = recorded.filter((m) => m.champion === champion);
  const onChampion = own.length >= MIN_GAMES;
  const games = (onChampion ? own : recorded).slice(0, MOST_GAMES);
  if (games.length < MIN_GAMES) return undefined;
  const lines = games.map((m) => pacePoints(m.timeline!.samples));
  const usual: PacePoint[] = [];
  for (let t = STEP; ; t += STEP) {
    const at = lines.flatMap((points) => paceAt(points, t) ?? []);
    if (at.length < MIN_GAMES) break;
    usual.push({ t, cs: Math.round(mean(at.map((p) => p.cs))), gold: Math.round(mean(at.map((p) => p.gold))) });
  }
  return usual.length > 2 ? { games: games.length, champion: onChampion, usual } : undefined;
}
