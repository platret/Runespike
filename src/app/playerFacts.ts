import { premades } from "../engine/premades";
import { sameChamp, type PlayerProfile, type RecentGame } from "../engine/sources/opggProfile";
import type { Champion, StaticData } from "../engine/types";

const MAINS = 3;
const HOUR = 3_600_000;
const TODAY = 12 * HOUR;
const MONTH = 30 * 24 * HOUR;

export interface Main {
  champion: Champion;
  games?: number;
  winRate?: number;
  points?: number;
}

export interface Party {
  group: number;
  games: number;
  mates: number[];
}

export interface Span {
  games: number;
  wins: number;
}

export interface Lately {
  today: Span;
  last: Span & { month: boolean };
}

const spanOf = (list: RecentGame[]): Span => ({ games: list.length, wins: list.filter((g) => g.result === "WIN").length });

export function latelyOf(recent: RecentGame[], now: number): Lately {
  const games = recent.filter((g) => g.result !== "REMAKE");
  const within = (g: RecentGame, span: number) => now - Date.parse(g.playedAt ?? "") <= span;
  const old = games.some((g) => now - Date.parse(g.playedAt ?? "") > MONTH);
  return { today: spanOf(games.filter((g) => within(g, TODAY))), last: { ...spanOf(old ? games.filter((g) => within(g, MONTH)) : games), month: old } };
}

export function averageOn(recent: RecentGame[], champion: Champion): [number, number, number] | undefined {
  const games = recent.filter((g) => g.result !== "REMAKE" && sameChamp({ key: g.championKey, name: g.champion }, champion));
  if (!games.length) return undefined;
  const mean = (of: (g: RecentGame) => number) => Math.round((games.reduce((sum, g) => sum + of(g), 0) / games.length) * 10) / 10;
  return [mean((g) => g.kills), mean((g) => g.deaths), mean((g) => g.assists)];
}

export function mainsOf(p: PlayerProfile, data: StaticData): Main[] {
  if (!p.topChampions.length) {
    return (p.mastery ?? []).slice(0, MAINS).flatMap((m) => {
      const champion = data.championsById.get(m.key);
      return champion ? [{ champion, points: m.points }] : [];
    });
  }
  return p.topChampions.slice(0, MAINS).flatMap((top) => {
    const champion = data.champions.find((c) => sameChamp(top, c));
    return champion ? [{ champion, games: top.wins + top.losses, winRate: top.winRate }] : [];
  });
}

export function partiesOf(ids: Array<string | undefined>, profiles: Record<string, PlayerProfile | string | undefined>): Array<Party | undefined> {
  const known = ids.flatMap((id) => {
    const p = id ? profiles[id] : undefined;
    return id && typeof p === "object" ? [{ id, recent: p.recent }] : [];
  });
  const groups = premades(known);
  return ids.map((id, i) => {
    const group = groups.findIndex((g) => !!id && g.members.includes(id));
    if (group < 0) return undefined;
    const { members, games } = groups[group]!;
    return { group, games, mates: ids.flatMap((mate, j) => (j !== i && mate && members.includes(mate) ? [j] : [])) };
  });
}
