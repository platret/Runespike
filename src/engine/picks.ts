import { investedGold, wearsBoots } from "./build";
import { REASON_LENGTH, pickItem, readEnemies, type EnemyRead, type NeedKey } from "./enemyRead";
import type { ItemStat, ItemTraits } from "./itemTraits";
import type { ItemPick, PickAdvice, PickKind, Role } from "./pickTypes";
import { questTook, worthOf } from "./live";
import { baselineFor, roleOf, type Baseline, type ChosenBuild } from "./riftBaseline";
import { itemRates } from "./itemRates";
import { bestPart } from "./parts";
import { clamp } from "./text";
import type { Archetype, Champion, ChampionStats, GameSnapshot, Item, PlayerState, StaticData } from "./types";

export interface PickInput extends ChosenBuild {
  data: StaticData;
  me: PlayerState;
  champion?: Champion;
  enemies: PlayerState[];
  gold: number;
  gameTime?: number;
  bootsFrom?: GameSnapshot["bootsFrom"];
  position?: string;
  stats?: ChampionStats;
  meUnknown?: boolean;
}

type Profile = "crit" | "onhit" | "caster" | "lethality" | "bruiser" | "tank" | "ap" | "battlemage" | "enchanter";
type Weights = Partial<Record<ItemStat, number>>;
type Care = Partial<Record<NeedKey, number>>;

const PROFILE: Record<Archetype, Profile> = {
  adc_crit: "crit",
  adc_onhit: "onhit",
  adc_caster: "caster",
  ad_assassin: "lethality",
  bruiser: "bruiser",
  tank: "tank",
  enchanter: "enchanter",
  ap_bruiser: "battlemage",
  ap_onhit: "ap",
  ap_assassin: "ap",
  mage_burst: "ap",
  mage_dps: "ap",
  mage_poke: "ap",
};

const GOLD_PER_POINT: Record<ItemStat, number> = {
  ad: 35, ap: 20, armor: 20, mr: 20, hp: 2.67, mana: 1, haste: 50, crit: 40, critDamage: 15, as: 25,
  lethality: 30, armorPen: 35, magicPen: 46, magicPenPct: 35, ms: 12, msPct: 65, lifesteal: 55, omnivamp: 60,
  tenacity: 20, healPower: 60, manaRegen: 4, hpRegen: 3,
};

const FIT: Record<Profile, Weights> = {
  crit: { ad: 1, crit: 1, as: 1, armorPen: 1, lifesteal: 0.9, critDamage: 1, msPct: 0.6, mr: 0.35, armor: 0.3, haste: 0.3, hp: 0.2 },
  onhit: { ad: 1, as: 1, crit: 0.5, armorPen: 1, lifesteal: 1, msPct: 0.6, mr: 0.5, armor: 0.35, tenacity: 0.6, haste: 0.3, hp: 0.3 },
  caster: { ad: 1, haste: 1, lethality: 0.8, armorPen: 1, crit: 0.5, as: 0.4, mana: 0.8, lifesteal: 0.7, msPct: 0.6, mr: 0.35, armor: 0.3, hp: 0.3 },
  lethality: { ad: 1, lethality: 1, haste: 1, armorPen: 1, ms: 0.7, msPct: 0.7, omnivamp: 0.5, hp: 0.35, mr: 0.35, armor: 0.35 },
  bruiser: { ad: 1, hp: 1, haste: 1, omnivamp: 0.9, tenacity: 1, armorPen: 0.8, armor: 0.7, mr: 0.7, lifesteal: 0.6, msPct: 0.6, as: 0.5 },
  tank: { hp: 1, armor: 1, mr: 1, tenacity: 1, hpRegen: 1, haste: 0.9, msPct: 0.6, mana: 0.5 },
  ap: { ap: 1, haste: 1, magicPen: 1, magicPenPct: 1, mana: 0.8, ms: 0.6, msPct: 0.6, hp: 0.4, armor: 0.35, mr: 0.35 },
  battlemage: { ap: 1, hp: 1, haste: 1, omnivamp: 1, magicPen: 0.8, magicPenPct: 0.9, armor: 0.6, mr: 0.6, msPct: 0.6, mana: 0.4 },
  enchanter: { healPower: 1, haste: 1, manaRegen: 1, ap: 0.8, msPct: 0.8, hp: 0.6, armor: 0.5, mr: 0.5, mana: 0.5 },
};

