import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { MODE_LABEL, actions, getState, myOpggLink, useApp, type GameModeKind } from "../app/store";
import * as bridge from "../bridge";
import { gameCsPerMin } from "../engine/farm";
import { parseHistoryImport } from "../engine/history";
import { historyCsv, historyTsv } from "../engine/historyExport";
import { matchMode } from "../engine/mode";
import { queueShort } from "../engine/queues";
import { MODE_ORDER, groupByDay, matchAwards, profileTotals, type DayGroup } from "../engine/profile";
import type { MatchRecord, StaticData } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { ActionMenu, type MenuGroup } from "../ui/ActionMenu";
import { Dropdown } from "../ui/Dropdown";
import { GameIcon } from "../ui/GameIcon";
import { PageHeader } from "../ui/PageHeader";
import { SectionTabs } from "../ui/SectionTabs";
import { toast } from "../ui/Toasts";
import { Empty } from "../ui/controls";
import { clock, relativeDate, winRate } from "../ui/format";
import { Icon } from "../ui/icons";
import { copyOpggLink } from "../ui/opggLink";
import { useDialogFocus } from "../ui/useDialogFocus";
import { PostGameSummary } from "./PostGame";
import { PatchTable, ProfileForm } from "./ProfileForm";
import { GradeBadge, PhaseTable, Strengths } from "./ReportCard";
import { ProfileMatch } from "./ProfileMatch";
import { onProfileMatch, takeProfileMatch } from "./profileNav";
import { AugIcons, AwardTally, Awards, BestAugments, BestItems, ChampionPool, Figures, ItemSlots, MODE_SHORT, champName, gamesWord, kdaText, modeLabel, ratioText, resultWord, uiLocale, wl, type Figure } from "./profileParts";
import "./history.css";

type ModeFilter = "all" | GameModeKind;
type ResultFilter = "all" | "Win" | "Lose";
type SubTab = "games" | "stats";

const MATCH_PAGE = 30;

function downloadText(text: string, file: string, mime: string, what: string) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast(tf("{what} copied to clipboard", { what }), "good", { detail: tf("Saving is unavailable here: paste it into a {ext} file.", { ext: file.split(".").pop() ?? "" }) }),
      () => toast(tx("Couldn't export history"), "bad", { detail: tx("Saving and the clipboard are both unavailable here.") }),
    );
  if (bridge.isTauri) {
    void bridge
      .saveExport(file, new Blob([text], { type: mime }))
      .then((saved) => {
        if (!saved) throw new Error("not saved");
        toast(tf("Exported {what}", { what }), "good", { detail: saved });
        void bridge.revealExport(saved).catch(() => {});
      })
      .catch(() => void copy());
    return;
  }
  try {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(tf("Exported {what}", { what }), "good", { detail: tf("Saved as {file} in your Downloads folder.", { file }) });
  } catch {
    void copy();
  }
}

const today = () => new Date().toISOString().slice(0, 10);

function exportHistory(history: MatchRecord[]) {
  downloadText(JSON.stringify(history, null, 2), `runespike-history-${today()}.json`, "application/json", gamesWord(history.length));
}

function exportCsv(history: MatchRecord[]) {
  downloadText("\uFEFF" + historyCsv(history, getState().data), `runespike-history-${today()}.csv`, "text/csv", tf("{games} as CSV", { games: gamesWord(history.length) }));
}

function copyForSheet(history: MatchRecord[]) {
  void navigator.clipboard.writeText(historyTsv(history, getState().data)).then(
    () => toast(tf("{games} copied", { games: gamesWord(history.length) }), "good", { detail: tx("Paste into Excel or Google Sheets: each value lands in its own cell.") }),
    () => toast(tx("Couldn't copy"), "bad", { detail: tx("The clipboard is unavailable here. Use Export CSV instead.") }),
  );
}

