// Sample data for the demo stages (and screenshots): champ select, the loading screen, the game,
// augment / Stat Anvil offers, dying, the post-game summary. Items and champions are resolved by
// name against the loaded Data Dragon data so ids / icons always match the patch.
// Nothing here is saved anywhere: the store shows it while a demo stage is picked (see DemoKit).

import { patchOf } from "../engine/profile";
import { findChampion, findItem } from "../engine/staticData";
import type { PlayerProfile, RecentGame } from "../engine/sources/opggProfile";
import type { StatCard } from "../engine/statPicks";
import type { GameTimeline, TimelineSample } from "../engine/timeline";
import type { GameSnapshot, MatchPlayer, MatchRecord, PlayerItem, PlayerState, StaticData } from "../engine/types";
import { demoMode, type ChampSelectRaw, type DemoKit, type DemoPick, type DemoStage } from "./store";

interface DemoPlayer {
  champ: string;
  name: string;
  position: string;
  level: number;
  items: string[];
  kda: [number, number, number];
  cs: number;
  vision: number;
  spells: [number, number];
}

const TAG = "DEMO";
const ME: DemoPlayer = { champ: "Vayne", name: "You", position: "BOTTOM", level: 12, items: ["Blade of The Ruined King", "Guinsoo's Rageblade", "Berserker's Greaves"], kda: [5, 2, 4], cs: 171, vision: 14, spells: [4, 7] };

const ALLIES: DemoPlayer[] = [
  { champ: "Ornn", name: "Forge Friend", position: "TOP", level: 13, items: ["Sunfire Aegis", "Plated Steelcaps"], kda: [1, 4, 8], cs: 142, vision: 12, spells: [4, 12] },
  { champ: "LeeSin", name: "Blind Ambition", position: "JUNGLE", level: 12, items: ["Black Cleaver", "Boots of Swiftness"], kda: [4, 3, 7], cs: 118, vision: 19, spells: [4, 11] },
  { champ: "Ahri", name: "Nine Tales", position: "MIDDLE", level: 13, items: ["Luden's Echo", "Sorcerer's Shoes"], kda: [4, 4, 5], cs: 158, vision: 13, spells: [4, 14] },
  { champ: "Lulu", name: "Pix Please", position: "UTILITY", level: 10, items: ["Moonstone Renewer", "Ionian Boots of Lucidity"], kda: [1, 3, 12], cs: 21, vision: 34, spells: [4, 3] },
];

const ENEMIES: DemoPlayer[] = [
  { champ: "Mordekaiser", name: "Death Metal", position: "TOP", level: 13, items: ["Rylai's Crystal Scepter", "Plated Steelcaps"], kda: [3, 3, 2], cs: 149, vision: 9, spells: [4, 12] },
  { champ: "Vi", name: "Piltover Punch", position: "JUNGLE", level: 12, items: ["Sundered Sky", "Mercury's Treads"], kda: [2, 3, 6], cs: 109, vision: 16, spells: [4, 11] },
  { champ: "Syndra", name: "Dark Sovereign", position: "MIDDLE", level: 14, items: ["Luden's Echo", "Shadowflame", "Sorcerer's Shoes"], kda: [7, 1, 3], cs: 176, vision: 15, spells: [4, 21] },
  { champ: "Jinx", name: "Powder", position: "BOTTOM", level: 11, items: ["Yun Tal Wildarrows", "Berserker's Greaves"], kda: [3, 4, 3], cs: 152, vision: 11, spells: [4, 7] },
  { champ: "Nautilus", name: "Deep Dive", position: "UTILITY", level: 10, items: ["Locket of the Iron Solari", "Plated Steelcaps"], kda: [0, 4, 9], cs: 24, vision: 29, spells: [4, 14] },
];

const DEMO_EVENTS: NonNullable<GameSnapshot["events"]> = [
  { kind: "dragon", time: 402, team: "ORDER" },
  { kind: "grubs", time: 541, team: "CHAOS" },
  { kind: "dragon", time: 744, team: "CHAOS" },
  { kind: "herald", time: 963, team: "ORDER" },
  { kind: "dragon", time: 1068, team: "ORDER" },
];

const riotId = (p: DemoPlayer) => `${p.name}#${TAG}`;

