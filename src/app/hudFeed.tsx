// Main window → HUD layer. The engine runs once, here in the main window; the layer gets a small
// view of what it draws (views/layerView.ts) and renders it without game data of its own.
//
// Sent from the store's own updates (Live Client polls, the 250 ms ability watch, augment scans,
// shop detection, settings, demo stages), never from a timer or an animation frame: the main
// window is often hidden in game and its timers are throttled then. Only the parts that changed are
// sent; the layer asks for the whole view when it (re)loads or is shown again (`request-hud-view`).

import { useEffect, useMemo, useRef, useState } from "react";
import * as bridge from "../bridge";
import { rerollAdvice, type AugmentScore } from "../engine/augments";
import { loadingTags as buildLoadingTags } from "../engine/loadingTags";
import type { HeldBuff } from "../engine/buffHolders";
import { NOTHING_SAID, nextCallout } from "../engine/callouts";
import { coachMemory, type Habits } from "../engine/coachLog";
import { NO_WATCH, laneCoach, watchDeaths } from "../engine/laneCoach";
import { objectiveCall } from "../engine/objectiveCall";
import { objectives, respawns } from "../engine/objectives";
import { LANES, type TeamPower } from "../engine/power";
import type { GameSnapshot } from "../engine/types";
import { statName } from "../engine/statPicks";
import { hudWakeReason } from "../views/hudLogic";
import { useHudModel, sampleHudModel } from "../views/hudModel";
import type { HudModel } from "../views/MiniHud";
import { hudOf, type HudSettings } from "../views/hudSettings";
import { augmentBadge } from "../views/layerParts";
import { HUD_VIEW_EVENT, HUD_VIEW_REQUEST, type HudViewMessage, type LayerBadge, type LayerCoach, type LayerGoal, type LayerGold, type LayerTimers, type LayerView } from "../views/layerView";
import { useBuffs } from "./useBuffs";
import { sayCallout } from "./voice";
import { actions, useApp, useDerived, type Settings } from "./store";

/** Gold for a purchase worth looking at the HUD for (wakes a faded HUD). */
const MEANINGFUL_BUY = 800;
const KEYS_SHOWN_S = 90;
const NO_TAGS: LayerView["loadingTags"] = [];

/**
 * Whether this (main) window is on screen. The desktop app tells a hidden window's WebView2 it's
 * hidden (lib.rs `suspend_webview`), so `document.visibilityState` follows the overlay opening and
 * closing. In a browser tab (tests, dev) the main window never sits over the game: always false.
 */
