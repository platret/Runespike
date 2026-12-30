import { gameCsPerMin } from "./farm";
import type { GoalKind } from "./goals";
import { matchMode } from "./mode";
import { killParticipation } from "./profile";
import type { Role } from "./pickTypes";
import { playedRole } from "./playedRole";
import { spread, type Norm, type PeerArea } from "./peers";
import type { MatchPlayer, MatchRecord, StaticData } from "./types";

export const AREAS = ["farm", "fights", "survival", "damage", "vision"] as const;
export type Area = (typeof AREAS)[number];
export type Letter = "S" | "A" | "B" | "C" | "D";

export interface Mark {
  area: Area;
  value: number;
  typical: number;
  score: number;
  letter: Letter;
}

export interface GameGrade {
  role: Role;
  score: number;
  letter: Letter;
  marks: Mark[];
}

export interface AreaForm extends Omit<Mark, "typical"> {
  games: number;
}

export interface Form {
  games: number;
  areas: AreaForm[];
  best?: Area;
  weakest?: Area;
}

type Yardstick = [typical: number, great: number];

const YARDSTICKS: Record<Role, Partial<Record<Area, Yardstick>>> = {
  top: { farm: [6.3, 8.3], fights: [0.42, 0.62], survival: [2, 1], damage: [0.22, 0.3], vision: [0.6, 1.1] },
  jungle: { farm: [5.5, 7.5], fights: [0.52, 0.72], survival: [2, 1], damage: [0.18, 0.26], vision: [0.9, 1.5] },
  mid: { farm: [6.5, 8.5], fights: [0.48, 0.68], survival: [2, 1], damage: [0.25, 0.33], vision: [0.7, 1.2] },
  bot: { farm: [6.6, 8.6], fights: [0.48, 0.68], survival: [2, 1], damage: [0.25, 0.33], vision: [0.65, 1.1] },
  support: { fights: [0.55, 0.75], survival: [2.2, 1.1], damage: [0.1, 0.17], vision: [1.8, 2.8] },
};

export const AREA_GOAL: Partial<Record<Area, GoalKind>> = { farm: "cs", fights: "fights", survival: "deaths", vision: "vision" };

const SHORT = 15 * 60;
const MIN_MARKS = 2;
const FORM_GAMES = 20;
const FORM_MIN = 5;
const APART = 8;
const USUAL_GAMES = 3;
const OWN_WEIGHT = 40;
const TOP_TENTH = 1.28;
const BANDS: Array<[number, Letter]> = [
  [90, "S"],
  [70, "A"],
  [45, "B"],
  [25, "C"],
];

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const letterOf = (score: number): Letter => BANDS.find(([from]) => score >= from)?.[1] ?? "D";

function damageShare(m: MatchRecord): number | undefined {
  const me = m.players?.find((p) => p.me);
  if (!me?.dmg) return undefined;
  const team = m.players!.filter((p) => p.t === me.t);
  if (team.some((p) => p.dmg === undefined)) return undefined;
  return me.dmg / team.reduce((sum, p) => sum + p.dmg!, 0);
}

const VALUE: Record<Area, (m: MatchRecord, minutes: number) => number | undefined> = {
  farm: gameCsPerMin,
  fights: killParticipation,
  survival: (m, minutes) => (m.deaths / minutes) * 10,
  damage: damageShare,
  vision: (m, minutes) => (m.stats?.visionScore === undefined ? undefined : m.stats.visionScore / minutes),
};

function met([typical, great]: Yardstick, seen: Norm | undefined, better: 1 | -1): Yardstick {
  if (!seen) return [typical, great];
  const mix = (own: number, theirs: number) => (own * OWN_WEIGHT + theirs * seen.n) / (OWN_WEIGHT + seen.n);
  return [mix(typical, seen.mean), mix(great, seen.mean + better * TOP_TENTH * spread(seen))];
}

export function foeValues(m: MatchRecord): Partial<Record<Area, number>> {
  const me = m.players?.find((p) => p.me);
  const foe = me && m.foe ? m.players!.find((p) => p.t !== me.t && p.ch === m.foe) : undefined;
  if (!foe || m.durationSec <= 0) return {};
  const minutes = m.durationSec / 60;
  const team = m.players!.filter((p) => p.t === foe.t);
  const all = (of: (p: MatchPlayer) => number | undefined) => team.reduce((sum, p) => sum + (of(p) ?? 0), 0);
  const kills = all((p) => p.k);
  const values: Partial<Record<Area, number | undefined>> = {
    farm: foe.cs === undefined ? undefined : foe.cs / minutes,
    fights: kills && foe.k !== undefined && foe.a !== undefined ? Math.min(1, (foe.k + foe.a) / kills) : undefined,
    survival: foe.d === undefined ? undefined : (foe.d * 10) / minutes,
    damage: foe.dmg === undefined ? undefined : foe.dmg / Math.max(1, all((p) => p.dmg)),
    vision: foe.vision === undefined ? undefined : foe.vision / minutes,
  };
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined));
}

export function gradeGame(m: MatchRecord, data: StaticData | null | undefined): GameGrade | undefined {
  if (matchMode(m) !== "sr" || m.durationSec < SHORT) return undefined;
  const role = m.role ?? playedRole(m, data?.championsById.get(m.champion));
  const marks = AREAS.flatMap((area): Mark[] => {
    const yardstick = YARDSTICKS[role][area];
    const value = yardstick && VALUE[area](m, m.durationSec / 60);
    if (!yardstick || value === undefined) return [];
    const [typical, great] = met(yardstick, m.peers?.[area as PeerArea], area === "survival" ? -1 : 1);
    const score = Math.round(Math.max(0, Math.min(100, 50 + (40 * (value - typical)) / (great - typical))));
    return [{ area, value, typical, score, letter: letterOf(score) }];
  });
  if (marks.length < MIN_MARKS) return undefined;
  const score = Math.round(mean(marks.map((x) => x.score)));
  return { role, score, letter: letterOf(score), marks };
}

export function usualMarks(m: MatchRecord, history: MatchRecord[], data: StaticData | null | undefined): Partial<Record<Area, number>> {
  const role = gradeGame(m, data)?.role;
  const before = history
    .filter((g) => g.champion === m.champion && g.date < m.date)
    .map((g) => gradeGame(g, data))
    .flatMap((g) => (g?.role === role ? (g?.marks ?? []) : []));
  return Object.fromEntries(
    AREAS.flatMap((area) => {
      const own = before.filter((x) => x.area === area);
      return own.length >= USUAL_GAMES ? [[area, mean(own.map((x) => x.value))]] : [];
    }),
  );
}

export function gradeForm(history: MatchRecord[], data: StaticData | null | undefined): Form | undefined {
  const graded = [...history]
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((m) => gradeGame(m, data) ?? [])
    .slice(0, FORM_GAMES);
  if (graded.length < FORM_MIN) return undefined;
  const areas = AREAS.flatMap((area): AreaForm[] => {
    const own = graded.flatMap((g) => g.marks.find((x) => x.area === area) ?? []);
    if (own.length < FORM_MIN) return [];
    const score = Math.round(mean(own.map((x) => x.score)));
    return [{ area, games: own.length, value: mean(own.map((x) => x.value)), score, letter: letterOf(score) }];
  });
  const ranked = [...areas].sort((a, b) => b.score - a.score);
  const best = ranked[0];
  const weakest = ranked[ranked.length - 1];
  const clear = !!best && !!weakest && best.score - weakest.score >= APART;
  return { games: graded.length, areas, ...(clear ? { best: best.area, weakest: weakest.area } : {}) };
}
