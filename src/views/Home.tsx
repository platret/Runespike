import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from "react";
import { MODE_LABEL, actions, useApp, type Derived, type GameModeKind } from "../app/store";
import { isTauri, setHudEdit } from "../bridge";
import { DATA_SOURCE_LABEL, defaultWebSource } from "../engine/dataSource";
import { gameCsPerMin } from "../engine/farm";
import { recentChampions } from "../engine/home";
import { insights, type Insight } from "../engine/insights";
import { queueName } from "../engine/queues";
import { findChampion } from "../engine/staticData";
import type { MatchRecord, StaticData } from "../engine/types";
import { t, tf } from "../i18n";
import { ChampionPicker } from "../ui/ChampionPicker";
import { ChampionSearch } from "../ui/ChampionSearch";
import { FavStar } from "../ui/FavStar";
import { GameIcon } from "../ui/GameIcon";
import { ModeSelect } from "../ui/ModeSelect";
import { NextGoal } from "../ui/NextGoal";
import { CheckRow, QuickToggles, useWindowCheck, type Check } from "../ui/QuickSetup";
import { toast } from "../ui/Toasts";
import { clock, displayPatch, pct, relativeDate } from "../ui/format";
import { Icon } from "../ui/icons";
import { RowsSkeleton } from "../ui/PageSkeleton";
import { keyLabel } from "../ui/keyLabel";
import { HomeProfile } from "./HomeProfile";
import { ItemSlots, champName, gamesWord, modeLabel, ratioText } from "./profileParts";
import { openProfileMatch } from "./profileNav";
import { GradeBadge, PHASE_NAME } from "./ReportCard";
import "./home.css";

function openChampion(id: string, section: "build" | "guide", mode?: GameModeKind) {
  actions.setDemo(false);
  actions.setExploreChampion(id);
  actions.setChampSection(section);
  if (mode) actions.setChampViewMode(mode);
  actions.setTab("build");
}

export const openBuild = (id: string, mode?: GameModeKind) => openChampion(id, "build", mode);

function moveOverlay() {
  void setHudEdit(true, true);
  if (!isTauri) toast("Moving the overlay needs the desktop app", "info");
}

const loadSample = () => import("./OverlaySample");
const OverlaySample = lazy(loadSample);

const SHOWN_CHAMPIONS = 6;
const SHOWN_MATCHES = 12;

function Card({ id, title, extra, children }: { id: string; title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel home-card" aria-labelledby={id}>
      <header className="section-head">
        <h2 className="section-title" id={id}>
          {t(title)}
        </h2>
        {extra}
      </header>
      {children}
    </section>
  );
}

function playedMost(history: MatchRecord[]): Map<string, { games: number; wins: number }> {
  const by = new Map<string, { games: number; wins: number }>();
  for (const m of history) {
    const own = by.get(m.champion) ?? { games: 0, wins: 0 };
    by.set(m.champion, { games: own.games + 1, wins: own.wins + (m.result === "Win" ? 1 : 0) });
  }
  return new Map([...by].sort((a, b) => b[1].games - a[1].games));
}

function Champions({ data, history, favorites }: { data: StaticData; history: MatchRecord[]; favorites: string[] }) {
  const [adding, setAdding] = useState(false);
  const played = useMemo(() => playedMost(history), [history]);
  const list = [...new Set([...favorites, ...played.keys()])]
    .slice(0, Math.max(SHOWN_CHAMPIONS, favorites.length))
    .map((id) => findChampion(data, id))
    .filter((c) => !!c);
  return (
    <Card
      id="home-champions"
      title="Your champions"
      extra={
        <button type="button" className="icon-btn icon-btn-sm" onClick={() => setAdding(true)} aria-label={t("Add champion")} title={t("Add champion")}>
          <Icon name="plus" size={16} />
        </button>
      }
    >
      <ChampionSearch champions={data.champions} onPick={(c) => openChampion(c.id, "guide")} placeholder="Look up any champion" label="Look up any champion" />
      <ul className="home-champs">
        {list.map((c) => {
          const own = played.get(c.id);
          return (
            <li key={c.id}>
              <button type="button" className="home-champ" onClick={() => openChampion(c.id, "build")} aria-label={tf("{name}: open build", { name: c.name })}>
                <GameIcon src={c.icon} name={c.name} size={36} round />
                <span className="row-main">
                  <span className="row-name">{c.name}</span>
                  <span className="row-note tnum">{own ? `${gamesWord(own.games)} · ${pct(own.wins / own.games)}` : t("No games yet")}</span>
                </span>
              </button>
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => openChampion(c.id, "guide")} aria-label={tf("{name}: how to play", { name: c.name })} title={t("How to play")}>
                <Icon name="book" size={16} />
              </button>
              <FavStar id={c.id} name={c.name} size={16} />
            </li>
          );
        })}
      </ul>
      {adding && (
        <ChampionPicker
          title={t("Add a champion")}
          champions={data.champions}
          exclude={favorites}
          onClose={() => setAdding(false)}
          onPick={(c) => {
            setAdding(false);
            void actions.toggleFavorite(c.id);
          }}
        />
      )}
    </Card>
  );
}

