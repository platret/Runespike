import { championAxes, curveOf } from "./comp";
import type { LaneResult } from "./counterPicks";
import type { Champion } from "./types";

export interface Duo {
  adc: Champion;
  support: Champion;
}

export type LaneSide = "you" | "them";

export type DuoStyle = "engage" | "poke" | "sustain";

export type LanePlan =
  | { k: "early" | "later"; side: LaneSide }
  | { k: DuoStyle; side: LaneSide; name: string };

export interface BotLane {
  chance?: number;
  adc?: LaneResult;
  support?: LaneResult;
  together: { you?: LaneResult; them?: LaneResult };
  phases: [early: LaneSide | undefined, mid: LaneSide | undefined, late: LaneSide | undefined];
  plan: LanePlan[];
}

export interface BotLaneInput {
  you: Duo;
  them: Duo;
  adc?: LaneResult;
  support?: LaneResult;
  together?: { you?: LaneResult; them?: LaneResult };
}

const EDGE = 0.5;
const ENGAGES = 2.5;
const POKES = 4;
const SUSTAINS = 3;
const PAIR_WEIGHT = 0.5;
const PAIR_GAMES = 300;
const LIMIT = 0.7;

const logit = (p: number) => Math.log(p / (1 - p));

export function duoStyle({ adc, support }: Duo): { k: DuoStyle; name: string } | undefined {
  const both = [support, adc].map((c) => ({ name: c.name, axes: championAxes(c) }));
  const most = (axis: "engage" | "poke" | "sustain") => [...both].sort((a, b) => b.axes[axis] - a.axes[axis])[0]!;
  const sum = (axis: "poke" | "sustain") => both[0]!.axes[axis] + both[1]!.axes[axis];
  if (most("engage").axes.engage >= ENGAGES) return { k: "engage", name: most("engage").name };
  if (sum("poke") >= POKES) return { k: "poke", name: most("poke").name };
  if (sum("sustain") >= SUSTAINS) return { k: "sustain", name: most("sustain").name };
  return undefined;
}

export function botLane({ you, them, adc, support, together = {} }: BotLaneInput): BotLane {
  const power = (duo: Duo, phase: number) => (curveOf(duo.adc)[phase]! + curveOf(duo.support)[phase]!) / 2;
  const edge = (phase: number): LaneSide | undefined => {
    const gap = power(you, phase) - power(them, phase);
    return gap >= EDGE ? "you" : gap <= -EDGE ? "them" : undefined;
  };
  const phases: BotLane["phases"] = [edge(0), edge(1), edge(2)];
  const pair = (r?: LaneResult) => (r && r.games >= PAIR_GAMES ? logit(r.winRate) : undefined);
  const mine = pair(together.you);
  const theirs = pair(together.them);
  const bond = mine !== undefined && theirs !== undefined ? (mine - theirs) * PAIR_WEIGHT : 0;
  const lean = adc && support ? logit(adc.winRate) + logit(support.winRate) + bond : undefined;
  const styles = ([["them", them], ["you", you]] as const).flatMap(([side, duo]) => {
    const style = duoStyle(duo);
    return style ? [{ ...style, side }] : [];
  });
  const [early, mid, late] = phases;
  const first: LanePlan[] = early ? [{ k: "early", side: early }] : [];
  const later = mid ?? late;
  const then: LanePlan[] = later && later !== early ? [{ k: "later", side: later }] : [];
  return {
    ...(lean !== undefined ? { chance: 1 / (1 + Math.exp(-Math.max(-LIMIT, Math.min(LIMIT, lean)))) } : {}),
    ...(adc ? { adc } : {}),
    ...(support ? { support } : {}),
    together,
    phases,
    plan: [...first, ...then, ...styles],
  };
}
