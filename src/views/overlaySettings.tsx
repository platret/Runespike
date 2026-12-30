import { t, tf } from "../i18n";
import { MODE_LABEL, actions, effectiveMode, getState, useApp, type Settings } from "../app/store";
import { isTauri, setHudPreview, setMatchWindow } from "../bridge";
import { Kbd, Segmented, Toggle } from "../ui/controls";
import { Icon } from "../ui/icons";
import type { BenchKey } from "../engine/benchmark";
import {
  BAR,
  HUD_DEFAULTS,
  HUD_HOVER_OPACITY,
  HUD_IDLE_OPACITY,
  HUD_OPACITY,
  HUD_POSITIONS,
  WIDGET_FLAG,
  activeHudPreset,
  handBar,
  hudOf,
  hudPreset,
  isAutoBar,
  moveWidget,
  type BenchMode,
  type HudBench,
  type HudPosition,
  type HudPreset,
  type HudSettings,
  type HudWidget,
} from "./hudSettings";
import { PICK_DETECTION, SHOP_DETECTION } from "./overlaysModel";
import { ActionRow, RangeRow, Row, ToggleRow, openSettingsSection, useDebounced, type SettingsSection } from "./settingsUi";
import "./settings.css";

export const update = (patch: Partial<Settings>) => void actions.updateSettings(patch);
const updateHud = (patch: Partial<HudSettings>) => void actions.updateSettings({ hud: { ...hudOf(getState().settings), ...patch } });
export const updateBadges = (patch: Partial<HudSettings["layout"]["badges"]>) => {
  const h = hudOf(getState().settings);
  updateHud({ layout: { ...h.layout, badges: { ...h.layout.badges, ...patch } } });
};
const updateBench = (patch: Partial<HudBench>) => updateHud({ bench: { ...hudOf(getState().settings).bench, ...patch } });

export function openSettings(section: SettingsSection) {
  openSettingsSection(section);
  actions.setTab("settings");
}

const useHud = () => hudOf(useApp((s) => s.settings));

export const pct0 = (v: number) => `${Math.round(v * 100)}%`;
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;

const SIZES = [
  { value: "0.85", label: "S" },
  { value: "1", label: "M" },
  { value: "1.2", label: "L" },
];

export function useHudOpacity() {
  return useDebounced(useHud().opacity, (opacity) => updateHud({ opacity }), 150);
}

export function PanelToggleRow() {
  const on = useApp((s) => s.settings.hudEnabled);
  const key = useApp((s) => s.settings.hotkeyHud);
  return <ToggleRow checked={on} onChange={(v) => update({ hudEnabled: v })} title="Show in game" hint={key ? <>{t("Turn it on and off with")} <Kbd>{key}</Kbd></> : undefined} />;
}

export function PanelSizeRow() {
  const { scale } = useHud();
  const value = String(scale);
  const options = SIZES.some((s) => s.value === value) ? SIZES : [...SIZES, { value, label: pct0(scale) }];
  return (
    <Row title="Size">
      <Segmented label={t("Size")} options={options} value={value} onChange={(v) => updateHud({ scale: Number(v) })} />
    </Row>
  );
}

const CORNERS: HudPosition[] = ["top-left", "top-right", "bottom-left", "bottom-right", "items"];

export function PanelCornerRow() {
  const hud = useHud();
  const free = hud.x !== null || !CORNERS.includes(hud.position);
  return (
    <Row title="Corner" hint={free ? "You moved it to your own spot." : undefined}>
      <span className="ov-corners" role="group" aria-label={t("Corner")}>
        {CORNERS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={!free && hud.position === c}
            aria-label={t(HUD_POSITIONS.find((p) => p.value === c)!.label)}
            title={t(HUD_POSITIONS.find((p) => p.value === c)!.label)}
            className={`ov-corner is-${c}`}
            onClick={() => updateHud({ position: c, x: null, y: null })}
          />
        ))}
      </span>
    </Row>
  );
}

