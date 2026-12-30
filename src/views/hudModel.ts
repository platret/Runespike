// The mini HUD's model, built from the engine (main window only). The main window draws it in the
// Settings / Overlays previews and sends it to the HUD layer (app/hudFeed.ts), which only renders it.

import { useMemo } from "react";
import { useApp, useDerived } from "../app/store";
import { findAugment } from "../engine/augments";
import { benchStats, championBaseline, liveVisionPerMin } from "../engine/benchmark";
import { counterCard, type CounterCue } from "../engine/counterplay";
import { farmPace } from "../engine/farm";
import { liveStats } from "../engine/liveStats";
import { findChampion, findItem } from "../engine/staticData";
import { nextStackGoal } from "../data/stackGoals";
import type { Champion, StaticData } from "../engine/types";
import type { BuildPlan } from "../engine/build";
import { nextSkill, pendingPoints, skillRules } from "../engine/skillRules";
import { damageSplit, powerOf, shopOf, type HudCounter, type HudCue } from "./hudLogic";
import type { BuildOption } from "../engine/buildList";
import { winRateOf } from "../engine/options";
import { hudItem, sampleModel, type HudBuild, type HudModel } from "./MiniHud";
import { BENCH_DEFAULTS, normalizeBench, type HudBench } from "./hudSettings";


/** The first seconds of a game, when you're still at the fountain and can shop. */
export const SHOP_START_S = 75;

export function shownBuild(builds: BuildOption[], index: number, laner: string | undefined, owned: Array<{ id: number }>): HudBuild {
  const b = builds[index]!;
  return {
    items: b.items.map((it) => ({ ...hudItem(it), owned: owned.some((o) => o.id === it.id) })),
    ...(b.vs && laner ? { vs: laner } : {}),
    ...(b.tag ? { tag: b.tag } : {}),
    winRate: winRateOf(b.stat),
    n: index + 1,
    of: builds.length,
  };
}

const hudCue = (c: CounterCue): HudCue => ({ key: c.ability.key, text: c.text });

export function counterOf(me: Champion | undefined, enemy: Champion | undefined): HudCounter | undefined {
  const card = enemy && counterCard(me, enemy);
  if (!card) return undefined;
  const answered = card.dodge.find((d) => d.answer);
  return {
    name: card.enemy.name,
    icon: card.enemy.icon,
    dodge: card.dodge.map((d) => ({ ...hudCue(d), ...(d === answered && d.answer ? { answer: hudCue(d.answer) } : {}) })),
    wait: hudCue(card.wait),
  };
}

