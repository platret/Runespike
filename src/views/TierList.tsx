import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { actions, getState, useApp, type Derived } from "../app/store";
import { useTierHistory } from "../app/tierHistory";
import { previousSnapshot } from "../engine/movers";
import { opggPosition } from "../engine/sources/opgg";
import { POSITION_LABEL, TIERS, compareTierRows, rowsForPosition, type ChampionTierRow, type Tier, type TierMode } from "../engine/sources/tierlists";
import { TIER_CLASSES, championRoles, filterTierEntries, nextSort, sortTierEntries, winRateDeltas, type TierClass, type TierEntry, type TierSort, type TierSortKey } from "../engine/tierView";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { rateLabel, rateName } from "../ui/arenaText";
import { PageMode, ROLE_LABEL, RoleFilter, TurnOnStats, setRoleFor, useSlashFocus } from "../ui/championControls";
import { Empty, Segmented, Spinner, friendlyError } from "../ui/controls";
import { Dropdown } from "../ui/Dropdown";
import { FavStar } from "../ui/FavStar";
import { displayPatch, relativeDate } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { gamesText } from "../ui/OptionRow";
import { PageHeader } from "../ui/PageHeader";
import { Tip } from "../ui/Tip";
import { openBuild } from "./Home";
import { openSettingsSection } from "./settingsUi";
import "./tierlist.css";

export const TIER_MODE_LABEL: Record<TierMode, string> = { mayhem: "ARAM: Mayhem", aram: "ARAM", sr: "Summoner's Rift", arena: "Arena" };
export const TIER_SOURCE: Record<TierMode, { name: string; note: string }> = {
  mayhem: { name: "HexMayhem", note: "All ranks" },
  aram: { name: "OP.GG", note: "All ranks" },
  sr: { name: "OP.GG", note: "Emerald+" },
  arena: { name: "OP.GG", note: "All ranks · % = top-3 finishes" },
};

export const fmtPct = (x: number | undefined, digits = 1) => (x === undefined ? "–" : `${(x * 100).toFixed(digits)}%`);
export const wrTone = (wr: number) => (wr >= 0.515 ? "ok" : wr <= 0.485 ? "bad" : "");

interface Entry extends TierEntry {
  champ?: Champion;
}

export function TierBadge({ tier, size = "md" }: { tier: Tier; size?: "sm" | "md" }) {
  return <span className={`tl-badge tl-badge-${size} tl-t-${tier}`}>{tier}</span>;
}

function Delta({ d }: { d: number }) {
  const dir = d >= 0.0005 ? "up" : d <= -0.0005 ? "down" : "flat";
  return <span className={`tl-delta-${dir} ${dir === "up" ? "ok" : dir === "down" ? "bad" : "dim"}`}>{`${dir === "up" ? "+" : dir === "down" ? "−" : "±"}${Math.abs(d * 100).toFixed(1)}`}</span>;
}

export function ChampTierTip({
  e,
  mode,
  roles,
  tags,
  wrDelta,
  prevPatch,
  hint,
}: {
  e: { row: ChampionTierRow; name: string };
  mode: TierMode;
  roles?: ChampionTierRow[];
  tags?: string[];
  wrDelta?: number;
  prevPatch?: string;
  hint?: string;
}) {
  const r = e.row;
  const facts: Array<[string, ReactNode] | false> = [
    [tx(rateName(mode)), <span className={wrTone(r.winRate)}>{fmtPct(r.winRate, 2)}</span>],
    wrDelta !== undefined && [prevPatch ? tf("vs patch {p}", { p: displayPatch(prevPatch) ?? prevPatch }) : tx("vs last patch"), <Delta d={wrDelta} />],
    r.pickRate !== undefined && [tx("Pick rate"), fmtPct(r.pickRate)],
    r.banRate !== undefined && [tx("Ban rate"), fmtPct(r.banRate)],
    r.games !== undefined && [tx("Games"), r.games.toLocaleString("en-US")],
    r.rank !== undefined && [tx("Rank"), `#${r.rank}${r.position ? ` ${tx(ROLE_LABEL[r.position])}` : ""}`],
  ];
  return (
    <div className="tt tl-tt">
      <div className="tt-head">
        <strong>{e.name}</strong>
        <TierBadge tier={r.tier} />
      </div>
      {!!tags?.length && <span className="dim">{tags.map((t) => tx(t)).join(" · ")}</span>}
      <dl>
        {facts.map(
          (f) =>
            f && (
              <div key={f[0]}>
                <dt>{f[0]}</dt>
                <dd>{f[1]}</dd>
              </div>
            ),
        )}
        {roles?.map((x) => x.position && x.position !== r.position && (
          <div key={x.position}>
            <dt>{tf("As {role}", { role: tx(ROLE_LABEL[x.position]) })}</dt>
            <dd>
              {tf("{tier} tier", { tier: x.tier })} · {fmtPct(x.winRate)}
            </dd>
          </div>
        ))}
      </dl>
      <span className="dim">
        {tx(TIER_MODE_LABEL[mode])} · {TIER_SOURCE[mode].name}
        {hint ? ` · ${tx(hint)}` : ""}
      </span>
    </div>
  );
}

