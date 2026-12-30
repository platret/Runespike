import { Suspense, lazy, memo, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useDiscordStatus } from "./app/discordStatus";
import { getLanguage, t, useLanguage } from "./i18n";
import { te } from "./i18nText";
import { actions, effectiveMode, gameHasOwnWindow, getState, hasAugments, liveTabAvailable, tabIsRestored, useApp, useDerived, useLeagueAutoImport, useMigrateBuildChoice, type Derived, type Tab } from "./app/store";
import * as bridge from "./bridge";
import { CommandPalette } from "./ui/CommandPalette";
import { OfflineNote } from "./ui/OfflineNote";
import { PageSkeleton } from "./ui/PageSkeleton";
import { Shortcuts } from "./ui/Shortcuts";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Icon } from "./ui/icons";
import { ChampionsTabs, Nav } from "./ui/Nav";
import { TitleTips } from "./ui/TitleTips";
import { Toasts } from "./ui/Toasts";
import { TopBar } from "./ui/TopBar";
import { ResizeGrips, useEscToHide } from "./ui/WindowControls";
import { HomeView } from "./views/Home";
import { Onboarding } from "./views/Onboarding";
import { LiveGameBanner } from "./ui/LiveGameBanner";
import { FullscreenNotice } from "./ui/FullscreenNotice";
import { RecoveryPrompt } from "./ui/RecoveryPrompt";
import { useTrayLabels } from "./app/tray";
import { BackToTop } from "./ui/BackToTop";
import { openProfileMatch } from "./views/profileNav";

// The Guide view is developed separately; glob-import it so the app still builds if it's absent.
const guideModules = import.meta.glob<{ default: ComponentType }>("./views/Guide.tsx");
const guideLoader = guideModules["./views/Guide.tsx"];
const Guide = guideLoader ? lazy(guideLoader) : null;

// Views not needed at startup load on demand (and are preloaded once the app is idle, below).
const loadLive = () => import("./views/LiveGame");
const loadChampion = () => import("./views/ChampionPage");
const loadTiers = () => import("./views/TierList");
const loadPool = () => import("./views/ChampionPool");
const loadAugments = () => import("./views/Augments");
const loadEnemies = () => import("./views/Enemies");
const loadPickBar = () => import("./views/ChampSelectMini");
const loadHistory = () => import("./views/History");
const loadSettings = () => import("./views/Settings");
const loadOverlays = () => import("./views/Overlays");
const loadPostGame = () => import("./views/PostGame");
// memo: they take no props, so a live-game snapshot re-rendering App doesn't re-render them.
const HistoryView = memo(lazy(() => loadHistory().then((m) => ({ default: m.HistoryView }))));
const SettingsView = memo(lazy(() => loadSettings().then((m) => ({ default: m.SettingsView }))));
const LiveGameView = lazy(() => loadLive().then((m) => ({ default: m.LiveGameView })));
const ChampionPage = lazy(() => loadChampion().then((m) => ({ default: m.ChampionPage })));
const ChampionPoolView = lazy(() => loadPool().then((m) => ({ default: m.ChampionPoolView })));
const TiersTab = lazy(() => loadTiers().then((m) => ({ default: m.TiersTab })));
const AugmentsView = lazy(() => loadAugments().then((m) => ({ default: m.AugmentsView })));
const EnemiesView = lazy(() => loadEnemies().then((m) => ({ default: m.EnemiesView })));
const ChampSelectMini = lazy(() => loadPickBar().then((m) => ({ default: m.ChampSelectMini })));
const OverlaysView = lazy(() => loadOverlays().then((m) => ({ default: m.OverlaysView })));
const PostGameSummary = lazy(() => loadPostGame().then((m) => ({ default: m.PostGameSummary })));

/** Warm the lazy chunks after startup so opening a tab never waits on a fetch. */
function usePreloadViews(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const run = () => {
      for (const load of [loadLive, loadPickBar, loadChampion, loadTiers, loadPool, loadAugments, loadEnemies, loadHistory, loadSettings, loadOverlays, loadPostGame]) void load().catch(() => {});
    };
    const ric = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) {
      const id = ric(run, { timeout: 2000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(run, 500);
    return () => window.clearTimeout(id);
  }, [ready]);
}

