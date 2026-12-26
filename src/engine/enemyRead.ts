import type { EnemyLine, FedLevel, PickItem, TeamRead } from "./pickTypes";
import type { ItemStat } from "./itemTraits";
import { clamp } from "./text";
import type { Archetype, DamageType, Item, PlayerItem, PlayerState, StaticData } from "./types";

export type NeedKey =
  | "mr" | "armor" | "wounds" | "shieldBreak" | "armorPen" | "magicPen" | "antiTank" | "burstAd" | "burstAp" | "cc" | "attackGuard";

export interface Need {
  value: number;
  why: string;
  seen?: string;
}

export interface EnemyRead {
  team: TeamRead;
  needs: Record<NeedKey, Need>;
}

interface Weighed {
  player: PlayerState;
  line: EnemyLine;
  weight: number;
  owned: Item[];
  sustain: number;
  crit: number;
}

const AD_BURST: Archetype[] = ["ad_assassin"];
const AP_BURST: Archetype[] = ["ap_assassin", "mage_burst"];
const AP_PART: Record<DamageType, number> = { ap: 1, ad: 0, mixed: 0.5 };

export function growth(level: number): number {
  const n = clamp(level, 1, 20) - 1;
  return n * (0.7025 + 0.0175 * n);
}

export function fedScore(player: PlayerState, teamLevel: number): number {
  return clamp(1 + 0.12 * (player.kills - player.deaths) + 0.04 * player.assists + 0.05 * (player.level - teamLevel), 0.5, 2.2);
}

function fedLevel(player: PlayerState, fed: number): FedLevel {
  if (fed >= 1.5 && player.kills >= 3) return "fed";
  if (fed >= 1.2) return "ahead";
  return fed <= 0.75 ? "behind" : "even";
}

export function pickItem(it: Item): PickItem {
  return { id: it.id, name: it.name, icon: it.icon, cost: it.cost };
}

function ownedItems(items: PlayerItem[], data: StaticData): Item[] {
  return items.flatMap((i) => data.items.get(i.id) ?? []);
}

const kda = (line: EnemyLine) => `${line.kills}/${line.deaths}`;
const percent = (share: number) => `${Math.round(share * 100)}%`;
export const REASON_LENGTH = 33;

const names = (list: Weighed[]) =>
  list
    .slice(0, 2)
    .map((w) => w.line.name)
    .join(" and ");

function naming(start: string, list: Weighed[]): string {
  const both = `${start} ${names(list)}`;
  return both.length <= REASON_LENGTH ? both : `${start} ${names(list.slice(0, 1))}`;
}

function weigh(player: PlayerState, teamLevel: number, data: StaticData): Weighed {
  const { champion } = player;
  const items = ownedItems(player.items, data);
  const sum = (stat: ItemStat) => items.reduce((total, it) => total + (it.traits?.stats[stat] ?? 0), 0);
  const base = champion?.base;
  const levels = growth(player.level);
  const fed = fedScore(player, teamLevel);
  const supports = champion?.archetype === "tank" || champion?.archetype === "enchanter";
  return {
    player,
    weight: fed * (supports ? 0.5 : 1),
    owned: items,
    sustain: clamp((sum("lifesteal") + sum("omnivamp")) / 20) + clamp(sum("healPower") / 25),
    crit: clamp(sum("crit") / 100),
    line: {
      championId: champion?.id ?? player.championName,
      name: champion?.name ?? player.championName,
      icon: champion?.icon ?? "",
      level: player.level,
      kills: player.kills,
      deaths: player.deaths,
      assists: player.assists,
      fed: Math.round(fed * 100) / 100,
      fedLevel: fedLevel(player, fed),
      damage: champion?.damage ?? "mixed",
      items: items.filter((it) => it.cost >= 300).map(pickItem),
      armor: Math.round((base?.armor ?? 30) + (base?.armorPerLevel ?? 4.5) * levels + sum("armor")),
      magicResist: Math.round((base?.mr ?? 30) + (base?.mrPerLevel ?? 1.3) * levels + sum("mr")),
      health: Math.round((base?.hp ?? 600) + (base?.hpPerLevel ?? 100) * levels + sum("hp")),
    },
  };
}