async function importFile(file: File) {
  let parsed;
  try {
    parsed = parseHistoryImport(JSON.parse(await file.text()));
  } catch (e) {
    toast(tx("Import failed"), "bad", { detail: e instanceof SyntaxError ? tf("{file} isn't valid JSON.", { file: file.name }) : String(e instanceof Error ? e.message : e) });
    return;
  }
  const { records, invalid } = parsed;
  const existing = new Set(getState().history.map((m) => m.id));
  const fresh = records.filter((r) => !existing.has(r.id));
  const dupes = records.length - fresh.length;
  if (!fresh.length) {
    const why = records.length ? tf("All {n} games are already in your history.", { n: records.length }) : tx("No valid games found in this file.");
    const unreadable = invalid === 1 ? tx("1 entry was unreadable.") : tf("{n} entries were unreadable.", { n: invalid });
    toast(tx("Nothing new to import"), invalid && !records.length ? "bad" : "info", { detail: invalid ? `${why} ${unreadable}` : why });
    return;
  }
  await actions.importHistory(fresh);
  const extra = [dupes ? tf("{n} already present", { n: dupes }) : "", invalid ? tf("{n} unreadable skipped", { n: invalid }) : ""].filter(Boolean).join(" · ");
  toast(fresh.length === 1 ? tx("Imported 1 game") : tf("Imported {n} games", { n: fresh.length }), "good", { detail: extra || tf("From {file}.", { file: file.name }) });
}

const importedPast = (n: number) => (n === 1 ? tx("Imported 1 past game") : tf("Imported {n} past games", { n }));

async function importPast() {
  const id = toast(tx("Importing past games from the League client…"), "info", { duration: 60_000 });
  try {
    const n = await actions.importClientHistory();
    toast(n ? importedPast(n) : tx("No new games to import"), n ? "good" : "info", { id, detail: n ? tx("From the League client's match history. Augments and the enemy team aren't included for these.") : tx("Your recent games are already in History.") });
  } catch (e) {
    toast(tx("Couldn't import past games"), "bad", { id, detail: String((e as Error)?.message ?? e) });
  }
}

