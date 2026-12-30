// OP.GG — public per-summoner profile data, used to scout the 10 players on the loading screen.
//
// Primary source: `https://op.gg/lol/summoners/<region>/<Name-TAG>/ai.json`, a compact,
// machine-readable snapshot (rank entries, most-played champions, last ~10 games).
// Fallback: the HTML profile page, which carries the same snapshot as schema.org JSON-LD
// (recent games) plus a `<meta name="description">` line (main rank + top 5 champions).
//
// Everything here is pure (no I/O) except `loadProfile`, which takes the fetcher as an argument
// so the desktop app can route it through its native HTTP + cache layer.

import { notFound } from "./pages";

export const OPGG = "https://op.gg";

// ---------------------------------------------------------------- regions

const PLATFORM_TO_REGION: Record<string, string> = {
  NA1: "na",
  NA: "na",
  EUW1: "euw",
  EUW: "euw",
  EUN1: "eune",
  EUNE: "eune",
  OC1: "oce",
  OCE: "oce",
  KR: "kr",
  KR1: "kr",
  JP1: "jp",
  JP: "jp",
  BR1: "br",
  BR: "br",
  LA1: "lan",
  LAN: "lan",
  LA2: "las",
  LAS: "las",
  RU: "ru",
  RU1: "ru",
  TR1: "tr",
  TR: "tr",
  ME1: "me",
  ME: "me",
  SG2: "sea",
  PH2: "sea",
  TH2: "sea",
  SEA: "sea",
  SG: "sea",
  PH: "sea",
  TH: "sea",
  TW2: "tw",
  TW: "tw",
  VN2: "vn",
  VN: "vn",
};

/** OP.GG region slug ("na", "euw", …) for a Riot platform id ("NA1", "EUW1", "LA2", …) or region name ("EUW"). */
export function opggRegionFromPlatform(id: string): string | undefined {
  const k = (id ?? "").trim().toUpperCase().replace(/[\s_-]/g, "");
  return k ? PLATFORM_TO_REGION[k] : undefined;
}

// ---------------------------------------------------------------- URLs

/** Split "Name#TAG" (also accepts "Name-TAG" when there is no '#'). */
export function splitRiotId(riotId: string): { name: string; tag: string } | undefined {
  const s = (riotId ?? "").trim();
  let i = s.lastIndexOf("#");
  if (i < 0) i = s.lastIndexOf("-");
  if (i <= 0 || i === s.length - 1) return undefined;
  return { name: s.slice(0, i).trim(), tag: s.slice(i + 1).trim() };
}

/** The path segment OP.GG uses for a Riot ID: URL-encoded "GameName-TAG" (spaces → %20). */
export function profileSlug(riotId: string): string {
  const id = splitRiotId(riotId);
  if (!id) return encodeURIComponent(riotId.trim());
  return `${encodeURIComponent(id.name)}-${encodeURIComponent(id.tag)}`;
}

export function profileUrl(riotId: string, region: string): string {
  const r = opggRegionFromPlatform(region) ?? region.toLowerCase();
  return `${OPGG}/lol/summoners/${r}/${profileSlug(riotId)}`;
}

export function profileJsonUrl(riotId: string, region: string): string {
  return `${profileUrl(riotId, region)}/ai.json`;
}

// ---------------------------------------------------------------- model

export interface RankEntry {
  /** OP.GG queue type: SOLORANKED, FLEXRANKED, RANKED5S, … */
  queue: string;
  /** Title-cased tier: "Iron" … "Challenger". */
  tier: string;
  /** 1–4 (omitted for apex tiers). */
  division?: number;
  lp?: number;
  wins: number;
  losses: number;
  /** 0–100. */
  winRate: number;
}

export type GameResult = "WIN" | "LOSE" | "REMAKE";

export interface RecentGame {
  result: GameResult;
  champion: string;
  championKey: string;
  kills: number;
  deaths: number;
  assists: number;
  /** OP.GG queue type (SOLORANKED, ARAM, ARAM_MAYHEM, NORMAL, …). */
  queue: string;
  queueName?: string;
  /** TOP / JUNGLE / MID / ADC / SUPPORT (Summoner's Rift only). */
  position?: string;
  cs?: number;
  opScore?: number;
  opScoreRank?: number;
  /** ISO timestamp. */
  playedAt?: string;
  /** Took first blood (League client history only; OP.GG has no first-blood data). */
  firstBlood?: boolean;
  /** Assisted on first blood (League client history only). */
  firstBloodAssist?: boolean;
  /** Game length in seconds (League client history only). */
  durationSec?: number;
  /** Vision score (League client history only). */
  vision?: number;
  roughRole?: boolean;
}

export interface ChampionRecord {
  name: string;
  key: string;
  wins: number;
  losses: number;
  winRate: number;
}

export interface Mastery {
  key: string;
  level: number;
  points: number;
}

