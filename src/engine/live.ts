// Parses Riot's Live Client Data API (`/liveclientdata/allgamedata`) into a GameSnapshot.

import { asBuilt } from "./builtDamage";
import type { Fights, GameSnapshot, ObjectiveEvent, PlayerState, StaticData } from "./types";
import { findChampion } from "./staticData";

interface LiveSpellRaw {
  displayName?: string;
  rawDisplayName?: string;
}

interface LivePlayerRaw {
  championName: string;
  /** Locale-independent, e.g. "game_character_displayname_Ahri". */
  rawChampionName?: string;
  riotId?: string;
  riotIdGameName?: string;
  summonerName?: string;
  team: "ORDER" | "CHAOS";
  position?: string;
  summonerSpells?: { summonerSpellOne?: LiveSpellRaw; summonerSpellTwo?: LiveSpellRaw };
  level: number;
  items: Array<{ itemID: number; displayName: string }>;
  /** `wardScore`: vision score. Read for you only (see parseLiveGame). */
  scores: { kills: number; deaths: number; assists: number; creepScore?: number; wardScore?: number };
  isDead?: boolean;
  /** Seconds until respawn (Live Client API), while dead. */
  respawnTimer?: number;
}

export const APHELIOS_WEAPONS = ["Calibrum", "Severum", "Gravitum", "Infernum", "Crescendum"] as const;
export type ApheliosWeapon = (typeof APHELIOS_WEAPONS)[number];

/** Aphelios' Q changes with the main-hand weapon; the Live Client API reports that Q (id / name). */
export function apheliosMain(q: { id?: string; displayName?: string; rawDisplayName?: string } | undefined): ApheliosWeapon | undefined {
  if (!q) return undefined;
  const text = `${q.id ?? ""} ${q.rawDisplayName ?? ""} ${q.displayName ?? ""}`.toLowerCase();
  if (!text.includes("aphelios") && !APHELIOS_WEAPONS.some((w) => text.includes(w.toLowerCase()))) return undefined;
  return APHELIOS_WEAPONS.find((w) => text.includes(w.toLowerCase()));
}