function ClearDialog({ onClose, returnTo }: { onClose: () => void; returnTo: () => HTMLElement | null | undefined }) {
  const [sure, setSure] = useState(false);
  const n = getState().history.length;
  const dialog = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useDialogFocus(dialog, { initial: cancel, returnTo });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const clear = async () => {
    await actions.clearHistory();
    onClose();
    toast(tx("Match history cleared"), "good", { detail: n === 1 ? tx("1 recorded game deleted from this PC.") : tf("{n} recorded games deleted from this PC.", { n }) });
  };
  return createPortal(
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="dialog hi-clear" role="alertdialog" aria-modal="true" aria-label={tx("Clear match history")} aria-describedby="hi-clear-desc">
        <h2 className="dialog-title">{tx("Clear your match history?")}</h2>
        <p id="hi-clear-desc">
          {`${n === 1 ? tx("This deletes the 1 recorded game from this PC: results, builds, augments and timelines.") : tf("This deletes all {n} recorded games from this PC: results, builds, augments and timelines.", { n })} `}
          {tx("This can't be undone.")} {tx("Want to keep a copy? Use Backup in this menu first.")}
        </p>
        <label className="hi-check">
          <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          {tx("I understand my match history will be permanently deleted")}
        </label>
        <div className="dialog-foot">
          <button ref={cancel} type="button" className="btn" onClick={onClose}>
            {tx("Cancel")}
          </button>
          <button type="button" className="btn btn-danger" disabled={!sure} onClick={() => void clear()}>
            {tx("Delete history")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function BackupInput({ input }: { input: RefObject<HTMLInputElement | null> }) {
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void importFile(file);
  };
  return <input ref={input} type="file" accept="application/json,.json" hidden onChange={onChange} />;
}

function HistoryMenu() {
  const opgg = useApp((s) => myOpggLink(s.settings));
  const [clearing, setClearing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const groups: MenuGroup[] = [
    {
      title: tx("Export"),
      actions: [
        { icon: "external", label: tx("Export CSV"), hint: tx("A spreadsheet file (.csv) of every game"), run: () => exportCsv(getState().history) },
        { icon: "grid", label: tx("Copy for spreadsheet"), hint: tx("Paste into Excel or Google Sheets"), run: () => copyForSheet(getState().history) },
        { icon: "book", label: tx("Backup"), hint: tx("A full copy (.json) Runespike can import again"), run: () => exportHistory(getState().history) },
        ...(opgg ? [{ icon: "user" as const, label: tx("Copy OP.GG link"), hint: tx("Your OP.GG profile, with every game"), run: () => void copyOpggLink(opgg) }] : []),
      ],
    },
    {
      title: tx("Import"),
      actions: [
        { icon: "refresh", label: tx("Import past games"), hint: tx("Your recent games from the League client's match history"), run: () => void importPast() },
        { icon: "folder", label: tx("Import backup"), hint: tx("Merge games from a Runespike backup (.json)"), run: () => file.current?.click() },
      ],
    },
    { actions: [{ icon: "trash", label: tx("Clear history"), hint: tx("Delete every recorded game"), danger: true, run: () => setClearing(true) }] },
  ];
  return (
    <>
      <ActionMenu label={tx("Manage history")} groups={groups} triggerRef={trigger} />
      <BackupInput input={file} />
      {clearing && <ClearDialog onClose={() => setClearing(false)} returnTo={() => trigger.current} />}
    </>
  );
}

function NoGames() {
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const start = () => {
    setBusy(true);
    void importPast().finally(() => setBusy(false));
  };
  return (
    <div className="panel hi-none">
      <Empty
        icon="history"
        title="No games recorded yet"
        action={
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={start} title={tx("Your recent games from the League client's match history (the client must be open)")}>
              {busy ? tx("Importing…") : tx("Import past games")}
            </button>
            <button type="button" className="btn" onClick={() => file.current?.click()} title={tx("Merge games from a Runespike history export (.json)")}>
              {tx("Import a backup")}
            </button>
          </>
        }
      >
        {tx("Play a game with Runespike open. When it ends, your result, KDA, items and the enemy team are saved here, on this PC only.")}
      </Empty>
      <BackupInput input={file} />
    </div>
  );
}

function Who() {
  const riotId = useApp((s) => s.settings.myRiotId);
  const region = useApp((s) => s.settings.myRegion);
  const streamer = useApp((s) => s.settings.streamerMode);
  if (!streamer && !riotId) return <>{tx("Your Riot ID shows here after your first game with Runespike open.")}</>;
  return (
    <>
      <span className="hi-who">{streamer ? tx("Name hidden") : riotId}</span>
      {[region?.toUpperCase(), tx("Games recorded on this PC")].filter(Boolean).map((x) => ` · ${x}`)}
    </>
  );
}

const BEST_MIN_GAMES = 3;

function bestChampion(games: MatchRecord[]): { id: string; games: number; wins: number; proven: boolean } | undefined {
  const by = new Map<string, { id: string; games: number; wins: number }>();
  for (const m of games) {
    const c = by.get(m.champion) ?? { id: m.champion, games: 0, wins: 0 };
    c.games++;
    if (m.result === "Win") c.wins++;
    by.set(m.champion, c);
  }
  const all = [...by.values()].sort((a, b) => b.games - a.games);
  const proven = all.filter((c) => c.games >= BEST_MIN_GAMES).sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games)[0];
  return proven ? { ...proven, proven: true } : all[0] && { ...all[0], proven: false };
}

const TREND_GAMES = 20;

function Totals({ games, data, onForm }: { games: MatchRecord[]; data: StaticData; onForm: () => void }) {
  const items = useMemo((): Figure[] => {
    const t = profileTotals(games);
    const per = (n: number) => (n / Math.max(1, t.games)).toFixed(1);
    const top = bestChampion(games);
    const recent = [...games].sort((a, b) => b.date.localeCompare(a.date)).slice(0, TREND_GAMES);
    const recentRate = recent.filter((m) => m.result === "Win").length / Math.max(1, recent.length);
    const out: Figure[] = [
      { key: "games", value: t.games, label: t.games === 1 ? tx("Game") : tx("Games"), note: wl(t.wins, t.losses) },
      {
        key: "rate",
        value: winRate(t.winRate),
        label: tx("Win rate"),
        note: games.length > TREND_GAMES && (
          <button type="button" className="hi-link" onClick={onForm} title={tx("Open your form")}>
            {tf("{wr} in the last {n}", { wr: winRate(recentRate), n: TREND_GAMES })}
          </button>
        ),
      },
      { key: "kda", value: t.deaths === 0 ? tx("Perfect") : ratioText(t.kda), label: "KDA", note: `${per(t.kills)} / ${per(t.deaths)} / ${per(t.assists)}` },
    ];
    if (t.csPerMin)
      out.push({
        key: "cs",
        value: t.csPerMin.perMin.toFixed(1),
        label: tx("CS / min"),
        title: t.csPerMin.games === 1 ? tx("Average over 1 game with a recorded timeline") : tf("Average over {n} games with a recorded timeline", { n: t.csPerMin.games }),
      });
    if (top)
      out.push({
        key: "best",
        value: (
          <>
            <GameIcon src={data.championsById.get(top.id)?.icon} name={champName(data, top.id)} size={24} round />
            {champName(data, top.id)}
          </>
        ),
        label: top.proven ? tx("Best champion") : tx("Most played"),
        note: top.proven ? tf("{wr} in {n} games", { wr: winRate(top.wins / top.games), n: top.games }) : gamesWord(top.games),
      });
    return out;
  }, [games, data, onForm]);
  return <Figures items={items} className="hi-totals" />;
}

function dayLabel(g: DayGroup): string {
  if (g.daysAgo === 0) return tx("Today");
  if (g.daysAgo === 1) return tx("Yesterday");
  const [y, m, d] = g.day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(uiLocale(), {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
  });
}

function MatchRow({ m, data, history, today: isToday, onOpen }: { m: MatchRecord; data: StaticData; history: MatchRecord[]; today: boolean; onOpen: () => void }) {
  const name = champName(data, m.champion);
  const win = m.result === "Win";
  const cs = gameCsPerMin(m);
  const queue = queueShort(m.queue);
  const awards = useMemo(() => matchAwards(m, history), [m, history]);
  const date = new Date(m.date);
  return (
    <li>
      <button
        type="button"
        className="row hi-match"
        data-match={m.id}
        data-result={win ? "win" : "loss"}
        onClick={onOpen}
        aria-label={tf("{result} on {champion}, {kda}. Open match", { result: resultWord(win), champion: name, kda: `${m.kills}/${m.deaths}/${m.assists}` })}
      >
        <GameIcon src={data.championsById.get(m.champion)?.icon} name={name} size={40} round />
        <span className="row-main">
          <span className="row-name">{name}</span>
          <span className="row-note">
            {queue ? tx(queue) : modeLabel(m, MODE_SHORT)} · {clock(m.durationSec)}
          </span>
        </span>
        <span className="hi-result" title={date.toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" })}>
          <strong className={win ? "ok" : "bad"}>{win ? tx("Win") : tx("Loss")}</strong>
          <span className="row-note">{isToday ? relativeDate(m.date) : date.toLocaleTimeString(uiLocale(), { hour: "numeric", minute: "2-digit" })}</span>
        </span>
        <span className="hi-kda tnum">
          <strong>
            {m.kills} / {m.deaths} / {m.assists}
          </strong>
          <span className="row-note">
            {m.deaths === 0 ? tx("Perfect KDA") : tf("{kda} KDA", { kda: kdaText(m.kills, m.deaths, m.assists) })}
            {cs !== undefined && ` · ${tf("{n} CS/min", { n: cs.toFixed(1) })}`}
          </span>
        </span>
        <GradeBadge record={m} data={data} />
        <ItemSlots data={data} ids={m.items} />
        <span className="hi-extra">
          <AugIcons names={m.augments} />
          <Awards awards={awards} champion={name} />
        </span>
        <Icon name="chevron" size={16} className="hi-go" />
      </button>
    </li>
  );
}

interface Filters {
  mode: ModeFilter;
  result: ResultFilter;
  champion?: string;
}

const NO_FILTERS: Filters = { mode: "all", result: "all" };

const inMode = (mode: ModeFilter) => (m: MatchRecord) => mode === "all" || matchMode(m) === mode;

function FilterBar({ history, clientCount, data, filters, setFilters, all }: { history: MatchRecord[]; clientCount: number; data: StaticData; filters: Filters; setFilters: (f: Filters) => void; all: boolean }) {
  const showClient = useApp((s) => s.settings.showClientGames);
  const { mode, result, champion } = filters;
  const modes = useMemo(
    () => MODE_ORDER.map((k) => ({ value: k, label: MODE_LABEL[k], games: history.filter(inMode(k)).length })).filter((o) => o.games),
    [history],
  );
  const champions = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of history) if (inMode(mode)(m) && (result === "all" || m.result === result)) count.set(m.champion, (count.get(m.champion) ?? 0) + 1);
    if (champion && !count.has(champion)) count.set(champion, 0);
    return [...count.entries()].map(([value, games]) => ({ value, label: champName(data, value), games })).sort((a, b) => b.games - a.games || a.label.localeCompare(b.label));
  }, [history, mode, result, champion, data]);
  const active = mode !== "all" || (all && (result !== "all" || !!champion));
  const quiet = (on: boolean) => `hi-filter ${on ? "is-on" : ""}`;
  const count = (o: { value: string; label: string; games: number }) => ({ ...o, hint: gamesWord(o.games) });
  return (
    <div className="hi-filters">
      {all && active && (
        <button type="button" className="icon-btn" aria-label={tx("Reset filters")} title={tx("Reset filters")} onClick={() => setFilters(NO_FILTERS)}>
          <Icon name="close" size={14} />
        </button>
      )}
      {(modes.length > 1 || mode !== "all") && (
        <Dropdown<ModeFilter>
          className={quiet(mode !== "all")}
          align="right"
          label="Game mode"
          value={mode}
          options={[{ value: "all", label: "All modes" }, ...modes.map(count)] as Array<{ value: ModeFilter; label: string; hint?: string }>}
          onChange={(v) => setFilters({ ...filters, mode: v })}
        />
      )}
      {all && (
        <>
          <Dropdown<ResultFilter>
            className={quiet(result !== "all")}
            align="right"
            label="Result"
            value={result}
            options={[
              { value: "all", label: "All results" },
              { value: "Win", label: "Wins" },
              { value: "Lose", label: "Losses" },
            ]}
            onChange={(v) => setFilters({ ...filters, result: v })}
          />
          <Dropdown
            className={`${quiet(!!champion)} hi-champ-filter`}
            align="right"
            label="Champion"
            value={champion ?? "all"}
            options={[{ value: "all", label: "All champions" }, ...champions.map(count)]}
            onChange={(v) => setFilters({ ...filters, champion: v === "all" ? undefined : v })}
          />
        </>
      )}
      {clientCount > 0 && (
        <label className="hi-check hi-imported" title={tx("Games imported from the League client's match history")}>
          <input type="checkbox" aria-label={tx("Imported games")} checked={showClient} onChange={(e) => void actions.updateSettings({ showClientGames: e.target.checked })} />
          {`${tx("Imported")} (${clientCount})`}
        </label>
      )}
    </div>
  );
}