const CARE: Record<Profile, Care> = {
  crit: { mr: 0.55, armor: 0.35, wounds: 0.85, armorPen: 1, antiTank: 0.8, burstAd: 0.8, burstAp: 0.8, cc: 0.6, shieldBreak: 0.4, attackGuard: 0.4 },
  onhit: { mr: 0.6, armor: 0.35, wounds: 0.8, armorPen: 0.95, antiTank: 0.9, burstAd: 0.8, burstAp: 0.8, cc: 0.65, shieldBreak: 0.4, attackGuard: 0.4 },
  caster: { mr: 0.55, armor: 0.4, wounds: 0.8, armorPen: 1, antiTank: 0.7, burstAd: 0.8, burstAp: 0.8, cc: 0.5, shieldBreak: 0.6, attackGuard: 0.4 },
  lethality: { mr: 0.55, armor: 0.45, wounds: 0.7, armorPen: 1, antiTank: 0.5, burstAd: 0.7, burstAp: 0.7, cc: 0.4, shieldBreak: 0.8, attackGuard: 0.4 },
  bruiser: { mr: 0.85, armor: 0.85, wounds: 0.75, armorPen: 0.9, antiTank: 0.6, burstAd: 0.6, burstAp: 0.6, cc: 0.6, shieldBreak: 0.5, attackGuard: 0.6 },
  tank: { mr: 1, armor: 1, wounds: 0.8, antiTank: 0.2, burstAd: 0.4, burstAp: 0.4, cc: 0.5, attackGuard: 0.8 },
  ap: { mr: 0.55, armor: 0.5, wounds: 0.8, magicPen: 1, antiTank: 0.8, burstAd: 0.9, burstAp: 0.85, cc: 0.3, attackGuard: 0.3 },
  battlemage: { mr: 0.75, armor: 0.7, wounds: 0.75, magicPen: 0.9, antiTank: 0.8, burstAd: 0.7, burstAp: 0.7, cc: 0.5, attackGuard: 0.5 },
  enchanter: { mr: 0.5, armor: 0.5, wounds: 0.5, burstAd: 0.7, burstAp: 0.7, cc: 0.5, attackGuard: 0.4 },
};

const ENEMY_WEIGHT = [0.15, 0.3, 0.45, 0.55, 0.6];
const CORE_WORTH = [1, 0.85, 0.7];
const BOOTS_WORTH = [0.78, 1.04];
const CARRIES: Profile[] = ["crit", "onhit", "caster"];
const CARRY_CORE_FIRST = 2;
const CARRY_FIT = 0.4;
const NEVER_STACKS: NeedKey[] = ["wounds", "shieldBreak"];
const LEAD_TO_OVERTAKE = 3;
const BETTER_BY = 2;
const LISTED = 6;
const QUEST_BOOTS_AFTER_S = 900;

const NO_TRAITS: ItemTraits = { stats: {}, groups: [], effects: [], legendary: false, bootsTier: 0 };
const traitsOf = (it: Item) => it.traits ?? NO_TRAITS;

function statGold(it: Item): Array<[ItemStat, number]> {
  return (Object.entries(traitsOf(it).stats) as Array<[ItemStat, number]>).map(([stat, amount]) => [stat, amount * GOLD_PER_POINT[stat]]);
}

export function fitFor(it: Item, archetype: Archetype): number {
  const weights = FIT[PROFILE[archetype]];
  const parts = statGold(it);
  const total = parts.reduce((s, [, gold]) => s + gold, 0);
  return total ? parts.reduce((s, [stat, gold]) => s + gold * (weights[stat] ?? 0), 0) / total : 0;
}

