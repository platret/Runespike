import { useEffect, useMemo, useRef, useState } from "react";
import { actions, championsMode, looksUp, getState, useApp, useDerived, type ChampList } from "../app/store";
import { roleOf } from "../engine/riftBaseline";
import { opggPosition } from "../engine/sources/opgg";
import { findTierRow, rowsForPosition, type ChampionTierRow, type TierPosition } from "../engine/sources/tierlists";
import { TIER_CLASSES, filterChampions, type TierClass } from "../engine/tierView";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { rateName } from "../ui/arenaText";
import { PageMode, RoleFilter, setRoleFor, useSlashFocus } from "../ui/championControls";
import { Empty, Segmented } from "../ui/controls";
import { Dropdown } from "../ui/Dropdown";
import { FavStar } from "../ui/FavStar";
import { Icon } from "../ui/icons";
import { PageHeader } from "../ui/PageHeader";
import { championArt } from "./ChampionHero";
import { openBuild } from "./Home";
import { NoTiers, TierList, TierSource, fmtPct } from "./TierList";

const VIEWS: Array<{ value: ChampList; label: string }> = [
  { value: "cards", label: "Cards" },
  { value: "tiers", label: "Tiers" },
  { value: "table", label: "Table" },
];

function Tile({ champ, row, rate, onOpen }: { champ: Champion; row?: ChampionTierRow; rate: string; onOpen: () => void }) {
  const [art, setArt] = useState(true);
  return (
    <li className="ch-tile">
      <button type="button" className="portrait" onClick={onOpen} data-champion={champ.id} aria-label={row ? `${champ.name}, ${tf("{tier} tier", { tier: row.tier })}, ${fmtPct(row.winRate)} ${rate}` : champ.name}>
        <img src={art ? championArt("tiles", champ.id) : champ.icon} alt="" width={380} height={380} loading="lazy" decoding="async" draggable={false} onError={() => setArt(false)} />
        <span className="portrait-name">
          {champ.name}
          {row && <small>{fmtPct(row.winRate)}</small>}
        </span>
        {row && <span className="ch-tile-tier">{row.tier}</span>}
      </button>
      <FavStar id={champ.id} name={champ.name} size={16} className="ch-tile-fav" />
    </li>
  );
}

export function ChampionList() {
  const mode = useApp(championsMode);
  const sr = mode === "sr";
  const mine = useDerived().baseChampion?.id;
  const view = useApp((s) => s.champList ?? "cards");
  const champions = useApp((s) => s.data?.champions);
  const rows = useApp((s) => s.tierLists[mode]?.rows);
  const webOn = useApp((s) => s.settings.webStats);
  const favorites = useApp((s) => s.settings.favorites);
  const pos = useApp((s) => s.tierPosition ?? opggPosition(s.lastPosition) ?? "adc");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState<TierClass | "all">("all");
  const input = useRef<HTMLInputElement>(null);
  useSlashFocus(input);
  useEffect(() => {
    void actions.loadTierList(mode);
  }, [mode, webOn]);
  const role = sr && pos !== "all" ? pos : undefined;
  const query = q.trim();
  const cards = view === "cards";

  const rowOf = useMemo(() => {
    const own = new Map((role ? rowsForPosition(rows ?? [], role) : []).map((r) => [r.championKey, r]));
    return (id: string) => own.get(id) ?? (!role || query ? findTierRow(rows, id) : undefined);
  }, [rows, role, query]);

  const all = useMemo(() => {
    if (!cards) return webOn ? (champions ?? []).filter((c) => rowOf(c.id)) : [];
    if (!role || query) return champions ?? [];
    const known = rows?.some((r) => r.position === role);
    return (champions ?? []).filter((c) => (known ? !!rowOf(c.id) : opggPosition(roleOf(undefined, c)) === role));
  }, [cards, webOn, champions, rowOf, role, query, rows]);

  const shown = useMemo(() => {
    const found = filterChampions(all, { query, tag });
    if (query) return found;
    const fav = new Set(favorites);
    return [...found].sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id)) || a.name.localeCompare(b.name));
  }, [all, query, tag, favorites]);

  const open = (c: Champion) => {
    openBuild(c.id, mode);
    const at = rowOf(c.id)?.position ?? role;
    if (!sr || !at) return;
    if (looksUp(getState())) actions.setLookup(c.id, at);
    else if (at !== opggPosition(getState().lastPosition)) setRoleFor(c.id, at);
  };
  const clear = () => {
    setQ("");
    setTag("all");
  };
  const rate = tx(rateName(mode)).toLowerCase();
  const n = shown.length;

  return (
    <div className="view">
      <PageHeader title="Champions" sub="Pick a champion for its build, its counters and how to play it.">
        <Segmented<ChampList> label={tx("View")} value={view} options={VIEWS} onChange={actions.setChampList} />
        <PageMode mode={mode} />
      </PageHeader>
      <section className="section" aria-label={tx("All champions")}>
        <div className="ch-tools">
          {sr && <RoleFilter<TierPosition | "all"> all value={role ?? "all"} onChange={actions.setTierPosition} />}
          <label className="search ch-find">
            <Icon name="search" size={16} />
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query && shown[0]) open(shown[0]);
                if (e.key !== "Escape" || !q) return;
                e.preventDefault();
                e.stopPropagation();
                setQ("");
              }}
              placeholder={tx("Search champions…")}
              aria-label={tx("Search champions")}
              spellCheck={false}
              autoComplete="off"
            />
            {q ? (
              <button type="button" className="icon-btn icon-btn-sm" onClick={() => setQ("")} aria-label={tx("Clear search")}>
                <Icon name="close" size={14} />
              </button>
            ) : (
              <kbd className="kbd">/</kbd>
            )}
          </label>
          <Dropdown<TierClass | "all"> label="Class" value={tag} options={[{ value: "all", label: "All classes" }, ...TIER_CLASSES.map((c) => ({ value: c, label: c }))]} onChange={setTag} />
          {n > 0 && <span className="ch-count tnum">{query && role ? tf("{n} found in all roles", { n }) : query || tag !== "all" ? tf("{n} of {total}", { n, total: all.length }) : tf("{n} champions", { n })}</span>}
        </div>
        {!all.length ? (
          <NoTiers mode={mode} position={role} />
        ) : !n ? (
          <Empty
            icon="search"
            title={query ? tf("No champion matches “{q}”", { q: query }) : tx("No champion matches these filters")}
            action={
              <button type="button" className="btn" onClick={clear}>
                {tx("Clear filters")}
              </button>
            }
          >
            {query ? tx("Check the spelling, or search by part of the name.") : tx("Try another class.")}
          </Empty>
        ) : cards ? (
          <ul className="ch-grid">
            {shown.map((c) => (
              <Tile key={c.id} champ={c} row={rowOf(c.id)} rate={rate} onOpen={() => open(c)} />
            ))}
          </ul>
        ) : (
          <TierList mode={mode} view={view} champions={all} shown={shown} rowOf={rowOf} mine={mine} onOpen={open} />
        )}
        <TierSource mode={mode} />
      </section>
    </div>
  );
}
