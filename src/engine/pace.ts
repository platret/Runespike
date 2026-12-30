import { matchMode, type GameModeKind } from "./mode";
import type { Role } from "./pickTypes";
import { playedRole } from "./playedRole";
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
const SHORTEST = 300;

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

function averageLine(games: MatchRecord[]): PacePoint[] {
  const lines = games.map((m) => [{ t: 0, cs: 0, gold: 0 }, ...pacePoints(m.timeline!.samples)]);
  const line: PacePoint[] = [];
  let cs = 0;
  let gold = 0;
  for (let t = STEP; ; t += STEP) {
    const gains = lines.flatMap((points) => {
      const [a, b] = [paceAt(points, t - STEP), paceAt(points, t)];
      return a && b ? [{ cs: b.cs - a.cs, gold: b.gold - a.gold }] : [];
    });
    if (gains.length < MIN_GAMES) return line;
    cs += mean(gains.map((g) => g.cs));
    gold += mean(gains.map((g) => g.gold));
    line.push({ t, cs: Math.round(cs), gold: Math.round(gold) });
  }
}

const usable = ({ timeline }: MatchRecord) => !!timeline?.samples.length && timeline.samples[0]!.t <= GAP && timeline.samples.at(-1)!.t >= SHORTEST;

export function usualPace(history: MatchRecord[], champion: string | undefined, mode: GameModeKind, role?: Role): Pace | undefined {
  const sameRole = (m: MatchRecord) => !role || m.role === role || (!m.role && (playedRole(m) === "support") === (role === "support"));
  const recorded = history.filter((m) => matchMode(m) === mode && usable(m) && sameRole(m)).sort((a, b) => b.date.localeCompare(a.date));
  const own = recorded.filter((m) => m.champion === champion);
  const onChampion = own.length >= MIN_GAMES;
  const games = (onChampion ? own : recorded).slice(0, MOST_GAMES);
  const usual = averageLine(games);
  return usual.length > 2 ? { games: games.length, champion: onChampion, usual } : undefined;
}
