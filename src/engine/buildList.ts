import { coreBuildOptions, type BuildContext, type CoreOption } from "./build";
import type { BuildChoice } from "./options";
import { itemMapFor, getItemMap, setItemMap } from "./staticData";
import type { ChampionStats } from "./types";

export interface BuildOption extends CoreOption {
  vs?: string;
}

const MIN_MATCHUP_GAMES = 30;
const MATCHUP_BUILDS = 2;
const MIN_ROWS = 100;

const total = (rows?: Array<{ games: number }>) => (rows ?? []).reduce((s, r) => s + r.games, 0);
const enough = <T extends { games: number }>(own: T[] | undefined, usual: T[] | undefined) => (total(own) >= MIN_ROWS ? own : usual);

export function withMatchup(usual: ChampionStats, matchup: ChampionStats): ChampionStats {
  const boots = total(Object.values(matchup.boots ?? {})) >= MIN_ROWS ? matchup.boots : usual.boots;
  return {
    ...usual,
    games: matchup.games,
    patch: matchup.patch ?? usual.patch,
    wins: Math.round((usual.wins / Math.max(1, usual.games)) * matchup.games),
    builds: matchup.builds,
    bestBuild: matchup.bestBuild,
    later: enough(matchup.later, usual.later),
    boots,
    starters: enough(matchup.starters, usual.starters),
    runes: enough(matchup.runes, usual.runes),
    spells: enough(matchup.spells, usual.spells),
  };
}

export function buildList(ctx: BuildContext, matchup?: { id: string; stats: ChampionStats }): BuildOption[] {
  const map = getItemMap();
  if (ctx.mode) setItemMap(itemMapFor(ctx.mode));
  try {
    const [popular, ...rest] = coreBuildOptions(ctx) as BuildOption[];
    if (!popular) return [];
    const theirs = matchup ? coreBuildOptions({ ...ctx, stats: withMatchup(ctx.stats!, matchup.stats) }).filter((o) => o.stat.games >= MIN_MATCHUP_GAMES) : [];
    return [popular, ...theirs.slice(0, MATCHUP_BUILDS).map((o) => ({ ...o, vs: matchup!.id })), ...rest];
  } finally {
    setItemMap(map);
  }
}

export function currentBuild(options: BuildOption[], choice: BuildChoice | undefined, owned: number[]): number {
  if (!options.length) return -1;
  if (choice?.core) {
    const chosen = options.findIndex((o) => o.key === choice.core && o.vs === choice.vs);
    if (chosen >= 0) return chosen;
  }
  const have = (o: BuildOption) => (o.vs ? -1 : o.items.filter((it) => owned.includes(it.id)).length);
  return options.reduce((best, o, i) => (have(o) > have(options[best]!) ? i : best), 0);
}
