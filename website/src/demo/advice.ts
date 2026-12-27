// RuneSpike's own item advice, without the app around it. Same calls as src/app/store.ts:
// settlePicks() scores and orders, withSteps() turns the leader into a shopping list.
import { asBuilt } from "../../../src/engine/builtDamage";
import { withSteps } from "../../../src/engine/buySteps";
import { readEnemies, type NeedKey } from "../../../src/engine/enemyRead";
import { settlePicks, type PickInput } from "../../../src/engine/picks";
import type { FedLevel, ItemPick, PickKind } from "../../../src/engine/pickTypes";
import { norm } from "../../../src/engine/text";
import type { Champion, Item, PlayerState, StaticData } from "../../../src/engine/types";
import raw from "./advice-data.json";
import type { Player, Scenario } from "./situations";

export interface Step { id: number; name: string; icon: string; cost: number; kind: "start" | "part" | "item"; state: "now" | "saving" | "later"; missing?: number }
export interface Pick { id: number; name: string; icon: string; score: number; kind: PickKind; reason: string; reasons: string[]; cost: number; total: number; affordable: boolean; buyNow?: { id: number; name: string; cost: number } }
export interface Advice {
  buyNext: Step[];
  picks: Pick[];
  more: Pick[];
  enemyRead: {
    adPct: number;
    apPct: number;
    note: string;
    notes: string[];
    fed: string[];
    enemies: Array<{ id: string; name: string; icon: string; level: number; kda: string; fed: number; fedLevel: FedLevel; armor: number; magicResist: number; health: number }>;
    needs: Record<NeedKey, number>;
  };
  enemyWeightPct: number;
}

export const VERSION = raw.version;
/** Riot's own icons, copied from Data Dragon by scripts/demo-icons.mjs. */
export const itemIcon = (id: number) => `/demo/item-${id}.webp`;
export const championIcon = (id: string) => `/demo/${id}.webp`;

const items = new Map(raw.items.map((it) => [it.id, { ...it, icon: itemIcon(it.id), into: [], aram: true, completed: false, plaintext: "", effects: [] } as unknown as Item]));
const byName = new Map([...items.values()].map((it) => [norm(it.name), it]));
const champions = raw.champions.map((c) => ({ ...c, tags: [], icon: championIcon(c.id) }) as unknown as Champion);
export const data: StaticData = {
  version: VERSION,
  champions,
  championsById: new Map(champions.map((c) => [c.id, c])),
  championsByName: new Map(champions.map((c) => [norm(c.name), c])),
  championsByKey: new Map(champions.map((c) => [c.key, c])),
  items,
  itemsByName: byName,
  itemsByNameSr: byName,
  runes: new Map(),
  spells: new Map(),
};

function player(from: StaticData, p: Player, me: boolean): PlayerState {
  const base = from.championsById.get(p.champion);
  if (!base) throw new Error(`No champion ${p.champion}`);
  const owned = p.items.map((name) => {
    const it = from.itemsByNameSr.get(norm(name));
    if (!it) throw new Error(`No item ${name}`);
    return { id: it.id, name: it.name };
  });
  const [kills, deaths, assists] = p.kda;
  return { championName: base.name, champion: asBuilt(base, owned, from.items), riotId: p.champion, team: me ? "ORDER" : "CHAOS", level: p.level, items: owned, kills, deaths, assists, isMe: me, ...(me ? { position: "BOTTOM" } : {}) };
}

export function toInput(s: Scenario, from: StaticData = data): PickInput {
  return { data: from, me: player(from, s.me, true), enemies: s.enemies.map((e) => player(from, e, false)), gold: s.gold, gameTime: s.time };
}

const ENEMY_WEIGHT = [15, 30, 45, 55, 60]; // copy of the private table in picks.ts, for display only
const pick = ({ id, name, icon, score, kind, reason, reasons, remaining, cost, affordable, buyNow }: ItemPick): Pick => ({
  id, name, icon, score, kind, reason, reasons, cost: remaining, total: cost, affordable, ...(buyNow ? { buyNow: { id: buyNow.id, name: buyNow.name, cost: buyNow.cost } } : {}),
});

export function advise(scenario: Scenario, from: StaticData = data): Advice {
  const input = toInput(scenario, from);
  const a = withSteps(input, settlePicks(undefined, input));
  const needs = readEnemies(input.enemies, from, "ad").needs;
  const finished = input.me.items.filter((i) => from.items.get(i.id)?.traits?.legendary).length;
  const apPct = Math.round(a.team.apShare * 100);
  return {
    buyNext: (a.steps ?? []).map((s) => ({ id: s.id, name: s.name, icon: s.icon, cost: s.price, kind: s.kind, state: s.now ? "now" : s.missing ? "saving" : "later", ...(s.missing ? { missing: s.missing } : {}) })),
    picks: a.top.map(pick),
    more: a.more.map(pick),
    enemyRead: {
      adPct: 100 - apPct,
      apPct,
      note: a.team.notes[0] ?? "",
      notes: a.team.notes,
      fed: a.team.enemies.filter((e) => e.fedLevel === "fed").map((e) => e.name),
      enemies: a.team.enemies.map((e) => ({ id: e.championId, name: e.name, icon: e.icon, level: e.level, kda: `${e.kills}/${e.deaths}/${e.assists}`, fed: e.fed, fedLevel: e.fedLevel, armor: e.armor, magicResist: e.magicResist, health: e.health })),
      needs: Object.fromEntries(Object.entries(needs).map(([k, n]) => [k, Math.round(n.value * 100) / 100])) as Record<NeedKey, number>,
    },
    enemyWeightPct: ENEMY_WEIGHT[Math.min(finished, 4)],
  };
}