export interface AllGameDataRaw {
  activePlayer?: {
    riotId?: string;
    riotIdGameName?: string;
    summonerName?: string;
    currentGold?: number;
    level?: number;
    championStats?: Record<string, unknown>;
    fullRunes?: { generalRunes?: Array<{ id?: number }> };
    /** Your ability ranks, e.g. { Q: { abilityLevel: 3 } } (Passive has none). */
    abilities?: Record<string, { abilityLevel?: number; id?: string; displayName?: string; rawDisplayName?: string } | undefined>;
  };
  allPlayers?: LivePlayerRaw[];
  gameData?: { gameMode?: string; gameTime?: number; mapNumber?: number };
  events?: { Events?: Array<{ EventName: string; Result?: string; EventTime?: number; KillerName?: string; VictimName?: string; Assisters?: string[]; DragonType?: string; InhibKilled?: string; TurretKilled?: string }> };
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

const OBJECTIVE_KIND: Record<string, ObjectiveEvent["kind"]> = { DragonKill: "dragon", BaronKill: "baron", HeraldKill: "herald", HordeKill: "grubs" };

const BUILDING = /^(Inhib|Turret)_T(Order|Chaos|100|200)_L([012])_P(\d)/;
const BUILDING_LANE = ["bot", "mid", "top"] as const;
const NEXUS_TOWERS_FROM = 4;

function buildingEvent(name: string, time: number): ObjectiveEvent[] {
  const [, type, side, lane, place] = BUILDING.exec(name) ?? [];
  if (!type) return [];
  const team = side === "Order" || side === "100" ? "ORDER" : "CHAOS";
  if (type === "Turret" && Number(place) >= NEXUS_TOWERS_FROM) return [{ kind: "nexusTower", time, team }];
  return [{ kind: type === "Inhib" ? "inhibitor" : "tower", time, team, lane: BUILDING_LANE[Number(lane)] }];
}

type RawEvents = NonNullable<NonNullable<AllGameDataRaw["events"]>["Events"]>;

function playersByName(raw: LivePlayerRaw[], players: PlayerState[]): Map<string, PlayerState> {
  const out = new Map<string, PlayerState>();
  players.forEach((p, i) => {
    const r = raw[i];
    for (const n of [r?.riotIdGameName, r?.riotId, r?.summonerName].map((x) => str(x).toLowerCase())) if (n) out.set(n, p).set(n.split("#")[0]!, p);
  });
  return out;
}

function fightsOf(events: RawEvents, byName: Map<string, PlayerState>, me: PlayerState): Fights {
  const who = (name: unknown) => byName.get(str(name).toLowerCase());
  const fights: Fights = { deaths: [], takedowns: [] };
  for (const e of events) {
    if (e?.EventName !== "ChampionKill" || typeof e.EventTime !== "number") continue;
    const t = Math.round(e.EventTime);
    const killer = who(e.KillerName);
    if (who(e.VictimName) === me) fights.deaths.push({ t, ...(killer?.champion ? { by: killer.champion.id } : {}) });
    else if (killer === me || (Array.isArray(e.Assisters) && e.Assisters.some((a) => who(a) === me))) fights.takedowns.push(t);
  }
  return fights;
}

function objectiveEvents(events: RawEvents, byName: Map<string, PlayerState>): ObjectiveEvent[] {
  return events.flatMap((e) => {
    if (typeof e?.EventTime !== "number") return [];
    if (e.EventName === "InhibKilled" || e.EventName === "TurretKilled") return buildingEvent(str(e[e.EventName]), e.EventTime);
    const kind = OBJECTIVE_KIND[str(e.EventName)];
    if (!kind) return [];
    const team = byName.get(str(e.KillerName).toLowerCase())?.team;
    return [{ kind, time: e.EventTime, ...(team ? { team } : {}), ...(e.DragonType === "Elder" ? { elder: true } : {}) }];
  });
}

function championFromRaw(data: StaticData, raw: string) {
  const id = raw.replace(/^game_character_displayname_/, "");
  return id && id !== raw ? data.championsById.get(id) ?? findChampion(data, id) : undefined;
}

function spellId(data: StaticData, raw?: LiveSpellRaw): number[] {
  const id = /Summoner(?!Spell)\w+?(?=_DisplayName|$)/.exec(str(raw?.rawDisplayName))?.[0];
  const spell = [...data.spells.values()].find((s) => (!!id && s.icon.endsWith(`/${id}.png`)) || s.name === raw?.displayName);
  return spell ? [spell.id] : [];
}

function idOf(p: { riotId?: string; riotIdGameName?: string; summonerName?: string }): string {
  return (str(p.riotId) || str(p.riotIdGameName) || str(p.summonerName)).toLowerCase();
}

function regularItemId(id: number, data: StaticData | null): number {
  const alias = data?.itemAliases?.get(id);
  if (alias) return alias;
  if (!data || id < 220000 || id >= 230000 || data.items.has(id)) return id;
  const regular = data.itemAliases?.get(id - 220000) ?? id - 220000;
  return data.items.has(regular) ? regular : id;
}

const MAGICAL_FOOTWEAR = 8304;

const bootsOf = (me: PlayerState, data: StaticData | null) => me.items.find((i) => data?.items.get(i.id)?.tags.includes("Boots"))?.id;

function waitsForFreeBoots(active: NonNullable<AllGameDataRaw["activePlayer"]>, me: PlayerState, data: StaticData | null): boolean {
  const runes = active.fullRunes?.generalRunes;
  return Array.isArray(runes) && runes.some((r) => r?.id === MAGICAL_FOOTWEAR) && !bootsOf(me, data);
}

type Purse = { gold: number; me: Pick<PlayerState, "items"> };

export const worthOf = ({ gold, me }: Purse, data: StaticData | null) => me.items.reduce((sum, i) => sum + (data?.items.get(i.id)?.cost ?? 0), gold);

export const questTook = (boots: number, lost: number, data: StaticData | null) => lost > (data?.items.get(boots)?.cost ?? 0) / 2;

export function withQuestBoots(previous: GameSnapshot | null, next: GameSnapshot, data: StaticData | null): GameSnapshot {
  if (!previous || next.me.position !== "BOTTOM" || bootsOf(next.me, data)) return next;
  const sameGame = previous.me.riotId === next.me.riotId && previous.me.championName === next.me.championName && previous.gameTime <= next.gameTime;
  const worn = bootsOf(previous.me, data);
  const questBoots = worn && questTook(worn, worthOf(previous, data) - worthOf(next, data), data) ? worn : previous.questBoots;
  return sameGame && questBoots ? { ...next, bootsFrom: "quest", questBoots } : next;
}

const ARENA_TEAM = 3;

export function withArenaTeam(snap: GameSnapshot, picks: string[]): GameSnapshot {
  if (snap.gameMode !== "CHERRY") return snap;
  const others = [...snap.allies, ...snap.enemies];
  const mine = !!snap.me.champion && picks.length <= ARENA_TEAM && picks.includes(snap.me.champion.id);
  const mates = mine ? picks.flatMap((id) => others.find((p) => p.champion?.id === id) ?? []) : [];
  const allies = mates.length ? mates : snap.allies.length < ARENA_TEAM ? snap.allies : [];
  return { ...snap, allies, enemies: others.filter((p) => !allies.includes(p)) };
}

/**
 * @param meHint champion you locked in and your saved Riot ID: they identify you during the loading
 *               screen, when the API may not have an active player yet.
 */
export function parseLiveGame(raw: AllGameDataRaw, data: StaticData | null, meHint: { champion?: string; riotId?: string } = {}): GameSnapshot | null {
  const players = (Array.isArray(raw?.allPlayers) ? raw.allPlayers : []).filter(
    (p) => !!p && (p.team === "ORDER" || p.team === "CHAOS") && !!(str(p.championName) || str(p.rawChampionName)),
  );
  if (!players.length) return null;
  const active = raw.activePlayer ?? {};
  const meId = idOf(active);
  const meName = str(active.riotIdGameName).toLowerCase();
  const exactMe = !!meId && players.some((p) => idOf(p) === meId);
  let myRespawn: number | undefined;
  const spellsOf = (p: LivePlayerRaw) => (data ? [p.summonerSpells?.summonerSpellOne, p.summonerSpells?.summonerSpellTwo].flatMap((s) => spellId(data, s)) : []);
  const mapped: PlayerState[] = players.map((p) => {
    const spells = spellsOf(p);
    const pid = idOf(p);
    const isMe = exactMe ? pid === meId : !!meName && str(p.riotIdGameName).toLowerCase() === meName;
    const name = str(p.championName);
    const champion = data ? (championFromRaw(data, str(p.rawChampionName)) ?? findChampion(data, name)) : undefined;
    const championName = name || champion?.name || "Unknown";
    if (isMe && p.isDead) myRespawn = num(p.respawnTimer);
    return {
      championName,
      champion,
      riotId: str(p.riotId) || str(p.summonerName) || championName,
      team: p.team,
      level: num(p.level, 1),
      items: (Array.isArray(p.items) ? p.items : [])
        .filter((i) => Number.isFinite(i?.itemID))
        .map((i) => {
          const id = regularItemId(i.itemID, data);
          return { id, name: data?.items.get(id)?.name ?? str(i.displayName) };
        }),
      kills: num(p.scores?.kills),
      deaths: num(p.scores?.deaths),
      assists: num(p.scores?.assists),
      isMe,
      position: str(p.position) || undefined,
      ...(spells.length ? { spells } : {}),
      ...(typeof p.scores?.creepScore === "number" ? { creepScore: p.scores.creepScore } : {}),
      ...(p.isDead ? { dead: true, respawnIn: Math.max(0, num(p.respawnTimer)) } : {}),
    };
  });
  const seen: Record<string, number> = {};
  for (const p of mapped) p.slot = (seen[p.team] = (seen[p.team] ?? -1) + 1);
  const picked = meHint.champion && data ? (findChampion(data, meHint.champion)?.name ?? meHint.champion) : meHint.champion;
  const savedId = meHint.riotId?.toLowerCase();
  const matched = mapped.find((p) => p.isMe);
  const byId = matched || !savedId ? undefined : mapped.filter((p) => p.riotId.toLowerCase() === savedId);
  const hinted = matched || byId?.length || !picked ? byId : mapped.filter((p) => p.championName.toLowerCase() === picked.toLowerCase());
  const me = matched ?? hinted?.[0] ?? mapped[0];
  mapped.forEach((p) => (p.isMe = p === me));
  // Everyone else counts as what their items say they're building (AD Katarina, AP Shaco…).
  for (const p of mapped) {
    if (p.isMe || !data) continue;
    const built = asBuilt(p.champion, p.items, data.items);
    if (built && built !== p.champion && built.damage !== "mixed") {
      p.champion = built;
      p.builtAs = built.damage;
    }
  }
  // Your level: the scoreboard list (allPlayers) can lag a level behind; activePlayer.level is
  // what the game shows on your portrait. Without this the HUD misses a freshly earned skill point.
  if (matched && typeof active.level === "number" && active.level > me.level && active.level <= 20) me.level = active.level;
  // Your own vision score only (the HUD's vision/min). Other players' vision isn't on the in-game
  // scoreboard, so it isn't kept.
  const myWards = players[mapped.indexOf(me)]?.scores?.wardScore;
  if (typeof myWards === "number" && Number.isFinite(myWards) && myWards >= 0) me.visionScore = myWards;
  const events = Array.isArray(raw.events?.Events) ? raw.events.Events : [];
  const end = events.find((e) => e?.EventName === "GameEnd");
  const tower = events.find((e) => e?.EventName === "TurretKilled" && typeof e.EventTime === "number");
  const byName = playersByName(players, mapped);
  const objectives = objectiveEvents(events, byName);
  const fights = fightsOf(events, byName, me);
  const gameTime = num(raw.gameData?.gameTime);
  const maxHealth = num(active.championStats?.maxHealth);
  const ab = active.abilities;
  const rank = (k: string) => {
    const v = ab?.[k]?.abilityLevel;
    return typeof v === "number" && v >= 0 ? v : undefined;
  };
  const ranks = { Q: rank("Q"), W: rank("W"), E: rank("E"), R: rank("R") };
  return {
    source: "live",
    gameMode: str(raw.gameData?.gameMode) || "UNKNOWN",
    ...(typeof raw.gameData?.mapNumber === "number" ? { mapNumber: raw.gameData.mapNumber } : {}),
    ...(matched || hinted?.length === 1 ? {} : { meUnknown: true }),
    gameTime,
    gold: num(active.currentGold),
    me,
    allies: mapped.filter((p) => p !== me && p.team === me.team),
    enemies: mapped.filter((p) => p.team !== me.team),
    ended: end?.Result === "Win" || end?.Result === "Lose" ? { result: end.Result } : undefined,
    loading: !active.championStats || gameTime <= 1,
    ...(tower ? { firstTowerAt: tower.EventTime } : {}),
    ...(objectives.length ? { events: objectives } : {}),
    ...(fights.deaths.length || fights.takedowns.length ? { fights } : {}),
    ...(me.dead && myRespawn !== undefined ? { respawnIn: Math.max(0, Math.ceil(myRespawn)) } : {}),
    ...(matched && waitsForFreeBoots(active, me, data) ? { bootsFrom: "rune" as const } : {}),
    ...(maxHealth > 0 ? { health: Math.min(1, Math.max(0, num(active.championStats?.currentHealth) / maxHealth)) } : {}),
    ...(Object.values(ranks).every((v) => v !== undefined) ? { skills: ranks as Record<"Q" | "W" | "E" | "R", number> } : {}),
    ...(apheliosMain(ab?.Q) ? { apheliosMain: apheliosMain(ab?.Q) } : {}),
  };
}
