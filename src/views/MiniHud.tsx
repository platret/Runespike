// The persistent in-game mini HUD (drawn by the "hud" layer window).
//
// Widgets (each toggleable / reorderable in Settings → In-game overlay): shop advice ("buy now" /
// "save for", falls back to the build plan's next item), core build progress, skill order (and the
// next skill to level when a point is available), enemy damage split + threat flags, and the
// augments taken this game. `HudCard` is also rendered inline by Settings as a live preview.
//
// The model is built once, by the main window (app/hudModel.ts), and sent to the layer as part of
// its view (views/layerView.ts): this file only draws it, so it must not import the engine.
//
// Riot policy: build / shop / skill-order / counter-tip reference only — no timers, no hidden information, no
// real-time combat prompts. Skill advice only says which ability the build levels next.
//
// Edit mode (hotkey, or "Move it in game"): the backend lets the window take mouse input and the
// layer swaps to the on-screen layout editor (LayoutEditor.tsx). Click-through always comes back:
// Done, the hotkey, Esc, a timeout, or a focus change all end edit mode (src-tauri/src/hud.rs), and
// this window has its own timeout too (useHudEditing).

import { keyLabel } from "../ui/keyLabel";
import { t as tx } from "../i18n";
import { t, tf } from "../i18n";
import { te } from "../i18nText";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { useLayer } from "../app/layerStore";
import { skillRules } from "../engine/skillRules";
import * as bridge from "../bridge";
import type { FarmPace } from "../engine/farm";
import type { BenchKey, HudStat } from "../engine/benchmark";
import type { SkillKey } from "../engine/guide";
import { APHELIOS_INFO } from "../data/aphelios";
import type { AbilityKey } from "../data/counterKb";
import type { ApheliosWeapon } from "../engine/live";
import type { ThreatKey } from "../engine/threat";
import { threatLevel } from "../engine/threatLevel";
import type { AugmentRarity, Item } from "../engine/types";
import type { FedLevel, PickAdvice } from "../engine/pickTypes";
import { counterRows, type DamageSplit, type HudCounter, type HudCue, type HudPower } from "./hudLogic";
import {
  BENCH_DEFAULTS,
  WIDGET_FLAG,
  besideItems,
  besideItemsCss,
  deathView,
  hudFrac,
  type HudBench,
  type HudSettings,
  type HudWidget,
} from "./hudSettings";
import { fullFit } from "./layoutMath";
import { Icon, initialsOf } from "./layerParts";
import { BigPicks, PicksPanel, picksShown } from "./PicksPanel";
import "./layer.css";
import "./minihud.css";


const EDIT_TIMEOUT_MS = 185_000;

// ------------------------------------------------------------------ model

/** An item as the HUD draws it (picture + name). */
export type HudItem = Pick<Item, "id" | "name" | "icon">;

export interface HudShopRow {
  name: string;
  icon: string;
  cost: number;
  reason?: string;
  affordable?: boolean;
}

/** Everything the HUD card draws, decoupled from the store so Settings can preview it. */
export interface HudBuild {
  items: Array<HudItem & { owned: boolean }>;
  vs?: string;
  tag?: "popular" | "best";
  winRate: number;
  n: number;
  of: number;
}

export interface HudModel {
  picks?: PickAdvice;
  build?: HudBuild;
  counter?: HudCounter;
  champion?: { name: string; icon: string };
  /** Game phase label from the shop engine ("Laning", "Mid game"…). */
  phaseLabel?: string;
  /** Current gold (live game only). */
  gold?: number;
  /** You're shopping: the shop window is open (read from the screen), you're dead (ARAM/Mayhem:
   *  you only shop at the fountain) or the game just started. */
  canShop?: boolean;
  /** Shop advice from the phase engine (derived.shop). */
  shop?: {
    buyNow: HudShopRow[];
    saveFor?: { name: string; icon: string; need: number };
    tip?: string;
  };
  /** `goldUnknown`: Arena outside a live game — gold comes per round, so no affordability. */
  next?: {
    item: HudItem;
    affordable: boolean;
    /** Price left to finish it (components you hold are already paid). */
    costLeft: number;
    /** Gold still needed beyond what you're holding. */
    missingGold: number;
    component?: HudItem;
    goldUnknown?: boolean;
    /** The augment that put this item in the build (quest / upgrade / favoured item). */
    augment?: string;
  };
  /** `augment`: put in the build by an augment; `built`: an item you built that isn't in the plan. */
  path: Array<{ item: HudItem; owned: boolean; next: boolean; augment?: boolean; built?: boolean }>;
  /** An item quest from your augments (Icathia's Fall, Ultra Hydra…): quest items owned / needed. */
  quest?: { augment: string; have: number; total: number; done: boolean; reward: string };
  skill?: {
    max: SkillKey[];
    start: SkillKey[];
    /** Skill points available right now (live ability ranks known), and where to put the next one. */
    pending: number;
    levelUp?: SkillKey;
    /** Planned skill for the next champion level (static reference when ranks are unknown). */
    upcoming?: { level: number; key: SkillKey };
    /** Current ability ranks (live game), for the rank pips. */
    ranks?: Record<SkillKey, number>;
    maxRanks?: Record<SkillKey, number>;
    /** Levelled somewhere else than on the ability bar (Aphelios). */
    offBar?: boolean;
  };
  damage?: DamageSplit;
  threats: Array<{ key: ThreatKey; label: string; value: number }>;
  augments: Array<{ name: string; rarity?: AugmentRarity }>;
  /** Team item-gold diff and your lane diff (derived.power, scoreboard only). */
  power?: HudPower;
  /** Your CS per minute (scoreboard), with a role target on the Rift. */
  farm?: FarmPace;
  /** You vs the game average (scoreboard) or your champion average: the Minimal stats table.
   *  Only the stats switched on (Settings → stats box), already formatted. */
  stats: HudStat[];
  /** Comparing with your champion average: the champion and your games on it in this mode. */
  statsVs?: { champion: string; games: number };
  /** Stacking champions: the next stack milestone to aim for by this game time (reference pace). */
  stack?: {
    name: string;
    stacks: number;
    unlock: string;
    by: number;
    late: boolean;
  };
  /** Aphelios: current main-hand weapon (Live Client API) with reference pairings. */
  aphelios?: ApheliosWeapon;
}

const label = (s: string) => {
  const text = t(s);
  return text.charAt(0) + text.slice(1).toLowerCase();
};