function Preferences({ d }: { d: Derived }) {
  const [sample, setSample] = useState(false);
  return (
    <Card
      id="home-preferences"
      title="Preferences"
      extra={
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => actions.setTab("settings")}>
          {t("All settings")}
        </button>
      }
    >
      <div className="home-prefs">
        <QuickToggles />
        <div className="toggle-row">
          <span className="toggle-label">{t("Game mode")}</span>
          <ModeSelect mode={d.gameMode} />
        </div>
      </div>
      <div className="home-overlay">
        <button type="button" className="btn btn-sm" onPointerEnter={loadSample} onClick={() => setSample((on) => !on)}>
          {t(sample ? "Hide preview" : "Preview overlay")}
        </button>
        <button type="button" className="btn btn-sm" onClick={moveOverlay}>
          {t("Move it")}
        </button>
      </div>
      {sample && (
        <Suspense fallback={null}>
          <OverlaySample />
        </Suspense>
      )}
    </Card>
  );
}

function useChecks(mode: GameModeKind): Check[] {
  const league = useWindowCheck();
  const settings = useApp((s) => s.settings);
  const version = useApp((s) => s.data?.version);
  const list = useApp((s) => s.tierLists[mode]);
  useEffect(() => {
    void actions.loadTierList(mode);
  }, [mode, settings.webStats]);

  const overlay: Check = settings.hudEnabled
    ? { id: "overlay", state: "ok", title: "The overlay is on", note: settings.hotkeyHud ? tf("{key} turns it off and on in game.", { key: keyLabel(settings.hotkeyHud) }) : undefined }
    : { id: "overlay", state: "todo", title: "The overlay is off", note: "Nothing will show in your game.", action: { label: "Turn on", run: () => void actions.updateSettings({ hudEnabled: true }) } };

  const patch = displayPatch(version);
  const dataPatch = displayPatch(list?.patch);
  const source = DATA_SOURCE_LABEL[defaultWebSource(mode)];
  const builds: Check = !settings.webStats
    ? { id: "builds", state: "todo", title: "Live stats are off", note: "Builds use the set that ships with the app.", action: { label: "Turn on", run: () => void actions.updateSettings({ webStats: true }) } }
    : list?.status === "ok"
      ? dataPatch && patch && dataPatch !== patch
        ? { id: "builds", state: "wait", title: tf("Builds are from patch {patch}", { patch: dataPatch }), note: tf("The game is on {patch}. {source} hasn't caught up yet.", { patch, source }) }
        : { id: "builds", state: "ok", title: "Builds are up to date", short: tf("Builds are from {source}, patch {patch}", { source, patch: patch ?? "" }), note: [patch && tf("Patch {patch}", { patch }), source, list.fetchedAt && relativeDate(new Date(list.fetchedAt).toISOString())].filter(Boolean).join(" · ") }
      : list?.status === "error"
        ? { id: "builds", state: "todo", title: tf("Couldn't reach {source}", { source }), note: "Builds use saved data until it answers.", action: { label: "Try again", run: () => void actions.loadTierList(mode, true) } }
        : { id: "builds", state: "wait", title: "Loading builds", note: source };

  return [league, overlay, builds];
}

function Readiness({ mode, played }: { mode: GameModeKind; played: boolean }) {
  const checks = useChecks(mode);
  if (checks.every((c) => c.state === "ok"))
    return (
      <p className="play-ready">
        <Icon name="check" size={16} />
        <span>{checks.map((c) => c.short ?? t(c.title)).join(" · ")}</span>
      </p>
    );
  return (
    <Card id="play-checks" title={played ? "Ready to play" : "Before your first game"}>
      <ul className="rows home-checks">
        {checks.map((c) => (
          <CheckRow key={c.id} check={c} />
        ))}
      </ul>
    </Card>
  );
}

function insightText(i: Insight, data: StaticData): [title: string, text: string] {
  switch (i.kind) {
    case "streak":
      return i.tone === "good" ? [t("On a win streak"), tf("You won your last {n} games", { n: i.games })] : [t("On a losing streak"), tf("You lost your last {n} games", { n: i.games })];
    case "champion":
      return [tf(i.tone === "good" ? "Strong on {champion}" : "Struggling on {champion}", { champion: champName(data, i.champion) }), tf("{wr} win rate in {n} games", { wr: pct(i.rate), n: i.games })];
    case "farm":
      return [t(i.tone === "good" ? "Farming better" : "Farming less"), tf("{now} CS a minute in your last {n} games, {before} before that", { now: i.now.toFixed(1), n: i.games, before: i.before.toFixed(1) })];
    case "length":
      return [t(i.tone === "good" ? "Better in long games" : "Better in short games"), tf("{long} wins past 30 minutes, {short} before", { long: pct(i.long), short: pct(i.short) })];
    case "phase":
      return [tf("Most deaths: {phase}", { phase: t(PHASE_NAME[i.phase]) }), tf("{n} deaths per 10 minutes, {rest} in the rest of the game", { n: i.deaths.toFixed(1), rest: i.rest.toFixed(1) })];
    case "deaths":
      return [t("Deaths in losses"), tf("{lost} a game when you lose, {won} when you win", { lost: i.lost.toFixed(1), won: i.won.toFixed(1) })];
  }
}

