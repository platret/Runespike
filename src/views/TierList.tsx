import { useEffect, useMemo, useState, type ReactNode } from "react";
import { actions, useApp, type ChampList } from "../app/store";
import { useTierHistory } from "../app/tierHistory";
import { previousSnapshot } from "../engine/movers";
import { POSITION_LABEL, TIERS, compareTierRows, type ChampionTierRow, type Tier, type TierMode, type TierPosition } from "../engine/sources/tierlists";
import { championRoles, nextSort, sortTierEntries, winRateDeltas, type TierEntry, type TierSort, type TierSortKey } from "../engine/tierView";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { rateLabel, rateName } from "../ui/arenaText";
import { ROLE_LABEL, TurnOnStats } from "../ui/championControls";
import { Empty, Spinner, friendlyError } from "../ui/controls";
import { FavStar } from "../ui/FavStar";
import { displayPatch, relativeDate } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { gamesText } from "../ui/OptionRow";
import { Tip } from "../ui/Tip";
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
  champ: Champion;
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

export function NoTiers({ mode, position }: { mode: TierMode; position?: TierPosition }) {
  const list = useApp((s) => s.tierLists[mode]);
  const webOn = useApp((s) => s.settings.webStats);
  const status = list?.status ?? "loading";
  if (!webOn) return <TiersOff />;
  if (status === "loading" && !list?.rows?.length) return <TierSkeleton />;
  const again = (
    <button type="button" className="btn" onClick={() => void actions.loadTierList(mode, true)}>
      <Icon name="refresh" size={16} />
      {tx("Try again")}
    </button>
  );
  return status === "error" && !list?.rows?.length ? (
    <Empty icon="warning" tone="error" title="Couldn't load the tier list" action={again}>
      {list?.error ? tx(friendlyError(list.error)) : tf("{site} didn't answer or changed its page.", { site: TIER_SOURCE[mode].name })}
    </Empty>
  ) : (
    <Empty icon="info" title="No tier data yet" action={again}>
      {position ? tf("Nothing for {role} on this page.", { role: tx(POSITION_LABEL[position]) }) : tx("The source page had no champion rows.")}
    </Empty>
  );
}

export function TierSource({ mode }: { mode: TierMode }) {
  const list = useApp((s) => s.tierLists[mode]);
  const webOn = useApp((s) => s.settings.webStats);
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  if (!webOn || !list?.rows?.length) return null;
  const { status, fetchedAt } = list;
  const src = TIER_SOURCE[mode];
  const patch = displayPatch(list.patch);
  return (
    <div className="tl-sub">
      {[
        `${src.name}, ${tx(src.note)}`,
        patch && tf("Patch {patch}", { patch }),
        fetchedAt && tf("Updated {t}", { t: relativeDate(new Date(fetchedAt).toISOString()) }),
        status === "error" && tx("Showing cached data"),
      ]
        .filter(Boolean)
        .join(" · ")}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void actions.loadTierList(mode, true)} disabled={status === "loading"} title={fetchedAt ? new Date(fetchedAt).toLocaleString() : undefined}>
        {status === "loading" ? <Spinner size={14} /> : <Icon name="refresh" size={14} />}
        {tx("Refresh")}
      </button>
    </div>
  );
}

export function TierList({
  mode,
  view,
  champions,
  shown: found,
  rowOf,
  mine,
  onOpen,
}: {
  mode: TierMode;
  view: Exclude<ChampList, "cards">;
  champions: Champion[];
  shown: Champion[];
  rowOf: (id: string) => ChampionTierRow | undefined;
  mine?: string;
  onOpen: (c: Champion) => void;
}) {
  const list = useApp((s) => s.tierLists[mode]);
  const history = useTierHistory();
  const prev = useMemo(() => previousSnapshot(history, mode, list?.patch), [history, mode, list?.patch]);
  const deltas = useMemo(() => winRateDeltas(prev, list?.rows), [prev, list?.rows]);
  const [sort, setSort] = useState<TierSort>({ key: "tier", desc: false });
  const entries = useMemo(
    () =>
      champions.flatMap((champ): Entry[] => {
        const row = rowOf(champ.id);
        return row ? [{ row, champ, name: champ.name, tags: champ.tags, wrDelta: deltas.get(`${champ.id}|${row.position ?? ""}`) }] : [];
      }),
    [champions, rowOf, deltas],
  );
  const shown = useMemo(() => {
    const ids = new Set(found.map((c) => c.id));
    return entries.filter((e) => ids.has(e.champ.id));
  }, [entries, found]);
  const sorted = useMemo(() => sortTierEntries(shown, sort), [shown, sort]);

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
                  key={e.champ.id}
                  className="tl-chip-wrap"
                  content={<ChampTierTip e={e} mode={mode} roles={championRoles(list?.rows, e.champ.id)} tags={e.tags} wrDelta={e.wrDelta} prevPatch={prev?.patch} hint="Click for the build" />}
                >
                  <button
                    type="button"
                    className={`tl-champ ${e.champ.id === mine ? "tl-hl" : ""}`}
                    onClick={() => onOpen(e.champ)}
                    aria-label={`${e.name}, ${tf("{tier} tier", { tier: t })}, ${fmtPct(e.row.winRate)} ${tx(rateName(mode)).toLowerCase()}`}
                    data-champion={e.champ.id}
                  >
                    <GameIcon src={e.champ.icon} name={e.name} size={48} />
                    <span>{fmtPct(e.row.winRate)}</span>
                  </button>
                  <FavStar id={e.champ.id} name={e.name} size={12} className="tl-fav" />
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
                key={e.champ.id}
                className={e.champ.id === mine ? "tl-hl" : ""}
                onClick={() => onOpen(e.champ)}
                tabIndex={0}
                aria-label={tf("{name}: open build", { name: e.name })}
                data-champion={e.champ.id}
                onKeyDown={(ev) => {
                  if (ev.key !== "Enter" && ev.key !== " ") return;
                  ev.preventDefault();
                  onOpen(e.champ);
                }}
              >
                <td className="tl-c-tier">
                  <TierBadge tier={e.row.tier} />
                </td>
                <td>
                  <span className="tl-cell-champ">
                    <GameIcon src={e.champ.icon} name={e.name} size={32} />
                    <b>{e.name}</b>
                    <FavStar id={e.champ.id} name={e.name} size={14} className="tl-row-fav" />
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

  return view === "tiers" ? tiers() : table();
}