export function PanelOpacityRow({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return <RangeRow title="Background" hint="Text stays solid." value={value} min={HUD_OPACITY.min} max={HUD_OPACITY.max} step={0.01} format={pct0} onChange={onChange} />;
}

export function FullViewRow() {
  const on = useApp((s) => s.settings.hudBig);
  const key = useApp((s) => s.settings.hotkeyBig);
  const { showCounter } = useHud();
  return (
    <>
      <Row title="Full view while held" hint="Adds reasons, more options and the enemy team.">
        <button type="button" className="ov-key" onClick={() => openSettings("hotkeys")} title={t("Change the key in Settings")} aria-label={`${t("Change the key in Settings")}: ${key || t("Not set")}`}>
          <Kbd>{key}</Kbd>
        </button>
        <Toggle checked={on} onChange={(v) => update({ hudBig: v })} ariaLabel={t("Full view while held")} />
      </Row>
      {on && <ToggleRow sub checked={showCounter} onChange={(v) => updateHud({ showCounter: v })} title="How to counter your lane opponent" hint="What to dodge and when to go in" />}
    </>
  );
}

const WIDGETS: Record<HudWidget, { label: string; hint: string }> = {
  shop: { label: "Items to buy", hint: "Your next items, the price and why" },
  path: { label: "Core build", hint: "Your six items, the next one marked" },
  skill: { label: "Skill order", hint: "The ability to level next" },
  threats: { label: "Enemy damage", hint: "AD and AP split, healing, tanks" },
  augments: { label: "Your augments", hint: "Mayhem and Arena" },
  stats: { label: "Stats table", hint: "You against the average" },
  farm: { label: "Farming", hint: "CS per minute" },
  power: { label: "Team gold", hint: "Item gold, your team and your lane" },
};

function LookRow() {
  const look = activeHudPreset(useHud()) ?? "custom";
  return (
    <Row title="Start from" stack>
      <Segmented<HudPreset | "custom">
        label={t("Start from")}
        value={look}
        onChange={(p) => p !== "custom" && updateHud(hudPreset(p))}
        options={[
          { value: "standard", label: "Items" },
          { value: "minimal", label: "Stats" },
          { value: "full", label: "Everything" },
          ...(look === "custom" ? [{ value: "custom" as const, label: "Custom" }] : []),
        ]}
      />
    </Row>
  );
}

function shiftWidget(order: HudWidget[], w: HudWidget, dir: -1 | 1, past: HudWidget): HudWidget[] {
  const crossed = (o: HudWidget[]) => (o.indexOf(w) - o.indexOf(past)) * dir > 0;
  let next = order;
  while (!crossed(next)) next = moveWidget(next, w, dir);
  return next;
}

function WidgetRow({ w, hud, shown }: { w: HudWidget; hud: HudSettings; shown: HudWidget[] }) {
  const name = t(WIDGETS[w].label);
  const at = shown.indexOf(w);
  const arrow = (dir: -1 | 1) => {
    const past = shown[at + dir];
    return (
      <button
        type="button"
        className="icon-btn ov-move"
        disabled={!past}
        aria-label={tf(dir < 0 ? "Move {name} up" : "Move {name} down", { name })}
        onClick={() => past && updateHud({ order: shiftWidget(hud.order, w, dir, past) })}
      >
        <Icon name={dir < 0 ? "chevronUp" : "chevronDown"} size={16} />
      </button>
    );
  };
  return (
    <Row title={WIDGETS[w].label} hint={WIDGETS[w].hint}>
      {at >= 0 && shown.length > 1 && (
        <span className="ov-moves">
          {arrow(-1)}
          {arrow(1)}
        </span>
      )}
      <Toggle checked={at >= 0} onChange={(v) => updateHud({ [WIDGET_FLAG[w]]: v })} ariaLabel={name} />
    </Row>
  );
}

const STATS: Array<{ key: BenchKey; title: string; hint?: string }> = [
  { key: "csm", title: "CS per minute" },
  { key: "gpm", title: "Gold per minute" },
  { key: "kp", title: "Kill participation" },
  { key: "kda", title: "KDA" },
  { key: "vis", title: "Vision per minute", hint: "Against your own games only" },
];

function StatsRows() {
  const { bench } = useHud();
  return (
    <>
      <Row title="Detail" stack sub>
        <Segmented<BenchMode>
          label={t("Detail")}
          value={bench.mode}
          onChange={(mode) => updateBench({ mode })}
          options={[
            { value: "simple", label: "Arrows" },
            { value: "standard", label: "Average" },
            { value: "detailed", label: "Difference" },
          ]}
        />
      </Row>
      <Row title="Compare with" stack sub hint={bench.compare === "champion" ? "Your average on this champion, from 3 games on." : "The average of the other players in this game."}>
        <Segmented<HudBench["compare"]>
          label={t("Compare with")}
          value={bench.compare}
          onChange={(compare) => updateBench({ compare })}
          options={[
            { value: "game", label: "This game" },
            { value: "champion", label: "Your champion" },
          ]}
        />
      </Row>
      {STATS.map((r) => (
        <ToggleRow key={r.key} sub checked={bench[r.key]} onChange={(v) => updateBench({ [r.key]: v })} title={r.title} hint={r.hint} />
      ))}
    </>
  );
}

export function PanelContents() {
  const hud = useHud();
  const key = useApp((s) => s.settings.hotkeyToggle);
  const shown = hud.order.filter((w) => hud[WIDGET_FLAG[w]]);
  return (
    <>
      <LookRow />
      {hud.order.flatMap((w) => [<WidgetRow key={w} w={w} hud={hud} shown={shown} />, w === "stats" && hud.showStats && <StatsRows key="stats-rows" />])}
      <ToggleRow checked={hud.showTips} onChange={(v) => updateHud({ showTips: v })} title="Shop tips" hint="The game phase and why to buy, in ARAM modes" />
      <ToggleRow checked={hud.compact} onChange={(v) => updateHud({ compact: v })} title="Icons only" hint="A narrow strip without names" />
      <ToggleRow checked={hud.collapsed} onChange={(v) => updateHud({ collapsed: v })} title="Shrink to one item" hint="Just the next item and its price" />
      <ToggleRow checked={hud.showHint} onChange={(v) => updateHud({ showHint: v })} title="Shortcut reminder" hint={<>{t("Shows")} <Kbd>{key}</Kbd> {t("under the panel")}</>} />
    </>
  );
}

function HudFadeRows() {
  const hud = useHud();
  const shopDetect = useApp((s) => s.settings.shopDetect);
  const [hoverOpacity, setHoverOpacity] = useDebounced(hud.hoverOpacity, (v) => updateHud({ hoverOpacity: v }), 150);
  const [idleOpacity, setIdleOpacity] = useDebounced(hud.idleOpacity, (v) => updateHud({ idleOpacity: v }), 150);
  return (
    <>
      <ToggleRow checked={hud.idleDim} onChange={(v) => updateHud({ idleDim: v })} title="Fade during play" hint="Back in full when you can buy, or while you're dead" />
      {hud.idleDim && <RangeRow sub title="Faded to" value={idleOpacity} min={HUD_IDLE_OPACITY.min} max={HUD_IDLE_OPACITY.max} step={0.05} format={pct0} onChange={setIdleOpacity} />}
      {hud.idleDim && <ToggleRow sub checked={hud.hoverWake} onChange={(v) => updateHud({ hoverWake: v })} title="Show when pointed at" />}
      {hud.idleDim && <ToggleRow sub checked={shopDetect} onChange={(v) => update({ shopDetect: v })} title={SHOP_DETECTION.title} hint={SHOP_DETECTION.desc} />}
      <Row title="Mouse over the panel" stack>
        <Segmented<HudSettings["hoverMode"]>
          label={t("Mouse over the panel")}
          value={hud.hoverMode}
          onChange={(hoverMode) => updateHud({ hoverMode })}
          options={[
            { value: "off", label: "Keep it" },
            { value: "fade", label: "Fade it" },
            { value: "hide", label: "Hide it" },
          ]}
        />
      </Row>
      {hud.hoverMode === "fade" && <RangeRow sub title="Faded to" value={hoverOpacity} min={HUD_HOVER_OPACITY.min} max={HUD_HOVER_OPACITY.max} step={0.05} format={pct0} onChange={setHoverOpacity} />}
    </>
  );
}

export function PanelBehavior() {
  const { deathShop } = useHud();
  const perMode = useApp((s) => s.settings.hudPerMode);
  return (
    <>
      <HudFadeRows />
      <ToggleRow checked={deathShop} onChange={(v) => updateHud({ deathShop: v })} title="Items first while you're dead" hint="Opens in full until you respawn" />
      <ToggleRow
        checked={perMode}
        onChange={(v) => update({ hudPerMode: v, ...(v ? {} : { hudByMode: {} }) })}
        title="Separate setup per mode"
        hint={perMode ? tf("You're changing the {mode} setup.", { mode: MODE_LABEL[effectiveMode(getState())] }) : "Rift, ARAM, Mayhem and Arena each keep their own"}
      />
      <ActionRow title="Start over" hint="Size, place, contents and fading" label="Reset" onClick={() => update({ hud: { ...HUD_DEFAULTS, order: [...HUD_DEFAULTS.order] } })} />
    </>
  );
}

export function PickRows() {
  const { pickReminder } = useHud();
  const detectPicks = useApp((s) => s.settings.detectPicks);
  const grades = useApp((s) => s.settings.autoDetectAugments);
  return (
    <>
      <ToggleRow checked={detectPicks} onChange={(v) => update({ detectPicks: v })} title={PICK_DETECTION.title} hint={grades ? PICK_DETECTION.desc : "Only works together with augment grades."} />
      <ToggleRow checked={pickReminder} onChange={(v) => updateHud({ pickReminder: v })} title="Remind me to mark my pick" hint="A short note at the top when augment cards show up" />
    </>
  );
}

export function BadgeRows() {
  const placement = useApp((s) => s.settings.badgePlacement);
  const hud = useHud();
  const [badge, setBadge] = useDebounced(hud.layout.badges.scale, (scale) => updateBadges({ scale }));
  return (
    <>
      <Row title="Place" hint="Above keeps the reroll buttons clear">
        <Segmented<"above" | "below">
          label={t("Place")}
          value={placement}
          onChange={(badgePlacement) => update({ badgePlacement })}
          options={[
            { value: "above", label: "Above cards" },
            { value: "below", label: "Below cards" },
          ]}
        />
      </Row>
      <RangeRow title="Size" value={badge} min={0.75} max={1.5} step={0.05} format={pct0} onChange={setBadge} />
    </>
  );
}

export function AbilityBarRows() {
  const hud = useHud();
  const hudScale = useApp((s) => s.hudScale);
  const auto = isAutoBar(hud);
  const { barX, barY, barGap } = HUD_DEFAULTS;
  return (
    <>
      <Row title="Place" hint="Automatic follows the HUD size set in League">
        <Segmented<"auto" | "hand">
          label={t("Place")}
          value={auto ? "auto" : "hand"}
          onChange={(v) => updateHud(v === "auto" ? { barX, barY, barGap } : handBar(hud, hudScale, window.screen))}
          options={[
            { value: "auto", label: "Automatic" },
            { value: "hand", label: "By hand" },
          ]}
        />
      </Row>
      {!auto && <HandBarRows hud={hud} />}
      {isTauri && (
        <ActionRow title="Line it up in game" hint="Shows all four markers over League while you adjust" label="Show markers" onClick={() => void setHudPreview(true)} />
      )}
    </>
  );
}

function HandBarRows({ hud }: { hud: HudSettings }) {
  const [barX, setBarX] = useDebounced(hud.barX, (v) => updateHud({ barX: v }), 120);
  const [barY, setBarY] = useDebounced(hud.barY, (v) => updateHud({ barY: v }), 120);
  const [barGap, setBarGap] = useDebounced(hud.barGap, (v) => updateHud({ barGap: v }), 120);
  return (
    <>
      <RangeRow title="Left / right" value={barX} min={BAR.x.min} max={BAR.x.max} step={0.001} format={pct1} onChange={setBarX} />
      <RangeRow title="Up / down" value={barY} min={BAR.y.min} max={BAR.y.max} step={0.001} format={pct1} onChange={setBarY} />
      <RangeRow title="Spacing" value={barGap} min={BAR.gap.min} max={BAR.gap.max} step={0.001} format={pct1} onChange={setBarGap} />
    </>
  );
}

export function ChampSelectRow() {
  const full = useApp((s) => s.settings.champSelectFull);
  const elsewhere = useApp((s) => s.secondScreen && s.settings.matchWindow);
  return (
    <Row title="Opens as" hint={elsewhere ? "Your match window opens on the second monitor instead." : full ? "This window, with the full pick helper." : "A slim bar over the client with your best picks."}>
      <Segmented<"compact" | "full">
        label={t("Opens as")}
        value={full ? "full" : "compact"}
        onChange={(v) => update({ champSelectFull: v === "full" })}
        options={[
          { value: "compact", label: "Pick bar" },
          { value: "full", label: "Full window" },
        ]}
      />
    </Row>
  );
}

export function MatchWindowRows() {
  const inGame = useApp((s) => s.settings.matchWindowInGame);
  const key = useApp((s) => s.settings.hotkeyBoard);
  return (
    <>
      <ToggleRow checked={inGame} onChange={(v) => update({ matchWindowInGame: v })} title="Keep it open in game" hint="Everything about the game goes there. The main window stays free for looking things up." />
      <ActionRow title="Open it now" hint={key ? <>{t("Turn it on and off with")} <Kbd>{key}</Kbd></> : "Opens by itself when you have two or more monitors"} label="Open" disabled={!isTauri} onClick={() => void setMatchWindow(true)} />
    </>
  );
}
