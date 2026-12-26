import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  BUILD,
  DEFAULT_SETTINGS,
  DEFAULT_THEME,
  REPO_URL,
  THEME_PRESETS,
  actions,
  getState,
  useApp,
  type Settings,
  type ThemePreset,
  type ThemeSettings,
} from "../app/store";
import { WINDOW_PRESETS, checkUpdate, getAppInfo, getAutostart, isTauri, openDataDir, openUrl, resetWindow, restartApp, setAutostart, setWindowPreset, type AppInfo, type UpdateStatus, type WindowPreset } from "../bridge";
import type { Playstyle } from "../engine/types";
import { LANGUAGES, t, tf, type Lang } from "../i18n";
import { DemoStages } from "../ui/DemoStages";
import { Dropdown } from "../ui/Dropdown";
import { useLeagueClientConnected } from "../ui/ImportToLeague";
import { PageHeader } from "../ui/PageHeader";
import { toast } from "../ui/Toasts";
import { LogoMark } from "../ui/LogoMark";
import { useLeagueWindowMode, useWindowPreset } from "../ui/WindowControls";
import { Empty, Kbd, Segmented, friendlyError } from "../ui/controls";
import { PLAYSTYLES, displayPatch, gold } from "../ui/format";
import { Icon } from "../ui/icons";
import LICENSE_TEXT from "../../LICENSE?raw";
import { DetectionTest, DiagnosticsSection, GamePreviewToggle } from "./Diagnostics";
import { hudOf } from "./hudSettings";
import { pct0, update, updateBadges } from "./overlaySettings";
import { OVERLAYS } from "./overlaysModel";
import { ShortcutsSection } from "./settingsShortcuts";
import { ActionRow, Advanced, Block, Group, RangeRow, Row, SearchingCtx, SectionHead, ToggleRow, onSettingsSection, takePendingSection, useDebounced, type SettingsSection } from "./settingsUi";
import "./settings.css";

const updateTheme = (patch: Partial<ThemeSettings>) => void actions.updateTheme(patch);
const setVar = (k: string, v: string) => document.documentElement.style.setProperty(k, v);
const openOverlayPage = () => actions.setTab("overlays");

function useAppInfo() {
  const [info, setInfo] = useState<AppInfo | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    getAppInfo()
      .then((i) => alive && setInfo(i))
      .catch(() => alive && setInfo(null));
    return () => {
      alive = false;
    };
  }, []);
  return info;
}

function State({ tone, children }: { tone: "good" | "bad" | "off"; children: string }) {
  return (
    <span className={`sg-state is-${tone}`}>
      {tone !== "off" && <Icon name={tone === "good" ? "check" : "warning"} size={16} />}
      {t(children)}
    </span>
  );
}

function AutostartRow() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void getAutostart().then(setOn, () => setOn(null));
  }, []);
  if (on === null) return null;
  return (
    <ToggleRow
      checked={on}
      onChange={(v) => void setAutostart(v).then(setOn, (e) => toast(`${t("Couldn't change Launch with Windows")}: ${String(e)}`, "warn"))}
      title="Launch with Windows"
      hint="Runespike waits in the tray after you turn on your PC."
    />
  );
}

const UPDATE_TEXT: Record<UpdateStatus["stage"], string> = {
  idle: "New versions come from GitHub.",
  checking: "Looking for a new version…",
  current: "You have the newest version.",
  downloading: "Installing version {version}…",
  ready: "Version {version} is installed. Restart to use it.",
  manual: "Version {version} is out, but it couldn't be installed in this folder.",
  failed: "The check didn't work. Try again in a moment.",
};

function UpdatesGroup() {
  const autoUpdate = useApp((st) => st.settings.autoUpdate);
  const known = useApp((st) => st.update);
  const [checked, setChecked] = useState<UpdateStatus | null>(null);
  const version = useAppInfo()?.version ?? BUILD.version;
  const status = known?.stage === "idle" ? (checked ?? known) : known;
  const stage = status?.stage ?? "idle";
  const button =
    stage === "ready"
      ? { label: "Restart now", run: () => void restartApp() }
      : stage === "manual"
        ? { label: "Download", run: () => void openUrl(`${REPO_URL}/releases/latest`) }
        : { label: "Check for updates", run: () => void checkUpdate().then(setChecked) };
  return (
    <Group title="Updates">
      <ToggleRow
        checked={autoUpdate}
        onChange={(v) => update({ autoUpdate: v })}
        title="Update automatically"
        hint="Looks for a new version when Runespike starts and installs it. Your settings and history stay as they are."
      />
      <ActionRow
        title={tf("Version {version}", { version })}
        hint={tf(UPDATE_TEXT[stage], { version: status?.version ?? "" })}
        label={button.label}
        onClick={button.run}
        disabled={stage === "checking" || stage === "downloading"}
      />
    </Group>
  );
}

