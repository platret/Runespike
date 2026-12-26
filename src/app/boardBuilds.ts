import { choiceIndex, chosenRunePage, spellKey, spellOptions, winRateOf } from "../engine/options";
import type { StaticData } from "../engine/types";
import { displayPatch } from "../ui/format";
import type { BoardBuilds, BoardItem, BoardKit } from "../views/boardView";
import type { Derived, Settings } from "./store";

const pic = ({ id, name, icon }: BoardItem): BoardItem => ({ id, name, icon });

type Source = Pick<Derived, "builds" | "buildIndex" | "champion" | "championStats" | "plan" | "choice" | "skillPlan" | "laner" | "matchup" | "gameMode">;

function kitOf(d: Source, data: StaticData, list: Source["builds"]): BoardKit | undefined {
  const { plan, championStats: stats } = d;
  if (!plan) return undefined;
  const runes = (ids: number[]) => ids.flatMap((id) => data.runes.get(id) ?? []).map(pic);
  const page = d.gameMode === "mayhem" ? undefined : chosenRunePage(stats, d.choice?.rune);
  const pairs = spellOptions(stats);
  const pair = pairs[choiceIndex(pairs.map(spellKey), d.choice?.spells)];
  const core = list[d.buildIndex]?.items.map((it) => it.id) ?? [];
  const boots = plan.order.find((r) => r.kind === "boots");
  return {
    runes: page ? runes([...page.perks, page.sub]) : [],
    spells: (pair?.ids ?? []).flatMap((id) => data.spells.get(id) ?? []).map(pic),
    starter: plan.starter.map(pic),
    ...(boots ? { boots: pic(boots.item) } : {}),
    later: plan.order.filter((r) => r.kind !== "boots" && !r.owned && !core.includes(r.item.id)).map((r) => pic(r.item)),
    skills: d.skillPlan?.max ?? [],
  };
}

export function boardBuilds(d: Source, data: StaticData, settings: Pick<Settings, "hotkeyBuildPrev" | "hotkeyBuildNext" | "leagueImport">): BoardBuilds | undefined {
  const list = d.gameMode === "arena" ? [] : d.builds;
  if (!d.champion || (!list.length && !(d.plan && d.championStats))) return undefined;
  const { id, name, icon } = d.champion;
  const kit = kitOf(d, data, list);
  const patch = displayPatch(d.championStats?.patch);
  return {
    champion: { id, name, icon },
    list: list.map((b) => ({ items: b.items.map(pic), winRate: winRateOf(b.stat), games: b.stat.games, ...(b.vs ? { vs: true } : {}), ...(b.tag ? { tag: b.tag } : {}) })),
    index: d.buildIndex,
    source: d.championStats?.source === "hexmayhem" ? "HexMayhem" : "OP.GG",
    ...(patch ? { patch } : {}),
    ...(d.laner ? { laner: d.laner.name } : {}),
    matchup: d.matchup,
    keys: [settings.hotkeyBuildPrev, settings.hotkeyBuildNext],
    canImport: settings.leagueImport.itemSets || (settings.leagueImport.runes && d.gameMode !== "arena"),
    ...(kit ? { kit } : {}),
  };
}