function items(data: StaticData, names: string[]): PlayerItem[] {
  return names.flatMap((n) => {
    const it = findItem(data, n);
    return it ? [{ id: it.id, name: it.name }] : [];
  });
}

function player(data: StaticData, p: DemoPlayer, team: "ORDER" | "CHAOS", isMe: boolean, loading: boolean): PlayerState {
  const champion = findChampion(data, p.champ);
  return {
    championName: champion?.name ?? p.champ,
    champion,
    riotId: riotId(p),
    team,
    position: p.position,
    level: loading ? 1 : p.level,
    items: loading ? [] : items(data, p.items),
    kills: loading ? 0 : p.kda[0],
    deaths: loading ? 0 : p.kda[1],
    assists: loading ? 0 : p.kda[2],
    creepScore: loading ? 0 : p.cs,
    visionScore: loading ? 0 : p.vision,
    spells: p.spells,
    isMe,
  };
}

export function demoGame(data: StaticData, stage: DemoStage = "game"): GameSnapshot {
  const loading = stage === "loading";
  const me = player(data, ME, "ORDER", true, loading);
  const dead = stage === "dead";
  return {
    source: "demo",
    ...(demoMode(stage) === "mayhem" ? { gameMode: "KIWI" } : { gameMode: "CLASSIC", mapNumber: 11 }),
    gameTime: loading ? 0 : DEMO_CLOCK,
    gold: loading ? 500 : dead ? 2350 : 1450,
    me: dead ? { ...me, dead: true, slot: 3 } : { ...me, slot: 3 },
    allies: ALLIES.map((p, i) => ({ ...player(data, p, "ORDER", false, loading), slot: i < 3 ? i : i + 1 })),
    enemies: ENEMIES.map((p, i) => ({ ...player(data, p, "CHAOS", false, loading), slot: i })),
    ...(loading ? { loading: true } : { events: DEMO_EVENTS }),
    ...(dead ? { respawnIn: 24 } : {}),
  };
}

// ------------------------------------------------------------------ champ select

/** Your slot in the sample champ select: a champion hovered (pick intent) or locked in (DDragon ids). */
/**
 * Champ select as the League client reports it, with your slot as the demo controls set it:
 * picking (nothing hovered), hovering a champion (championPickIntent) or locked in (championId).
 */
function demoChampSelect(data: StaticData, pick: DemoPick = {}): ChampSelectRaw {
  const key = (name: string) => findChampion(data, name)?.key ?? 0;
  const keyOf = (id?: string) => (id ? (data.championsById.get(id)?.key ?? 0) : 0);
  const mate = (p: DemoPlayer, cellId: number, locked: boolean) => ({
    cellId,
    championId: locked ? key(p.champ) : 0,
    ...(locked ? {} : { championPickIntent: key(p.champ) }),
    assignedPosition: p.position.toLowerCase(),
    gameName: p.name,
    tagLine: TAG,
    nameVisibilityType: "VISIBLE",
    spell1Id: p.spells[0],
    spell2Id: p.spells[1],
  });
  const locked = keyOf(pick.locked);
  const me = { ...mate(ME, 0, false), championId: locked, championPickIntent: locked ? 0 : keyOf(pick.hover) };
  return {
    localPlayerCellId: 0,
    // Teammates: two locked in, two still hovering.
    myTeam: [me, mate(ALLIES[0], 1, true), mate(ALLIES[1], 2, true), mate(ALLIES[2], 3, false), mate(ALLIES[3], 4, false)],
    benchEnabled: false,
    theirTeam: ENEMIES.map((p, i) => ({ cellId: 5 + i, championId: i === 0 ? 0 : key(p.champ), assignedPosition: "" })),
    bans: { myTeamBans: ["Draven", "Zed", "Yuumi", "Yone", "Shaco"].map(key), theirTeamBans: ["Kaisa", "Yasuo", "Blitzcrank", "Teemo", "Katarina"].map(key) },
  };
}

const DEMO_CLOCK = 1184;

function demoTimeline(stage: DemoStage): TimelineSample[] {
  if (stage === "loading") return [];
  return Array.from({ length: Math.floor(DEMO_CLOCK / 30) }, (_, i) => {
    const t = (i + 1) * 30;
    const team = 500 + t * 6.4;
    const lead = Math.sin(t / 170) * 220 + (t - 420) * 0.35;
    return { t, level: Math.min(12, 1 + Math.floor(t / 100)), cs: Math.round(t * 0.12), kills: Math.floor(t / 240), deaths: Math.floor(t / 600), assists: Math.floor(t / 300), itemGold: team, teamItemGold: team + lead / 2, enemyItemGold: team - lead / 2 };
  });
}