function GeneralSection() {
  const s = useApp((st) => st.settings);
  const [startGold, setStartGold] = useDebounced(s.startGold, (v) => update({ startGold: v }));
  return (
    <>
      <SectionHead title="General" sub="How this window behaves, your play style and your language." />
      <Group title="This window">
        <ToggleRow
          checked={s.autoHideInGame}
          onChange={(v) => update({ autoHideInGame: v })}
          title="Hide when the game starts"
          hint={
            s.hotkeyToggle ? (
              <>
                {t("Bring it back with")} <Kbd>{s.hotkeyToggle}</Kbd>
              </>
            ) : (
              "Bring it back from the tray icon."
            )
          }
        />
        <ToggleRow checked={s.alwaysOnTop} onChange={(v) => update({ alwaysOnTop: v })} title="Keep this window on top" hint="It stays above other windows, even when you click them." />
        <ToggleRow checked={s.startHidden} onChange={(v) => update({ startHidden: v })} title="Start hidden in the tray" hint="This window stays closed until you or League open it." />
        <ToggleRow checked={s.openWithLeague} onChange={(v) => update({ openWithLeague: v })} title="Open with League" hint="This window comes up when you open the League client." />
        <AutostartRow />
        <ActionRow title="Quit Runespike" hint="Closing this window keeps Runespike in the tray. Quitting stops the overlay." label="Quit" onClick={actions.quit} />
      </Group>
      <UpdatesGroup />
      <Group title="Builds">
        <Row title="Play style" hint={`${t(PLAYSTYLES.find((p) => p.value === s.playstyle)?.hint ?? "")}.`}>
          <Dropdown<Playstyle> label="Play style" value={s.playstyle} align="right" options={PLAYSTYLES} onChange={(playstyle) => update({ playstyle })} />
        </Row>
        <Row title="First tab in a live game" hint="Game shows what to buy. Players shows both teams.">
          <Segmented<Settings["liveOrder"]>
            size="sm"
            label={t("First tab in a live game")}
            value={s.liveOrder}
            onChange={(liveOrder) => update({ liveOrder })}
            options={[
              { value: "build", label: "Game" },
              { value: "players", label: "Players" },
            ]}
          />
        </Row>
        <RangeRow
          title="Starting gold in ARAM modes"
          hint="Used to suggest starting items. Summoner's Rift always uses 500."
          value={startGold}
          min={500}
          max={3000}
          step={50}
          format={gold}
          onChange={setStartGold}
        />
      </Group>
      <Group title="Language and privacy">
        <Row title="Language" hint="Champion, item and augment names stay in English.">
          <Dropdown<Lang> label="Language" value={s.language} align="right" options={LANGUAGES} onChange={(language) => update({ language })} />
        </Row>
        <ToggleRow checked={s.streamerMode} onChange={(v) => update({ streamerMode: v })} title="Streamer mode" hint="Hides every player name. Players show as their champion." />
        <ToggleRow
          checked={s.hideFromCapture}
          onChange={(v) => update({ hideFromCapture: v })}
          title="Hide from recordings"
          hint="Screenshots, clips and streams leave out this window and the overlay. Needs Windows 10 version 2004 or newer."
        />
      </Group>
      <Group title="Overlay">
        <ActionRow title="Overlay, pick bar and game summary" hint="What shows in game, where and how big. It has its own page." label="Open Overlay" onClick={openOverlayPage} />
      </Group>
    </>
  );
}

function ThemeOption({ id, active, onPick }: { id: ThemePreset; active: boolean; onPick: () => void }) {
  const p = THEME_PRESETS[id];
  return (
    <button type="button" className="theme-opt" aria-pressed={active} onClick={onPick}>
      <span className="theme-chip" style={{ background: `rgb(${p.bg})` }} aria-hidden="true">
        <i style={{ background: `rgb(${p.panel})`, color: p.text }} />
        <i style={{ background: p.accent }} />
      </span>
      <span className="theme-name">{p.label}</span>
      {active && <Icon name="check" size={16} />}
    </button>
  );
}

