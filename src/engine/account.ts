import { isApexTier, type RankEntry } from "./sources/opggProfile";

export interface Account {
  riotId: string;
  level: number;
  icon?: number;
  ranks: RankEntry[];
  at: number;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);

const QUEUES: Record<string, string> = { RANKED_SOLO_5x5: "SOLORANKED", RANKED_FLEX_SR: "FLEXRANKED" };
const DIVISIONS = ["", "I", "II", "III", "IV"];

function rankOf(raw: unknown): RankEntry | undefined {
  const q = obj(raw);
  const queue = QUEUES[str(q.queueType)];
  const name = str(q.tier).toLowerCase();
  if (!queue || !name || name === "none" || name === "na") return undefined;
  const tier = name[0].toUpperCase() + name.slice(1);
  const division = DIVISIONS.indexOf(str(q.division));
  const wins = num(q.wins);
  const losses = num(q.losses);
  return {
    queue,
    tier,
    ...(division > 0 && !isApexTier(tier) ? { division } : {}),
    lp: num(q.leaguePoints),
    wins,
    losses,
    winRate: losses ? Math.round((wins / (wins + losses)) * 100) : 0,
  };
}

export const parseRanks = (queues: unknown): RankEntry[] => (Array.isArray(queues) ? queues : []).map(rankOf).filter((r): r is RankEntry => !!r);

export function parseAccount(raw: unknown, now = Date.now()): Account | undefined {
  const me = obj(obj(raw).summoner);
  const name = str(me.gameName);
  const tag = str(me.tagLine);
  if (!name || !tag) return undefined;
  return {
    riotId: `${name}#${tag}`,
    level: num(me.summonerLevel),
    ...(num(me.profileIconId) ? { icon: num(me.profileIconId) } : {}),
    ranks: parseRanks(obj(obj(raw).ranked).queues),
    at: now,
  };
}

export function savedAccount(raw: unknown): Account | null {
  const a = obj(raw);
  if (!str(a.riotId).includes("#")) return null;
  const ranks = (Array.isArray(a.ranks) ? a.ranks : []).map(obj).filter((r) => str(r.queue) && str(r.tier));
  return {
    riotId: str(a.riotId),
    level: num(a.level),
    ...(num(a.icon) ? { icon: num(a.icon) } : {}),
    ranks: ranks.map((r) => ({ queue: str(r.queue), tier: str(r.tier), ...(num(r.division) ? { division: num(r.division) } : {}), lp: num(r.lp), wins: num(r.wins), losses: num(r.losses), winRate: num(r.winRate) })),
    at: num(a.at),
  };
}