function GuideView() {
  if (!Guide) return <div className="view dim">{t("The guide isn't available in this build.")}</div>;
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Guide />
    </Suspense>
  );
}

function View({ tab, d }: { tab: Tab; d: Derived }) {
  switch (tab) {
    // The old Champ select tab is part of the Live game page now.
    case "live":
    case "champselect":
      return <LiveGameView d={d} />;
    case "home":
      return <HomeView d={d} />;
    case "build":
      return <ChampionPage d={d} />;
    case "augments":
      return <AugmentsView d={d} />;
    case "guide":
      return <GuideView />;
    case "tiers":
      return <TiersTab d={d} />;
    case "pool":
      return <ChampionPoolView />;
    case "enemies":
      return <EnemiesView d={d} />;
    case "history":
      return <HistoryView />;
    case "overlays":
      return <OverlaysView d={d} />;
    case "settings":
      return <SettingsView />;
  }
}

function Loading() {
  const msg = useApp((s) => s.loadingMsg);
  return (
    <div className="content">
      <PageSkeleton label={te(msg)} />
    </div>
  );
}

/** Startup failed (the game data couldn't be loaded): say why in plain words, offer a retry. */
function Failure() {
  const error = useApp((s) => s.error);
  const offline = useApp((s) => s.net === "offline");
  // Retry as soon as the connection comes back.
  useEffect(() => {
    const retry = () => window.location.reload();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);
  return (
    <div className="center-state">
      <div className="error-card" role="alert" data-failure={offline ? "offline" : "error"}>
        <span className="error-icon">
          <Icon name={offline ? "power" : "warning"} size={22} />
        </span>
        <h2>{t(offline ? "You're offline" : "Couldn't load the game data")}</h2>
        <p>
          {t(
            offline
              ? "Runespike needs the internet once to download the champion, item and rune data. After that it starts offline from its saved copy. Check your connection and try again."
              : "The game data (champions, items, runes) didn't download. Riot's data site may be busy; try again in a moment.",
          )}
        </p>
        {error && !offline && (
          <details className="error-details">
            <summary>{t("Details")}</summary>
            <code>{error}</code>
          </details>
        )}
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          <Icon name="refresh" size={14} />
          {t("Try again")}
        </button>
      </div>
    </div>
  );
}

/** Home is for when nothing is running: once champ select, a live game or the demo starts, show the
 *  Live game page. When nothing is on any more (a dodge, the game over, the demo off), the Live game
 *  page gives way to Home. */
function useLiveTabFollowsGame(ready: boolean, mode: Derived["mode"]) {
  const available = useApp(liveTabAvailable);
  const elsewhere = useApp(gameHasOwnWindow);
  const phase = useApp((s) => s.clientInfo?.phase);
  useEffect(() => {
    if (ready) void actions.checkScreens().catch(() => {});
  }, [ready, phase]);
  useEffect(() => {
    if (ready && elsewhere && ["live", "champselect"].includes(getState().tab)) actions.setTab("home");
  }, [ready, elsewhere]);
  useEffect(() => {
    // Also from a page that was only reopened from the last session (nothing picked since).
    if (ready && mode !== "explore" && !gameHasOwnWindow(getState()) && (getState().tab === "home" || tabIsRestored())) actions.setTab("live");
  }, [ready, mode]);
  useEffect(() => {
    const tab = getState().tab;
    if (ready && !available && (tab === "live" || tab === "champselect")) actions.setTab("home");
  }, [ready, available]);
}

/** The window is showing the champ-select pick bar (backend `mini-mode` events). */
function useMiniMode(): boolean {
  const [mini, setMini] = useState(false);
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void bridge.on<boolean>("mini-mode", (v) => setMini(!!v)).then((u) => {
      if (alive) off = u;
      else u();
    });
    void bridge.getMiniMode().then((v) => alive && setMini(v));
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  return mini;
}

/** The pick bar's designed height (logical px); the window can be smaller or larger. */
const MINI_BASE_H = 120;
/** Narrowest layout the bar's contents fit (your pick + a few options). */
const MINI_MIN_LAYOUT_W = 460;

/** Largest the bar's contents grow: past this a bigger window (e.g. Windows restoring the full
 * overlay's size) just gets more room, never giant icons that push the options out. */
const MINI_MAX_SCALE = 1.6;

function miniScale(w: number, h: number): number {
  return Math.max(0.5, Math.min(MINI_MAX_SCALE, h / MINI_BASE_H, w / MINI_MIN_LAYOUT_W));
}

/**
 * Scales the pick bar with its window: drag a corner and the icons and text grow with it, instead
 * of the bar keeping its size in a sea of empty space. The scale follows the height; the layout
 * gets whatever width is left at that scale (never narrower than its minimum).
 */
function MiniFit({ children }: { children: ReactNode }) {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    on();
    return () => window.removeEventListener("resize", on);
  }, []);
  const scale = miniScale(size.w, size.h);
  return (
    <div className="mini-fit" style={{ width: size.w / scale, height: size.h / scale, zoom: scale }}>
      {children}
    </div>
  );
}