function LookSection() {
  const s = useApp((st) => st.settings);
  const theme = s.theme;
  const preset = THEME_PRESETS[theme.preset];
  const windowPreset = useWindowPreset();
  const [scale, setScale] = useDebounced(theme.scale, (v) => updateTheme({ scale: v }));
  const [radius, setRadius] = useDebounced(theme.radius, (v) => updateTheme({ radius: v }));
  const [opacity, setOpacity] = useDebounced(s.opacity, (v) => update({ opacity: v }));
  const [accent, setAccent] = useDebounced(theme.accent || preset.accent, (v) => updateTheme({ accent: v.toLowerCase() === preset.accent.toLowerCase() ? "" : v }), 150);

  return (
    <>
      <SectionHead title="Look" sub="Colors and size of this window. The overlay has its own size." />
      <Group title="Theme">
        <Block search={`${t("Theme")} ${Object.values(THEME_PRESETS).map((p) => p.label).join(" ")}`}>
          <div className="themes" role="group" aria-label={t("Theme")}>
            {(Object.keys(THEME_PRESETS) as ThemePreset[]).map((id) => (
              <ThemeOption key={id} id={id} active={theme.preset === id} onPick={() => updateTheme({ preset: id })} />
            ))}
          </div>
        </Block>
        <Row title="Accent color" hint={theme.accent ? "Your own color." : tf("The color that comes with {theme}.", { theme: preset.label })}>
          {theme.accent && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => updateTheme({ accent: "" })}>
              {t("Use the theme's color")}
            </button>
          )}
          <label className="color-pick">
            <i style={{ background: accent }} />
            <span className="tnum">{accent.toUpperCase()}</span>
            <input
              type="color"
              value={accent}
              onChange={(e) => {
                setVar("--accent", e.target.value);
                setAccent(e.target.value);
              }}
              aria-label={t("Accent color")}
            />
          </label>
        </Row>
      </Group>
      <Group title="Size">
        <RangeRow
          title="Text and button size"
          hint="Makes everything in this window bigger or smaller."
          value={scale}
          min={0.85}
          max={1.25}
          step={0.05}
          format={pct0}
          onChange={(v) => {
            setVar("--ui-scale", String(v));
            setScale(v);
          }}
        />
        <Row title="Spacing" hint="Compact fits more on screen.">
          <Segmented<ThemeSettings["density"]>
            size="sm"
            label={t("Spacing")}
            value={theme.density}
            onChange={(density) => updateTheme({ density })}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </Row>
        <RangeRow
          title="Rounded corners"
          hint="How round panels and buttons are."
          value={radius}
          min={0}
          max={20}
          step={1}
          format={(v) => `${v} px`}
          onChange={(v) => {
            setVar("--radius", `${v}px`);
            setRadius(v);
          }}
        />
      </Group>
      <Group title="Window">
        <Row title="Window size" hint="You can also drag the edges. Size and position are remembered.">
          <Segmented<WindowPreset | "custom">
            size="sm"
            label={t("Window size")}
            value={windowPreset ?? "custom"}
            onChange={(v) => v !== "custom" && void setWindowPreset(v)}
            options={WINDOW_PRESETS.map((p) => ({ value: p.id, label: p.label, hint: `${p.w} × ${p.h}` }))}
          />
        </Row>
        <ToggleRow checked={s.windowLocked} onChange={(windowLocked) => update({ windowLocked })} title="Lock the window" hint="Stops you from dragging or resizing it by accident." />
        <ActionRow title="Center the window" hint="Puts it back in the middle of the screen League is on." label="Center" disabled={!isTauri} onClick={() => void resetWindow()} />
        <ToggleRow
          checked={s.seeThroughWindow}
          onChange={(v) => {
            void update({ seeThroughWindow: v });
            toast(t("Restart Runespike to apply"), "info", { detail: t(v ? "The window will be see-through." : "The window will be solid.") });
          }}
          title="See-through window"
          hint="The game shows through this window. Uses more of your graphics card, and needs a restart."
        />
        {s.seeThroughWindow && (
          <RangeRow
            sub
            title="Background opacity"
            hint="Lower lets more of the game show through."
            value={opacity}
            min={0.6}
            max={1}
            step={0.01}
            format={pct0}
            onChange={(v) => {
              setVar("--opacity", String(v));
              setOpacity(v);
            }}
          />
        )}
      </Group>
      <Group>
        <ActionRow
          title="Reset the look"
          hint="Theme, accent, sizes and corners go back to the defaults."
          label="Reset"
          onClick={() => {
            void actions.updateSettings({ theme: DEFAULT_THEME, opacity: DEFAULT_SETTINGS.opacity });
            toast(t("The look is back to the defaults"), "good", { id: "appearance" });
          }}
        />
      </Group>
    </>
  );
}

