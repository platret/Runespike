import { ANSWERS, COUNTERS, type AbilityKey, type Threat } from "../data/counterKb";
import { curveOf } from "./comp";
import type { Champion, ChampionSpell } from "./types";

export type SpellBook = Record<string, ChampionSpell[]>;

export interface CounterAbility {
  key: AbilityKey;
  name?: string;
  icon?: string;
  cooldown?: string;
}

export interface CounterCue {
  ability: CounterAbility;
  text: string;
}

export interface CounterDodge extends CounterCue {
  threat: Threat;
  answer?: CounterCue;
}

export type Edge = "you" | "them";

export interface CounterCard {
  enemy: { id: string; name: string; icon: string };
  me?: { id: string; name: string; icon: string };
  dodge: CounterDodge[];
  wait: CounterCue;
  tip: string;
  early?: Edge;
  late?: Edge;
}

const EDGE = 1;

const face = (c: Champion) => ({ id: c.id, name: c.name, icon: c.icon });
const edge = (mine: number, theirs: number): Edge | undefined => (mine - theirs >= EDGE ? "you" : theirs - mine >= EDGE ? "them" : undefined);

function seconds(burn: string | undefined): string | undefined {
  const ranks = (burn ?? "").split("/").map(Number).filter((n) => n > 0);
  if (!ranks.length) return undefined;
  const first = ranks[0]!;
  const last = ranks[ranks.length - 1]!;
  return first === last ? `${first}` : `${first}–${last}`;
}

function ability(championId: string, key: AbilityKey, book?: SpellBook): CounterAbility {
  const spell = book?.[championId]?.find((s) => s.key === key);
  if (!spell) return { key };
  const cooldown = Number(spell.detail?.maxammo) > 0 ? undefined : seconds(spell.cooldown);
  return { key, name: spell.name, icon: spell.icon, ...(cooldown ? { cooldown } : {}) };
}

function answersTo(me: Champion | undefined, threats: Threat[], book?: SpellBook): Array<CounterCue | undefined> {
  const left = [...((me && ANSWERS[me.id]) ?? [])];
  return threats.map((threat) => {
    const at = left.findIndex(([, against]) => against.includes(threat));
    if (!me || at < 0) return undefined;
    const [key, , text] = left.splice(at, 1)[0]!;
    return { ability: ability(me.id, key, book), text };
  });
}

export function counterCard(me: Champion | undefined, enemy: Champion, book?: SpellBook): CounterCard | undefined {
  const known = COUNTERS[enemy.id];
  if (!known) return undefined;
  const mine = me && curveOf(me);
  const theirs = curveOf(enemy);
  const early = mine && edge(mine[0], theirs[0]);
  const late = mine && edge(mine[2], theirs[2]);
  const answers = answersTo(me, known.dodge.map(([, threat]) => threat), book);
  return {
    enemy: face(enemy),
    ...(me ? { me: face(me) } : {}),
    dodge: known.dodge.map(([key, threat, text], i) => {
      const answer = answers[i];
      return { ability: ability(enemy.id, key, book), threat, text, ...(answer ? { answer } : {}) };
    }),
    wait: { ability: ability(enemy.id, known.wait[0], book), text: known.wait[1] },
    tip: known.tip,
    ...(early ? { early } : {}),
    ...(late ? { late } : {}),
  };
}

export function counterCards(me: Champion | undefined, enemies: Champion[], laneOpponentId?: string, book?: SpellBook): CounterCard[] {
  const cards = enemies.flatMap((e) => counterCard(me, e, book) ?? []);
  return [...cards.filter((c) => c.enemy.id === laneOpponentId), ...cards.filter((c) => c.enemy.id !== laneOpponentId)];
}