export function answersOf(it: Item): Partial<Record<NeedKey, number>> {
  const { stats, effects, groups } = traitsOf(it);
  const has = (effect: ItemTraits["effects"][number], worth: number) => (effects.includes(effect) ? worth : 0);
  const armor = stats.armor ?? 0;
  const mr = stats.mr ?? 0;
  return {
    mr: clamp(mr / 60),
    armor: clamp(armor / 60),
    wounds: has("wounds", 1),
    shieldBreak: has("shieldReaver", 1),
    armorPen: clamp((stats.armorPen ?? 0) / 35) || (groups.includes("lastWhisper") ? 0.7 : 0),
    magicPen: clamp((stats.magicPenPct ?? 0) / 40) || (groups.includes("voidPen") ? 0.6 : 0),
    antiTank: has("healthDamage", 0.8),
    burstAd: Math.max(has("stasis", 0.9), has("revive", 0.85), has("lifeline", 0.7), clamp(armor / 75) * 0.8),
    burstAp: Math.max(has("spellShield", 0.9), has("magicLifeline", 0.85), has("lifeline", 0.7), has("stasis", 0.6), has("revive", 0.6), clamp(mr / 75) * 0.8),
    cc: Math.max(clamp((stats.tenacity ?? 0) / 30), has("cleanse", 0.9)),
    attackGuard: Math.max(has("attackGuard", 1), has("antiCrit", 0.8)),
  };
}

function wasted(it: Item, apShare: number): number {
  const parts = statGold(it);
  const total = parts.reduce((s, [, gold]) => s + gold, 0) || 1;
  const share = (stat: ItemStat) => (parts.find(([s]) => s === stat)?.[1] ?? 0) / total;
  return Math.min(0.7, (share("armor") * clamp((apShare - 0.5) / 0.4) + share("mr") * clamp((0.5 - apShare) / 0.4)) * 1.6);
}

function contains(data: StaticData, it: Item, part: number): boolean {
  return it.from.some((id) => id === part || (data.items.has(id) && contains(data, data.items.get(id)!, part)));
}

interface Scored {
  item: Item;
  need: number;
  score: number;
  pick: ItemPick;
}

interface Context {
  input: PickInput;
  champion: Champion;
  profile: Profile;
  read: EnemyRead;
  baseline: Baseline;
  inventory: number[];
  finished: Item[];
  coreLeft: Item[];
  coreDone: number;
  covered: Partial<Record<NeedKey, number>>;
  crit: number;
  enemyWeight: number;
  role: Role;
  boots: boolean;
}

function contextFor(input: PickInput, champion: Champion): Context {
  const { data, me } = input;
  const profile = PROFILE[champion.archetype];
  const inventory = me.items.map((i) => i.id);
  const owned = inventory.flatMap((id) => data.items.get(id) ?? []);
  const finished = owned.filter((it) => traitsOf(it).legendary);
  const role = roleOf(me.position ?? input.position, champion);
  const baseline = baselineFor(data, champion, role, inventory, input.stats, input);
  const covered: Partial<Record<NeedKey, number>> = {};
  for (const it of finished) {
    for (const [need, answer] of Object.entries(answersOf(it)) as Array<[NeedKey, number]>) {
      covered[need] = 1 - (1 - (covered[need] ?? 0)) * (1 - (NEVER_STACKS.includes(need) ? 1 : 0.7) * answer);
    }
  }
  const coreLeft = baseline.core.filter((it) => !finished.includes(it));
  const sturdy = profile === "tank" || profile === "bruiser" || profile === "battlemage" ? 0.15 : 0;
  return {
    input,
    champion,
    profile,
    read: readEnemies(input.enemies, data, profile === "ap" || profile === "battlemage" || profile === "enchanter" ? "ap" : "ad"),
    baseline,
    inventory,
    finished,
    coreLeft,
    coreDone: baseline.core.length - coreLeft.length,
    covered,
    crit: finished.reduce((s, it) => s + (traitsOf(it).stats.crit ?? 0), 0),
    enemyWeight: input.enemies.length ? Math.min(0.7, ENEMY_WEIGHT[Math.min(finished.length, ENEMY_WEIGHT.length - 1)] + sturdy) : 0,
    role,
    boots: owned.some((it) => traitsOf(it).bootsTier >= 2),
  };
}