const WINDOW_MODES: Record<string, { tone: "good" | "bad" | "off"; label: string; hint: string }> = {
  borderless: { tone: "good", label: "Borderless", hint: "The overlay can show over the game." },
  windowed: { tone: "good", label: "Windowed", hint: "The overlay can show over the game." },
  fullscreen: { tone: "bad", label: "Fullscreen", hint: "The overlay can't show over it. In League, press Esc and set Video > Window Mode to Borderless." },
  unknown: { tone: "off", label: "Not found yet", hint: "The overlay needs Borderless. In League, press Esc and set Video > Window Mode." },
};

function ClientSection() {
  const s = useApp((st) => st.settings);
  const connected = useLeagueClientConnected();
  const mode = WINDOW_MODES[useLeagueWindowMode()?.mode ?? "unknown"];
  const li = s.leagueImport;
  const set = (patch: Partial<Settings["leagueImport"]>) => update({ leagueImport: { ...li, ...patch } });
  return (
    <>
      <SectionHead title="League client" sub="What Runespike reads from the client, and what it may change in it." />
      <Group title="Connection">
        <Row title="League client" hint="Runespike asks the client on this PC for your champ select, region and recent games.">
          <State tone={connected ? "good" : "off"}>{connected ? "Connected" : "Not running"}</State>
        </Row>
        <Row title="Game window mode" hint={mode.hint}>
          <State tone={mode.tone}>{mode.label}</State>
        </Row>
        <ToggleRow
          checked={!s.fullscreenNoticeOff}
          onChange={(on) => update({ fullscreenNoticeOff: !on })}
          title="Warn when League is in fullscreen"
          hint="Shows a notice in this window, because the overlay can't show over fullscreen."
        />
        <Row title="League folder" hint="Leave empty to find it automatically." stack>
          <TextSetting label="League folder" value={s.leaguePath} placeholder="C:\Riot Games\League of Legends" onCommit={(v) => update({ leaguePath: v })} />
        </Row>
      </Group>
      <Group
        title="Import to the client"
        note="Off until you turn it on. Runespike only replaces rune pages and item sets whose name starts with “Runespike:”. It never changes anything in the game itself."
      >
        <ToggleRow checked={li.runes} onChange={(runes) => set({ runes })} title="Import rune pages" hint="Writes one page named “Runespike: Vayne” with the runes from the build." />
        <ToggleRow checked={li.itemSets} onChange={(itemSets) => set({ itemSets })} title="Import item sets" hint="Your build shows in the shop during the game." />
        <ToggleRow
          checked={li.auto}
          onChange={(auto) => set({ auto })}
          title="Import by itself in champ select"
          hint={li.runes || li.itemSets ? "Once per champion, right after you lock in." : "Turn on rune pages or item sets first."}
        />
      </Group>
    </>
  );
}

const signedPct = (v: number) => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

function resetArea() {
  const hud = hudOf(getState().settings);
  update({ scanRegion: DEFAULT_SETTINGS.scanRegion, hud: { ...hud, layout: { ...hud.layout, badges: { ...hud.layout.badges, dx: 0, dy: 0 } } } });
}