function Games({ history, all, data, filters, setFilters, limit, setLimit, onOpen }: { history: MatchRecord[]; all: MatchRecord[]; data: StaticData; filters: Filters; setFilters: (f: Filters) => void; limit: number; setLimit: (n: number) => void; onOpen: (id: string) => void }) {
  const days = useMemo(() => {
    const { mode, result, champion } = filters;
    return groupByDay(history.filter((m) => inMode(mode)(m) && (result === "all" || m.result === result) && (!champion || m.champion === champion)));
  }, [history, filters]);
  const total = days.reduce((n, g) => n + g.games.length, 0);

  if (!total)
    return (
      <div className="panel">
        <Empty
          title="No games match these filters"
          icon="search"
          action={
            <button type="button" className="btn" onClick={() => setFilters(NO_FILTERS)}>
              {tx("Reset filters")}
            </button>
          }
        />
      </div>
    );

  let left = limit;
  return (
    <>
      {days.map((g) => {
        const shown = g.games.slice(0, Math.max(0, left));
        left -= g.games.length;
        if (!shown.length) return null;
        return (
          <section key={g.day} className="hi-day" aria-label={dayLabel(g)}>
            <h2 className="hi-day-head">
              {dayLabel(g)} <span className="dim">{[wl(g.wins, g.losses), tf("{kda} KDA", { kda: ratioText(g.kda) })].join(", ")}</span>
            </h2>
            <ul className="panel card-flush rows">
              {shown.map((m) => (
                <MatchRow key={m.id} m={m} data={data} history={all} today={g.daysAgo === 0} onOpen={() => onOpen(m.id)} />
              ))}
            </ul>
          </section>
        );
      })}
      {total > limit && (
        <button type="button" className="btn hi-more" onClick={() => setLimit(limit + MATCH_PAGE)}>
          {total - limit === 1 ? tx("Show more · 1 older game") : tf("Show more · {n} older games", { n: total - limit })}
        </button>
      )}
    </>
  );
}