function blocked(ctx: Context, it: Item): boolean {
  const { groups, effects } = traitsOf(it);
  if (effects.includes("rangedOnly") && !ctx.champion.ranged) return true;
  return ctx.inventory.some((id) => {
    const held = ctx.input.data.items.get(id);
    return !!held && traitsOf(held).groups.some((g) => groups.includes(g)) && !contains(ctx.input.data, it, id);
  });
}

function needsBoots(ctx: Context, questBoots: boolean): boolean {
  if (questBoots || ctx.boots || ctx.input.bootsFrom || !wearsBoots(ctx.champion)) return false;
  const questTookThem = ctx.role === "bot" && (ctx.input.gameTime ?? 0) >= QUEST_BOOTS_AFTER_S && ctx.finished.length > 0;
  return !questTookThem || ctx.inventory.some((id) => isPair(ctx.input, id));
}

function score(ctx: Context, item: Item, kind: PickKind, worth: number): Scored {
  const { input, read, champion } = ctx;
  const care = CARE[ctx.profile];
  const answered = (Object.entries(answersOf(item)) as Array<[NeedKey, number]>)
    .map(([need, answer]) => ({ need, value: read.needs[need].value * answer * (care[need] ?? 0) * (1 - (ctx.covered[need] ?? 0)) }))
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value || (a.need < b.need ? -1 : 1));
  const need = 1 - answered.reduce((left, c) => left * (1 - c.value), 1);
  const base = worth * (1 - wasted(item, read.team.apShare));
  const remaining = Math.max(0, item.cost - investedGold(input.data, item, ctx.inventory));
  const reach = remaining ? Math.floor(clamp(input.gold / remaining) * 4) / 4 : 1;
  const itemCrit = traitsOf(item).stats.crit ?? 0;
  const critNow = ctx.crit + itemCrit;
  const critDamage = traitsOf(item).stats.critDamage && ctx.crit >= 25 ? 4 : 0;
  const total = 94 * ((1 - ctx.enemyWeight) * base + ctx.enemyWeight * need) + 6 * reach + critDamage - (critNow > 100 ? 12 : 0);
  const points = (value: number) => 94 * ctx.enemyWeight * value;
  const counters = answered.filter((c) => points(c.value) >= 4 && read.needs[c.need].why);
  const coreIndex = ctx.coreLeft.indexOf(item);
  const usual =
    coreIndex >= 0
      ? `Core item ${ctx.coreDone + coreIndex + 1} on ${champion.name}`
      : kind === "boots"
        ? `Usual boots on ${champion.name}`
        : ctx.baseline.flex.includes(item)
          ? `Common pick on ${champion.name}`
          : [item.statLines.slice(0, 2).join(" and "), item.statLines[0] ?? ""].find((line) => line.length <= REASON_LENGTH) ?? "";
  const critNote = itemCrit && ctx.crit && critNow <= 100 ? `Brings you to ${critNow}% crit` : "";
  const leading = counters[0] && points(counters[0].value) >= (coreIndex === 0 ? 14 : 8);
  const counterText = counters.flatMap((c) => [read.needs[c.need].why, read.needs[c.need].seen ?? ""]);
  const reasons = [...new Set(leading ? [...counterText, usual, critNote] : [usual, ...counterText, critNote])].filter(Boolean).slice(0, 3);
  const part = remaining > input.gold ? bestPart(input.data, item, ctx.inventory, input.gold) : undefined;
  return {
    item,
    need,
    score: Math.max(0, total),
    pick: {
      ...pickItem(item),
      score: 0,
      kind: kind === "fit" && leading ? "counter" : kind,
      reason: reasons[0],
      reasons,
      remaining,
      affordable: remaining <= input.gold,
      ...(part ? { buyNow: pickItem(part) } : {}),
    },
  };
}

const byScore = (a: Scored, b: Scored) => b.score - a.score || a.item.id - b.item.id;