function ReadingSection() {
  const s = useApp((st) => st.settings);
  const [region, setRegion] = useDebounced(s.scanRegion, (scanRegion) => update({ scanRegion }));
  const [offset, setOffset] = useDebounced(hudOf(s).layout.badges.dy, (dy) => updateBadges({ dy }));
  const setR = (k: keyof Settings["scanRegion"], v: number) => {
    const next = { ...region, [k]: v };
    next.w = Math.min(next.w, 1 - next.x);
    next.h = Math.min(next.h, 1 - next.y);
    setRegion(next);
  };
  return (
    <>
      <SectionHead title="Screen reading" sub="What Runespike looks at on your screen, and how to stop it." />
      <Group
        title="What it reads"
        note="It takes a picture of part of the game, reads the text on this PC with Windows' own text recognition, and throws the picture away. Nothing is saved or sent. It never reads game memory and never clicks or types for you."
      >
        <ToggleRow
          checked={s.autoDetectAugments}
          onChange={(v) => update({ autoDetectAugments: v })}
          title="Augment cards"
          hint="Looks at the middle of the game about twice a second, and more often while cards are up. ARAM: Mayhem and Arena only."
        />
        <ToggleRow
          checked={s.detectPicks}
          onChange={(v) => update({ detectPicks: v })}
          title="The augment you take"
          hint="Notices which card is left on screen, so your build follows it. It never watches your mouse."
        />
        <ToggleRow
          checked={s.shopDetect}
          onChange={(v) => update({ shopDetect: v })}
          title="The shop"
          hint="Notices when the shop is open, once a second. Only used if you let the overlay fade while you play."
        />
        <ActionRow title="How the grades look" hint="Their size and place are on the Overlay page." label="Open Overlay" onClick={openOverlayPage} />
      </Group>
      <Group title="Try it">
        <Block search="Test augment detection">
          <DetectionTest />
        </Block>
        <GamePreviewToggle />
      </Group>
      <Advanced label="Adjust the area it reads">
        <Block search="Adjust the area it reads">
          <div className="scan-area" role="img" aria-label={t("The part of the screen it reads. The three cards mark where augments appear.")}>
            <i />
            <i />
            <i />
            <span style={{ left: pct0(region.x), top: pct0(region.y), width: pct0(region.w), height: pct0(region.h) }} />
          </div>
        </Block>
        <RangeRow title="Left edge" value={region.x} min={0} max={0.9} step={0.005} format={pct0} onChange={(v) => setR("x", v)} />
        <RangeRow title="Top edge" value={region.y} min={0} max={0.9} step={0.005} format={pct0} onChange={(v) => setR("y", v)} />
        <RangeRow title="Width" value={region.w} min={0.1} max={1} step={0.005} format={pct0} onChange={(v) => setR("w", v)} />
        <RangeRow title="Height" value={region.h} min={0.1} max={1} step={0.005} format={pct0} onChange={(v) => setR("h", v)} />
        <RangeRow title="Move the grades up or down" hint="For when they cover the cards on your screen." value={offset} min={-0.1} max={0.1} step={0.0025} format={signedPct} onChange={setOffset} />
        <ActionRow title="Reset the area" hint="Puts the area and the grades back where they started." label="Reset" onClick={resetArea} />
      </Advanced>
    </>
  );
}