// ------------------------------------------------------------------ OP.GG-like profiles

interface SampleProfile {
  p: DemoPlayer;
  duo?: number;
  icon: number;
  mastery: [level: number, points: number];
  level: number;
  rank: [tier: string, division: number, lp: number, wins: number, losses: number];
  /** Newest first: W / L per recent game. */
  form: string;
  /** Champions of the recent games (cycled). */
  champs: string[];
  kda: [number, number, number];
  op: number;
}

const PROFILES: SampleProfile[] = [
  { p: ME, level: 212, icon: 588, rank: ["Gold", 2, 44, 61, 55], form: "WLWWLWLWWL", champs: ["Vayne", "MissFortune", "Vayne", "Ezreal"], kda: [8, 5, 7], op: 6.4, mastery: [9, 214_300] },
  { p: ALLIES[0], level: 156, icon: 3587, rank: ["Silver", 1, 78, 40, 44], form: "LLLLWLWLLW", champs: ["Ornn", "Malphite", "Sion"], kda: [2, 9, 10], op: 4.2, mastery: [5, 38_200] },
  { p: ALLIES[1], level: 89, icon: 1386, rank: ["Gold", 4, 5, 22, 9], form: "WWLWWWLWWW", champs: ["Viego", "XinZhao", "JarvanIV"], kda: [9, 6, 8], op: 6.8, mastery: [4, 21_900] },
  { p: ALLIES[2], duo: 2, level: 420, icon: 4022, rank: ["Gold", 3, 60, 70, 69], form: "WWLWLWLWLL", champs: ["Ahri", "Lux", "Ahri", "Orianna"], kda: [6, 5, 8], op: 5.9, mastery: [34, 701_500] },
  { p: ALLIES[3], level: 341, icon: 3150, rank: ["Platinum", 4, 12, 88, 70], form: "WWWWLWWLWW", champs: ["Lulu"], kda: [1, 5, 16], op: 7.6, mastery: [41, 866_400] },
  { p: ENEMIES[0], level: 198, icon: 685, rank: ["Silver", 2, 20, 50, 66], form: "LLLWLLWLLL", champs: ["Garen", "Mordekaiser", "Garen"], kda: [5, 10, 4], op: 4.0, mastery: [7, 88_100] },
  { p: ENEMIES[1], level: 305, icon: 1449, rank: ["Emerald", 4, 51, 120, 104], form: "LWWLWWLWLW", champs: ["Vi", "LeeSin", "Viego"], kda: [7, 6, 9], op: 6.1, mastery: [22, 455_800] },
  { p: ENEMIES[2], level: 64, icon: 3455, rank: ["Gold", 1, 90, 30, 12], form: "WWWWWLWWLW", champs: ["Syndra", "Orianna", "Syndra"], kda: [10, 4, 7], op: 7.4, mastery: [11, 162_700] },
  { p: ENEMIES[3], level: 277, icon: 907, rank: ["Platinum", 2, 33, 95, 80], form: "WWWLWWLWLW", champs: ["Jinx"], kda: [9, 5, 8], op: 6.6, mastery: [28, 590_200] },
  { p: ENEMIES[4], duo: 8, level: 131, icon: 4561, rank: ["Gold", 3, 27, 48, 47], form: "WWWLWLWLLL", champs: ["Nautilus", "Leona", "Thresh"], kda: [2, 6, 15], op: 5.5, mastery: [6, 61_400] },
];

const HOUR = 3_600_000;

const MINUTE = 60_000;
const DUO_GAMES = 4;
const PROFILE_ROLE: Record<string, string> = { MIDDLE: "MID", BOTTOM: "ADC", UTILITY: "SUPPORT" };