export interface PlayerProfile {
  riotId: string;
  level?: number;
  region?: string;
  /** Main entry (Solo/Duo, else Flex, else the first ranked queue). */
  rank?: RankEntry;
  ranks: RankEntry[];
  ladderRank?: number;
  /** Newest first. */
  recent: RecentGame[];
  /** Most-played champions (OP.GG: season totals when `topChampionsSource` is "most-champion-stats"). */
  topChampions: ChampionRecord[];
  topChampionsSource?: string;
  profileIcon?: string;
  iconId?: number;
  /** When OP.GG last refreshed the summoner (ISO). */
  updatedAt?: string;
  /** Latest match OP.GG knows about (ISO). */
  latestGameAt?: string;
  /** Highest points first (League client). Undefined: not known. */
  mastery?: Mastery[];
  /** "client": rank and level from the League client; "lcu": its match history alone (OP.GG had nothing). */
  source: "json" | "html" | "client" | "lcu";
  /** Where `recent` came from: OP.GG (default) or the League client's match history. */
  recentSource?: "opgg" | "lcu";
}

// ---------------------------------------------------------------- parsing helpers

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v.replace(/,/g, "")))) return Number(v.replace(/,/g, ""));
  return undefined;
}
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const TIERS = ["iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond", "master", "grandmaster", "challenger"];
const APEX = new Set(["master", "grandmaster", "challenger"]);

export function isApexTier(tier: string): boolean {
  return APEX.has(tier.toLowerCase());
}

/** "diamond 2" / "DIAMOND" / "Diamond" → "Diamond" (+ division parsed from the tier string if present). */
function normTier(raw: string): { tier: string; division?: number } | undefined {
  const m = /^([a-z]+)\s*([1-4]|i{1,3}|iv)?$/i.exec(raw.trim());
  if (!m) return undefined;
  const t = m[1].toLowerCase();
  if (!TIERS.includes(t)) return undefined;
  const romans: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4 };
  const d = m[2] ? (num(m[2]) ?? romans[m[2].toLowerCase()]) : undefined;
  return { tier: t[0].toUpperCase() + t.slice(1), division: d };
}

function champKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseRankEntry(v: unknown): RankEntry | undefined {
  if (!isObj(v)) return undefined;
  const t = str(v.tier) && normTier(str(v.tier)!);
  if (!t) return undefined;
  const wins = num(v.wins) ?? 0;
  const losses = num(v.losses) ?? 0;
  const division = isApexTier(t.tier) ? undefined : (num(v.division) ?? t.division);
  return {
    queue: str(v.queueType)?.toUpperCase() ?? "SOLORANKED",
    tier: t.tier,
    division,
    lp: num(v.lp),
    wins,
    losses,
    winRate: num(v.winRate) ?? (wins + losses ? Math.round((wins / (wins + losses)) * 100) : 0),
  };
}

function parseResult(v: unknown): GameResult | undefined {
  const s = str(v)?.toUpperCase();
  if (s === "WIN" || s === "VICTORY") return "WIN";
  if (s === "LOSE" || s === "LOSS" || s === "DEFEAT") return "LOSE";
  if (s && /REMAKE|EARLY|DRAW/.test(s)) return "REMAKE";
  return undefined;
}

function parseGame(v: unknown): RecentGame | undefined {
  if (!isObj(v)) return undefined;
  const champion = str(v.champion);
  const result = parseResult(v.result);
  if (!champion || !result) return undefined;
  return {
    result,
    champion,
    championKey: str(v.championKey) ?? champKey(champion),
    kills: num(v.kills) ?? 0,
    deaths: num(v.deaths) ?? 0,
    assists: num(v.assists) ?? 0,
    queue: str(v.queueType)?.toUpperCase() ?? "UNKNOWN",
    queueName: str(v.queueName),
    position: str(v.position)?.toUpperCase(),
    cs: num(v.cs),
    opScore: num(v.opScore),
    opScoreRank: num(v.opScoreRank),
    playedAt: str(v.playedAt),
  };
}

function parseChamp(v: unknown): ChampionRecord | undefined {
  if (!isObj(v)) return undefined;
  const name = str(v.name);
  if (!name) return undefined;
  const wins = num(v.wins) ?? 0;
  const losses = num(v.losses) ?? 0;
  return {
    name,
    key: str(v.key) ?? champKey(name),
    wins,
    losses,
    winRate: num(v.winRate) ?? (wins + losses ? Math.round((wins / (wins + losses)) * 100) : 0),
  };
}

const QUEUE_PRIORITY = ["SOLORANKED", "FLEXRANKED"];
function mainRank(ranks: RankEntry[]): RankEntry | undefined {
  for (const q of QUEUE_PRIORITY) {
    const r = ranks.find((x) => x.queue === q);
    if (r) return r;
  }
  return ranks[0];
}

const time = (iso?: string) => (iso ? Date.parse(iso) : NaN);
function newestFirst(games: RecentGame[]): RecentGame[] {
  return games
    .map((g, i) => ({ g, i, t: time(g.playedAt) }))
    .sort((a, b) => (Number.isNaN(a.t) || Number.isNaN(b.t) ? a.i - b.i : b.t - a.t))
    .map((x) => x.g);
}

// ---------------------------------------------------------------- ai.json

