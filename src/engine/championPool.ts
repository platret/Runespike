import { playsRole } from "./enemyRoles";
import { matchMode } from "./mode";
import { playedRole } from "./playedRole";
import { opggPosition, type OpggMatchup } from "./sources/opgg";
import { resolveChampionId, rowsForPosition, type ChampionTierRow, type TierPosition } from "./sources/tierlists";
import type { Champion, MatchRecord, StaticData } from "./types";

export const POOL_SIZE = 3;
const HALF_TRUST = 400;
export const GOOD = 0.505;
const MIN_PICK = 0.005;
const WORTH_IT = 0.03;
const RECENT = 40;
const OWN = 5;
const STRONG = 6;
const STRONG_PICK = 0.02;

export interface PoolAnswer {
  champion: Champion;
  winRate: number;
  games: number;
}

export interface PoolFoe {
  champion: Champion;
  share: number;
  answers: PoolAnswer[];
  covered: boolean;
}

export interface PoolReport {
  coverage: number;
  foes: PoolFoe[];
}

export interface PoolSwap {
  out?: Champion;
  in: Champion;
  coverage: number;
  gains: Champion[];
}

export interface PoolInput {
  data: StaticData;
  rows: ChampionTierRow[];
  position: TierPosition;
  matchups: Record<string, OpggMatchup[] | undefined>;
}

interface PoolSource extends Omit<PoolInput, "matchups"> {
  history: MatchRecord[];
  favorites: string[];
}

const positionOf = (m: MatchRecord, data: StaticData): TierPosition => opggPosition(m.role ?? playedRole(m, data.championsById.get(m.champion)))!;

const riftGames = (history: MatchRecord[]) =>
  history
    .filter((m) => matchMode(m) === "sr")
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT);

const byCount = <T>(list: T[]): T[] => {
  const n = new Map<T, number>();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([x]) => x);
};

export const usualPosition = (history: MatchRecord[], data: StaticData | null): TierPosition => (data && byCount(riftGames(history).map((m) => positionOf(m, data)))[0]) || "adc";

function ownChampions({ data, rows, position, history, favorites }: PoolSource): string[] {
  const here = new Set(rowsForPosition(rows, position).map((r) => r.championKey));
  const played = byCount(
    riftGames(history)
      .filter((m) => positionOf(m, data) === position)
      .map((m) => m.champion),
  );
  return [...new Set([...played, ...favorites])].filter((id) => here.has(id));
}

export const startPool = (o: PoolSource): string[] => ownChampions(o).slice(0, POOL_SIZE);

export function poolCandidates(o: PoolSource & { pool: Champion[] }): Champion[] {
  const inPool = new Set(o.pool.map((c) => c.id));
  const own = ownChampions(o)
    .filter((id) => !inPool.has(id))
    .slice(0, OWN);
  const strong = rowsForPosition(o.rows, o.position)
    .filter((r) => (r.pickRate ?? 0) >= STRONG_PICK && !inPool.has(r.championKey) && !own.includes(r.championKey))
    .sort((a, b) => b.winRate - a.winRate)
    .flatMap((r) => o.data.championsById.get(r.championKey) ?? [])
    .filter((c) => playsRole(c, o.position, o.rows))
    .slice(0, STRONG);
  return [...own.flatMap((id) => o.data.championsById.get(id) ?? []), ...strong];
}

export function laneFoes({ data, rows, position }: Pick<PoolInput, "data" | "rows" | "position">): Array<{ champion: Champion; share: number }> {
  const picked = rowsForPosition(rows, position).flatMap((r) => {
    const champion = data.championsById.get(r.championKey);
    return champion && (r.pickRate ?? 0) >= MIN_PICK ? [{ champion, share: r.pickRate! }] : [];
  });
  const all = picked.reduce((sum, p) => sum + p.share, 0);
  return picked.map((p) => ({ ...p, share: p.share / all })).sort((a, b) => b.share - a.share);
}

export function poolReport(pool: Champion[], o: PoolInput): PoolReport {
  const usual = new Map(rowsForPosition(o.rows, o.position).map((r) => [r.championKey, r.winRate]));
  const tables = pool.map((champion) => ({
    champion,
    usual: usual.get(champion.id) ?? 0.5,
    against: new Map((o.matchups[champion.id] ?? []).map((m) => [resolveChampionId(m.championKey, o.data), m])),
  }));
  const foes = laneFoes(o).map(({ champion, share }): PoolFoe => {
    const answers = tables
      .flatMap((t): PoolAnswer[] => {
        const m = t.champion.id === champion.id ? undefined : t.against.get(champion.id);
        return m ? [{ champion: t.champion, games: m.games, winRate: (m.winRate * m.games + t.usual * HALF_TRUST) / (m.games + HALF_TRUST) }] : [];
      })
      .sort((a, b) => b.winRate - a.winRate);
    return { champion, share, answers, covered: (answers[0]?.winRate ?? 0) >= GOOD };
  });
  const listed = new Set(Object.values(o.matchups).flatMap((table) => (table ?? []).map((m) => resolveChampionId(m.championKey, o.data))));
  const shareOf = (list: PoolFoe[]) => list.reduce((sum, f) => sum + f.share, 0);
  const all = shareOf(foes.filter((f) => listed.has(f.champion.id)));
  return { foes, coverage: all ? shareOf(foes.filter((f) => f.covered)) / all : 0 };
}

export function bestSwap(pool: Champion[], candidates: Champion[], o: PoolInput): PoolSwap | undefined {
  const now = poolReport(pool, o);
  const open = new Set(now.foes.filter((f) => !f.covered).map((f) => f.champion.id));
  const spots: Array<Champion | undefined> = pool.length < POOL_SIZE ? [undefined] : pool;
  let best: PoolSwap | undefined;
  for (const champion of candidates) {
    if (!o.matchups[champion.id]?.length || pool.some((c) => c.id === champion.id)) continue;
    for (const out of spots) {
      const next = poolReport([...pool.filter((c) => c !== out), champion], o);
      if (next.coverage - now.coverage < WORTH_IT || next.coverage <= (best?.coverage ?? 0)) continue;
      best = { ...(out ? { out } : {}), in: champion, coverage: next.coverage, gains: next.foes.filter((f) => f.covered && open.has(f.champion.id)).map((f) => f.champion) };
    }
  }
  return best;
}
