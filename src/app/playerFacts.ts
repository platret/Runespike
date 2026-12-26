import { premades } from "../engine/premades";
import { sameChamp, type PlayerProfile } from "../engine/sources/opggProfile";
import type { Champion, StaticData } from "../engine/types";

const MAINS = 3;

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