/** Parse an OP.GG `ai.json` response. Returns undefined for errors / unknown shapes. */
export function parseProfileJson(json: unknown): PlayerProfile | undefined {
  let j = json;
  if (typeof j === "string") {
    try {
      j = JSON.parse(j);
    } catch {
      return undefined;
    }
  }
  if (!isObj(j) || "error" in j) return undefined;
  const identity = isObj(j.identity) ? j.identity : {};
  const riotId =
    str(identity.riotId) ??
    (str(identity.gameName) && str(identity.tagline) ? `${str(identity.gameName)}#${str(identity.tagline)}` : undefined);
  if (!riotId) return undefined;
  const rankObj = isObj(j.rank) ? j.rank : {};
  const ranks = arr(rankObj.entries).map(parseRankEntry).filter((x): x is RankEntry => !!x);
  const fresh = isObj(j.freshness) ? j.freshness : {};
  const ctx = isObj(j.context) ? j.context : {};
  return {
    riotId,
    level: num(identity.level),
    region: str(ctx.region),
    rank: mainRank(ranks),
    ranks,
    ladderRank: num(rankObj.ladderRank),
    recent: newestFirst(arr(j.recentGames).map(parseGame).filter((x): x is RecentGame => !!x)),
    topChampions: arr(j.recentChampions).map(parseChamp).filter((x): x is ChampionRecord => !!x),
    topChampionsSource: str(j.recentChampionsSource),
    profileIcon: str(identity.profileImageUrl),
    updatedAt: str(fresh.summonerUpdatedAt),
    latestGameAt: str(fresh.latestGameAt) ?? str(fresh.latestGamePlayedAt),
    source: "json",
  };
}

// ---------------------------------------------------------------- HTML fallback

function unescapeHtml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Parse the profile page's meta description, e.g.
 *   "Name#TAG / Master 1,525 LP / 906Win 869Lose Win rate 51% / Sion - 210Win 160Lose Win rate 57%, …"
 *   "Name#TAG / Diamond 2 75 LP / …"   ·   "Name#TAG / Lv. 521" (unranked)
 */
export function parseProfileDescription(desc: string): Pick<PlayerProfile, "riotId" | "level" | "rank" | "topChampions"> | undefined {
  const parts = desc.split(" / ").map((p) => p.trim());
  const riotId = parts[0];
  if (!riotId || !riotId.includes("#")) return undefined;
  let level: number | undefined;
  let rank: RankEntry | undefined;
  let topChampions: ChampionRecord[] = [];
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i];
    const lv = /^Lv\.\s*(\d+)$/i.exec(p);
    if (lv) {
      level = Number(lv[1]);
      continue;
    }
    const rk = /^([A-Za-z]+)(?:\s+([1-4]))?\s+([\d,]+)\s*LP$/i.exec(p);
    if (rk) {
      const t = normTier(rk[1]);
      if (t) rank = { queue: "SOLORANKED", tier: t.tier, division: isApexTier(t.tier) ? undefined : num(rk[2]), lp: num(rk[3]), wins: 0, losses: 0, winRate: 0 };
      continue;
    }
    const wl = /^(\d[\d,]*)\s*Win\s+(\d[\d,]*)\s*Lose\s+Win rate\s+(\d+)%$/i.exec(p);
    if (wl && rank) {
      rank.wins = num(wl[1]) ?? 0;
      rank.losses = num(wl[2]) ?? 0;
      rank.winRate = num(wl[3]) ?? 0;
      continue;
    }
    const champs = [...p.matchAll(/(?:^|,\s*)(.+?)\s+-\s+(\d[\d,]*)Win\s+(\d[\d,]*)Lose\s+Win rate\s+(\d+)%/g)];
    if (champs.length) {
      topChampions = champs.map((m) => ({ name: m[1], key: champKey(m[1]), wins: num(m[2]) ?? 0, losses: num(m[3]) ?? 0, winRate: num(m[4]) ?? 0 }));
    }
  }
  return { riotId, level, rank, topChampions };
}

function ldGames(ld: unknown): RecentGame[] {
  const graph = isObj(ld) ? arr(ld["@graph"]) : arr(ld);
  const list = graph.find((n) => isObj(n) && n["@type"] === "ItemList" && /recent-games/.test(String(n["@id"] ?? "")));
  if (!isObj(list)) return [];
  const out: RecentGame[] = [];
  for (const el of arr(list.itemListElement)) {
    const item = isObj(el) && isObj(el.item) ? el.item : undefined;
    if (!item) continue;
    const qn = /\s-\s(.+)$/.exec(String(item.name ?? ""));
    const props: Obj = { playedAt: item.startTime, queueName: qn?.[1] };
    for (const p of arr(item.additionalProperty)) if (isObj(p) && typeof p.name === "string") props[p.name] = p.value;
    const g = parseGame(props);
    if (g) out.push(g);
  }
  return out;
}