/** HUD model from the current game / explore state (empty fields when nothing is known). */
export function useHudModel(): HudModel {
  const derived = useDerived();
  const { plan, threat, skillPlan, skillWaiting, levelOrder, game, champion, picks, builds, buildIndex, laner } = derived;
  const shopRaw = shopOf(derived);
  const power = useMemo(() => powerOf(derived), [derived.power, derived.shop]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = useApp((s) => s.data);
  const myAugments = useApp((s) => s.myAugments);
  const enemies = game?.enemies;
  const damage = useMemo(() => damageSplit(enemies ?? []), [enemies]);
  const level = game?.me.level ?? 0;
  const ranks = game?.skills;
  const gold = game?.source === "live" ? Math.floor(game.gold) : undefined;
  const gameMode = derived.gameMode;
  const cs = game?.me.creepScore;
  const gameTimeS = game?.gameTime ?? 0;
  const shopOpen = useApp((s) => s.shopOpen);
  const canShop = shopOpen || !!game?.me.dead || gameTimeS < SHOP_START_S;
  const position = game?.me.position;
  const farm = useMemo(
    () => farmPace({ cs, gameTime: gameTimeS, mode: gameMode, position }),
    // Re-evaluated when CS changes or every 10 s of game time.
    [cs, Math.floor(gameTimeS / 10), gameMode, position], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const rawStats = useMemo(
    () => liveStats(game, data),
    // Recomputed when the scoreboard changes or every 10 s of game time (CS/min).
    [game?.me, game?.allies, game?.enemies, game?.loading, Math.floor(gameTimeS / 10), data], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // The stats box: only the stats switched on, against the game or your own champion average.
  const storedBench = useApp((s) => (s.settings as { hud?: { bench?: unknown } }).hud?.bench);
  const benchKey = JSON.stringify(storedBench ?? null);
  const bench = useMemo(() => normalizeBench(storedBench), [benchKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const history = useApp((s) => s.history);
  const baseId = derived.baseChampion?.id;
  const baseName = derived.baseChampion?.name;
  const baseline = useMemo(
    () => (bench.compare === "champion" ? championBaseline(history, baseId, gameMode) : undefined),
    [bench.compare, history, baseId, gameMode],
  );
  const vision = useMemo(
    () => (bench.vis ? liveVisionPerMin(game) : undefined),
    [bench.vis, game?.me.visionScore, game?.loading, Math.floor(gameTimeS / 10)], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const stats = useMemo(() => benchStats(rawStats, bench, baseline, vision), [rawStats, bench, baseline, vision]);
  const statsVs = useMemo(
    () => (bench.compare === "champion" && baseName && stats.length ? { champion: baseName, games: baseline?.games ?? 0 } : undefined),
    [bench.compare, baseName, baseline, stats.length],
  );
  const minute =
    game?.source === "live" ? Math.floor((game.gameTime ?? 0) / 60) : 0;
  const stack = useMemo(() => {
    if (!baseId) return undefined;
    const g = nextStackGoal(baseId, gameMode, minute);
    return g
      ? {
          name: g.name,
          stacks: g.stacks,
          unlock: g.unlock,
          by: g.by[gameMode] as number,
          late: g.late,
        }
      : undefined;
  }, [baseId, gameMode, minute]);
  const lanerId = laner?.id;
  const counter = useMemo(() => counterOf(data?.championsById.get(baseId ?? ""), data?.championsById.get(lanerId ?? "")), [data, baseId, lanerId]);

  return useMemo(() => {
    const nextId = plan?.next?.rec.item.id;
    const itemIcon = (id: string, icon?: string) =>
      icon || data?.items.get(Number(id))?.icon || "";
    const shop =
      shopRaw && (shopRaw.buyNow.length || shopRaw.saveFor)
        ? {
            buyNow: shopRaw.buyNow.slice(0, 2).map((b) => ({
              name: b.name,
              icon: itemIcon(b.itemId, b.icon),
              cost: b.cost,
              reason: b.reason,
              affordable:
                shopRaw.gold === undefined ? undefined : b.cost <= shopRaw.gold,
            })),
            saveFor: shopRaw.saveFor
              ? {
                  name: shopRaw.saveFor.name,
                  icon: itemIcon(shopRaw.saveFor.itemId, shopRaw.saveFor.icon),
                  need: shopRaw.saveFor.need,
                }
              : undefined,
            tip: shopRaw.tips?.[0],
          }
        : undefined;
    const rules = skillRules(baseId);
    const pending = pendingPoints(ranks, level, rules);
    const upcoming = ranks ? nextSkill(levelOrder, ranks, level + 1, rules) : levelOrder[level];
    return {
      ...(picks ? { picks } : {}),
      ...(picks && builds[buildIndex] ? { build: shownBuild(builds, buildIndex, laner?.name, game?.me.items ?? []) } : {}),
      ...(counter ? { counter } : {}),
      champion: champion
        ? { name: champion.name, icon: champion.icon }
        : undefined,
      phaseLabel: shopRaw?.phaseLabel,
      gold: shopRaw?.gold ?? gold,
      canShop,
      shop,
      next: plan?.next
        ? {
            item: hudItem(plan.next.rec.item),
            affordable: plan.next.affordable,
            costLeft: plan.next.costLeft,
            missingGold: plan.next.missingGold,
            ...(plan.next.component ? { component: hudItem(plan.next.component) } : {}),
            ...(plan.next.goldUnknown ? { goldUnknown: true } : {}),
            ...(plan.next.rec.augment ? { augment: plan.next.rec.augment } : {}),
          }
        : undefined,
      path: (plan?.order ?? []).slice(0, 6).map((r) => ({
        item: hudItem(r.item),
        owned: r.owned,
        next: r.item.id === nextId && !r.owned,
        ...(r.augment ? { augment: true } : {}),
        ...(r.kind === "owned" ? { built: true } : {}),
      })),
      quest: questOf(plan),
      skill: skillPlan
        ? {
            max: skillPlan.max,
            start: skillPlan.start,
            pending,
            levelUp:
              ranks && pending > 0 && !skillWaiting
                ? nextSkill(levelOrder, ranks, level, rules)
                : undefined,
            upcoming:
              level > 0 && level < 18 && upcoming
                ? { level: level + 1, key: upcoming }
                : undefined,
            ...(ranks ? { ranks } : {}),
            maxRanks: rules.max,
            ...(rules.anyLevel ? { offBar: true } : {}),
          }
        : undefined,
      damage,
      threats: [...threat.meters]
        .filter((m) => m.value >= 0.3)
        .sort((a, b) => b.value - a.value)
        .slice(0, 3)
        .map((m) => ({ key: m.key, label: m.label, value: m.value })),
      augments: myAugments.map((name) => ({
        name,
        rarity: findAugment(name)?.rarity,
      })),
      power,
      farm,
      stats,
      ...(statsVs ? { statsVs } : {}),
      stack,
      aphelios: game?.apheliosMain,
    };
  }, [
    picks,
    builds,
    buildIndex,
    laner,
    counter,
    canShop,
    plan,
    threat,
    skillPlan,
    skillWaiting,
    levelOrder,
    baseId,
    shopRaw,
    data,
    myAugments,
    damage,
    level,
    ranks,
    gold,
    champion,
    power,
    farm,
    stats,
    statsVs,
    stack,
    game?.apheliosMain,
  ]);
}

/** The item quest to show on the HUD: the one the next item belongs to, else the first unfinished one. */
function questOf(plan: BuildPlan | undefined): HudModel["quest"] {
  const quests = (plan?.augments ?? []).filter((a) => a.kind === "quest" && a.quest?.length);
  const q = quests.find((x) => x.augment === plan?.next?.rec.augment) ?? quests.find((x) => !x.done) ?? quests[0];
  if (!q) return undefined;
  const items = q.quest!;
  return { augment: q.augment, have: items.filter((i) => i.owned).length, total: items.length, done: !!q.done, reward: q.reward ?? "" };
}

/** Sample content with real item / champion pictures (Settings preview, layout editor). */
export function sampleHudModel(data: StaticData | null | undefined, bench: HudBench = BENCH_DEFAULTS): HudModel {
  const model = sampleModel(
    data
      ? {
          item: (name) => {
            const it = findItem(data, name);
            return it ? { ...hudItem(it), cost: it.cost } : undefined;
          },
          champion: (name) => findChampion(data, name),
        }
      : undefined,
    bench,
  );
  const counter = data ? counterOf(findChampion(data, "Vayne"), findChampion(data, "Ezreal")) : undefined;
  return counter ? { ...model, counter } : model;
}