function profile(data: StaticData, s: SampleProfile, index: number, now: number): PlayerProfile {
  const [tier, division, lp, wins, losses] = s.rank;
  const rank = { queue: "SOLORANKED", tier, division, lp, wins, losses, winRate: Math.round((wins / (wins + losses)) * 100) };
  const recent: RecentGame[] = [...s.form].map((r, i) => {
    const c = findChampion(data, s.champs[i % s.champs.length]);
    return {
      result: r === "W" ? "WIN" : "LOSE",
      champion: c?.name ?? s.champs[0],
      championKey: c?.id ?? s.champs[0],
      kills: s.kda[0] + ((i * 3) % 4) - 1,
      deaths: s.kda[1] + ((i * 5) % 3) - 1,
      assists: s.kda[2] + ((i * 7) % 5) - 2,
      queue: "SOLORANKED",
      queueName: "Ranked Solo/Duo",
      position: PROFILE_ROLE[s.p.position] ?? s.p.position,
      opScore: s.op,
      cs: Math.round(s.p.cs * 1.45) + ((i * 11) % 30),
      vision: Math.round(s.p.vision * 1.5) + ((i * 3) % 6),
      durationSec: 1620 + ((i * 137) % 480),
      playedAt: new Date(now - (i + 1) * 2 * HOUR - (i < DUO_GAMES ? (s.duo ?? index) : index) * MINUTE).toISOString(),
    };
  });
  const counts = new Map<string, { w: number; l: number }>();
  recent.forEach((g) => {
    const c = counts.get(g.champion) ?? { w: 0, l: 0 };
    if (g.result === "WIN") c.w += 3;
    else c.l += 3;
    counts.set(g.champion, c);
  });
  return {
    riotId: riotId(s.p),
    level: s.level,
    iconId: s.icon,
    region: "na",
    rank,
    ranks: [rank],
    recent,
    topChampionsSource: "most-champion-stats",
    topChampions: [...counts].map(([name, c]) => ({
      name,
      key: findChampion(data, name)?.id ?? name,
      wins: c.w,
      losses: c.l,
      winRate: Math.round((c.w / (c.w + c.l)) * 100),
    })),
    mastery: [{ key: s.p.champ, level: s.mastery[0], points: s.mastery[1] }],
    latestGameAt: recent[0]?.playedAt,
    source: "json",
  };
}

/** Sample OP.GG profiles of the ten players, keyed by Riot ID (never fetched). */
function demoProfiles(data: StaticData): Record<string, PlayerProfile> {
  const now = Date.now();
  return Object.fromEntries(PROFILES.map((s, i) => [riotId(s.p), profile(data, s, i, now)]));
}

// ------------------------------------------------------------------ offers

const OFFERED = ["Jeweled Gauntlet", "Infinite Recursion", "Draw Your Sword"];
const OWNED = ["Eureka"];

/** A Stat Anvil offer as the screen reader reports it (three shards across the screen). */
const STAT_CARDS: StatCard[] = [
  { name: "Attack Damage Shard", stats: ["ad"], values: { ad: 35 }, x: 0.18, y: 0.46, confidence: 1 },
  { name: "Ability Power Shard", stats: ["ap"], values: { ap: 50 }, x: 0.49, y: 0.46, confidence: 1 },
  { name: "Unbreakable Shard", stats: ["armor", "mr"], values: { armor: 30, mr: 30 }, x: 0.81, y: 0.46, confidence: 1 },
];

// ------------------------------------------------------------------ post-game

export const DEMO_RECORD_ID = "demo-postgame";

/**
 * Everyone's end-of-game stats for the sample game (as the League client's stats block gives them):
 * the final scores, with damage, gold… made up per role.
 */
