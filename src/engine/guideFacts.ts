// Guide page facts derived from data the app already has: a champion's strengths / weaknesses and
// power curve (curated champion + composition knowledge) and your own record on a champion (match history).

import { championAxes, curveOf, type CompChampion } from "./comp";
import type { Champion, MatchRecord } from "./types";

// ------------------------------------------------------------------ strengths / weaknesses

export type CurvePhase = "early" | "mid" | "late";

export interface ChampionProfile {
  /** 0..3 contribution per team axis (see engine/comp). */
  axes: ReturnType<typeof championAxes>;
  /** Power curve 0..3. */
  curve: Record<CurvePhase, number>;
  /** Phase where the champion is strongest (ties go to the later phase). */
  peak: CurvePhase;
  strengths: string[];
  weaknesses: string[];
}

/** Strengths / weaknesses as short English sentences (translated by the view), most telling first. */
export function championProfile(c: CompChampion & Pick<Champion, "ranged" | "traits">): ChampionProfile {
  const axes = championAxes(c);
  const [early, mid, late] = curveOf(c);
  const curve = { early, mid, late };
  const peak: CurvePhase = late >= mid && late >= early ? "late" : mid >= early ? "mid" : "early";
  const tankish = c.archetype === "tank" || c.archetype === "bruiser" || c.archetype === "ap_bruiser";
  const s: string[] = [];
  const w: string[] = [];

  if (axes.frontline >= 2.5) s.push("Durable frontline that soaks the first wave of damage");
  else if (axes.frontline >= 2) s.push("Tough enough to fight in the front line");
  if (axes.engage >= 2.5) s.push("Reliable engage to start fights on your terms");
  if (c.traits.suppress) s.push("Point-and-click suppression locks down one target");
  if (c.traits.cc >= 3) s.push("Lots of crowd control");
  else if (c.traits.cc === 2) s.push("Solid crowd control");
  if (axes.poke >= 2.5) s.push("Long-range poke wins fights before they start");
  if (axes.peel >= 2) s.push("Protects allies from divers");
  if (axes.sustain >= 2) s.push("Healing and shields keep the team in the fight");
  if (axes.waveclear >= 2.5) s.push("Fast waveclear");
  if (axes.splitpush >= 1) s.push("Can pressure a side lane alone");
  if (late >= 3) s.push("Scales into a late-game threat");
  if (early >= 2.5) s.push("Strong early game");
  if (s.length < 2 && c.ranged) s.push("Ranged: trades from a safe distance");

  if (axes.frontline === 0 && !tankish) w.push("Squishy: dies quickly when caught");
  if (c.traits.cc === 0) w.push("Little crowd control of its own");
  if (early <= 1) w.push("Weak early: survive until items come online");
  if (late <= 1.5 && late < mid) w.push("Falls off late: press your lead early");
  if (!c.ranged && axes.poke === 0 && axes.engage < 2 && !tankish) w.push("Melee: has to walk into the enemy to deal damage");
  if (axes.sustain === 0 && c.archetype !== "tank") w.push("No healing or shields of its own");
  if (axes.waveclear <= 1) w.push("Slow waveclear");
  if (tankish && late < 3 && axes.poke === 0 && w.length < 2) w.push("Kited by long-range teams");
  if (!w.length) w.push("Predictable once its key cooldowns are down");

  return { axes, curve, peak, strengths: s.slice(0, 4), weaknesses: w.slice(0, 4) };
}

// ------------------------------------------------------------------ your record

interface ChampionRecord {
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  /** ISO date of the latest game. */
  last?: string;
}

/** Your games on one champion (pass history already filtered to the mode). */
export function championRecord(history: MatchRecord[], championId: string): ChampionRecord {
  const r: ChampionRecord = { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 };
  for (const m of history) {
    if (m.champion !== championId) continue;
    r.games++;
    if (m.result === "Win") r.wins++;
    r.kills += m.kills;
    r.deaths += m.deaths;
    r.assists += m.assists;
    if (!r.last || Date.parse(m.date) > Date.parse(r.last)) r.last = m.date;
  }
  return r;
}