function useMainShown(): boolean {
  const read = () => bridge.isTauri && document.visibilityState === "visible";
  const [shown, setShown] = useState(read);
  useEffect(() => {
    const on = () => setShown(read());
    document.addEventListener("visibilitychange", on);
    on();
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  return shown;
}

export function shownModel(m: HudModel, hud: HudSettings): HudModel {
  return {
    ...m,
    ...(m.picks && hud.slim ? { gold: undefined } : {}),
    ...(m.picks?.top.length ? { shop: undefined, next: undefined } : {}),
    ...(hud.showPower ? {} : { power: undefined }),
    ...(hud.showFarm ? {} : { farm: undefined }),
    ...(hud.showStats ? {} : { stats: [], statsVs: undefined }),
  };
}

const CLOCK_SLACK_MS = 700;

function useStarted(game: GameSnapshot | null): number {
  const clock = useRef({ time: -1, started: 0 });
  return useMemo(() => {
    if (!game) return clock.current.started;
    const started = Date.now() - game.gameTime * 1000;
    if (clock.current.time !== game.gameTime && Math.abs(started - clock.current.started) > CLOCK_SLACK_MS) clock.current.started = started;
    clock.current.time = game.gameTime;
    return clock.current.started;
  }, [game]);
}

function useTimers(game: GameSnapshot | null, on: boolean, started: number, held: HeldBuff[]): LayerTimers | null {
  return useMemo(() => {
    if (!game || !on) return null;
    const timers = objectives(game)?.timers ?? [];
    const buffs = held.map(({ mine: _, ...buff }) => buff);
    const down = respawns(game);
    return timers.length || down.length ? { started, timers, buffs, down } : null;
  }, [game, on, started, held]);
}

const HUD_SCALE_MS = 20_000;

function useHudScale(playing: boolean): number | null {
  useEffect(() => {
    void actions.readHudScale();
    if (!playing) return;
    const timer = window.setInterval(actions.readHudScale, HUD_SCALE_MS);
    return () => window.clearInterval(timer);
  }, [playing]);
  return useApp((s) => s.hudScale);
}

interface Coaching {
  coach: LayerCoach | null;
  goal: LayerGoal | null;
}

const NO_COACHING: Coaching = { coach: null, goal: null };

function useCoach(game: GameSnapshot | null, on: boolean, started: number, held: HeldBuff[], power: TeamPower | undefined, canBuy: boolean, habits?: Habits): Coaching {
  const watch = useRef(NO_WATCH);
  const lane = power?.myLane;
  const teamLead = power?.teamsComparable ? power.ally.itemGold - power.enemy.itemGold : undefined;
  return useMemo(() => {
    if (!game) return NO_COACHING;
    watch.current = watchDeaths(watch.current, game);
    if (!on) return NO_COACHING;
    const seen = { watch: watch.current, buffs: held.filter((b) => b.mine || !b.ally) };
    const coach = laneCoach(game, { ...seen, canBuy, habits, ...(lane ? { lead: { gold: lane.itemGold, level: lane.level } } : {}) });
    const goal = objectiveCall(game, { ...seen, teamLead });
    return { coach: coach ? { ...coach, started } : null, goal: goal ? { ...goal, started } : null };
  }, [game, on, started, held, lane, teamLead, canBuy, habits]);
}

export function laneGold(power: TeamPower | undefined): LayerGold | null {
  if (!power?.teamsComparable || !power.lanes.length) return null;
  return {
    lanes: LANES.map((lane) => power.lanes.find((l) => l.lane === lane)?.itemGold ?? null),
    mine: LANES.findIndex((lane) => power.lanes.some((l) => l.lane === lane && l.mine)),
    ally: power.ally.itemGold,
    enemy: power.enemy.itemGold,
  };
}

/** The layer's view of the current state (the same rules the layer used to apply itself). */
export function useLayerView(): LayerView {
  const derived = useDerived();
  const model = useHudModel();
  const data = useApp((s) => s.data);
  const settings = useApp((s) => s.settings);
  const live = useApp((s) => s.live);
  const demo = useApp((s) => s.demo);
  const cards = useApp((s) => s.cards);
  const statCards = useApp((s) => s.statCards);
  const shopOpen = useApp((s) => s.shopOpen);
  const myAugments = useApp((s) => s.myAugments);
  const demoStage = useApp((s) => s.demoStage);
  const profiles = useApp((s) => s.scout.profiles);
  const teamOrder = useApp((s) => s.teamOrder);
  const mainShown = useMainShown();
  const history = useApp((s) => s.history);
  const habits = useMemo(() => (settings.coachLearns ? coachMemory(history).habits : undefined), [settings.coachLearns, history]);
  // The layout editor's sample follows the stats box options (only the rows switched on).
  const bench = useMemo(() => hudOf(settings).bench, [settings]);
  const benchKey = JSON.stringify(bench);
  const { cardsRanked, statOfferRanked, gameMode } = derived;
  const augments = gameMode === "mayhem" || gameMode === "arena";
  const sample = useMemo(() => {
    const m = sampleHudModel(data, bench);
    return gameMode === "sr" ? m : { ...m, picks: undefined };
  }, [data, benchKey, gameMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const layerSettings = useMemo(() => layerSettingsFrom(settings), [settings]);
  const shown = useMemo(() => shownModel(model, layerSettings.hud), [model, layerSettings]);

  // Badges under the augment cards on screen, the best one marked when two or more are rated.
  const augmentBadges = useMemo((): LayerBadge[] => {
    const byName = new Map(cardsRanked.map((r) => [r.augment.name, r]));
    const scored = cards.map((c) => ({ c, score: byName.get(c.augment.name) }));
    const rated = scored.filter((x) => x.score);
    const best = rated.length >= 2 ? rated.reduce((a, b) => (b.score!.score > a.score!.score ? b : a)) : undefined;
    return scored.map(({ c, score }) => ({ name: c.augment.name, x: c.x, best: c.augment.name === best?.c.augment.name, ...augmentBadge(score) }));
  }, [cards, cardsRanked]);
  // Stat Anvil: a badge per stat card (left to right), the best for your champion marked.
  const statBadges = useMemo((): LayerBadge[] => {
    const bestName = statOfferRanked.length >= 2 ? statOfferRanked[0]!.card.name : undefined;
    return [...statOfferRanked]
      .sort((a, b) => a.card.x - b.card.x)
      .map((s) => ({ name: s.card.name, x: s.card.x, best: s.card.name === bestName, grade: s.grade, line: { k: "stat", stats: s.card.stats.map(statName) }, reason: s.reason }));
  }, [statOfferRanked]);
  const reroll = useMemo(() => {
    if (!cards.length) return null;
    const byName = new Map(cardsRanked.map((r) => [r.augment.name, r]));
    const advice = rerollAdvice(cards.map((c) => byName.get(c.augment.name)).filter((x): x is AugmentScore => !!x));
    return advice?.reroll ? advice.reason : null;
  }, [cards, cardsRanked]);

  // The demo's sample game counts as the game here (e.g. its Dead / shopping stage).
  const current = live || demo ? derived.game : null;
  const game = current && !current.loading && !current.ended ? current : null;
  const dead = !!game?.me.dead;
  const cardsUp = cards.length > 0 || statCards.length > 0;
  // Your next core item, or any real purchase (800 g+) the shop suggests — not a lone component.
  const canBuy = model.picks ? !!model.picks.top[0]?.affordable : !!model.next?.affordable || !!model.shop?.buyNow.some((b) => b.affordable && b.cost >= MEANINGFUL_BUY);
  const wake = !!hudWakeReason({
    dead,
    augmentCards: cardsUp,
    canBuy,
    gameTime: game ? game.gameTime : 0,
  });

  // The loading screen's scouting tags (the demo's loading stage counts too). Not while the overlay
  // is open over the game: they'd be drawn on top of it.
  const loadingGame = live?.loading ? live : demo && demoStage === "loading" ? derived.game : null;
  const loadingTags = useMemo(
    () => (settings.loadingTags && loadingGame && !mainShown ? buildLoadingTags(loadingGame, profiles, teamOrder) : NO_TAGS),
    [settings.loadingTags, loadingGame, profiles, teamOrder, mainShown],
  );

  const started = useStarted(game);
  const held = useBuffs(game);
  const timers = useTimers(game, settings.objectiveTimers && settings.hudEnabled, started, held);
  const { coach, goal } = useCoach(game, settings.laneCoach && settings.hudEnabled, started, held, derived.power, canBuy, habits);
  useEffect(() => {
    if (coach && !demo) actions.logCoach(coach);
  }, [coach, demo]);
  const advised = derived.picks?.top;
  const now = derived.game?.gameTime;
  useEffect(() => {
    if (advised && now !== undefined && !demo) actions.logAdvice(advised.map((p) => p.id), now);
  }, [advised, now, demo]);
  const spoken = useRef(NOTHING_SAID);
  const [pick] = model.picks?.top ?? [];
  const item = pick ? (pick.affordable ? pick.name : undefined) : model.next?.affordable ? model.next.item.name : undefined;
  useEffect(() => {
    if (!game || demo) return;
    const { memory, say } = nextCallout(spoken.current, game, settings.voice, { coach, item });
    spoken.current = memory;
    if (say) void sayCallout(say, settings.voice.volume, settings.language).catch(() => {});
  }, [game, demo, coach, item, settings.voice, settings.language]);
  const lanes = useMemo(() => (game && settings.scoreboardGold ? laneGold(derived.power) : null), [game, settings.scoreboardGold, derived.power]);

  const hudScale = useHudScale(!!live);

  return {
    settings: layerSettings,
    live: live && !live.ended ? { loading: !!live.loading } : null,
    game: game ? { dead, ...(game.gameTime < KEYS_SHOWN_S ? { fresh: true } : {}), ...(game.respawnIn && !model.picks ? { respawnIn: game.respawnIn } : {}) } : null,
    demo,
    augments,
    model: shown,
    sample,
    wake,
    shopOpen,
    cards: cards.map((c) => c.augment.name),
    cardsUp,
    augmentBadges,
    statBadges,
    reroll,
    myAugments,
    loadingTags,
    hudScale,
    timers,
    coach,
    goal,
    gold: lanes,
  };
}

function layerSettingsFrom(s: Settings): LayerView["settings"] {
  return { language: s.language, hotkeyToggle: s.hotkeyToggle, hotkeyHud: s.hotkeyHud, hotkeyHudEdit: s.hotkeyHudEdit, hotkeyBuildPrev: s.hotkeyBuildPrev, hotkeyBuildNext: s.hotkeyBuildNext, hotkeyBig: s.hotkeyBig, hudEnabled: s.hudEnabled, hudBig: s.hudBig, objectiveTimers: s.objectiveTimers, laneCoach: s.laneCoach, scanRegion: s.scanRegion, badgePlacement: s.badgePlacement, hud: hudOf(s) };
}

// ------------------------------------------------------------------ sending

let latest: LayerView | null = null;
/** What the layer has of each part (JSON), to send only what changed. */
let sent: Record<string, string> = {};
/** The objects last serialised (an unchanged reference needs no new JSON). */
let seen: Record<string, unknown> = {};

/** Sends the parts of `view` the layer doesn't have yet (all of them with `full`). */
export function sendView(view: LayerView, full = false): HudViewMessage | null {
  latest = view;
  if (full) {
    sent = {};
    seen = {};
  }
  const first = Object.keys(sent).length === 0;
  const patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(view)) {
    if (k in seen && seen[k] === v) continue;
    seen[k] = v;
    const json = JSON.stringify(v ?? null);
    if (sent[k] === json) continue;
    sent[k] = json;
    patch[k] = v;
  }
  if (!Object.keys(patch).length) return null;
  const msg: HudViewMessage = { full: first, view: patch as Partial<LayerView> };
  void bridge.broadcast(HUD_VIEW_EVENT, msg);
  return msg;
}

/** Mounted once by the main window: keeps the HUD layer's view up to date. */
export function HudFeed() {
  const view = useLayerView();
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void bridge
      .on(HUD_VIEW_REQUEST, () => {
        if (latest) sendView(latest, true);
      })
      .then((u) => (alive ? (off = u) : u()));
    return () => {
      alive = false;
      off?.();
      if (latest) sendView({ ...latest, live: null, game: null, cards: [], cardsUp: false, augmentBadges: [], statBadges: [], reroll: null, loadingTags: NO_TAGS, timers: null, coach: null, goal: null, gold: null });
    };
  }, []);
  useEffect(() => {
    sendView(view);
  }, [view]);
  return null;
}