function bought(list: Weighed[], stats: ItemStat[]): string | undefined {
  const worth = (it: Item) => stats.reduce((s, stat) => s + (it.traits?.stats[stat] ?? 0), 0);
  for (const { line, owned } of list) {
    const item = owned.filter((it) => it.traits?.legendary && worth(it) > 0).sort((a, b) => worth(b) - worth(a) || a.id - b.id)[0];
    const text = item && `${line.name} bought ${item.name}`;
    if (text && text.length <= REASON_LENGTH) return text;
  }
}

function topBy(team: Weighed[], value: (w: Weighed) => number): Weighed[] {
  return team.filter((w) => value(w) > 0).sort((a, b) => value(b) - value(a));
}

const meanOfTop3 = (list: number[]) => list.sort((a, b) => b - a).slice(0, 3).reduce((s, n) => s + n, 0) / 3;

function damageNeed(share: number, kind: "AP" | "AD", team: Weighed[], part: (w: Weighed) => number): Need {
  const biggest = topBy(team, (w) => w.weight * part(w))[0];
  const line = biggest?.line;
  const named = line && line.kills > line.deaths && line.kills >= 3 ? `, ${line.name} is ${kda(line)}` : ` damage on their team`;
  return { value: clamp((share - 0.4) / 0.45), why: `${percent(share)} ${kind}${named}` };
}

function burstNeed(team: Weighed[], kinds: Archetype[], from: number): Need {
  const killer = topBy(team, (w) => (w.player.champion && kinds.includes(w.player.champion.archetype) ? w.line.fed : 0))[0];
  if (!killer) return { value: 0, why: "" };
  return { value: clamp(killer.line.fed - from), why: `Helps against ${killer.line.name}, ${kda(killer.line)}` };
}