function flexWorth(ctx: Context, it: Item, place: number): number {
  const { popular } = ctx.baseline;
  const [least, most] = ctx.coreLeft.length ? [0.4, 0.72] : [0.5, 0.9];
  return popular ? least + (most - least) * (popular.get(it.id) ?? 0) : Math.max(least, most - 0.04 * place);
}

function oddOnCarry(ctx: Context, it: Item): boolean {
  const { popular } = ctx.baseline;
  return !!popular && !popular.has(it.id) && CARRIES.includes(ctx.profile) && fitFor(it, ctx.champion.archetype) < CARRY_FIT;
}

function scoreAll(ctx: Context, questBoots: boolean): Scored[] {
  const { data } = ctx.input;
  const items = [...data.items.values()].filter((it) => traitsOf(it).legendary && !ctx.finished.includes(it) && !blocked(ctx, it));
  const scored = items.flatMap((it) => {
    const core = ctx.coreLeft.indexOf(it);
    if (core >= 0) return score(ctx, it, "core", CORE_WORTH[core] ?? 0.6);
    const flex = oddOnCarry(ctx, it) ? -1 : ctx.baseline.flex.indexOf(it);
    if (flex >= 0) return score(ctx, it, "fit", flexWorth(ctx, it, flex));
    const fit = ctx.baseline.complete ? 0 : fitFor(it, ctx.champion.archetype);
    return fit >= 0.7 ? score(ctx, it, "fit", 0.45 * fit) : [];
  });
  if (needsBoots(ctx, questBoots)) {
    const base = BOOTS_WORTH[Math.min(ctx.finished.length, BOOTS_WORTH.length - 1)];
    const pairs = [...data.items.values()].filter((it) => traitsOf(it).bootsTier === 2 && it.sr);
    const usual = (it: Item) => {
      const place = ctx.baseline.boots.indexOf(it);
      return place >= 0 ? 1 - 0.12 * place : 0.5 * fitFor(it, ctx.champion.archetype);
    };
    const best = pairs.map((it) => score(ctx, it, "boots", base * usual(it))).sort(byScore)[0];
    if (best) scored.push(best);
  }
  const perfect = 94 * (1 - ctx.enemyWeight + ctx.enemyWeight * Math.max(0, ...scored.map((s) => s.need))) + 6;
  for (const s of scored) s.pick.score = Math.round(clamp(s.score / perfect) * 100);
  return scored.sort(byScore);
}

const isSupportItem = (it?: Item) => !!it?.tags.includes("GoldPer") && !traitsOf(it).legendary;

function inventoryFull(ctx: Context): boolean {
  const supportItem = ctx.inventory.some((id) => isSupportItem(ctx.input.data.items.get(id)));
  const filled = ctx.finished.length + Number(supportItem);
  return filled >= 6 || (filled >= 5 && ctx.boots && ctx.role !== "bot");
}

function keepOrder(fresh: Scored[], previous: number[]): Scored[] {
  const held = previous.flatMap((id) => fresh.find((s) => s.item.id === id) ?? []);
  const order = [...held, ...fresh.filter((s) => !held.includes(s))];
  for (let i = 1; i < order.length; i++) {
    for (let j = i; j > 0; j--) {
      const lead = held.includes(order[j - 1]) ? LEAD_TO_OVERTAKE : 0;
      if (order[j].score - order[j - 1].score < lead || order[j].score === order[j - 1].score) break;
      [order[j - 1], order[j]] = [order[j], order[j - 1]];
    }
  }
  return order;
}

function followBuild(ctx: Context, order: Scored[], leader?: number): Scored[] {
  const coreFirst = CARRIES.includes(ctx.profile) && ctx.finished.length < CARRY_CORE_FIRST;
  if (ctx.baseline.source !== "opgg" && !coreFirst) return order;
  const next = ctx.coreLeft.flatMap((it) => order.find((s) => s.item === it) ?? [])[0];
  if (!next) return order;
  const rest = order.filter((s) => s !== next);
  const rival = rest.find((s) => s.pick.kind !== "boots");
  const better = !coreFirst && rival?.pick.kind === "counter" && rival.score - next.score >= (rival.item.id === leader ? 0 : BETTER_BY);
  const ahead = rest.filter((s) => (s === rival ? better : s.pick.kind === "boots" && s.score > next.score));
  return [...ahead.map((s) => (s === rival ? { ...s, pick: { ...s.pick, better } } : s)), next, ...rest.filter((s) => !ahead.includes(s))];
}

