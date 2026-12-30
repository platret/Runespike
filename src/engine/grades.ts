import { gameCsPerMin } from "./farm";
import type { GoalKind } from "./goals";
import { matchMode } from "./mode";
import { killParticipation } from "./profile";
import type { Role } from "./pickTypes";
import { roleOf } from "./riftBaseline";
import type { MatchRecord, StaticData } from "./types";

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
const SUPPORT_CS = 3;
const MIN_MARKS = 2;
const FORM_GAMES = 20;
const FORM_MIN = 5;
const APART = 8;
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

function guessRole(m: MatchRecord, data: StaticData | null | undefined): Role {
  const { neutralMinionsKilled: monsters, totalMinionsKilled: minions } = m.stats ?? {};
  if (monsters !== undefined && minions !== undefined && monsters > minions) return "jungle";
  if ((gameCsPerMin(m) ?? Infinity) < SUPPORT_CS) return "support";
  const usual = roleOf(undefined, data?.championsById.get(m.champion));
  return usual === "support" ? "mid" : usual;
}

export function gradeGame(m: MatchRecord, data: StaticData | null | undefined): GameGrade | undefined {
  if (matchMode(m) !== "sr" || m.durationSec < SHORT) return undefined;
  const role = m.role ?? guessRole(m, data);
  const marks = AREAS.flatMap((area): Mark[] => {
    const yardstick = YARDSTICKS[role][area];
    const value = yardstick && VALUE[area](m, m.durationSec / 60);
    if (!yardstick || value === undefined) return [];
    const [typical, great] = yardstick;
    const score = Math.round(Math.max(0, Math.min(100, 50 + (40 * (value - typical)) / (great - typical))));
    return [{ area, value, typical, score, letter: letterOf(score) }];
  });
  if (marks.length < MIN_MARKS) return undefined;
  const score = Math.round(mean(marks.map((x) => x.score)));
  return { role, score, letter: letterOf(score), marks };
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
