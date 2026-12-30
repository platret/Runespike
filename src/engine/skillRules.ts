import type { SkillKey } from "./guide";

export type SkillLevels = Record<SkillKey, number>;

export interface SkillRules {
  max: SkillLevels;
  freeUlt: number;
  basicUlt?: boolean;
  anyLevel?: boolean;
}

const KEYS: SkillKey[] = ["Q", "W", "E", "R"];
const NORMAL: SkillRules = { max: { Q: 5, W: 5, E: 5, R: 3 }, freeUlt: 0 };
const FORM: SkillRules = { max: { Q: 5, W: 5, E: 5, R: 4 }, freeUlt: 1 };
const SPECIAL: Record<string, SkillRules> = {
  Elise: FORM,
  Karma: FORM,
  Nidalee: FORM,
  Jayce: { max: { Q: 6, W: 6, E: 6, R: 1 }, freeUlt: 1 },
  Udyr: { max: { Q: 6, W: 6, E: 6, R: 6 }, freeUlt: 0, basicUlt: true },
  Yuumi: { max: { Q: 6, W: 5, E: 5, R: 3 }, freeUlt: 0 },
  Aphelios: { max: { Q: 6, W: 6, E: 6, R: 3 }, freeUlt: 3, anyLevel: true },
};

export const skillRules = (championId?: string): SkillRules => SPECIAL[championId ?? ""] ?? NORMAL;

export function pointCap(rules: SkillRules, key: SkillKey, level: number): number {
  if (key === "R" && !rules.basicUlt) return Math.min(rules.max.R - rules.freeUlt, level >= 16 ? 3 : level >= 11 ? 2 : level >= 6 ? 1 : 0);
  return Math.min(rules.max[key], rules.anyLevel ? level : Math.ceil(level / 2));
}

const paid = (rules: SkillRules, have: SkillLevels): SkillLevels => ({ ...have, R: Math.max(0, have.R - rules.freeUlt) });
const total = (points: SkillLevels) => KEYS.reduce((sum, k) => sum + points[k], 0);

/**
 * Next ability to put a point in, following the planned order but starting from the points actually
 * spent (`have`), so it stays right when the player deviated from the plan. Returns undefined when
 * no point is available or nothing can be levelled.
 */
export function nextSkill(order: SkillKey[], have: SkillLevels, level: number, rules = NORMAL): SkillKey | undefined {
  const spent = paid(rules, have);
  if (total(spent) >= level) return undefined;
  const planned: SkillLevels = { Q: 0, W: 0, E: 0, R: 0 };
  for (const k of order) {
    planned[k]++;
    if (planned[k] > spent[k] && spent[k] < pointCap(rules, k, level)) return k;
  }
  return (["R", "Q", "W", "E"] as SkillKey[]).find((k) => spent[k] < pointCap(rules, k, level));
}

/** Skill points available to spend (0 when unknown). */
export function pendingPoints(have: SkillLevels | undefined, level: number, rules = NORMAL): number {
  if (!have) return 0;
  const spent = paid(rules, have);
  const room = KEYS.reduce((sum, k) => sum + Math.max(0, pointCap(rules, k, level) - spent[k]), 0);
  return Math.min(room, Math.max(0, level - total(spent)));
}