function withRates(ctx: Context, order: Scored[]): Scored[] {
  const rates = itemRates(ctx.input.stats, ctx.finished.map((it) => it.id), order.filter((s) => s.pick.kind !== "boots").map((s) => s.item.id));
  return order.map((s) => ({ ...s, pick: { ...s.pick, ...rates.get(s.item.id) } }));
}

function split(order: Scored[]): { top: Scored[]; more: Scored[] } {
  const top: Scored[] = [];
  const more: Scored[] = [];
  for (const s of order) {
    const rival = top.find((t) => traitsOf(t.item).groups.some((g) => traitsOf(s.item).groups.includes(g)));
    if (top.length < 3 && !rival) top.push(s);
    else if (more.length < LISTED - 3) more.push(rival ? insteadOf(s, rival) : s);
    if (top.length === 3 && more.length === LISTED - 3) break;
  }
  return { top, more };
}

function insteadOf(s: Scored, rival: Scored): Scored {
  const reasons = [`Instead of ${rival.item.name}, you can't own both`, ...s.pick.reasons].slice(0, 3);
  return { ...s, pick: { ...s.pick, reason: reasons[0], reasons } };
}

const isPair = (input: PickInput, id: number) => (input.data.items.get(id)?.traits?.bootsTier ?? 0) > 0;

export interface SettledPicks {
  game: string;
  time: number;
  owned: string;
  wounds: number;
  start: Item[];
  worth: number;
  worn?: number;
  questBoots: boolean;
  order: number[];
  advice: PickAdvice;
}

const UNKNOWN: PickAdvice = {
  status: "unknown-me",
  top: [],
  more: [],
  team: { apShare: 0.5, enemies: [], notes: [] },
  baseline: "template",
};

export function settlePicks(previous: SettledPicks | undefined, input: PickInput): SettledPicks {
  const champion = input.champion ?? input.me.champion;
  const time = input.gameTime ?? 0;
  const game = [champion?.id, ...input.enemies.map((e) => e.champion?.id ?? e.championName).sort()].join("|");
  if (!champion || input.meUnknown) return { game, time, owned: "", wounds: 0, start: [], worth: 0, questBoots: false, order: [], advice: UNKNOWN };
  const ctx = contextFor(input, champion);
  const owned = ctx.finished
    .map((it) => it.id)
    .sort((a, b) => a - b)
    .join(".");
  const last = previous?.game === game && time >= previous.time ? previous : undefined;
  const worth = worthOf(input, input.data);
  const worn = ctx.inventory.find((id) => isPair(input, id));
  const hidden = !!last && (last.questBoots || (!!last.worn && questTook(last.worn, last.worth - worth, input.data)));
  const questBoots = ctx.role === "bot" && !worn && hidden;
  const settled = (status: PickAdvice["status"], top: Scored[], more: Scored[]): SettledPicks => ({
    game,
    time,
    owned,
    wounds: ctx.read.needs.wounds.value,
    start: ctx.baseline.start,
    worth,
    worn,
    questBoots,
    order: top.map((s) => s.item.id),
    advice: { status, top: top.map((s) => s.pick), more: more.map((s) => s.pick), team: ctx.read.team, baseline: ctx.baseline.source },
  });
  if (inventoryFull(ctx)) return settled("full", [], []);
  const fresh = scoreAll(ctx, questBoots);
  const steady = last?.owned === owned ? last.order : undefined;
  const { top, more } = split(followBuild(ctx, steady ? keepOrder(fresh, steady) : fresh, steady?.find((id) => !isPair(input, id))));
  const rated = withRates(ctx, [...top, ...more]);
  return settled(input.enemies.length ? "ok" : "no-enemies", rated.slice(0, top.length), rated.slice(top.length));
}

export function recommendPicks(input: PickInput): PickAdvice {
  return settlePicks(undefined, input).advice;
}
