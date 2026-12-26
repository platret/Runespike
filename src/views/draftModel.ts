import { pickImpact } from "../engine/comp";
import type { GameModeKind } from "../engine/mode";
import { findTierRow, rowsForPosition, type ChampionTierRow } from "../engine/sources/tierlists";
import type { Champion, MatchRecord, StaticData } from "../engine/types";
import { yourBestPicks } from "../engine/yourPicks";
import { t, tf } from "../i18n";

const GAIN: Record<string, string> = {
  "Late game": "late-game power",
  "adds magic damage": "magic damage",
  "adds physical damage": "physical damage",
};

const word = (label: string) => (GAIN[label] ? t(GAIN[label]) : t(label).toLowerCase());

export function fitSentence(summary: string): string {
  const gains: string[] = [];
  let loss = "";
  for (const part of summary.split(" · ").filter(Boolean)) {
    if (!/^[+−]/.test(part)) gains.unshift(word(part));
    else
      for (const axis of part.split(/ (?=[+−])/)) {
        if (axis[0] === "+") gains.push(word(axis.slice(1)));
        else loss = word(axis.slice(1));
      }
  }
  const [a, b] = gains;
  const add = b ? tf("Adds {a} and {b}", { a, b }) : a ? tf("Adds {a}", { a }) : "";
  if (!loss) return add;
  return add ? `${add}, ${tf("less {a}", { a: loss })}` : tf("Costs you {a}", { a: loss });
}

export interface YourChampion {
  champion: Champion;
  row?: ChampionTierRow;
  record?: string;
  fit: string;
}

export interface YourChampionsInput {
  data: StaticData;
  favorites: string[];
  history: MatchRecord[];
  mode: GameModeKind;
  rows?: ChampionTierRow[];
  position?: string;
  team: Champion[];
  me?: Champion;
  available?: Champion[];
  limit?: number;
}

export function yourChampions({ favorites, limit = 5, ...o }: YourChampionsInput): YourChampion[] {
  const position = o.mode === "sr" ? o.position : undefined;
  const played: YourChampion[] = yourBestPicks({ ...o, limit: Infinity }).map((p) => ({ champion: p.champion, row: p.row, record: tf("{w}W {l}L", { w: p.wins, l: p.games - p.wins }), fit: p.fit }));
  const known = new Set(played.map((p) => p.champion.id));
  const taken = new Set(o.team.map((c) => c.id));
  const inRole = position && o.rows?.length ? new Set(rowsForPosition(o.rows, position).map((r) => r.championKey)) : undefined;
  const reachable = o.available && new Set(o.available.map((c) => c.id));
  const starred: YourChampion[] = favorites
    .filter((id) => !known.has(id) && id !== o.me?.id && (reachable ? reachable.has(id) : !taken.has(id)) && (!inRole || inRole.has(id)))
    .flatMap((id) => {
      const champion = o.data.championsById.get(id);
      return champion ? [{ champion, row: findTierRow(o.rows, id, position), fit: pickImpact(o.team, o.me, champion, o.mode).summary }] : [];
    })
    .sort((a, b) => (b.row?.winRate ?? 0) - (a.row?.winRate ?? 0));
  const fav = new Set(favorites);
  return [...played.filter((p) => fav.has(p.champion.id)), ...starred, ...played.filter((p) => !fav.has(p.champion.id))].slice(0, limit);
}

export function lockedChampion(p: { championId?: string; championName: string }): { id: string; name: string } | undefined {
  return p.championName ? { id: p.championId ?? p.championName, name: p.championName } : undefined;
}