export function readEnemies(enemies: PlayerState[], data: StaticData, mine: DamageType): EnemyRead {
  const sorted = [...enemies].sort((a, b) => ((a.champion?.id ?? a.championName) < (b.champion?.id ?? b.championName) ? -1 : 1));
  const teamLevel = sorted.reduce((s, p) => s + p.level, 0) / Math.max(1, sorted.length);
  const weighed = sorted.map((p) => weigh(p, teamLevel, data));
  const worth = (w: Weighed) => w.owned.reduce((s, it) => s + it.cost, 0);
  const meanWorth = weighed.reduce((s, w) => s + worth(w), 0) / Math.max(1, weighed.length);
  const team = weighed.map((w) => ({ ...w, weight: w.weight * (meanWorth >= 1000 ? clamp(Math.sqrt(worth(w) / meanWorth), 0.8, 1.25) : 1) }));
  const total = team.reduce((s, w) => s + w.weight, 0) || 1;
  const apPart = (w: Weighed) => AP_PART[w.line.damage];
  const apShare = team.length ? team.reduce((s, w) => s + w.weight * apPart(w), 0) / total : 0.5;

  const trait = (key: "heal" | "shield" | "cc") => (w: Weighed) => w.player.champion?.traits[key] ?? 0;
  const healing = team.reduce((s, w) => s + Math.min(w.line.fed, 1.5) * trait("heal")(w) + w.sustain, 0);
  const shields = team.reduce((s, w) => s + trait("shield")(w), 0);
  const control = team.reduce((s, w) => s + trait("cc")(w), 0);
  const healers = topBy(team, (w) => (trait("heal")(w) >= 2 ? trait("heal")(w) * w.line.fed : 0));
  const shielders = topBy(team, (w) => (trait("shield")(w) >= 2 ? trait("shield")(w) : 0));
  const lockers = topBy(team, (w) => (trait("cc")(w) >= 2 ? trait("cc")(w) : 0));
  const armored = topBy(team, (w) => w.line.armor);
  const resistant = topBy(team, (w) => w.line.magicResist);
  const healthy = topBy(team, (w) => w.line.health);
  const wounding = healers.length ? healers : topBy(team, (w) => trait("heal")(w) + w.sustain);
  const critting = Math.max(0, ...team.map((w) => w.crit));
  const autos = team.filter((w) => w.line.damage !== "ap" && /^adc_/.test(w.player.champion?.archetype ?? ""));
  const autoFed = Math.max(0, ...autos.map((w) => w.line.fed));

  const needs: Record<NeedKey, Need> = {
    mr: damageNeed(apShare, "AP", team, apPart),
    armor: damageNeed(1 - apShare, "AD", team, (w) => 1 - apPart(w)),
    wounds: { value: clamp((healing - 2) / 5), why: naming("Cuts healing from", wounding), seen: bought(topBy(team, (w) => w.sustain), ["lifesteal", "omnivamp", "healPower"]) },
    shieldBreak: { value: clamp((shields - 3) / 6) * 0.8, why: naming("Breaks shields from", shielders.length ? shielders : topBy(team, trait("shield"))) },
    armorPen: {
      value: mine === "ap" ? 0 : clamp((meanOfTop3(team.map((w) => w.line.armor)) - 90) / 130),
      why: armored[0] ? `${armored[0].line.name} has est. ${armored[0].line.armor} armor` : "",
      seen: bought(armored, ["armor"]),
    },
    magicPen: {
      value: mine === "ad" ? 0 : clamp((meanOfTop3(team.map((w) => w.line.magicResist)) - 55) / 70),
      why: resistant[0] ? `${resistant[0].line.name} has est. ${resistant[0].line.magicResist} MR` : "",
      seen: bought(resistant, ["mr"]),
    },
    antiTank: {
      value: clamp((meanOfTop3(team.map((w) => w.line.health)) - 2600) / 2200),
      why: healthy[0] ? `${healthy[0].line.name} has est. ${healthy[0].line.health.toLocaleString("en-US")} HP` : "",
      seen: bought(healthy, ["hp"]),
    },
    burstAd: burstNeed(team, AD_BURST, 0.9),
    burstAp: burstNeed(team, AP_BURST, 1.1),
    cc: { value: clamp((control - 8) / 6), why: naming("Removes CC from", lockers) },
    attackGuard: {
      value: autos.length ? clamp((autoFed + 0.4 * critting - 0.8) / 1.2) * clamp((1 - apShare - 0.3) / 0.4) : 0,
      why: autos.length ? naming("Softens hits from", topBy(autos, (w) => w.weight)) : "",
      seen: bought(topBy(autos, (w) => w.weight), ["crit", "as"]),
    },
  };

  if (!team.length) for (const need of Object.values(needs)) need.value = 0;

  const fed = topBy(team, (w) => (w.line.fedLevel === "fed" ? w.line.fed : 0))[0]?.line;
  const notes = [
    fed ? `${fed.name} is fed, ${kda(fed)}` : "",
    needs.wounds.value >= 0.4 ? `Heavy healing: ${names(wounding)}` : "",
    needs.armorPen.value >= 0.4 || needs.antiTank.value >= 0.4 ? `Tanky team: ${names(healthy)}` : "",
    needs.cc.value >= 0.5 ? `Lots of crowd control: ${names(lockers)}` : "",
    needs.shieldBreak.value >= 0.4 ? `Strong shields: ${names(shielders)}` : "",
  ].filter(Boolean);

  return {
    needs,
    team: { apShare, notes: notes.slice(0, 3), enemies: [...team].sort((a, b) => b.weight - a.weight).map((w) => w.line) },
  };
}