/** Fallback: read what we can from the HTML profile page (JSON-LD recent games + meta description). */
export function parseProfileHtml(html: string): PlayerProfile | undefined {
  const meta = /<meta\s+name="description"\s+content="([^"]*)"/i.exec(html);
  const head = meta ? parseProfileDescription(unescapeHtml(meta[1])) : undefined;
  let recent: RecentGame[] = [];
  let updatedAt: string | undefined;
  let profileIcon: string | undefined;
  let riotId = head?.riotId;
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let ld: unknown;
    try {
      ld = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const games = ldGames(ld);
    if (games.length) recent = games;
    for (const n of isObj(ld) ? arr(ld["@graph"]) : []) {
      if (!isObj(n)) continue;
      if (n["@type"] === "ProfilePage") updatedAt ??= str(n.dateModified);
      if (n["@type"] === "Person") {
        riotId ??= str(n.name);
        profileIcon ??= str(n.image);
      }
    }
  }
  if (!riotId || (!head && !recent.length)) return undefined;
  const ranks = head?.rank ? [head.rank] : [];
  const sorted = newestFirst(recent);
  return {
    riotId,
    level: head?.level,
    rank: ranks[0],
    ranks,
    recent: sorted,
    topChampions: head?.topChampions ?? [],
    topChampionsSource: head?.topChampions.length ? SEASON : undefined,
    profileIcon,
    updatedAt,
    latestGameAt: sorted[0]?.playedAt,
    source: "html",
  };
}

/**
 * Fetch + parse one profile: ai.json first, the HTML page as fallback.
 * `get` should throw on HTTP errors (404 = unknown summoner / no snapshot). Returns undefined
 * when the player isn't there, throws when the site couldn't be read.
 */
export async function loadProfile(riotId: string, region: string, get: (url: string) => Promise<string>): Promise<PlayerProfile | undefined> {
  try {
    const p = parseProfileJson(await get(profileJsonUrl(riotId, region)));
    if (p) return p;
  } catch {
    /* fall through to the HTML page */
  }
  try {
    return parseProfileHtml(await get(profileUrl(riotId, region)));
  } catch (e) {
    if (notFound(e)) return undefined;
    throw e;
  }
}

// ---------------------------------------------------------------- summary

const ROMAN = ["", "I", "II", "III", "IV"];
const POSITION_LABEL: Record<string, string> = { TOP: "Top", JUNGLE: "Jungle", MID: "Mid", ADC: "Bot", BOTTOM: "Bot", SUPPORT: "Support", UTILITY: "Support" };

export function positionLabel(p?: string): string | undefined {
  return p ? (POSITION_LABEL[p.toUpperCase()] ?? p[0].toUpperCase() + p.slice(1).toLowerCase()) : undefined;
}

/** "Master · 831 LP", "Diamond II · 75 LP", "Gold IV". */
export function rankLabel(r?: RankEntry): string {
  if (!r) return "Unranked";
  const div = r.division && !isApexTier(r.tier) ? ` ${ROMAN[r.division] ?? r.division}` : "";
  return `${r.tier}${div}${r.lp !== undefined ? ` · ${r.lp.toLocaleString("en-US")} LP` : ""}`;
}

/** Games on one champion, from the most-played list (season) or else the recent games. */
export interface ChampionExperience {
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  /** "season" = OP.GG most-played list, "recent" = last N games only. */
  source: "season" | "recent";
  /** Games on it within the recent sample. */
  recentGames: number;
  /** Position in the most-played list (0-based), if listed. */
  topIndex?: number;
}

export function sameChamp(a: { key?: string; name?: string }, b: { id: string; name: string }): boolean {
  const k = champKey(a.key ?? a.name ?? "");
  return k === champKey(b.id) || k === champKey(b.name);
}

const SEASON = "most-champion-stats";

export function championExperience(profile: PlayerProfile, champ: { id: string; name: string }): ChampionExperience {
  const rec = profile.recent.filter((g) => g.result !== "REMAKE" && sameChamp({ key: g.championKey, name: g.champion }, champ));
  const rw = rec.filter((g) => g.result === "WIN").length;
  const idx = profile.topChampions.findIndex((c) => sameChamp(c, champ));
  const top = idx >= 0 ? profile.topChampions[idx] : undefined;
  if (top && profile.topChampionsSource === SEASON && top.wins + top.losses >= rec.length) {
    return { games: top.wins + top.losses, wins: top.wins, losses: top.losses, winRate: top.winRate, source: "season", recentGames: rec.length, topIndex: idx };
  }
  return {
    games: rec.length,
    wins: rw,
    losses: rec.length - rw,
    winRate: rec.length ? Math.round((rw / rec.length) * 100) : 0,
    source: "recent",
    recentGames: rec.length,
    topIndex: idx >= 0 ? idx : undefined,
  };
}

