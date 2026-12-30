import { RIFT_BUILDS, RIFT_TEMPLATES, ROLE_START, SUPPORT_TANK, type RiftBuild } from "../data/riftBuilds";
import { itemsKey, laterSlots, shareOf, type BuildChoice } from "./options";
import type { BaselineSource, Role } from "./pickTypes";
import { norm } from "./text";
import type { Archetype, Champion, ChampionStats, Item, StaticData } from "./types";
import type { BuildVariant } from "./variants";

export interface Baseline {
  source: BaselineSource;
  label: string;
  core: Item[];
  flex: Item[];
  boots: Item[];
  start: Item[];
  complete?: boolean;
  popular?: Map<number, number>;
}

export interface ChosenBuild {
  style?: BuildVariant;
  choice?: BuildChoice;
}

const ROLES: Record<string, Role> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "mid",
  MID: "mid",
  BOTTOM: "bot",
  BOT: "bot",
  ADC: "bot",
  UTILITY: "support",
  SUPPORT: "support",
};

export const isRole = (v: unknown): v is Role => Object.values(ROLES).includes(v as Role);

export function roleOf(position: string | undefined, champion?: Champion): Role {
  const known = ROLES[(position ?? "").toUpperCase()];
  if (known) return known;
  const listed = champion && Object.keys(RIFT_BUILDS[champion.id] ?? {})[0];
  if (listed) return listed as Role;
  if (!champion) return "mid";
  if (/^adc_/.test(champion.archetype)) return "bot";
  if (champion.archetype === "enchanter") return "support";
  return champion.archetype === "bruiser" || champion.archetype === "tank" ? "top" : "mid";
}

function resolve(data: StaticData, names: string[]): Item[] {
  return names.flatMap((name) => {
    const it = data.itemsByNameSr.get(norm(name));
    return it?.sr ? [it] : [];
  });
}

const templateFor = (archetype: Archetype, role: Role) => (archetype === "tank" && role === "support" ? SUPPORT_TANK : RIFT_TEMPLATES[archetype]);

function styled(style: BuildVariant, role: Role): RiftBuild {
  const template = templateFor(style.archetype, role);
  return style.core ? { ...template, core: style.core, flex: [...(style.flex ?? []), ...template.core.slice(1), ...template.flex] } : template;
}

function bundled(champion: Champion, role: Role, owned: Set<string>, style?: BuildVariant): { build: RiftBuild; source: BaselineSource } {
  const roles = RIFT_BUILDS[champion.id];
  const all = roles?.[role] ?? Object.values(roles ?? {})[0] ?? [];
  const builds = style ? all.filter((b) => b.label === style.label) : all;
  if (!builds.length) return { build: style ? styled(style, role) : templateFor(champion.archetype, role), source: "template" };
  const matches = (b: RiftBuild) => b.core.filter((n) => owned.has(n)).length * 2 + b.flex.filter((n) => owned.has(n)).length;
  return { build: builds.reduce((best, b) => (matches(b) > matches(best) ? b : best)), source: "bundled" };
}

function withoutClashes(items: Item[]): Item[] {
  return items.filter((it, i) => !items.slice(0, i).some((x) => x.id === it.id || x.traits!.groups.some((g) => it.traits!.groups.includes(g))));
}

function playedCores(data: StaticData, stats: ChampionStats): Item[][] {
  return [...(stats.builds ?? [])]
    .filter((b) => b.games >= 15 && shareOf(b, stats.games) >= 0.01)
    .sort((a, b) => b.games - a.games)
    .map((b) => withoutClashes(b.items.flatMap((id) => data.items.get(id) ?? []).filter((it) => it.traits?.legendary)).slice(0, 3))
    .filter((items) => items.length >= 2);
}

const MIN_SHARE = 0.01;
const ENOUGH_ITEMS = 4;

function laterItems(data: StaticData, stats: ChampionStats, finished: number): Item[] {
  const next = Math.min(6, Math.max(4, finished + 1));
  return laterSlots(stats, [next, 4, 5, 6]).flatMap((id) => data.items.get(id) ?? []);
}

const OTHER_SLOT = 0.45;

function popularity(stats: ChampionStats, finished: number, owned: number[]): Map<number, number> | undefined {
  const next = Math.min(6, Math.max(4, finished + 1));
  const popular = new Map<number, number>();
  for (const slot of [next, 4, 5, 6]) {
    const rows = (stats.later ?? []).filter((l) => l.slot === slot && !owned.includes(l.id));
    const most = Math.max(1, ...rows.map((l) => l.games));
    for (const l of rows) popular.set(l.id, Math.max(popular.get(l.id) ?? 0, Math.sqrt(l.games / most) * (slot === next ? 1 : OTHER_SLOT)));
  }
  return popular.size ? popular : undefined;
}

const unique = (items: Item[]) => items.filter((it, i) => items.findIndex((x) => x.id === it.id) === i);

export function baselineFor(data: StaticData, champion: Champion, role: Role, ownedIds: number[], stats?: ChampionStats, { style, choice }: ChosenBuild = {}): Baseline {
  const owned = new Set(ownedIds.map((id) => data.items.get(id)?.name ?? ""));
  const { build, source } = bundled(champion, role, owned, style);
  const own: Baseline = { source, label: build.label, core: resolve(data, build.core), flex: resolve(data, build.flex), boots: resolve(data, build.boots), start: resolve(data, ROLE_START[role] ?? build.start) };
  const finished = stats?.source === "opgg" && !style ? playedCores(data, stats) : [];
  if (!stats || !finished.length) return own;
  const matches = (items: Item[]) => items.filter((it) => owned.has(it.name)).length;
  const core =
    finished.find((items) => itemsKey(items.map((it) => it.id)) === choice?.core) ??
    finished.slice(0, 4).reduce((best, items) => (matches(items) > matches(best) ? items : best));
  const played = Object.entries(stats.items)
    .map(([id, s]) => ({ it: data.items.get(Number(id)), rate: shareOf(s, stats.games) }))
    .filter((x): x is { it: Item; rate: number } => !!x.it?.traits?.legendary && x.rate >= MIN_SHARE)
    .sort((a, b) => b.rate - a.rate || a.it.id - b.it.id)
    .map((x) => x.it);
  const boots = Object.entries(stats.boots ?? {})
    .map(([id, s]) => ({ it: data.items.get(Number(id)), games: s.games }))
    .filter((x): x is { it: Item; games: number } => x.it?.traits?.bootsTier === 2)
    .sort((a, b) => Number(String(b.it.id) === choice?.boots) - Number(String(a.it.id) === choice?.boots) || b.games - a.games || a.it.id - b.it.id)
    .map((x) => x.it);
  const known = [...own.core, ...own.flex];
  const coreIds = new Set(core.map((it) => it.id));
  const done = ownedIds.filter((id) => data.items.get(id)?.traits?.legendary).length;
  const listed = unique([...laterItems(data, stats, done), ...played]).filter((it) => it.traits?.legendary && !coreIds.has(it.id));
  const complete = listed.length >= ENOUGH_ITEMS;
  return {
    source: "opgg",
    label: "Most played this patch",
    core,
    flex: complete ? listed : unique(source === "template" ? [...played, ...known] : [...known, ...played]).filter((it) => !coreIds.has(it.id)).slice(0, 12),
    boots: unique([...boots, ...own.boots]).slice(0, 3),
    start: own.start,
    complete,
    popular: popularity(stats, done, ownedIds),
  };
}