const DEMO_STATS: Array<Omit<MatchPlayer, "ch" | "n" | "t" | "me">> = [
  { k: 11, d: 3, a: 7, dmg: 31_420, taken: 17_310, heal: 4_120, gold: 15_350, cs: 218, vision: 21, cc: 11, multi: 3, level: 17 },
  { k: 2, d: 6, a: 14, dmg: 15_380, taken: 44_910, heal: 2_210, gold: 11_980, cs: 171, vision: 18, cc: 64, multi: 1, level: 17 },
  { k: 7, d: 5, a: 11, dmg: 18_110, taken: 33_380, heal: 9_570, gold: 13_120, cs: 152, vision: 29, cc: 28, multi: 2, level: 16 },
  { k: 8, d: 5, a: 9, dmg: 26_740, taken: 18_060, heal: 1_380, gold: 13_640, cs: 189, vision: 19, cc: 37, multi: 2, level: 17 },
  { k: 2, d: 4, a: 21, dmg: 7_950, taken: 13_720, heal: 6_840, shield: 9_640, gold: 9_120, cs: 24, vision: 58, cc: 31, multi: 1, level: 14 },
  { k: 5, d: 7, a: 4, dmg: 21_870, taken: 38_440, heal: 8_310, gold: 12_420, cs: 176, vision: 14, cc: 22, multi: 1, level: 16 },
  { k: 3, d: 7, a: 9, dmg: 13_260, taken: 35_830, heal: 3_920, gold: 10_870, cs: 138, vision: 24, cc: 41, multi: 1, level: 15 },
  { k: 10, d: 5, a: 5, dmg: 29_410, taken: 16_640, heal: 770, gold: 14_190, cs: 197, vision: 20, cc: 26, multi: 2, level: 17 },
  { k: 4, d: 6, a: 6, dmg: 19_880, taken: 17_150, heal: 1_640, gold: 12_060, cs: 201, vision: 13, cc: 8, multi: 1, level: 15 },
  { k: 1, d: 5, a: 14, dmg: 6_330, taken: 29_270, heal: 480, shield: 4_100, gold: 8_010, cs: 31, vision: 49, cc: 52, multi: 1, level: 13 },
];

function demoPlayers(data: StaticData): MatchPlayer[] {
  const ch = (p: DemoPlayer) => findChampion(data, p.champ)?.id ?? p.champ;
  const all = [ME, ...ALLIES, ...ENEMIES];
  return all.map((p, i) => ({ ch: ch(p), n: p.name, t: i <= ALLIES.length ? 100 : 200, ...(i === 0 ? { me: 1 as const } : {}), ...DEMO_STATS[i] }));
}

/** A finished game for the post-game summary (shown only, never added to History). */
function demoPostGame(data: StaticData): MatchRecord {
  const final = ["Blade of The Ruined King", "Berserker's Greaves", "Guinsoo's Rageblade", "Terminus", "Wit's End"];
  const ids = items(data, final).map((i) => i.id);
  const duration = 1712;
  const timeline: GameTimeline = { samples: [], items: [], levels: [] };
  for (let t = 30; t <= duration; t += 30) {
    const f = t / duration;
    timeline.samples.push({
      t,
      level: Math.min(17, 1 + Math.floor(f * 17)),
      cs: Math.round(f * 218),
      kills: Math.round(f * 11),
      deaths: Math.round(f * 3),
      assists: Math.round(f * 7),
      itemGold: Math.round(500 + f * 13400),
      teamItemGold: Math.round(500 + f * 11600),
      enemyItemGold: Math.round(500 + f * 10700),
    });
  }
  ids.forEach((itemId, i) => timeline.items.push({ t: 540 + i * 270, itemId }));
  const wits = ids[ids.length - 1];
  timeline.advice = ids.map((id, i) => ({ t: 500 + i * 270, top: i === 2 ? [wits, id] : i === 3 ? [wits] : [id] }));
  timeline.levels.push({ t: 470, level: 6 }, { t: 980, level: 11 }, { t: 1520, level: 16 });
  return {
    id: DEMO_RECORD_ID,
    date: new Date().toISOString(),
    champion: findChampion(data, ME.champ)?.id ?? ME.champ,
    result: "Win",
    kills: 11,
    deaths: 3,
    assists: 7,
    durationSec: duration,
    items: ids,
    augments: [],
    enemies: ENEMIES.map((p) => findChampion(data, p.champ)?.id ?? p.champ),
    gameMode: "CLASSIC",
    teamKills: 30,
    role: "bot",
    foe: "Jinx",
    peers: { farm: { n: 60, mean: 6.8, sq: 47.7 }, survival: { n: 60, mean: 2.1, sq: 5.2 }, vision: { n: 60, mean: 0.6, sq: 0.4 } },
    players: demoPlayers(data),
    ...(patchOf(data.version) ? { patch: patchOf(data.version) } : {}),
    timeline,
  };
}

/** Everything the demo stages show (registered with the store from main.tsx). */
export const demoKit: DemoKit = {
  game: demoGame,
  champSelect: demoChampSelect,
  profiles: demoProfiles,
  offered: OFFERED,
  owned: OWNED,
  statCards: STAT_CARDS,
  postGame: demoPostGame,
  timeline: demoTimeline,
  recordId: DEMO_RECORD_ID,
};