export default function App() {
  const status = useApp((s) => s.status);
  const tab = useApp((s) => s.tab);
  const champion = useApp((s) => s.explore.champion);
  const main = useRef<HTMLElement>(null);
  const derived = useDerived();
  useEffect(() => {
    if (document.activeElement === document.body) main.current?.focus({ preventScroll: true });
  }, [tab, champion]);
  useLeagueAutoImport(derived);
  useMigrateBuildChoice(derived);
  useEscToHide();
  useDiscordStatus(derived);
  // Main window on top of other windows only when asked (Settings → General); off by default.
  // The champ-select pick bar always stays on top: it sits over the League client and is
  // only useful while visible (it would otherwise open behind the client).
  const onTop = useApp((s) => s.settings.alwaysOnTop);
  const miniOn = useMiniMode();
  useEffect(() => {
    if (status === "ready") void bridge.setAlwaysOnTop(onTop || miniOn).catch(() => {});
  }, [onTop, miniOn, status]);
  useLiveTabFollowsGame(status === "ready", derived.mode);
  usePreloadViews(status === "ready");

  const ready = status === "ready";
  const postGame = useApp((s) => s.postGame);
  const champMode = useApp((s) => (s.champView && s.champView.base === effectiveMode(s) ? s.champView.mode : effectiveMode(s)));
  const lang = useLanguage(useApp((s) => (s.status === "loading" ? getLanguage() : s.settings.language)));
  useTrayLabels(lang);
  const intro = useApp((s) => !s.settings.onboarded && !s.live && !s.champSelect && !s.demoStage);
  const mini = miniOn;
  if (mini)
    return (
      <div className="shell shell-mini">
        <MiniFit>
          <Suspense fallback={null}>
            <ChampSelectMini d={ready ? derived : null} />
          </Suspense>
        </MiniFit>
      </div>
    );
  if (ready && intro)
    return (
      <div className="shell shell-intro">
        <div className="shell-main">
          <TopBar bare key={`top-${lang}`} />
          <Onboarding />
        </div>
        <TitleTips />
        <Toasts />
        <ResizeGrips />
      </div>
    );
  return (
    <div className="shell">
      <Nav key={`nav-${lang}`} />
      <div className="shell-main">
        <TopBar key={`top-${lang}`} />
        {status === "loading" && <Loading />}
        {status === "error" && <Failure />}
        {ready && (
          <div className="content-col" key={`body-${lang}`}>
            <FullscreenNotice />
            <OfflineNote />
            <ChampionsTabs augments={hasAugments(champMode)} />
            <main className="content" key={tab} ref={main} tabIndex={-1}>
              <ErrorBoundary label={tab} retryOn={derived.game}>
                <Suspense fallback={<PageSkeleton />}>
                  <View tab={tab} d={derived} />
                </Suspense>
              </ErrorBoundary>
            </main>
            <LiveGameBanner />
            <RecoveryPrompt />
            <BackToTop page={tab} />
          </div>
        )}
      </div>
      <TitleTips />
      {ready && postGame && (
        <Suspense fallback={null}>
          <PostGameSummary
            record={postGame}
            onClose={actions.dismissPostGame}
            onOpenHistory={() => {
              actions.dismissPostGame();
              openProfileMatch(postGame.id);
            }}
          />
        </Suspense>
      )}
      <Toasts />
      {ready && <CommandPalette />}
      {ready && <Shortcuts key={`keys-${lang}`} />}
      <ResizeGrips />
    </div>
  );
}