/** Just the parts of an item the HUD draws (the full Data Dragon item is much bigger). */
export const hudItem = (i: HudItem): HudItem => ({ id: i.id, name: i.name, icon: i.icon });

/** Where the sample content gets real item / champion pictures from (none: initials). */
export interface SampleSource {
  item(name: string): (HudItem & { cost: number }) | undefined;
  champion(name: string): { id: string; name: string; icon: string } | undefined;
}

/** Representative content for the Settings preview / layout editor when no game is running. */
export function sampleModel(src?: SampleSource, bench: HudBench = BENCH_DEFAULTS): HudModel {
  let made = 0;
  const get = (name: string, cost = 3000) => src?.item(name) ?? { id: --made, name, cost, icon: "" };
  const names = [
    "Blade of The Ruined King",
    "Berserker's Greaves",
    "Guinsoo's Rageblade",
    "Terminus",
    "Wit's End",
    "Bloodthirster",
  ];
  const path = names.map((n, i) => ({
    item: hudItem(get(n, 3000 + i)),
    owned: i < 2,
    next: i === 2,
  }));
  const me = src?.champion("Vayne");
  return {
    picks: samplePicks(get, (name) => src?.champion(name)),
    build: { items: [path[0]!, path[2]!, path[3]!].map((p) => ({ ...p.item, owned: p.owned })), tag: "popular", winRate: 0.555, n: 1, of: 5 },
    champion: me ? { name: me.name, icon: me.icon } : undefined,
    phaseLabel: "Mid game",
    gold: 1650,
    next: { item: path[2]!.item, affordable: true, costLeft: 1425, missingGold: 0 },
    path,
    skill: {
      max: ["W", "Q", "E"],
      start: ["Q", "W", "E"],
      pending: 1,
      levelUp: "W",
      upcoming: { level: 13, key: "Q" },
    },
    damage: { ad: 0.25, ap: 0.75, tru: 0 },
    threats: [
      { key: "cc", label: "Crowd control", value: 0.8 },
      { key: "tankiness", label: "Tankiness", value: 0.69 },
      { key: "shield", label: "Shielding", value: 0.67 },
    ],
    augments: [
      { name: "Eureka", rarity: "gold" },
      { name: "Jeweled Gauntlet", rarity: "prismatic" },
    ],
    power: { team: -400, lane: { label: "Bot", diff: 1650, vs: "Ezreal" } },
    farm: { cs: 142, perMin: 7.7, target: 7, tone: "good" },
    ...sampleStats(bench, me?.name ?? "Vayne"),
  };
}

type SampleItem = HudItem & { cost: number };

function samplePicks(get: (name: string, cost?: number) => SampleItem, champ: (name: string) => { id: string; name: string; icon: string } | undefined): PickAdvice {
  const item = (name: string, cost: number) => {
    const i = get(name, cost);
    return { ...hudItem(i), cost: i.cost };
  };
  const pick = (name: string, cost: number, score: number, kind: "core" | "counter" | "fit", reasons: string[], buy: { remaining?: number; affordable: boolean; now?: [string, number] }) => {
    const i = item(name, cost);
    return { ...i, score, kind, reason: reasons[0]!, reasons, remaining: buy.remaining ?? i.cost, affordable: buy.affordable, ...(buy.now ? { buyNow: item(...buy.now) } : {}) };
  };
  const foe = (name: string, level: number, kda: [number, number, number], fed: number, fedLevel: FedLevel, damage: "ad" | "ap", items: Array<[string, number]>, armor: number, magicResist: number, health: number) => {
    const c = champ(name);
    return {
      championId: c?.id ?? name,
      name,
      icon: c?.icon ?? "",
      level,
      kills: kda[0],
      deaths: kda[1],
      assists: kda[2],
      fed,
      fedLevel,
      damage,
      items: items.map((x) => item(...x)),
      armor,
      magicResist,
      health,
    };
  };
  const step = (name: string, price: number, kind: "part" | "item", now = false, missing?: number) => ({ ...item(name, price), price, kind, now, ...(missing ? { missing } : {}) });
  const apReason = "77% AP, Syndra is 7/1";
  const fedReason = "Helps against Syndra, 7/1";
  return {
    status: "ok",
    baseline: "bundled",
    steps: [
      step("Guinsoo's Rageblade", 1425, "item", true),
      step("Hearthbound Axe", 1200, "part", false, 975),
      step("Terminus", 1800, "item"),
      step("Wit's End", 2800, "item"),
    ],
    top: [
      pick("Guinsoo's Rageblade", 3000, 78, "core", ["Core item 2 on Vayne"], { remaining: 1425, affordable: true }),
      pick("Terminus", 3000, 69, "core", ["Core item 3 on Vayne"], { remaining: 2300, affordable: false, now: ["Hearthbound Axe", 1200] }),
      pick("Wit's End", 2800, 57, "counter", [apReason, fedReason, "Common pick on Vayne"], { remaining: 2100, affordable: false, now: ["Negatron Cloak", 850] }),
    ],
    more: [
      pick("Mercurial Scimitar", 3200, 50, "counter", [apReason, fedReason], { remaining: 2325, affordable: false, now: ["Quicksilver Sash", 1300] }),
      pick("Maw of Malmortius", 3100, 49, "counter", [fedReason, apReason], { affordable: false, now: ["Hexdrinker", 1300] }),
      pick("Jak'Sho, The Protean", 3200, 48, "counter", [apReason, fedReason], { affordable: false, now: ["Giant's Belt", 900] }),
    ],
    team: {
      apShare: 0.77,
      notes: ["Syndra is fed, 7/1"],
      enemies: [
        foe("Syndra", 13, [7, 1, 3], 1.92, "fed", "ap", [["Luden's Echo", 2750], ["Sorcerer's Shoes", 1100], ["Shadowflame", 3200]], 69, 44, 1678),
        foe("Sylas", 12, [4, 3, 5], 1.35, "ahead", "ap", [["Lich Bane", 2900], ["Sorcerer's Shoes", 1100]], 80, 57, 1801),
        foe("Ezreal", 11, [3, 2, 4], 1.26, "ahead", "ad", [["Trinity Force", 3333], ["Ionian Boots of Lucidity", 900]], 61, 43, 1828),
        foe("Malphite", 12, [1, 3, 8], 1.11, "even", "ap", [["Sunfire Aegis", 2800], ["Plated Steelcaps", 1200], ["Chain Vest", 800]], 204, 48, 2039),
        foe("Lulu", 9, [0, 3, 9], 0.88, "even", "ap", [["Ionian Boots of Lucidity", 900]], 57, 39, 1185),
      ],
    },
  };
}

