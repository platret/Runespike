import { analyzeComp, compareComps, type CompAxis, type CompNote, type CompProfile } from "./comp";
import type { GameModeKind } from "./mode";
import type { Champion } from "./types";

export const PHASES = ["early", "mid", "late"] as const;
export type Phase = (typeof PHASES)[number];

export interface Draft {
  phases: Array<{ phase: Phase; diff: number; lead: "you" | "even" | "them" }>;
  axes: Array<{ axis: CompAxis; ally: number; enemy?: number }>;
  notes: CompNote[];
}

const ENOUGH = 3;
const EVEN = 0.08;
const MOST_NOTES = 4;
const AXES: CompAxis[] = ["frontline", "engage", "peel", "cc", "poke", "waveclear"];

const lead = (diff: number) => (Math.abs(diff) < EVEN ? "even" : diff > 0 ? "you" : "them");

function notesOf(ally: CompProfile, enemy: CompProfile): CompNote[] {
  const versus = compareComps(ally, enemy);
  const told = new Set(versus.map((n) => n.key.slice(3)));
  const own = [...ally.warnings, ...ally.strengths].filter((n) => !told.has(n.key));
  return [...versus, ...own].slice(0, MOST_NOTES);
}

export function draftOf(allies: Champion[], enemies: Champion[], mode: GameModeKind): Draft | undefined {
  if (mode === "arena" || allies.length < ENOUGH) return undefined;
  const ally = analyzeComp(allies, mode);
  const enemy = analyzeComp(enemies, mode);
  const both = enemies.length >= ENOUGH;
  return {
    phases: both
      ? PHASES.map((phase) => {
          const diff = ally.curve[phase] - enemy.curve[phase];
          return { phase, diff, lead: lead(diff) };
        })
      : [],
    axes: AXES.filter((a) => ally.axes.includes(a)).map((axis) => ({ axis, ally: ally.scores[axis], ...(both ? { enemy: enemy.scores[axis] } : {}) })),
    notes: notesOf(ally, enemy),
  };
}