function Stats({ games, data, onPick }: { games: MatchRecord[]; data: StaticData; onPick: (champion: string, mode?: GameModeKind) => void }) {
  return (
    <>
      <Strengths games={games} data={data} />
      <ProfileForm games={games} data={data} />
      <PhaseTable games={games} />
      <ChampionPool games={games} data={data} onPick={onPick} />
      <div className="pf-grid">
        <BestItems games={games} data={data} />
        <AwardTally games={games} />
        <BestAugments games={games} />
        <PatchTable games={games} />
      </div>
    </>
  );
}

const TABS: Array<{ id: SubTab; label: string }> = [
  { id: "games", label: "Games" },
  { id: "stats", label: "Your stats" },
];

export function HistoryView() {
  const all = useApp((s) => s.history);
  const showClient = useApp((s) => s.settings.showClientGames);
  const clientCount = useMemo(() => all.filter((m) => m.source === "client").length, [all]);
  const history = useMemo(() => (showClient ? all : all.filter((m) => m.source !== "client")), [all, showClient]);
  const data = useApp((s) => s.data)!;
  const place = useApp((s) => s.profileTab);
  const tab: SubTab = place === "pool" || place === "form" ? "stats" : "games";
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [limit, setLimit] = useState(MATCH_PAGE);
  const [openId, setOpenId] = useState<string | null>(() => takeProfileMatch());
  const [summary, setSummary] = useState<MatchRecord | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<{ top: number; id: string } | null>(null);
  const scroller = () => root.current?.closest<HTMLElement>(".content") ?? null;

  useEffect(
    () =>
      onProfileMatch((id) => {
        back.current = null;
        setSummary(null);
        setOpenId(id);
      }),
    [],
  );
  useEffect(() => setLimit(MATCH_PAGE), [filters, showClient]);
  useEffect(() => {
    if (place === "pool") root.current?.querySelector("[data-section=pool]")?.scrollIntoView({ block: "center" });
  }, [place]);

  const open = openId ? all.find((m) => m.id === openId) : undefined;
  useEffect(() => {
    if (openId && !open) setOpenId(null);
  }, [openId, open]);

  useLayoutEffect(() => {
    const sc = scroller();
    if (open) {
      sc?.scrollTo({ top: 0 });
      return;
    }
    const b = back.current;
    if (!b) return;
    back.current = null;
    if (sc) sc.scrollTop = b.top;
    root.current?.querySelector<HTMLElement>(`[data-match="${CSS.escape(b.id)}"]`)?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id]);

  const openMatch = (id: string) => {
    back.current = { top: scroller()?.scrollTop ?? 0, id };
    setOpenId(id);
  };
  const closeMatch = () => {
    if (!back.current && openId) back.current = { top: 0, id: openId };
    setOpenId(null);
  };
  const summaryModal = summary && <PostGameSummary record={summary} onClose={() => setSummary(null)} onOpenHistory={() => setSummary(null)} />;

  if (!all.length)
    return (
      <div className="view view-matches" ref={root}>
        <PageHeader title="Matches" sub="Your last games and how you played." />
        <NoGames />
      </div>
    );

  if (open)
    return (
      <div className="view view-matches" ref={root}>
        <ProfileMatch record={open} history={all} data={data} onBack={closeMatch} onSummary={() => setSummary(open)} />
        {summaryModal}
      </div>
    );

  const scoped = tab === "stats" ? history.filter(inMode(filters.mode)) : history;
  return (
    <div className="view view-matches" ref={root}>
      <PageHeader title="Matches" sub={<Who />}>
        <HistoryMenu />
      </PageHeader>
      {history.length > 0 && <Totals games={history} data={data} onForm={() => actions.setProfileTab("form")} />}
      <div className="hi-bar">
        <SectionTabs<SubTab> label="Matches" idPrefix="matches" sections={TABS} value={tab} onChange={(t) => actions.setProfileTab(t === "stats" ? "form" : "overview")} />
        <FilterBar history={history} clientCount={clientCount} data={data} filters={filters} setFilters={setFilters} all={tab === "games" && history.length > 0} />
      </div>
      {!history.length ? (
        <div className="panel">
          <Empty
            title="Your imported games are hidden"
            icon="history"
            action={
              <button type="button" className="btn" onClick={() => void actions.updateSettings({ showClientGames: true })}>
                {tx("Show imported games")}
              </button>
            }
          >
            {tx("Every game here was imported from the League client.")}
          </Empty>
        </div>
      ) : tab === "games" ? (
        <Games history={history} all={all} data={data} filters={filters} setFilters={setFilters} limit={limit} setLimit={setLimit} onOpen={openMatch} />
      ) : (
        <Stats
          games={scoped}
          data={data}
          onPick={(champion, mode) => {
            setFilters({ mode: mode ?? "all", result: "all", champion });
            actions.setProfileTab("overview");
          }}
        />
      )}
      {summaryModal}
    </div>
  );
}