function StandsOut({ data, history }: { data: StaticData; history: MatchRecord[] }) {
  const found = useMemo(() => insights(history), [history]);
  if (!found?.list.length) return null;
  return (
    <section className="section" aria-labelledby="home-insights">
      <header className="section-head">
        <h2 className="section-title" id="home-insights">
          {t("What stands out")}
        </h2>
        <span className="row-note">{tf("From your last {n} {mode} games", { n: found.games, mode: t(MODE_LABEL[found.mode]) })}</span>
      </header>
      <ul className="home-insights">
        {found.list.map((i) => {
          const [title, text] = insightText(i, data);
          return (
            <li key={`${i.kind}-${i.tone}`} className="panel" data-tone={i.tone}>
              {i.kind === "champion" ? <GameIcon src={findChampion(data, i.champion)?.icon} name={champName(data, i.champion)} size={32} round /> : <Icon name={i.tone === "good" ? "trendUp" : "trendDown"} size={20} />}
              <span>
                <strong>{title}</strong>
                <span className="row-note">{text}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function MatchRow({ m, data }: { m: MatchRecord; data: StaticData }) {
  const name = champName(data, m.champion);
  const won = m.result === "Win";
  const cs = gameCsPerMin(m);
  const queue = queueName(m.queue);
  return (
    <li>
      <button type="button" className="row home-match" data-win={won} onClick={() => openProfileMatch(m.id)}>
        <GameIcon src={findChampion(data, m.champion)?.icon} name={name} size={40} round />
        <span className="row-main">
          <span className="row-name">{name}</span>
          <span className="row-note">{queue ? t(queue) : modeLabel(m)}</span>
        </span>
        <span className="home-kda tnum">
          <strong>
            {m.kills} / {m.deaths} / {m.assists}
          </strong>
          <span className="row-note">{[m.deaths ? tf("{kda} KDA", { kda: ratioText((m.kills + m.assists) / m.deaths) }) : t("No deaths"), cs !== undefined && tf("{n} CS/min", { n: ratioText(cs) })].filter(Boolean).join(" · ")}</span>
        </span>
        <GradeBadge record={m} data={data} />
        <ItemSlots data={data} ids={m.items} />
        <span className="home-result">
          <strong className={won ? "ok" : "bad"}>{t(won ? "Win" : "Loss")}</strong>
          <span className="row-note tnum" title={clock(m.durationSec)}>
            {relativeDate(m.date)}
          </span>
        </span>
      </button>
    </li>
  );
}

function Matches({ data, history }: { data: StaticData; history: MatchRecord[] }) {
  const syncing = useApp((s) => s.syncing);
  return (
    <section className="section" aria-labelledby="play-matches">
      <header className="section-head">
        <h2 className="section-title" id="play-matches">
          {t("Match history")}
        </h2>
        {history.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => actions.setTab("history")}>
            {t("All matches")}
          </button>
        )}
      </header>
      {history.length ? (
        <ul className="panel card-flush rows">
          {history.slice(0, SHOWN_MATCHES).map((m) => (
            <MatchRow key={m.id} m={m} data={data} />
          ))}
        </ul>
      ) : syncing ? (
        <RowsSkeleton rows={6} />
      ) : (
        <p className="panel home-empty">{t("Open the League client and your recent games load by themselves.")}</p>
      )}
    </section>
  );
}

export function HomeView({ d }: { d: Derived }) {
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const picks = useApp((s) => s.recentPicks);
  const favorites = useApp((s) => s.settings.favorites);
  const lastChampion = useApp((s) => s.settings.lastChampion);
  const riotId = useApp((s) => s.account?.riotId);
  const newest = useMemo(() => history.filter((m) => !m.account || !riotId || m.account === riotId).sort((a, b) => b.date.localeCompare(a.date)), [history, riotId]);
  if (!data) return null;
  const [recent] = recentChampions(newest, picks, { lastChampion, limit: 1, known: (id) => !!findChampion(data, id) });
  const featured = findChampion(data, recent?.id ?? favorites[0] ?? "") ?? findChampion(data, "Vayne");
  return (
    <div className="view view-home">
      <HomeProfile champion={featured?.id ?? "Vayne"} games={newest} />
      <div className="home-cols">
        <div className="home-main">
          <NextGoal history={newest} />
          <StandsOut data={data} history={newest} />
          <Matches data={data} history={newest} />
        </div>
        <div className="home-side">
          <Champions data={data} history={newest} favorites={favorites} />
          <Preferences d={d} />
          <Readiness mode={d.gameMode} played={history.length > 0} />
        </div>
      </div>
    </div>
  );
}