/** Sample stats-box rows: game average, or your champion average (6 games, vision included). */
const SAMPLE_STATS: Array<{ key: BenchKey; label: string; mine: string; game?: [string, string, HudStat["tone"]]; champ: [string, string, HudStat["tone"]] }> = [
  { key: "csm", label: "CSM", mine: "7.7", game: ["5.1", "+2.6", "up"], champ: ["7.2", "+0.5", "up"] },
  { key: "gpm", label: "GPM", mine: "319", game: ["215", "+104", "up"], champ: ["305", "+14", "even"] },
  { key: "kp", label: "KP", mine: "58%", game: ["55%", "+3%", "even"], champ: ["67%", "−9%", "down"] },
  { key: "kda", label: "KDA", mine: "3.5", game: ["3.3", "+0.2", "even"], champ: ["2.9", "+0.6", "up"] },
  { key: "vis", label: "VIS", mine: "0.9", champ: ["0.7", "+0.2", "up"] },
];

function sampleStats(bench: HudBench, champion: string): Pick<HudModel, "stats" | "statsVs"> {
  const champ = bench.compare === "champion";
  const stats = SAMPLE_STATS.filter((r) => bench[r.key]).map((r): HudStat => {
    const vs = champ ? r.champ : r.game;
    return vs
      ? { key: r.key, label: r.label, mine: r.mine, avg: vs[0], diff: vs[1], tone: vs[2], ...(champ ? { champ: true as const } : {}) }
      : { key: r.key, label: r.label, mine: r.mine, tone: "even" };
  });
  return { stats, ...(champ ? { statsVs: { champion, games: 6 } } : {}) };
}

// ------------------------------------------------------------------ hover cards

type TipFor<P> = ComponentType<P & { children: ReactNode }>;
/** Hover cards for augments / abilities: the main window (Settings preview) plugs in the real
 *  ones; the click-through layer never shows them, so it keeps a plain anchor. */
interface HudTips {
  augment: TipFor<{ name: string }>;
  ability: TipFor<{ k: string }>;
}
const PlainTip = ({ children }: { children: ReactNode }) => <span className="tip-anchor  ">{children}</span>;
let hudTips: HudTips = { augment: PlainTip, ability: PlainTip };
export function setHudTips(tips: HudTips) {
  hudTips = tips;
}

/** True when `hud` + `model` would draw at least one widget. */
export function hudHasContent(hud: HudSettings, model: HudModel): boolean {
  return hud.order.some(
    (w) => hud[WIDGET_FLAG[w]] && widgetHasContent(w, model, hud.slim && !hud.compact),
  );
}

function widgetHasContent(w: HudWidget, m: HudModel, slim = false): boolean {
  if (slim && w === "skill" && !m.skill?.levelUp && !m.stack && !m.aphelios) return false;
  switch (w) {
    case "shop":
      return m.picks ? picksShown(m.picks) : !!(m.shop || m.next);
    case "path":
      return m.path.length > 0;
    case "skill":
      return !!m.skill || !!m.stack || !!m.aphelios;
    case "threats":
      return !!m.damage || m.threats.length > 0;
    case "augments":
      return m.augments.length > 0;
    case "power":
      return !!m.power;
    case "farm":
      return !!m.farm;
    case "stats":
      return m.stats.length > 0;
  }
}

// ------------------------------------------------------------------ in-game host (hud window)

/** Mounted by Layer: the persistent HUD while in game (the layout editor draws its own copy). */
export function MiniHud({ big = false }: { big?: boolean }) {
  const enabled = useLayer((s) => s.settings.hudEnabled);
  const bigOn = useLayer((s) => s.settings.hudBig);
  const hotkey = useLayer((s) => s.settings.hotkeyToggle);
  const hud = useLayer((s) => s.settings.hud);
  // The real game, else the demo's sample game (e.g. its Dead / shopping stage).
  const game = useLayer((s) => s.view?.game ?? null);
  const model = useLayer((s) => s.view?.model);
  // Fade during normal play; fully visible when the game reports a reason to look.
  const wake = useLayer((s) => !!s.view?.wake);
  const shopOpen = useLayer((s) => !!s.view?.shopOpen);
  const closeKey = useLayer((s) => s.settings.hotkeyHud);
  const moveKey = useLayer((s) => s.settings.hotkeyHudEdit);

  const picks = model?.picks;
  if (!enabled || !model || !game || picks?.status === "unknown-me") return null;
  if (big && bigOn && picks) {
    const counter = hud.showCounter ? model.counter : undefined;
    const rows = counter ? counterRows(counter) : 0;
    const full = fullFit({ width: window.innerWidth, height: window.innerHeight }, { ...hudFrac(hud), scale: hud.scale }, picks.team.enemies.length, rows);
    const fit = full?.fit;
    if (fit && counter && full.tips) {
      const style = { [fit.side]: fit.sideGap, [fit.edge]: fit.edgeGap, width: fit.width, fontSize: fit.font, "--hud-a": String(hud.opacity) } as CSSProperties;
      return (
        <div className="nl-big-stack" style={style}>
          <BigPicks picks={picks} build={model.build} fit={{ ...fit, sideGap: 0, edgeGap: 0 }} opacity={hud.opacity} />
          <CounterBlock counter={counter} />
        </div>
      );
    }
    if (fit) return <BigPicks picks={picks} build={model.build} fit={fit} opacity={hud.opacity} />;
  }
  // Dead: full HUD with the shop first, so the back / death timer is used for shopping.
  if (game.dead && hud.deathShop) {
    const banner = !picks && (
      <div className="nl-dead" role="status">
        <span className="nl-dead-dot" />
        <span>
          {t("Dead")}
          {game.respawnIn ? (
            <>
              {" · "}
              <RespawnCountdown seconds={game.respawnIn} />
            </>
          ) : (
            ""
          )}{" "}
          · {t("shop now")}
        </span>
      </div>
    );
    return (
      <HoverFade
        hud={deathView(hud)}
        model={model}
        hotkey={hotkey}
        banner={banner}
      />
    );
  }
  // Shopping: show the HUD in full (what to buy).
  const shopping = shopOpen;
  return (
    <HoverFade
      hud={hud}
      model={model}
      hotkey={hotkey}
      dim={hud.idleDim && !wake && !shopping}
      keys={game.fresh ? [[closeKey, "close"], [moveKey, "move"]] : undefined}
    />
  );
}