export interface ProfileSummary {
  /** "Master · 831 LP" / "Unranked". */
  rank: string;
  /** Lower-case tier for styling ("master"), undefined when unranked. */
  tier?: string;
  /** Ranked season record for the main queue. */
  seasonWinRate?: number;
  seasonGames: number;
  seasonRecord?: string;
  /** Recent games (remakes excluded), newest first. */
  form: GameResult[];
  recentWins: number;
  recentLosses: number;
  /** "7W 3L". */
  recentRecord: string;
  recentWinRate?: number;
  /** Average K / D / A over recent games. */
  avg?: { kills: number; deaths: number; assists: number; kda: number };
  avgOpScore?: number;
  /** Most common position in recent games (≥ 50% of games with a position). */
  mainRole?: string;
  champion?: ChampionExperience;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export function summarizeProfile(profile: PlayerProfile, playingChampion?: { id: string; name: string }): ProfileSummary {
  const r = profile.rank;
  const games = profile.recent.filter((g) => g.result !== "REMAKE");
  const wins = games.filter((g) => g.result === "WIN").length;
  const losses = games.length - wins;
  let avg: ProfileSummary["avg"];
  if (games.length) {
    const k = games.reduce((s, g) => s + g.kills, 0);
    const d = games.reduce((s, g) => s + g.deaths, 0);
    const a = games.reduce((s, g) => s + g.assists, 0);
    avg = { kills: round1(k / games.length), deaths: round1(d / games.length), assists: round1(a / games.length), kda: round1((k + a) / Math.max(1, d)) };
  }
  const ops = games.map((g) => g.opScore).filter((x): x is number => typeof x === "number" && x > 0);
  const posCount = new Map<string, number>();
  for (const g of games) if (g.position) posCount.set(g.position, (posCount.get(g.position) ?? 0) + 1);
  const withPos = [...posCount.values()].reduce((s, n) => s + n, 0);
  const topPos = [...posCount.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    rank: rankLabel(r),
    tier: r?.tier.toLowerCase(),
    seasonWinRate: r && r.wins + r.losses ? r.winRate : undefined,
    seasonGames: r ? r.wins + r.losses : 0,
    seasonRecord: r && r.wins + r.losses ? `${r.wins}W ${r.losses}L` : undefined,
    form: games.map((g) => g.result),
    recentWins: wins,
    recentLosses: losses,
    recentRecord: `${wins}W ${losses}L`,
    recentWinRate: games.length ? Math.round((wins / games.length) * 100) : undefined,
    avg,
    avgOpScore: ops.length ? round1(ops.reduce((s, x) => s + x, 0) / ops.length) : undefined,
    mainRole: topPos && withPos >= 3 && topPos[1] / withPos >= 0.5 ? topPos[0] : undefined,
    champion: playingChampion ? championExperience(profile, playingChampion) : undefined,
  };
}

// ---------------------------------------------------------------- tags

export type ScoutTone = "good" | "bad" | "warn" | "info";
export interface ScoutTag {
  label: string;
  tone: ScoutTone;
  /** One-sentence explanation of what the tag is based on (tooltip). */
  detail: string;
  kind?: "champion" | "form" | "account";
}

export interface ScoutOptions {
  /** Position the player is in this game (TOP/JUNGLE/MID/ADC/SUPPORT), for the off-role tag. */
  position?: string;
  /** "Now" in ms (tests). */
  now?: number;
}

// ARAM Mayhem's game mode is "KIWI": it plays like ARAM (one lane, constant fights).
const isAram = (q?: string) => !!q && /ARAM|KIWI/i.test(q);
const RIFT_QUEUES = new Set(["CLASSIC", "SOLORANKED", "FLEXRANKED", "RANKED", "RANKED5S", "NORMAL", "SWIFTPLAY", "CLASH"]);
type PlayMode = "rift" | "aram" | "other";
const playMode = (q: string): PlayMode => (isAram(q) ? "aram" : RIFT_QUEUES.has(q.toUpperCase()) ? "rift" : "other");
const DAY = 86_400_000;
/** Deaths that make one game a "feeding" game. */
const FEED_DEATHS_SR = 10;
const FEED_DEATHS_ARAM = 14;
const MIN_GAMES = 8;
const MIN_FIRST_BLOOD_GAMES = 12;
const STREAK = 4;
const STREAK_AGE = 2 * DAY;
const FRESH = 3 * DAY;
const NEW_POINTS = 6_000;
const MAIN_POINTS = 100_000;
const DEVOTED_POINTS = 300_000;
const FULL_GAME = 600;
const LANERS = new Set(["TOP", "MID", "ADC"]);
const GOOD_CS = 7.5;
const LOW_CS = 5;
const GOOD_VISION = 1;
const GOOD_VISION_SUPPORT = 2.2;

const CHAMPION_TAGS: Record<string, [weight: number, tone: ScoutTone]> = { "First time": [88, "bad"], "Few games": [70, "warn"], "One-trick": [75, "warn"], Main: [66, "info"] };
const LEARNING = new Set(["First time", "Few games"]);
const ROLE_NAMES: Record<string, string> = { BOTTOM: "ADC", UTILITY: "SUPPORT", MIDDLE: "MID" };
const roleName = (p: string) => ROLE_NAMES[p] ?? p;
const samePick = (key: string, champ: { id: string; name: string }) => sameChamp({ key }, champ);

export function masteryOf(profile: PlayerProfile): Mastery[] | undefined {
  const list = profile.mastery;
  if (!list || list.length) return list;
  return (profile.level ?? 30) >= 30 || profile.recent.length || profile.topChampions.length ? undefined : list;
}

function oneTrick(profile: PlayerProfile, games: RecentGame[]): { key: string; name: string; detail: string } | undefined {
  const mastery = masteryOf(profile);
  const top = mastery?.[0];
  if (!mastery || !top || top.points < MAIN_POINTS || top.points < 0.4 * mastery.reduce((t, m) => t + m.points, 0)) return undefined;
  const on = games.filter((g) => sameChamp({ key: g.championKey }, { id: top.key, name: top.key }));
  if (games.length < 10 || on.length < games.length / 2) return undefined;
  const name = on[0]!.champion;
  return { key: top.key, name, detail: `${name} in ${on.length} of their last ${games.length} games` };
}

function championTag(profile: PlayerProfile, champ: { id: string; name: string }, games: RecentGame[]): Omit<ScoutTag, "tone"> | undefined {
  const mastery = masteryOf(profile);
  if (!mastery) return undefined;
  const at = mastery.findIndex((m) => samePick(m.key, champ));
  const points = at < 0 ? 0 : mastery[at]!.points;
  const detail = `${points.toLocaleString("en-US")} mastery points on ${champ.name}.`;
  if (!points) {
    const seen = profile.recent.some((g) => sameChamp({ key: g.championKey, name: g.champion }, champ)) || profile.topChampions.some((c) => sameChamp(c, champ));
    return seen ? undefined : { label: "First time", detail: `No mastery and no games on ${champ.name}.` };
  }
  if (points < NEW_POINTS) return { label: "Few games", detail };
  const otp = at === 0 ? oneTrick(profile, games) : undefined;
  if (otp) return { label: "One-trick", detail: `${otp.detail}.` };
  if (points >= DEVOTED_POINTS || (at === 0 && points >= MAIN_POINTS)) return { label: "Main", detail };
  return undefined;
}

const short = (points: number) => (points >= 1_000_000 ? `${(points / 1_000_000).toFixed(1)}M` : points >= 1000 ? `${Math.floor(points / 1000)}k` : String(points));

export function loadingScoutTags(profile: PlayerProfile, champ: { id: string; name: string } | undefined, queue: string, opts: ScoutOptions = {}): ScoutTag[] {
  const tags = scoutTags(profile, champ, queue, opts);
  const mastery = champ && masteryOf(profile)?.find((m) => samePick(m.key, champ));
  const fact: ScoutTag | undefined = mastery && mastery.points && mastery.level ? { label: `Mastery ${mastery.level} · ${short(mastery.points)}`, tone: "info", detail: "" } : undefined;
  return [tags.find((t) => t.kind === "champion") ?? fact, tags.find((t) => t.kind === "form" || t.kind === "account")].filter((t): t is ScoutTag => !!t);
}

/**
 * Quick, honest scouting tags from the profile. Only states what the data supports: e.g. we
 * know average deaths per game, but not *when* they die (no timeline), so no "dies early".
 * Ordered most-important first.
 */
export function scoutTags(profile: PlayerProfile, playingChampion?: { id: string; name: string }, gameModeQueue?: string, opts: ScoutOptions = {}): ScoutTag[] {
  const tags: Array<ScoutTag & { w: number }> = [];
  const add = (w: number, tone: ScoutTone, label: string, detail: string, kind?: ScoutTag["kind"]) => tags.push({ w, tone, label, detail, ...(kind ? { kind } : {}) });
  const now = opts.now ?? Date.now();

  const all = profile.recent.filter((g) => g.result !== "REMAKE");
  // Compare like with like: ARAM games are far bloodier than Summoner's Rift, and other modes say
  // nothing about either.
  const inMode = (m: PlayMode) => all.filter((g) => playMode(g.queue) === m);
  const mode: PlayMode = gameModeQueue ? playMode(gameModeQueue) : inMode("aram").length > inMode("rift").length ? "aram" : "rift";
  const games = mode === "other" ? [] : inMode(mode);
  const scope = games.length === all.length ? "" : mode === "aram" ? " ARAM" : " Summoner's Rift";
  const n = games.length;
  const s = summarizeProfile({ ...profile, recent: games }, playingChampion);

  // ---- play-style habits over the games in this mode (not just this champion)
  // OP.GG has no first-blood, kill participation, damage, vision or game-length data; first blood
  // comes from the League client's history (no kill participation: it lists one player per game).
  const hAram = mode === "aram" ? 1 : 0;
  // Feeding lately: the newest 3+ games in a row all with 10+ deaths (14+ in ARAM), while the
  // overall average isn't already "Dies a lot" (that tag says it better).
  let run = 0;
  for (const g of games) {
    if (g.deaths < (hAram ? FEED_DEATHS_ARAM : FEED_DEATHS_SR)) break;
    run++;
  }
  const avgDeaths = s.avg?.deaths ?? 0;
  const feeding = run >= 3 && avgDeaths < 8 + 3 * hAram;
  if (feeding) {
    const list = games.slice(0, run).map((g) => g.deaths).join(", ");
    add(86, "bad", "Feeding lately", `Deaths in their last ${run}${scope} games: ${list}.`);
  }
  if (n >= MIN_GAMES) {
    const avgK = s.avg!.kills;
    const avgA = s.avg!.assists;
    // Kill-hungry: 8.5+ kills a game on the Rift (12.5+ in ARAM).
    if (avgK >= 8.5 + 4 * hAram) add(64, "warn", "Kill-hungry", `Averages ${avgK} kills per game over their last ${n}${scope} games.`);
    // Playmaker: 10+ assists a game on the Rift (22+ in ARAM) — not for support mains, where
    // that's just the role.
    if (s.mainRole !== "SUPPORT" && avgA >= 10 + 12 * hAram) add(38, "info", "Playmaker", `Averages ${avgA} assists per game over their last ${n}${scope} games.`);
  }
  // OP Score rank within the game (1 = best of the 10). Needs 5+ games with a rank. Often MVP:
  // #1 in 4+ of them and 40%+ (chance would be 10%). Low impact: 9th/10th in 40%+ (4+ games); only when the
  // ranks clearly go past 5, so a per-team 1–5 scale can never read as "bottom of the lobby".
  const ranked = games.filter((g) => typeof g.opScoreRank === "number" && g.opScoreRank > 0);
  const rn = ranked.length;
  let mvp = false;
  let lowImpact = false;
  if (rn >= 5) {
    const top = ranked.filter((g) => g.opScoreRank === 1).length;
    const bottom = ranked.filter((g) => g.opScoreRank! >= 9).length;
    const tenScale = ranked.some((g) => g.opScoreRank! > 5);
    if (top >= 4 && top / rn >= 0.4) {
      mvp = true;
      add(74, "good", "Often MVP", `Ranked 1st by OP Score in ${top} of their last ${rn}${scope} games.`);
    } else if (tenScale && bottom >= 4 && bottom / rn >= 0.4) {
      lowImpact = true;
      add(68, "bad", "Low impact", `Ranked 9th or 10th by OP Score in ${bottom} of their last ${rn}${scope} games.`);
    }
  }
  // First blood: took it (the kill, not an assist) in 35%+ of 12+ games with first-blood data.
  // With 10 players a typical player takes it in ~10% of games, so 35% is 3–4× the norm; 50%+
  // reads as "usually". Only the League client's history has this (OP.GG doesn't).
  const fb = games.filter((g) => typeof g.firstBlood === "boolean");
  if (fb.length >= MIN_FIRST_BLOOD_GAMES) {
    const took = fb.filter((g) => g.firstBlood).length;
    const share = took / fb.length;
    const detail = `Took first blood in ${took} of their last ${fb.length}${scope} games (about 1 in 10 is typical).`;
    if (share >= 0.5) add(78, "warn", "Usually gets first blood", detail);
    else if (share >= 0.35) add(70, "warn", "First blood often", detail);
  }
  // Fills: no role in 40%+ of 8+ Summoner's Rift games with a role, and 4+ different roles.
  // Off-role: 70%+ of them in one role, and another one this game.
  const pos = games.filter((g) => g.position && !g.roughRole).map((g) => roleName(g.position!));
  if (mode === "rift" && pos.length >= MIN_GAMES) {
    const pc = new Map<string, number>();
    for (const p of pos) pc.set(p, (pc.get(p) ?? 0) + 1);
    const [main, most] = [...pc].sort((a, b) => b[1] - a[1])[0]!;
    if (pc.size >= 4 && most / pos.length < 0.4) add(34, "info", "Fills", `No main role: ${pc.size} different roles in their last ${pos.length} games.`);
    const cur = opts.position && roleName(opts.position.toUpperCase());
    if (cur && cur !== main && most / pos.length >= 0.7) add(65, "warn", "Off-role", `Usually plays ${positionLabel(main)} recently; ${positionLabel(cur)} this game.`, "account");
  }

  // ---- deaths / KDA
  if (n >= MIN_GAMES && s.avg) {
    const bump = 3 * hAram; // ARAM averages ~3 more deaths than SR
    const d = s.avg.deaths;
    const detail = `Averages ${d} deaths per game over their last ${n}${scope} games (${s.avg.kills}/${d}/${s.avg.assists}).`;
    if (d >= 8 + bump) add(90, "bad", "Dies a lot", detail);
    else if (!feeding && d <= 3.5 + bump * 0.8 && s.avg.kda >= 3) add(45, "good", "Plays safe", detail);
    if (s.avg.kda >= 4.5 && !feeding) add(55, "good", "High KDA", `${s.avg.kda} KDA over their last ${n}${scope} games.`);
    else if (s.avg.kda < 1.6 && d < 8 + bump) add(50, "warn", "Low KDA", `${s.avg.kda} KDA over their last ${n}${scope} games.`);
  }

  // ---- streaks (this mode, newest first, while it's still fresh)
  const first = games[0]?.result;
  const broken = games.findIndex((g) => g.result !== first);
  const streak = broken < 0 ? n : broken;
  if (streak >= STREAK && now - time(games[0]!.playedAt) < STREAK_AGE) {
    if (first === "LOSE") add(85, "bad", `Lost last ${streak}`, `Lost their last ${streak}${scope} games.`, "form");
    else add(80, "good", `Won last ${streak}`, `Won their last ${streak}${scope} games.`, "form");
  } else if (n >= MIN_GAMES) {
    const recWr = s.recentWinRate!;
    if (recWr >= 75) add(58, "good", "In form", `Won ${recWr}% of their last ${n}${scope} games.`);
    else if (recWr <= 25) add(58, "bad", "Struggling", `Won only ${recWr}% of their last ${n}${scope} games.`);
  }

  // ---- the champion they're on
  const otp = oneTrick(profile, games);
  const onOtp = !!otp && !!playingChampion && samePick(otp.key, playingChampion);
  if (otp && !onOtp) add(62, "info", `One-trick ${otp.name}`, playingChampion ? `${otp.detail}, but not this game.` : `${otp.detail}.`);
  if (playingChampion) {
    const tag = championTag(profile, playingChampion, games);
    const [w, tone] = CHAMPION_TAGS[tag?.label ?? ""] ?? [];
    if (tag && w && tone) add(w, mode === "aram" && LEARNING.has(tag.label) ? "info" : tone, tag.label, tag.detail, "champion");
    const c = s.champion;
    if (c?.source === "season" && c.games >= 20 && c.winRate >= 55)
      add(72, "warn", `Strong ${playingChampion.name}`, `${c.games} games on ${playingChampion.name} this season, ${c.winRate}% win rate${c.topIndex === 0 ? " (most played)" : ""}.`);
  }

  // ---- farm and vision per minute, by role (League client history only)
  const timed = (mode === "rift" ? games : []).filter((g) => g.position && (g.durationSec ?? 0) >= FULL_GAME);
  const perMinute = (list: RecentGame[], of: (g: RecentGame) => number) => round1(list.reduce((t, g) => t + of(g), 0) / (list.reduce((t, g) => t + g.durationSec!, 0) / 60));
  const farmed = timed.filter((g) => LANERS.has(g.position!) && g.cs !== undefined);
  if (farmed.length >= 6) {
    const cs = perMinute(farmed, (g) => g.cs!);
    if (cs >= GOOD_CS) add(44, "good", "Good CSer", `Averages ${cs} CS a minute over their last ${farmed.length} lane games.`);
    else if (cs <= LOW_CS) add(43, "warn", "Low CS", `Averages ${cs} CS a minute over their last ${farmed.length} lane games.`);
  }
  const watched = timed.filter((g) => g.vision !== undefined);
  if (watched.length >= 6) {
    const vision = perMinute(watched, (g) => g.vision!);
    const good = s.mainRole === "SUPPORT" ? GOOD_VISION_SUPPORT : GOOD_VISION;
    if (vision >= good) add(39, "good", "Good vision", `Averages ${vision} vision score a minute over their last ${watched.length} games.`);
  }

  // ---- OP score
  if (s.avgOpScore !== undefined && n >= MIN_GAMES) {
    if (s.avgOpScore >= 7 && !mvp) add(50, "good", "High OP Score", `Average OP Score ${s.avgOpScore} over their last ${n}${scope} games.`);
    else if (s.avgOpScore <= 4.5 && !lowImpact) add(40, "warn", "Low OP Score", `Average OP Score ${s.avgOpScore} over their last ${n}${scope} games.`);
  }

  // ---- ranked record & account
  const r = profile.rank;
  const rg = r ? r.wins + r.losses : 0;
  if (r && rg >= 30 && r.winRate >= 65 && profile.level !== undefined && profile.level < 100) {
    add(87, "warn", "Smurf?", `${r.winRate}% win rate over ${rg} ranked games at level ${profile.level}.`, "account");
  } else if (r && rg >= 50 && r.winRate >= 60) {
    add(48, "good", "High win rate", `${r.winRate}% in ${rg} ${r.queue === "FLEXRANKED" ? "Flex" : "Solo/Duo"} games this season.`);
  } else if (r && rg >= 50 && r.winRate <= 44) {
    add(42, "bad", "Low win rate", `${r.winRate}% in ${rg} ${r.queue === "FLEXRANKED" ? "Flex" : "Solo/Duo"} games this season.`);
  }
  // No ranked record to go on (unranked, or a small ranked sample): the season win rate over
  // their most-played champions (50+ games) instead.
  const tc = profile.topChampions;
  const tcTotal = profile.topChampionsSource === SEASON ? tc.reduce((t, c) => t + c.wins + c.losses, 0) : 0;
  if (rg < 50 && tcTotal >= 50) {
    const wr = Math.round((tc.reduce((t, c) => t + c.wins, 0) / tcTotal) * 100);
    if (wr >= 58) add(47, "good", "High win rate", `${wr}% over ${tcTotal} games on their most-played champions this season.`);
    else if (wr <= 43) add(41, "bad", "Low win rate", `${wr}% over ${tcTotal} games on their most-played champions this season.`);
  }
  if (profile.level !== undefined && profile.level < 30) add(46, "info", "New account", `Summoner level ${profile.level}.`);

  // ---- activity
  const latest = time(profile.latestGameAt ?? all[0]?.playedAt);
  const sure = profile.recentSource === "lcu" || now - time(profile.updatedAt) < FRESH;
  if (!Number.isNaN(latest)) {
    const days = Math.floor((now - latest) / DAY);
    if (days > 30 && sure) add(56, "warn", "Inactive", `Last game in their match history was ${days} days ago, so they may be rusty.`);
  } else if (!all.length && !profile.ranks.length && !tc.length) {
    // OP.GG sometimes leaves the matches out (empty recentGames, no latest-game time) while the
    // rank and champion pool still come through: that's missing data, not an inactive player.
    add(30, "info", "No recent games", "OP.GG has no recent matches for this player.");
  }

  return tags.sort((a, b) => b.w - a.w).map(({ w: _w, ...t }) => t);
}