function TiersOff() {
  return (
    <Empty
      icon="power"
      title="Live stats are off"
      action={
        <>
          <TurnOnStats />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              openSettingsSection("data");
              actions.setTab("settings");
            }}
          >
            {tx("Open Settings → Data")}
          </button>
        </>
      }
    >
      {tx("Tier lists come from HexMayhem and OP.GG. Turn live stats on to see this patch's tiers.")}
    </Empty>
  );
}

function TierSkeleton() {
  return (
    <div className="panel card-flush tl-skel" aria-busy="true" aria-label={tx("Loading tier list")}>
      {TIERS.slice(0, 4).map((t, i) => (
        <div key={t} className="tl-row">
          <span className="tl-letter dim">{t}</span>
          <div className="tl-chips">
            {Array.from({ length: [9, 14, 16, 10][i] }, (_, k) => (
              <span key={k} className="skel tl-skel-icon" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function TiersTab({ d }: { d: Derived }) {
  const appMode = d.gameMode;
  const mode = useApp((s) => (s.tierView && s.tierView.base === appMode ? s.tierView.mode : appMode));
  const list = useApp((s) => s.tierLists[mode]);
  const pos = useApp((s) => s.tierPosition ?? opggPosition(s.lastPosition) ?? "adc");
  const webOn = useApp((s) => s.settings.webStats);
  const data = useApp((s) => s.data);
  const history = useTierHistory();
  const rows = list?.rows;
  const status = list?.status ?? "loading";
  const prev = useMemo(() => previousSnapshot(history, mode, list?.patch), [history, mode, list?.patch]);
  const deltas = useMemo(() => winRateDeltas(prev, rows), [prev, rows]);
  const [layout, setLayout] = useState<"tiers" | "table">("tiers");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<TierClass | "all">("all");
  const [sort, setSort] = useState<TierSort>({ key: "tier", desc: false });
  const [, tick] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useSlashFocus(input);
  useEffect(() => {
    void actions.loadTierList(mode);
  }, [mode, webOn]);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const isSr = mode === "sr" && !!rows?.some((r) => r.position);
  const entries = useMemo<Entry[]>(
    () =>
      (isSr ? rowsForPosition(rows ?? [], pos) : (rows ?? [])).map((row) => {
        const champ = data?.championsById.get(row.championKey);
        return { row, champ, name: champ?.name ?? row.championKey, tags: champ?.tags ?? [], wrDelta: deltas.get(`${row.championKey}|${row.position ?? ""}`) };
      }),
    [rows, isSr, pos, data, deltas],
  );
  const shown = useMemo(() => filterTierEntries(entries, { query: q, tag }), [entries, q, tag]);
  const sorted = useMemo(() => sortTierEntries(shown, sort), [shown, sort]);

  const src = TIER_SOURCE[mode];
  const patch = displayPatch(list?.patch);
  const mine = d.baseChampion?.id;
  const refresh = () => void actions.loadTierList(mode, true);
  const open = (e: Entry) => {
    if (!getState().live && e.row.position && e.row.position !== opggPosition(d.position)) setRoleFor(e.row.championKey, e.row.position);
    openBuild(e.row.championKey, mode);
  };
  const key = (e: Entry) => `${e.row.championKey}-${e.row.position ?? ""}`;

  const tiers = () => (
    <div className="panel card-flush">
      {TIERS.map((t) => {
        const inTier = shown.filter((e) => e.row.tier === t).sort((a, b) => compareTierRows(a.row, b.row));
        if (!inTier.length) return null;
        return (
          <section key={t} className="tl-row" aria-label={tf("{tier} tier", { tier: t })}>
            <h2 className="tl-letter">
              {t}
              <small title={tf("{n} champions", { n: inTier.length })}>{inTier.length}</small>
            </h2>
            <div className="tl-chips">
              {inTier.map((e) => (
                <Tip
                  key={key(e)}
                  className="tl-chip-wrap"
                  content={<ChampTierTip e={e} mode={mode} roles={isSr ? championRoles(rows, e.row.championKey) : undefined} tags={e.tags} wrDelta={e.wrDelta} prevPatch={prev?.patch} hint="Click for the build" />}
                >
                  <button
                    type="button"
                    className={`tl-champ ${e.row.championKey === mine ? "tl-hl" : ""}`}
                    onClick={() => open(e)}
                    aria-label={`${e.name}, ${tf("{tier} tier", { tier: t })}, ${fmtPct(e.row.winRate)} ${tx(rateName(mode)).toLowerCase()}`}
                    data-champion={e.row.championKey}
                  >
                    <GameIcon src={e.champ?.icon} name={e.name} size={48} />
                    <span>{fmtPct(e.row.winRate)}</span>
                  </button>
                  <FavStar id={e.row.championKey} name={e.name} size={12} className="tl-fav" />
                </Tip>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );

  const table = () => {
    const most = (of: (r: ChampionTierRow) => number | undefined) => Math.max(...entries.map((e) => of(e.row) ?? 0));
    const top = { pick: most((r) => r.pickRate), ban: most((r) => r.banRate) };
    const bar = (value: number | undefined, max: number) => (
      <span className="tl-share">
        {fmtPct(value)}
        <span aria-hidden="true">
          <i style={{ width: `${max ? ((value ?? 0) / max) * 100 : 0}%` }} />
        </span>
      </span>
    );
    const cols: Array<{ key: TierSortKey; label: string; title?: string; cell: (e: Entry) => ReactNode; cls?: string; has?: boolean }> = [
      { key: "win", label: rateLabel(mode) === "Win" ? "Win rate" : rateLabel(mode), cell: (e) => <span className={`tl-num-v ${wrTone(e.row.winRate)}`}>{fmtPct(e.row.winRate, 2)}</span>, cls: "tl-wr" },
      {
        key: "delta",
        label: "Change||win rate",
        title: prev?.patch && tf("Win rate change since patch {p}", { p: displayPatch(prev.patch) ?? prev.patch }),
        cell: (e) => (e.wrDelta === undefined ? "–" : <Delta d={e.wrDelta} />),
        has: entries.some((e) => e.wrDelta !== undefined),
      },
      { key: "pick", label: "Picked", cell: (e) => bar(e.row.pickRate, top.pick), has: entries.some((e) => e.row.pickRate !== undefined) },
      { key: "ban", label: "Banned", cell: (e) => bar(e.row.banRate, top.ban), has: entries.some((e) => e.row.banRate !== undefined) },
      { key: "games", label: "Games", cell: (e) => (e.row.games === undefined ? "–" : gamesText(e.row.games)), has: entries.some((e) => e.row.games !== undefined) },
    ];
    const visible = cols.filter((c) => c.has !== false);
    const head = (k: TierSortKey, label: string, cls = "", title?: string) => (
      <th key={k} scope="col" className={cls} aria-sort={sort.key === k ? (sort.desc ? "descending" : "ascending") : "none"}>
        <button type="button" onClick={() => setSort((s) => nextSort(s, k))} title={title}>
          {tx(label)}
          <Icon name="chevronDown" size={12} />
        </button>
      </th>
    );
    return (
      <div className="panel card-flush">
        <table className="table tl-table" aria-label={tx("Champion tiers")}>
          <thead>
            <tr>
              {head("tier", "Tier", "tl-c-tier")}
              {head("champion", "Champion")}
              {visible.map((c) => head(c.key, c.label, "num", c.title))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((e) => (
              <tr
                key={key(e)}
                className={e.row.championKey === mine ? "tl-hl" : ""}
                onClick={() => open(e)}
                tabIndex={0}
                aria-label={tf("{name}: open build", { name: e.name })}
                data-champion={e.row.championKey}
                onKeyDown={(ev) => {
                  if (ev.key !== "Enter" && ev.key !== " ") return;
                  ev.preventDefault();
                  open(e);
                }}
              >
                <td className="tl-c-tier">
                  <TierBadge tier={e.row.tier} />
                </td>
                <td>
                  <span className="tl-cell-champ">
                    <GameIcon src={e.champ?.icon} name={e.name} size={32} />
                    <b>{e.name}</b>
                    <FavStar id={e.row.championKey} name={e.name} size={14} className="tl-row-fav" />
                  </span>
                </td>
                {visible.map((c) => (
                  <td key={c.key} className={`num ${c.cls ?? ""}`}>
                    {c.cell(e)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const again = (
    <button type="button" className="btn" onClick={refresh}>
      <Icon name="refresh" size={16} />
      {tx("Try again")}
    </button>
  );
  const body = !webOn ? (
    <TiersOff />
  ) : status === "loading" && !rows?.length ? (
    <TierSkeleton />
  ) : status === "error" && !rows?.length ? (
    <Empty icon="warning" tone="error" title="Couldn't load the tier list" action={again}>
      {list?.error ? tx(friendlyError(list.error)) : tf("{site} didn't answer or changed its page.", { site: src.name })}
    </Empty>
  ) : !entries.length ? (
    <Empty icon="info" title="No tier data yet" action={again}>
      {isSr ? tf("Nothing for {role} on this page.", { role: tx(POSITION_LABEL[pos]) }) : tx("The source page had no champion rows.")}
    </Empty>
  ) : !shown.length ? (
    <Empty
      icon="search"
      title={q ? tf("No champion matches “{q}”", { q }) : tx("No champion matches these filters")}
      action={
        <button
          type="button"
          className="btn"
          onClick={() => {
            setQ("");
            setTag("all");
          }}
        >
          {tx("Clear filters")}
        </button>
      }
    >
      {q ? tx("Check the spelling, or search by part of the name.") : tx("Try another class.")}
    </Empty>
  ) : layout === "tiers" ? (
    tiers()
  ) : (
    table()
  );

  return (
    <div className="view tl-view">
      <PageHeader title="Tier list" sub={mode === "sr" ? tx("The strongest champions on Summoner's Rift this patch.") : tf("The strongest champions in {mode} this patch.", { mode: tx(TIER_MODE_LABEL[mode]) })}>
        {webOn && (
          <Segmented
            label={tx("Layout")}
            value={layout}
            onChange={setLayout}
            options={[
              { value: "tiers", label: "Tiers" },
              { value: "table", label: "Table" },
            ]}
          />
        )}
        <PageMode mode={mode} />
      </PageHeader>
      <section className="section" aria-label={tx("Champion tiers")}>
        {webOn && (
          <div className="ch-tools">
            {isSr && <RoleFilter value={pos} onChange={actions.setTierPosition} />}
            <label className="search ch-find">
              <Icon name="search" size={16} />
              <input ref={input} value={q} placeholder={tx("Search champions…")} onChange={(e) => setQ(e.target.value)} aria-label={tx("Search champions")} spellCheck={false} autoComplete="off" />
              {q ? (
                <button type="button" className="icon-btn icon-btn-sm" onClick={() => setQ("")} aria-label={tx("Clear search")}>
                  <Icon name="close" size={14} />
                </button>
              ) : (
                <kbd className="kbd">/</kbd>
              )}
            </label>
            <Dropdown<TierClass | "all">
              label="Class"
              className="tl-class-filter"
              value={tag}
              options={[{ value: "all", label: "All classes" }, ...TIER_CLASSES.map((c) => ({ value: c, label: c }))]}
              onChange={setTag}
            />
          </div>
        )}
        {body}
        {webOn && !!rows?.length && (
          <div className="tl-sub">
            {[
              q || tag !== "all" ? tf("{n} of {total}", { n: shown.length, total: entries.length }) : tf("{n} champions", { n: entries.length }),
              `${src.name}, ${tx(src.note)}`,
              patch && tf("Patch {patch}", { patch }),
              list?.fetchedAt && tf("Updated {t}", { t: relativeDate(new Date(list.fetchedAt).toISOString()) }),
              status === "error" && tx("Showing cached data"),
            ]
              .filter(Boolean)
              .join(" · ")}
            <button type="button" className="btn btn-ghost btn-sm" onClick={refresh} disabled={status === "loading"} title={list?.fetchedAt ? new Date(list.fetchedAt).toLocaleString() : undefined}>
              {status === "loading" ? <Spinner size={14} /> : <Icon name="refresh" size={14} />}
              {tx("Refresh")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