const abilityName = (key: AbilityKey) => (key === "P" ? t("Passive||ability") : key);

export function CounterBlock({ counter }: { counter: HudCounter }) {
  return (
    <div className="nl-big-part nl-counter">
      <div className="nl-counter-head">
        <Icon src={counter.icon} name={counter.name} className="nl-champ" />
        {tf("Against {name}", { name: counter.name })}
      </div>
      {counter.dodge.map((d) => (
        <CounterLine key={d.key + d.text} does={t("Avoid")} cue={d} answer={d.answer} />
      ))}
      <CounterLine does={t("Wait for")} cue={counter.wait} />
    </div>
  );
}

function CounterLine({ does, cue, answer }: { does: string; cue: HudCue; answer?: HudCue }) {
  return (
    <>
      <span className="nl-cue">
        {does} <b>{abilityName(cue.key)}</b>
      </span>
      <span>
        {cue.text}
        {answer && <span className="nl-cue-answer">{tf("Your {key}: {how}", { key: abilityName(answer.key), how: answer.text })}</span>}
      </span>
    </>
  );
}

/**
 * The in-game panel with the optional "fade / hide while the mouse is over it" behavior. The HUD
 * is click-through, so it never gets hover events: poll the cursor (read-only) and compare it with
 * the panel's rect. Only polls while the option is on.
 */