function TextSetting({ value, placeholder, onCommit, label }: { value: string; placeholder: string; onCommit: (v: string) => void; label: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => draft.trim() !== value && onCommit(draft.trim());
  return (
    <input
      className="input sg-mono"
      value={draft}
      placeholder={placeholder}
      spellCheck={false}
      aria-label={t(label)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
    />
  );
}

function refreshStats() {
  const id = toast(t("Refreshing live stats…"), "info", { id: "refresh", duration: 0 });
  actions.refreshData().then(
    () => {
      const { web } = getState();
      if (web.status === "error") toast(t("Couldn't refresh stats"), "bad", { id, detail: t(friendlyError(web.error)) });
      else toast(t("Stats refreshed"), "good", { id, detail: web.patch ? tf("Patch {patch}", { patch: displayPatch(web.patch) ?? "" }) : undefined });
    },
    (e: unknown) => toast(t("Couldn't refresh stats"), "bad", { id, detail: e instanceof Error ? e.message : String(e) }),
  );
}

function StatsRow() {
  const web = useApp((st) => st.web);
  const version = useApp((st) => st.data?.version);
  const loading = web.status === "loading";
  const time = web.fetchedAt && new Date(web.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const details = [
    web.patch && tf("Patch {patch}", { patch: displayPatch(web.patch) ?? "" }),
    web.dataDate && tf("data from {date}", { date: web.dataDate }),
    time && tf("checked {time}", { time }),
    version && web.patch && !version.startsWith(web.patch) && tf("the game is on {patch}, so stats will catch up soon", { patch: displayPatch(version) ?? "" }),
  ].filter(Boolean);
  const failed = web.status === "error";
  return (
    <Row
      sub
      title={failed ? "Couldn't refresh stats" : loading ? "Loading stats" : "Stats are loaded"}
      hint={failed ? `${t(friendlyError(web.error))} ${t("Builds use saved data until they answer.")}` : details.join(" · ") || "Checked again every 3 hours."}
    >
      <button type="button" className="btn btn-sm" disabled={loading} onClick={refreshStats}>
        {t(loading ? "Refreshing…" : failed ? "Try again" : "Refresh now")}
      </button>
    </Row>
  );
}

function DatasetRows() {
  const statsUrl = useApp((st) => st.settings.statsUrl);
  const stats = useApp((st) => st.stats);
  const status = useApp((st) => st.statsStatus);
  const error = useApp((st) => st.statsError);
  const hint =
    status === "error"
      ? (error ?? "")
      : status === "ok" && stats
        ? [tf("Patch {patch}", { patch: displayPatch(stats.patch) ?? "" }), `${gold(stats.totalGames)} ${t("games")}`, tf("generated {date}", { date: new Date(stats.generatedAt).toLocaleDateString() })].join(" · ")
        : "Optional statistics built from Riot's official API.";
  return (
    <>
      <Row title="Statistics file" hint={hint}>
        <State tone={status === "ok" ? "good" : "off"}>{status === "ok" ? "Loaded" : status === "loading" ? "Loading…" : status === "error" ? "Not available" : "Not set"}</State>
      </Row>
      <Row title="Download address" hint="Clear it to stop using the file." stack>
        <span className="sg-field">
          <TextSetting label="Download address" value={statsUrl} placeholder="https://…/stats.json" onCommit={(v) => update({ statsUrl: v })} />
          <button type="button" className="btn" disabled={statsUrl === DEFAULT_SETTINGS.statsUrl} onClick={() => update({ statsUrl: DEFAULT_SETTINGS.statsUrl })}>
            {t("Use the default")}
          </button>
        </span>
      </Row>
    </>
  );
}

function DataSection() {
  const webStats = useApp((st) => st.settings.webStats);
  const info = useAppInfo();
  return (
    <>
      <SectionHead title="Data" sub="Where builds come from, what leaves this PC and what stays on it." />
      {info?.settingsNotice && (
        <div className="sg-alert" role="status">
          <Icon name="warning" size={16} />
          <span>{info.settingsNotice}</span>
        </div>
      )}
      <Group title="Live stats">
        <ToggleRow
          checked={webStats}
          onChange={(v) => update({ webStats: v })}
          title="Use live stats"
          hint="Win rates, builds, runes and augments from op.gg and hexmayhem.com. Off: saved data and the builds that ship with the app."
        />
        {webStats && <StatsRow />}
      </Group>
      <Group title="What leaves this PC" note="No account, no ads, no tracking. Like any website, these can see your IP address.">
        <Row
          title="Player lookup on op.gg"
          hint="In champ select and in game, the Riot ID and region of each player go to op.gg to find their public profile. Hidden names are skipped. Turn off live stats to stop it."
        >
          <State tone={webStats ? "good" : "off"}>{webStats ? "On" : "Off"}</State>
        </Row>
        <Row title="Champion pages" hint="op.gg and hexmayhem.com see which champions and roles you look up." />
        <Row title="Game data and pictures" hint="Champions, items, runes and art come from Riot's Data Dragon, Arena augments from CommunityDragon." />
      </Group>
      <Group title="What stays on this PC">
        <Row
          title="Data folder"
          hint={
            info ? (
              <>
                {t(info.portable ? "Settings, match history and saved stats. Delete the folder to remove everything." : "Runespike couldn't write next to its own file, so your data is in your user profile.")}
                <span className="sg-path">{info.dataDir}</span>
              </>
            ) : (
              "Settings, match history and saved stats are kept in this browser."
            )
          }
        >
          {isTauri && (
            <button type="button" className="btn btn-sm" onClick={() => void openDataDir().catch((e) => toast(`${t("Couldn't open the folder")}: ${e}`, "bad"))}>
              {t("Open folder")}
            </button>
          )}
        </Row>
        <Row title="Backups" hint="Settings and match history keep a copy of the last good version. A damaged file is set aside, never overwritten." />
        <Row title="League's own files" hint="Runespike reads League's settings file to check the window mode. It never changes League's files." />
      </Group>
      <Advanced label="Extra statistics">
        <DatasetRows />
      </Advanced>
    </>
  );
}

function TestingGroup() {
  const recordGames = useApp((st) => st.settings.recordGames);
  return (
    <Group title="Testing">
      <ToggleRow
        checked={recordGames}
        onChange={(v) => update({ recordGames: v })}
        title="Record games for testing"
        hint="Saves what League reports during a game (champions, items, scores, gold, events) in the data folder on this PC, with names removed. Keeps the last 5 games."
      />
      <Row title="Sample game" hint="Walk through champ select, a game and the summary without League.">
        <DemoStages />
      </Row>
    </Group>
  );
}

const PROJECT_URL = "https://github.com/exodux-dev/NexisOverlay";
const RIOT_NOTICE =
  "Runespike isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";

const CREDITS: Array<{ name: string; what: string; url: string }> = [
  { name: "OP.GG", what: "Builds, tier lists and public player profiles.", url: "https://op.gg" },
  { name: "HexMayhem", what: "ARAM: Mayhem champion and augment stats.", url: "https://hexmayhem.com" },
  { name: "Riot Data Dragon", what: "Champion, item and rune data and art.", url: "https://developer.riotgames.com/docs/lol#data-dragon" },
  { name: "CommunityDragon", what: "Arena augment data.", url: "https://communitydragon.org" },
];

const FAIR_PLAY = [
  "In game it only reads Riot's official live game data and parts of your own screen. You can turn the screen part off.",
  "It never reads game memory, never clicks or types for you and never buys items.",
  "It shows nothing you couldn't see yourself. Enemy armor and magic resist are estimates.",
];

function LinkButton({ href, label, name }: { href: string; label: string; name: string }) {
  const open = () =>
    void openUrl(href).catch(() => navigator.clipboard?.writeText(href).then(() => toast(t("Link copied"), "info", { id: "link", detail: `${href} · ${t("paste it in your browser")}` })));
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={open} aria-label={`${t(label)}: ${name}`}>
      {t(label)}
      <Icon name="external" size={14} />
    </button>
  );
}

function AboutSection() {
  const patch = displayPatch(useApp((st) => st.data?.version));
  const info = useAppInfo();
  const version = info?.version ?? BUILD.version;
  return (
    <>
      <header className="about-head">
        <LogoMark size={48} />
        <div>
          <h2 className="sg-head-title">Runespike</h2>
          <p className="sg-head-sub">{[version ? tf("Version {version}", { version }) : t("Dev build"), patch && tf("Game data {patch}", { patch })].filter(Boolean).join(" · ")}</p>
        </div>
      </header>
      <Group title="Where it comes from">
        <Row title="Runespike on GitHub" hint="The source code, every version, and the place to report a problem.">
          <LinkButton href={REPO_URL} label="View on GitHub" name="Runespike" />
        </Row>
        <ActionRow title="Introduction" hint="The three pages from the first start." label="Show again" onClick={() => update({ onboarded: false })} />
        <Row title="Based on NexisOverlay" hint="An open-source project by the Nexis Overlay contributors, under the MIT license.">
          <LinkButton href={PROJECT_URL} label="View on GitHub" name="NexisOverlay" />
        </Row>
        {CREDITS.map((c) => (
          <Row key={c.name} title={c.name} hint={c.what}>
            <LinkButton href={c.url} label="Open site" name={c.name} />
          </Row>
        ))}
      </Group>
      <Group title="Fair play">
        <Block>
          <ul className="sg-points">
            {FAIR_PLAY.map((line) => (
              <li key={line}>
                <Icon name="check" size={16} />
                {t(line)}
              </li>
            ))}
          </ul>
        </Block>
      </Group>
      <Advanced label="License (MIT)">
        <Block search="License (MIT)">
          <pre className="about-license">{LICENSE_TEXT.trim()}</pre>
        </Block>
      </Advanced>
      <p className="about-legal">{RIOT_NOTICE}</p>
    </>
  );
}

function OverlayLinks() {
  return (
    <Group>
      {OVERLAYS.map((o) => (
        <ActionRow key={o.id} title={o.title} hint={o.desc} label="Open Overlay" onClick={openOverlayPage} />
      ))}
    </Group>
  );
}

const SECTIONS: Array<{ id: Exclude<SettingsSection, "overlay">; label: string; body: () => ReactNode; found?: () => ReactNode }> = [
  { id: "general", label: "General", body: GeneralSection },
  { id: "hotkeys", label: "Shortcuts", body: ShortcutsSection },
  { id: "appearance", label: "Look", body: LookSection },
  { id: "client", label: "League client", body: ClientSection },
  { id: "detection", label: "Screen reading", body: ReadingSection },
  { id: "data", label: "Data", body: DataSection },
  { id: "diagnostics", label: "Diagnostics", body: () => <DiagnosticsSection testing={<TestingGroup />} />, found: TestingGroup },
  { id: "about", label: "About", body: AboutSection },
];
type SectionId = (typeof SECTIONS)[number]["id"];
const isSection = (v: unknown): v is SectionId => SECTIONS.some((s) => s.id === v);

function filterRows(root: HTMLElement, needle: string): boolean {
  let any = false;
  for (const section of root.querySelectorAll<HTMLElement>(".sx-found")) {
    let sectionHit = false;
    for (const group of section.querySelectorAll<HTMLElement>(".sg-group")) {
      const title = group.querySelector(".sg-group-title")?.textContent?.toLowerCase() ?? "";
      let groupHit = false;
      for (const row of group.querySelectorAll<HTMLElement>(".sg-box > *")) {
        const extra = row.dataset.search ?? "";
        const text = (extra && row.classList.contains("sg-block") ? extra : `${row.textContent} ${extra}`).toLowerCase();
        const hit = title.includes(needle) || text.includes(needle);
        row.hidden = !hit;
        groupHit ||= hit;
      }
      group.hidden = !groupHit;
      sectionHit ||= groupHit;
    }
    section.hidden = !sectionHit;
    any ||= sectionHit;
  }
  return any;
}

function SearchResults({ query, onOpen, onClear }: { query: string; onOpen: (s: SettingsSection) => void; onClear: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [found, setFound] = useState(true);
  useEffect(() => {
    if (root.current) setFound(filterRows(root.current, query.toLowerCase()));
  }, [query]);
  const results: Array<{ id: SettingsSection; label: string; body: () => ReactNode }> = [
    ...SECTIONS.map((s) => ({ ...s, body: s.found ?? s.body })),
    { id: "overlay", label: "Overlay", body: OverlayLinks },
  ];
  return (
    <SearchingCtx.Provider value={true}>
      <div className="sx-results" ref={root}>
        {results.map(({ id, label, body: Body }) => (
          <div key={id} className="sx-found">
            <button type="button" className="sx-found-link" onClick={() => onOpen(id)}>
              {t(label)}
              <Icon name="chevron" size={16} />
            </button>
            <Body />
          </div>
        ))}
        {!found && (
          <Empty
            icon="search"
            title={tf("Nothing matches “{query}”", { query })}
            action={
              <button type="button" className="btn" onClick={onClear}>
                {t("Clear search")}
              </button>
            }
          >
            Try a shorter word, such as “gold” or “runes”.
          </Empty>
        )}
      </div>
    </SearchingCtx.Provider>
  );
}

function SectionList({ current, onPick }: { current: SectionId | null; onPick: (s: SectionId) => void }) {
  const errors = useApp((st) => st.hotkeyErrors.length);
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")];
    const next = (tabs.indexOf(document.activeElement as HTMLElement) + step + tabs.length) % tabs.length;
    onPick(SECTIONS[next].id);
    tabs[next].focus();
  };
  return (
    <div className="sx-nav" role="tablist" aria-orientation="vertical" aria-label={t("Settings sections")} onKeyDown={move}>
      {SECTIONS.map(({ id, label }, i) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={current === id}
          tabIndex={current === id || (!current && i === 0) ? 0 : -1}
          className="sx-nav-btn"
          onClick={() => onPick(id)}
          data-section={id}
        >
          {t(label)}
          {id === "hotkeys" && errors > 0 && <Icon name="warning" size={16} />}
        </button>
      ))}
    </div>
  );
}

export function SettingsView() {
  const [section, setSection] = useState<SectionId>(() => {
    const wanted = [takePendingSection(), new URLSearchParams(window.location.search).get("settings"), getState().settingsSection];
    return wanted.find(isSection) ?? "general";
  });
  const [query, setQuery] = useState("");
  const view = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const needle = query.trim();
  const pick = (s: SettingsSection) => {
    if (s === "overlay") return openOverlayPage();
    actions.setSettingsSection(s);
    setSection(s);
    setQuery("");
    view.current?.closest(".content")?.scrollTo({ top: 0 });
  };
  useEffect(() => onSettingsSection(pick), []);
  const clear = () => {
    setQuery("");
    search.current?.focus();
  };
  const Body = SECTIONS.find((s) => s.id === section)!.body;
  return (
    <div className="view view-settings" ref={view}>
      <PageHeader title="Settings">
        <label className="search sx-search">
          <Icon name="search" size={16} />
          <input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search settings")} aria-label={t("Search settings")} spellCheck={false} />
          {query && (
            <button type="button" className="icon-btn icon-btn-sm" onClick={clear} aria-label={t("Clear search")}>
              <Icon name="close" size={14} />
            </button>
          )}
        </label>
      </PageHeader>
      <div className="sx">
        <SectionList current={needle ? null : section} onPick={pick} />
        {needle ? (
          <SearchResults query={needle} onOpen={pick} onClear={clear} />
        ) : (
          <div className={`sx-page settings-${section}`} key={section} role="tabpanel">
            <Body />
          </div>
        )}
      </div>
    </div>
  );
}
