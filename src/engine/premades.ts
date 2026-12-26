import type { RecentGame } from "./sources/opggProfile";

export interface Teammate {
  id: string;
  recent: RecentGame[];
}

export interface Premade {
  members: string[];
  games: number;
}

const TOGETHER = 2;

const gamesOf = (p: Teammate) => new Set(p.recent.flatMap((g) => (g.playedAt ? [`${Date.parse(g.playedAt)}|${g.queue}|${g.result}`] : [])));

export function premades(team: Teammate[]): Premade[] {
  const played = team.map(gamesOf);
  const group = team.map((_, i) => i);
  const best = team.map(() => 0);
  for (let a = 0; a < team.length; a++) {
    for (let b = a + 1; b < team.length; b++) {
      const shared = [...played[a]!].filter((g) => played[b]!.has(g)).length;
      if (shared < TOGETHER) continue;
      const [from, to] = [group[b]!, group[a]!];
      group.forEach((g, i) => g === from && (group[i] = to));
      best[a] = Math.max(best[a]!, shared);
      best[b] = Math.max(best[b]!, shared);
    }
  }
  return [...new Set(group)].flatMap((g) => {
    const members = team.map((_, i) => i).filter((i) => group[i] === g);
    return members.length > 1 ? [{ members: members.map((i) => team[i]!.id), games: Math.max(...members.map((i) => best[i]!)) }] : [];
  });
}