function HoverFade({
  hud,
  model,
  hotkey,
  banner,
  dim = false,
  keys,
}: {
  hud: HudSettings;
  model: HudModel;
  hotkey: string;
  banner?: ReactNode;
  dim?: boolean;
  keys?: KeyHint[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  // Cursor position only (never clicks): hovering a faded HUD shows it in full, if that's on.
  const wake = dim && hud.hoverWake;
  const watch = hud.hoverMode !== "off" || wake;
  useEffect(() => {
    if (!watch) {
      setOver(false);
      return;
    }
    let alive = true;
    const tick = async () => {
      const c = await bridge.hudCursor().catch(() => null);
      const r = ref.current?.getBoundingClientRect();
      if (!alive) return;
      const pad = 6;
      setOver(
        !!c &&
          !!r &&
          r.width > 0 &&
          c[0] >= r.left - pad &&
          c[0] <= r.right + pad &&
          c[1] >= r.top - pad &&
          c[1] <= r.bottom + pad,
      );
    };
    const id = window.setInterval(() => void tick(), 120);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [watch]);
  const opacity = dim
    ? over && wake
      ? 1
      : hud.idleOpacity
    : !over || hud.hoverMode === "off"
      ? 1
      : hud.hoverMode === "hide"
        ? 0
        : hud.hoverOpacity;
  return (
    <div
      className={`nl-hover ${dim && !(over && wake) ? "nl-idle" : ""}`}
      style={{ opacity }}
    >
      <HudCard
        hud={hud}
        model={model}
        hotkey={hotkey}
        panelRef={ref}
        banner={banner}
        keys={keys}
      />
    </div>
  );
}

/** Edit mode as reported by the backend (`hud-edit` events). */
export function useHudEditing(): boolean {
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    let heard = false;
    void bridge
      .on<boolean>("hud-edit", (on) => {
        heard = true;
        setEditing(!!on);
      })
      .then((u) => {
        if (!alive) return u();
        off = u;
        // Edit mode may already be on (this webview loaded / reloaded after it started): the
        // window is then taking the mouse, so the editor (and its Done button) must show.
        void bridge
          .getHudEdit()
          .then((on) => alive && !heard && setEditing(on))
          .catch(() => {});
      });
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("nl-edit-on", editing);
    if (!editing) return;
    // This window's own safety net (the backend has one too).
    const t = window.setTimeout(
      () => void bridge.setHudEdit(false),
      EDIT_TIMEOUT_MS,
    );
    const onKey = (e: KeyboardEvent) =>
      e.key === "Escape" && void bridge.setHudEdit(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [editing]);
  return editing;
}

// ------------------------------------------------------------------ the card

const SHORT_THREAT: Record<ThreatKey, string> = {
  heal: "Healing",
  shield: "Shields",
  tankiness: "Tanky",
  cc: "Heavy CC",
  burst: "Burst",
  crit: "Crit",
  attackSpeed: "Attack speed",
  poke: "Poke",
};

/** What each threat asks of your build (shop reference, not combat advice). */
const THREAT_ANSWER: Record<ThreatKey, string> = {
  heal: "anti-heal",
  shield: "anti-shield",
  tankiness: "penetration",
  cc: "tenacity",
  burst: "defensive item",
  crit: "armor",
  attackSpeed: "armor",
  poke: "sustain",
};

const WIDGET_LABEL: Record<HudWidget, string> = {
  shop: "Shop",
  path: "Build",
  skill: "Skills",
  threats: "Enemy",
  augments: "Augments",
  power: "Team power",
  farm: "Farming",
  stats: "Stats",
};

type KeyHint = [combo: string, does: string];

interface CardProps {
  keys?: KeyHint[];
  hud: HudSettings;
  model: HudModel;
  hotkey?: string;
  /** Settings preview: normal flow, fixed base size. */
  inline?: boolean;
  editing?: boolean;
  panelRef?: Ref<HTMLDivElement>;
  toolbar?: ReactNode;
  /** Shown at the top of the panel (e.g. "Dead · 12s · shop now"). */
  banner?: ReactNode;
  resizeHandle?: ReactNode;
  onPointerDown?: (e: ReactPointerEvent) => void;
  onPointerMove?: (e: ReactPointerEvent) => void;
  onPointerUp?: (e: ReactPointerEvent) => void;
  onPointerCancel?: (e: ReactPointerEvent) => void;
}

/** The mini HUD panel, positioned over the game by its free-space fractions (or inline). */
export function HudCard({
  hud,
  model,
  hotkey,
  inline = false,
  editing = false,
  panelRef,
  toolbar,
  banner,
  resizeHandle,
  keys,
  ...handlers
}: CardProps) {
  if (!editing && !hudHasContent(hud, model)) return null;
  const c = hud.compact;
  const { x, y } = hudFrac(hud);
  const hudScale = useLayer((s) => s.view?.hudScale);
  const style = {
    "--hud-scale": String(hud.scale),
    "--hud-a": String(hud.opacity),
    "--fx": String(x),
    "--fy": String(y),
    "--dock": besideItemsCss(hud, hudScale),
  } as CSSProperties;
  const cls = [
    "nl-hud",
    c && "nl-compact",
    hud.slim && !c && "nl-slim",
    hud.collapsed && "nl-collapsed",
    hud.x === null && !inline && (besideItems(hud) ? "nl-dock" : "nl-preset"),
    inline && "nl-hud-inline",
    editing && "nl-hud-editing",
  ]
    .filter(Boolean)
    .join(" ");

  if (hud.collapsed)
    return (
      <div ref={panelRef} className={cls} style={style} {...handlers}>
        {toolbar}
        <Pill model={model} />
        {resizeHandle}
      </div>
    );

  const slim = hud.slim && !c;
  const sections = hud.order
    .filter((w) => hud[WIDGET_FLAG[w]] && widgetHasContent(w, model, slim))
    .map((w) => [w, renderWidget(w, model, c, hud)] as const)
    .filter(([, el]) => el);

  return (
    <TipsContext.Provider value={hud.showTips}>
      <SlimContext.Provider value={slim}>
      <div ref={panelRef} className={cls} style={style} {...handlers}>
        {toolbar}
        {banner}
        {!c && !slim && <Head model={model} />}
        {sections.map(([key, el]) => (
          <section
            key={key}
            className={`nl-sec nl-sec-${key}`}
            aria-label={t(WIDGET_LABEL[key])}
          >
            {el}
          </section>
        ))}
        {keys && !c && (
          <div className="nl-keys">
            {keys.map(([combo, does]) => combo && (
              <span key={does}>
                <b>{keyLabel(combo)}</b> {t(does)}
              </span>
            ))}
          </div>
        )}
        {hud.showHint && hotkey && !c && !slim && (
          <div className="nl-hint">
            <span className="nl-kbd">{keyLabel(hotkey)}</span>
            <span>{t("opens the app")}</span>
          </div>
        )}
        {resizeHandle}
      </div>
      </SlimContext.Provider>
    </TipsContext.Provider>
  );
}

function renderWidget(w: HudWidget, m: HudModel, c: boolean, hud: HudSettings): ReactNode {
  switch (w) {
    case "shop":
      return <ShopWidget m={m} c={c} />;
    case "path":
      return <PathWidget m={m} c={c} />;
    case "skill":
      return m.skill || m.stack || m.aphelios ? (
        <>
          {m.skill && <SkillWidget s={m.skill} c={c} />}
          {m.stack && <StackGoalRow s={m.stack} c={c} />}
          {m.aphelios && <ApheliosRow w={m.aphelios} c={c} />}
        </>
      ) : null;
    case "threats":
      return <ThreatWidget m={m} c={c} />;
    case "augments":
      return <AugmentWidget m={m} c={c} />;
    case "power":
      return m.power ? <PowerWidget p={m.power} c={c} /> : null;
    case "farm":
      return m.farm ? <FarmWidget f={m.farm} c={c} /> : null;
    case "stats":
      return m.stats.length ? <StatsWidget m={m} bench={hud.bench} levelUp={!hud.showSkillOrder} /> : null;
  }
}

/** "Show tips" (Settings): shop tips, why an item is suggested, the phase label. */
const TipsContext = createContext(false);
/** Slim look: no header / titles, skills only when a point is waiting. */
const SlimContext = createContext(false);

function Head({ model }: { model: HudModel }) {
  const showTips = useContext(TipsContext);
  return (
    <div className="nl-hud-head">
      {model.champion && (
        <Icon
          src={model.champion.icon}
          name={model.champion.name}
          className="nl-champ"
        />
      )}
      {model.phaseLabel && showTips && (
        <span className="nl-phase">{te(model.phaseLabel)}</span>
      )}
      {model.gold !== undefined && (
        <span className="nl-head-gold">
          <Coin />
          {model.gold.toLocaleString("en-US")}
        </span>
      )}
    </div>
  );
}

function Pill({ model }: { model: HudModel }) {
  const pick = model.picks?.top[0];
  if (pick)
    return (
      <div className="nl-pill">
        <Icon src={pick.icon} name={pick.name} className="nl-pill-icon" />
        <span className={`nl-pill-text ${pick.affordable ? "nl-ok" : ""}`}>{fmtGold(pick.remaining)}</span>
      </div>
    );
  const next = model.next;
  // The finished item first (not its components); the shop's buy / save only without one.
  const buy = next ? undefined : model.shop?.buyNow[0];
  const save = next ? undefined : model.shop?.saveFor;
  const icon = next
    ? { src: next.item.icon, name: next.item.name }
    : buy
      ? { src: buy.icon, name: buy.name }
      : save
        ? { src: save.icon, name: save.name }
        : undefined;
  const text = next
    ? next.affordable
      ? t("Buy")
      : next.goldUnknown
        ? t("Next")
        : `−${fmtGold(next.missingGold)}`
    : buy
      ? t("Buy")
      : save
        ? `−${fmtGold(save.need)}`
        : "";
  const ok = next ? next.affordable : buy ? buy.affordable !== false : false;
  const lvl = model.skill?.levelUp;
  return (
    <div className="nl-pill">
      {icon && (
        <Icon src={icon.src} name={icon.name} className="nl-pill-icon" />
      )}
      <span className={`nl-pill-text ${ok ? "nl-ok" : ""}`}>{text}</span>
      {lvl && <span className={`nl-key`}>{lvl}</span>}
    </div>
  );
}

function ShopWidget({ m, c }: { m: HudModel; c: boolean }) {
  const showTips = useContext(TipsContext);
  const slim = useContext(SlimContext);
  const shop = m.shop;
  if (m.picks) return <PicksPanel picks={m.picks} build={m.build} compact={c} />;
  // The finished item you're building toward, alone — not the components that build into it.
  // The shop's buy / save list only shows when there's no next item (e.g. a full build).
  if (shop && !m.next) {
    const save = shop.saveFor;
    const haveGold = m.gold;
    const progress =
      save && haveGold !== undefined
        ? Math.min(1, Math.max(0, haveGold / (haveGold + save.need)))
        : undefined;
    if (c)
      return (
        <div className="nl-shop-c">
          {shop.buyNow.map((b, i) => (
            <div key={i} className="nl-icon-wrap" title={b.name}>
              <Icon src={b.icon} name={b.name} />
              <span className="nl-gold-pill nl-ok">{label("BUY")}</span>
            </div>
          ))}
          {save && (
            <div className="nl-icon-wrap" title={save.name}>
              <Icon src={save.icon} name={save.name} />
              <span className="nl-gold-pill">−{fmtGold(save.need)}</span>
            </div>
          )}
        </div>
      );
    return (
      <div className="nl-shop">
        {shop.buyNow.length > 0 && (
          <>
            <div className="nl-row-head">
              <span className="nl-label">{label("BUY NOW")}</span>
            </div>
            {shop.buyNow.map((b, i) => (
              <div key={i} className="nl-buy">
                <Icon src={b.icon} name={b.name} />
                <div className="nl-buy-body">
                  <div className="nl-buy-top">
                    <span className="nl-buy-name">{b.name}</span>
                    <span
                      className={`nl-cost ${b.affordable === false ? "" : "nl-ok"}`}
                    >
                      {b.cost.toLocaleString("en-US")}
                    </span>
                  </div>
                  {b.reason && showTips && (
                    <div className="nl-reason-line">{te(b.reason)}</div>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
        {save && (
          <div className="nl-save">
            <Icon src={save.icon} name={save.name} className="nl-save-icon" />
            <div className="nl-buy-body">
              <div className="nl-buy-top">
                <span className="nl-save-label">
                  {!slim && <><span className="nl-label">{label("SAVE FOR")}</span>{" "}</>}
                  <span className="nl-buy-name">{save.name}</span>
                </span>
                <span className="nl-cost" title={slim ? `${save.need.toLocaleString("en-US")} gold to go` : undefined}>
                  {slim ? `−${save.need.toLocaleString("en-US")}` : tf("{gold} more", { gold: save.need.toLocaleString("en-US") })}
                </span>
              </div>
              {progress !== undefined && (
                <div className="nl-bar">
                  <i style={{ width: `${progress * 100}%` }} />
                </div>
              )}
            </div>
          </div>
        )}
        {shop.tip && showTips && <div className="nl-tip">{te(shop.tip)}</div>}
      </div>
    );
  }
  const next = m.next;
  if (!next) return null;
  if (c)
    return (
      <div className="nl-next">
        <div className={`nl-icon-wrap ${next.augment ? "nl-aug-mark" : ""}`} title={next.augment}>
          <Icon src={next.item.icon} name={next.item.name} />
        </div>
        <span className={`nl-gold-pill ${next.affordable ? "nl-ok" : ""}`}>
          {next.affordable
            ? label("BUY")
            : next.goldUnknown
              ? label("NEXT")
              : `−${fmtGold(next.missingGold)}`}
        </span>
      </div>
    );
  return (
    <div className={`nl-next ${next.affordable ? "is-ready" : ""}`}>
      <Icon src={next.item.icon} name={next.item.name} />
      <div className="nl-next-body">
        <div className="nl-label">{next.affordable ? label("BUY NOW") : label("NEXT ITEM")}</div>
        <div className="nl-next-name">{next.item.name}</div>
        <div className={`nl-price ${next.affordable ? "is-ready" : ""}`}>
          <i />
          {next.affordable
            ? tf("{gold}g · you can afford it", { gold: next.costLeft.toLocaleString("en-US") })
            : next.goldUnknown
              ? t("Next shop round")
              : tf("{gold}g missing", { gold: next.missingGold.toLocaleString("en-US") })}
        </div>
        {next.augment && <AugmentLine augment={next.augment} quest={m.quest} />}
      </div>
    </div>
  );
}

/** Under the next item: the augment that put it there, with the quest's progress when it's a quest item. */
function AugmentLine({ augment, quest }: { augment: string; quest?: HudModel["quest"] }) {
  const q = quest && quest.augment === augment ? quest : undefined;
  return (
    <div className="nl-iaug" title={q ? `${q.augment} → ${te(q.reward)}` : augment}>
      <span className="nl-iaug-gem" aria-hidden="true" />
      <span className="nl-iaug-name">{augment}</span>
      {q && <span className="nl-iaug-count">{tf("quest {have}/{total}", { have: q.have, total: q.total })}</span>}
    </div>
  );
}

function PathWidget({ m, c }: { m: HudModel; c: boolean }) {
  const owned = m.path.filter((p) => p.owned).length;
  return (
    <div>
      {!c && (
        <div className="nl-row-head">
          <span className="nl-label">{label("CORE BUILD")}</span>
          <span className="nl-count">
            {owned}/{m.path.length}
          </span>
        </div>
      )}
      <div className="nl-path">
        {m.path.map((p, i) => (
          <div
            key={`${p.item.id}-${i}`}
            className={`nl-slot ${p.owned ? "nl-owned" : ""} ${p.next ? "nl-is-next" : ""} ${p.augment ? "nl-aug-mark" : ""}`}
            title={p.built ? `${p.item.name} · ${t("You built this")}` : p.item.name}
          >
            <Icon src={p.item.icon} name={p.item.name} />
            {p.owned && <Check />}
          </div>
        ))}
      </div>
    </div>
  );
}

function ApheliosRow({ w, c }: { w: ApheliosWeapon; c: boolean }) {
  const info = APHELIOS_INFO[w];
  return (
    <div
      className="nl-aph"
      title={`${w}: ${info.role}. ${t("pairs:")} ${info.pairs.join(", ")}. ${t("League only shares your main-hand weapon with apps.")}`}
    >
      {!c && <span className="nl-label">{label("MAIN")}</span>}
      <span className="nl-aph-gun" style={{ color: info.color }}>
        ● {w}
      </span>
      {!c && (
        <span className="nl-aph-pairs">
          {t("pairs:")}{" "}
          {info.pairs.map((p) => (
            <span key={p} style={{ color: APHELIOS_INFO[p].color }}>
              {p}{" "}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

function StackGoalRow({
  s,
  c,
}: {
  s: NonNullable<HudModel["stack"]>;
  c: boolean;
}) {
  return (
    <div
      className="nl-stack"
      title={`${s.name}: ${s.stacks} · ${s.unlock}. ${t("A rough pace: your real stacks aren't visible to the app.")}`}
    >
      {!c && <span className="nl-label">{label("STACKS")}</span>}
      <span className="nl-stack-goal">
        <b>{s.stacks}</b>
        {!c && (
          <span>
            {tf(s.late ? "(was due ~{n}:00)" : "by ~{n}:00", { n: s.by })}
          </span>
        )}
      </span>
      {!c && <span className="nl-stack-unlock">{s.unlock}</span>}
    </div>
  );
}

const SKILL_KEYS: SkillKey[] = ["Q", "W", "E", "R"];

/**
 * Q W E R with your points, the ability to level next highlighted: strongly with "Level up" when a
 * point is waiting, softly as "next" otherwise (before the game: your first skill).
 */
function SkillWidget({
  s,
  c,
}: {
  s: NonNullable<HudModel["skill"]>;
  c: boolean;
}) {
  const hot = s.levelUp;
  const maxRanks = s.maxRanks ?? skillRules().max;
  const soft = hot ? undefined : (s.upcoming?.key ?? s.start[0]);
  const slim = useContext(SlimContext);
  const AbilityTip = hudTips.ability;
  if (slim && !c) {
    if (!hot) return null;
    return (
      <div className="nl-skill">
        <span className="nl-label nl-label-ok">{label("LEVEL UP")}</span>
        <span className="nl-ab nl-ab-hot">
          <span className="nl-ab-key">{hot}</span>
        </span>
        {s.pending > 1 && <span className="nl-pending">+{s.pending - 1}</span>}
      </div>
    );
  }
  return (
    <div className="nl-skill">
      {!c && (
        <span className={`nl-label ${hot ? "nl-label-ok" : ""}`}>
          {hot ? label("LEVEL UP") : label("NEXT")}
        </span>
      )}
      <span className="nl-abilities">
        {SKILL_KEYS.map((k) => {
          const rank = s.ranks?.[k];
          const cls = k === hot ? "nl-ab-hot" : k === soft ? "nl-ab-soft" : "";
          return (
            <AbilityTip key={k} k={k}>
              <span className={`nl-ab ${cls}`}>
                <span className="nl-ab-key">{k}</span>
                {rank !== undefined && (
                  <span className="nl-ab-pips" aria-label={`${k} ${rank}/${maxRanks[k]}`}>
                    {Array.from({ length: maxRanks[k] }, (_, i) => (
                      <i key={i} className={i < rank ? "on" : ""} />
                    ))}
                  </span>
                )}
              </span>
            </AbilityTip>
          );
        })}
      </span>
      {hot && s.pending > 1 && (
        <span className="nl-pending">+{s.pending - 1}</span>
      )}
      {!hot && !c && s.upcoming && (
        <span className="nl-label">{tf("at level {n}", { n: s.upcoming.level })}</span>
      )}
    </div>
  );
}

function ThreatWidget({ m, c }: { m: HudModel; c: boolean }) {
  const d = m.damage;
  return (
    <div className="nl-threats">
      {d && (
        <div>
          {!c && (
            <div className="nl-row-head">
              <span className="nl-label">{label("ENEMY DAMAGE")}</span>
              <span className="nl-split-legend">
                <span className="nl-ad">AD {pct(d.ad)}</span>
                <span className="nl-ap">AP {pct(d.ap)}</span>
                {d.tru >= 0.04 && (
                  <span className="nl-tru">{t("True||short")} {pct(d.tru)}</span>
                )}
              </span>
            </div>
          )}
          <div
            className="nl-split-bar"
            title={`${t("Physical")} ${pct(d.ad)} · ${t("Magic")} ${pct(d.ap)} · ${t("True")} ${pct(d.tru)}`}
          >
            <i className="nl-ad" style={{ flexGrow: d.ad }} />
            <i className="nl-ap" style={{ flexGrow: d.ap }} />
            {d.tru > 0 && <i className="nl-tru" style={{ flexGrow: d.tru }} />}
          </div>
        </div>
      )}
      {m.threats.length > 0 && (
        <div className="nl-flags">
          {m.threats.map((t) => (
            <span
              key={t.key}
              className={`nl-flag nl-t-${threatLevel(t.value)}`}
              title={`${tx(t.label)}: ${tx(THREAT_ANSWER[t.key])}`}
            >
              <i />
              <b>{tx(SHORT_THREAT[t.key])}</b>
              {!c && <small>{tx(THREAT_ANSWER[t.key])}</small>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The Minimal look: one small table — your number against the game average or your own champion
 * average (green ahead, red behind), plus your next buy and the skill to level when there is one.
 * Simple: your number and an arrow. Standard: you / avg. Detailed: you / avg / difference.
 */
function StatsWidget({ m, bench, levelUp }: { m: HudModel; bench: HudBench; levelUp: boolean }) {
  // The finished item you're building toward, not the component that leads to it: its price when
  // you can buy it, else the gold still missing. A shop buy only when there's no item to aim for.
  const n = m.next;
  const buy = m.canShop === false || m.picks ? undefined : n
    ? { name: n.item.name, icon: n.item.icon, cost: n.affordable || n.goldUnknown ? n.costLeft.toLocaleString("en-US") : tf("{gold} more", { gold: n.missingGold.toLocaleString("en-US") }), affordable: n.affordable, augment: n.augment }
    : m.shop?.buyNow[0];
  const augment = buy && "augment" in buy ? buy.augment : undefined;
  const quest = augment && m.quest?.augment === augment ? m.quest : undefined;
  const lvl = levelUp && m.skill?.pending ? m.skill.levelUp : undefined;
  const rows = m.stats.filter((r) => bench[r.key] !== false);
  const mode = bench.mode;
  const champ = rows.some((r) => r.champ);
  // Comparing with your champion average, but some rows had too few games: those use the game's.
  const starred = (r: HudStat) => champ && !!r.avg && !r.champ;
  const vs = champ ? t("your avg") : t("avg");
  const heads = mode === "simple" ? [t(champ ? "vs your avg" : "vs avg")] : mode === "detailed" ? [t("you"), vs, "±"] : [t("you"), vs];
  const note = bench.compare === "champion" && m.statsVs
    ? champ
      ? [tf("vs your {n} {champ} games", { n: m.statsVs.games, champ: m.statsVs.champion }), ...(rows.some(starred) ? [`* ${t("game avg")}`] : [])]
      : [tf("game avg · {n}+ games on {champ} needed", { n: 3, champ: m.statsVs.champion })]
    : undefined;
  return (
    <div className={`nl-stats nl-stats-${mode}`}>
      <div className="nl-stats-row nl-stats-head">
        {heads.map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.key} className="nl-stats-row" data-stat={r.key}>
          <span className="nl-stats-label">
            {t(STAT_LABEL[r.key])}
            {starred(r) && <span className="nl-stats-star">*</span>}
          </span>
          <b className={`nl-st-${r.avg ? r.tone : "even"}`}>{r.mine}</b>
          {mode === "simple" ? (
            <span className={`nl-stats-arrow nl-st-${r.tone}`} aria-hidden="true">
              {!r.avg ? "" : r.tone === "up" ? "▲" : r.tone === "down" ? "▼" : "•"}
            </span>
          ) : (
            <span className="nl-stats-avg">{r.avg ?? "–"}</span>
          )}
          {mode === "detailed" && <span className={`nl-stats-diff nl-st-${r.tone}`}>{r.diff ?? ""}</span>}
        </div>
      ))}
      {note && (
        <div className="nl-stats-note">
          {note.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      )}
      {(buy || lvl) && (
        <div className="nl-stats-extra">
          {buy && (
            <div className="nl-stats-buy">
              <span className={`nl-stats-buy-wrap ${augment ? "nl-aug-mark" : ""}`} title={augment}>
                <Icon src={buy.icon} name={buy.name} className="nl-stats-buy-icon" />
              </span>
              <span className="nl-stats-buy-body">
                <span className="nl-stats-buy-name">{buy.name}</span>
                <span className={`nl-price ${buy.affordable ? "is-ready" : ""}`}>
                  <i />
                  {label("BUY")} · {buy.cost}
                </span>
              </span>
            </div>
          )}
          {quest && (
            <div className="nl-stats-line nl-stats-quest" title={`${quest.augment} → ${te(quest.reward)}`}>
              <span className="nl-iaug-name">{quest.augment}</span>
              <b>
                {quest.have}/{quest.total}
              </b>
            </div>
          )}
          {lvl && (
            <div className="nl-stats-line">
              <span>{label("LEVEL UP")}</span>
              <span className="nl-key">{lvl}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const STAT_LABEL: Record<BenchKey, string> = { csm: "CS/min", gpm: "Gold/min", kp: "KP", kda: "KDA", vis: "Vision" };

/** Your CS per minute (scoreboard), colored against the role target on the Rift. */
function FarmWidget({ f, c }: { f: FarmPace; c: boolean }) {
  const title = f.target
    ? `${f.cs} CS · ${f.perMin} per minute (target ${f.target}+)`
    : `${f.cs} CS · ${f.perMin} per minute`;
  return (
    <div className="nl-farm nl-line" title={title}>
      {!c && <span className="nl-label">{t("CS/min")}</span>}
      <b className={`nl-farm-rate${f.tone ? ` nl-farm-${f.tone}` : ""}`}>
        {f.perMin.toFixed(1)}
      </b>
      {!c && <span className="nl-farm-cs">{f.cs} CS</span>}
      {!c && f.target !== undefined && (
        <span className="nl-farm-goal">
          {tx("goal")} {f.target}+
        </span>
      )}
    </div>
  );
}

/** One line of scoreboard information: team item-gold diff and your lane's (no prompts). */
function PowerWidget({ p, c }: { p: HudPower; c: boolean }) {
  const tone = (d: number) =>
    Math.abs(d) < 300 ? "nl-pw-even" : d > 0 ? "nl-pw-up" : "nl-pw-down";
  const fmt = (d: number) =>
    Math.abs(d) < 300
      ? t("even")
      : `${d > 0 ? "+" : "−"}${fmtGold(Math.abs(Math.round(d)))}`;
  const next = p.spike?.next;
  const close = p.spike?.enemyClose.length ?? 0;
  return (
    <div className="nl-power" title="Item gold difference from the scoreboard (your side − enemy side)">
      <div className="nl-line">
        {!c && <span className="nl-label">{label("ITEM GOLD")}</span>}
        {p.team !== undefined && (
          <span className="nl-pw">
            <small>{tx("Team")}</small>
            <b className={tone(p.team)}>{fmt(p.team)}</b>
          </span>
        )}
        {p.lane && (
          <span className="nl-pw" title={`${p.lane.label} vs ${p.lane.vs}`}>
            <small>{p.lane.label}</small>
            <b className={tone(p.lane.diff)}>{fmt(p.lane.diff)}</b>
          </span>
        )}
      </div>
      {next && (
        <div className="nl-line">
          <span className="nl-label">{t("Next spike")}</span>
          {!c && <span className="nl-line-name">{next.name}</span>}
          <b>{fmtGold(next.need)}</b>
        </div>
      )}
      {close > 0 && (
        <div className="nl-line">
          <span className="nl-label">{t("Enemy")}</span>
          <span>{c ? close : `${close} ${t(close > 1 ? "items almost done" : "item almost done")}`}</span>
        </div>
      )}
    </div>
  );
}

function AugmentWidget({ m, c }: { m: HudModel; c: boolean }) {
  const AugmentTip = hudTips.augment;
  return (
    <div className="nl-augs">
      {!c && <span className="nl-label">{label("AUGMENTS")}</span>}
      <div className="nl-aug-list">
        {m.augments.map((a) => (
          <AugmentTip key={a.name} name={a.name}>
            <span className={`nl-aug nl-r-${a.rarity ?? "silver"}`}>
              <i />
              {c ? initialsOf(a.name) : a.name}
            </span>
          </AugmentTip>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ bits

const pct = (v: number) => `${Math.round(v * 100)}%`;

function fmtGold(n: number): string {
  return n >= 1000
    ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`
    : String(n);
}

function Check() {
  return (
    <svg className="nl-check" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="7.5" />
      <path d="M4.6 8.3l2.2 2.2 4.6-4.8" />
    </svg>
  );
}

function Coin() {
  return (
    <svg className="nl-coin" viewBox="0 0 12 12" aria-hidden="true">
      <circle cx="6" cy="6" r="5" />
      <path d="M6 3.2v5.6M4.4 4.6h3.2" />
    </svg>
  );
}

/**
 * Respawn timer that counts down smoothly. The game's data only arrives every ~1.5 s, so the
 * timer runs on its own clock and only re-syncs when the game's value drifts from it.
 */
function RespawnCountdown({ seconds }: { seconds: number }) {
  const endAt = useRef(0);
  const lastSeen = useRef<number | null>(null);
  const [, tick] = useState(0);
  // Only a new value from the game can re-sync the clock: on the first value, or when the game
  // disagrees by more than a second (poll lag stays within that; a new death doesn't).
  if (seconds !== lastSeen.current) {
    lastSeen.current = seconds;
    const now = performance.now();
    if (!endAt.current || Math.abs((endAt.current - now) / 1000 - seconds) > 1.1) endAt.current = now + seconds * 1000;
  }
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 200);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((endAt.current - performance.now()) / 1000));
  return <span className="tnum">{left}s</span>;
}
