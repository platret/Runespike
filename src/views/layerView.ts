// What the main window sends the HUD layer (the "hud" window). The main window runs the engine
// once (live game, build plan, augment / stat ratings, OCR matching) and turns everything the layer
// draws into this small, serialisable view; the layer only renders it. See app/hudFeed.ts (sender)
// and app/layerStore.ts (receiver).
//
// Light on purpose: the layer imports this, so nothing here may pull in the engine or static data.

import { LANGUAGES, type Lang } from "../i18n";
import type { HudModel } from "./MiniHud";
import { SCAN_REGION, normalizeHud, normalizeRegion, type HudSettings, type ScanRegion } from "./hudSettings";
import type { LoadingPlayerTags } from "./loadingTagSpot";
import type { HeldBuff } from "../engine/buffHolders";
import type { LaneCoach } from "../engine/laneCoach";
import type { ObjectiveCall } from "../engine/objectiveCall";
import type { DownBuilding, Objectives } from "../engine/objectives";

/** Main → HUD: the view changed (only the changed top-level keys, unless `full`). */
export const HUD_VIEW_EVENT = "hud-view";
/** HUD → main: send the whole view again (the layer (re)loaded or came back from being hidden). */
export const HUD_VIEW_REQUEST = "request-hud-view";

export interface HudViewMessage {
  full: boolean;
  view: Partial<LayerView>;
}

/** The settings the layer reads (the main window owns loading / migrating settings). */
export interface LayerSettings {
  language: Lang;
  hotkeyToggle: string;
  hotkeyHud: string;
  hotkeyHudEdit: string;
  hotkeyBuildPrev: string;
  hotkeyBuildNext: string;
  hotkeyBig: string;
  hudEnabled: boolean;
  hudBig: boolean;
  objectiveTimers: boolean;
  laneCoach: boolean;
  scanRegion: ScanRegion;
  badgePlacement: "above" | "below";
  hud: HudSettings;
}

/** Defaults for the fields above (must match DEFAULT_SETTINGS in app/store.ts; a test checks). */
export const LAYER_DEFAULTS: Omit<LayerSettings, "hud"> = {
  language: "en",
  hotkeyToggle: "Ctrl+Alt+N",
  hotkeyHud: "Alt+Shift+X",
  hotkeyHudEdit: "Alt+Shift+M",
  hotkeyBuildPrev: "Alt+Shift+Left",
  hotkeyBuildNext: "Alt+Shift+Right",
  hotkeyBig: "Tab",
  hudEnabled: true,
  hudBig: true,
  objectiveTimers: true,
  laneCoach: true,
  scanRegion: SCAN_REGION,
  badgePlacement: "above",
};

/**
 * The layer's settings straight from the stored file: only used until the main window's first
 * view arrives (and by the layer opened on its own, e.g. the layout editor in a browser).
 */
export function layerSettingsOf(raw: Record<string, unknown>): LayerSettings {
  const r = raw as Partial<LayerSettings>;
  const str = (k: "hotkeyToggle" | "hotkeyHud" | "hotkeyHudEdit" | "hotkeyBuildPrev" | "hotkeyBuildNext" | "hotkeyBig") => (typeof r[k] === "string" ? r[k] : LAYER_DEFAULTS[k]);
  const bool = (k: "hudEnabled" | "hudBig" | "objectiveTimers" | "laneCoach") => (typeof r[k] === "boolean" ? r[k] : LAYER_DEFAULTS[k]);
  return {
    language: LANGUAGES.some((l) => l.value === r.language) ? (r.language as Lang) : LAYER_DEFAULTS.language,
    hotkeyToggle: str("hotkeyToggle"),
    hotkeyHud: str("hotkeyHud"),
    hotkeyHudEdit: str("hotkeyHudEdit"),
    hotkeyBuildPrev: str("hotkeyBuildPrev"),
    hotkeyBuildNext: str("hotkeyBuildNext"),
    hotkeyBig: str("hotkeyBig"),
    hudEnabled: bool("hudEnabled"),
    hudBig: bool("hudBig"),
    objectiveTimers: bool("objectiveTimers"),
    laneCoach: bool("laneCoach"),
    scanRegion: normalizeRegion(r.scanRegion),
    badgePlacement: r.badgePlacement === "below" ? "below" : "above",
    hud: normalizeHud(r.hud),
  };
}

/** One line of a tier badge under an augment / stat card. */
export type BadgeLine =
  | { k: "wr"; rate: number; metric?: "win" | "top3"; pickRate?: number; games: number; source: string }
  | { k: "stat"; stats: string[] }
  | { k: "score"; score: number }
  | { k: "text"; text: string }
  | { k: "none" };

export interface BadgeData {
  grade: string;
  line: BadgeLine;
  /** English engine sentence (translated by the layer). */
  reason?: string;
}

/** A badge under a card on screen: `x` is the card's centre across the scan region (0..1). */
export interface LayerBadge extends BadgeData {
  name: string;
  x: number;
  best: boolean;
}

export interface LayerTimers extends Pick<Objectives, "timers"> {
  buffs: Array<Omit<HeldBuff, "mine">>;
  down: DownBuilding[];
  started: number;
}

export interface LayerCoach extends LaneCoach {
  started: number;
}

export interface LayerGoal extends ObjectiveCall {
  started: number;
}

export interface LayerGold {
  lanes: Array<number | null>;
  mine: number;
  ally: number;
  enemy: number;
}

export interface LayerView {
  settings: LayerSettings;
  /** A real game (Live Client API), not the demo. */
  live: { loading: boolean } | null;
  /** The game the HUD panel follows: the real one, else the demo's sample game. */
  game: { dead: boolean; respawnIn?: number; fresh?: boolean } | null;
  demo: boolean;
  augments: boolean;
  /** The mini HUD's content, and sample content for the layout editor. */
  model: HudModel;
  sample: HudModel;
  /** The game reports a reason to look (dead, cards up, something to buy, game start): no fade. */
  wake: boolean;
  shopOpen: boolean;
  /** Augment cards on screen (names, left to right). */
  cards: string[];
  /** Augment or Stat Anvil cards on screen. */
  cardsUp: boolean;
  augmentBadges: LayerBadge[];
  statBadges: LayerBadge[];
  /** Why a reroll is worth it, while a weak offer is on screen. */
  reroll: string | null;
  myAugments: string[];
  /** Scouting tags on the loading screen (empty when it isn't up or the setting is off). */
  loadingTags: LoadingPlayerTags[];
  /** League's HUD size setting, 0..1 (null: not known). */
  hudScale: number | null;
  timers: LayerTimers | null;
  coach: LayerCoach | null;
  goal: LayerGoal | null;
  gold: LayerGold | null;
}
