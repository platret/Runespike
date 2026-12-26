import { useMemo, useRef, useState } from "react";
import { actions, useApp, type Derived } from "../app/store";
import { searchChampions } from "../engine/championSearch";
import { roleOf } from "../engine/riftBaseline";
import { opggPosition } from "../engine/sources/opgg";
import { findTierRow, rowsForPosition, type ChampionTierRow, type TierPosition } from "../engine/sources/tierlists";
import type { Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { rateName } from "../ui/arenaText";
import { PageMode, RoleFilter, openWithRole, useSlashFocus } from "../ui/championControls";
import { Empty } from "../ui/controls";
import { FavStar } from "../ui/FavStar";
import { Icon } from "../ui/icons";
import { PageHeader } from "../ui/PageHeader";
import { championArt } from "./ChampionHero";
import { fmtPct } from "./TierList";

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

export function ChampionGrid({ d }: { d: Derived }) {
  const mode = d.gameMode;
  const sr = mode === "sr";
  const champions = useApp((s) => s.data?.champions);
  const rows = useApp((s) => s.tierLists[mode]?.rows);
  const favorites = useApp((s) => s.settings.favorites);
  const pos = useApp((s) => s.tierPosition ?? opggPosition(s.lastPosition) ?? "adc");
  const [all, setAll] = useState(false);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useSlashFocus(input);
  const role = sr && !all ? pos : undefined;
  const query = q.trim();

  const tierOf = useMemo(() => {
    const own = new Map((role ? rowsForPosition(rows ?? [], role) : []).map((r) => [r.championKey, r]));
    return (id: string) => own.get(id) ?? (!role || query ? findTierRow(rows, id) : undefined);
  }, [rows, role, query]);

  const list = useMemo(() => {
    if (!champions) return [];
    if (query) return searchChampions(query, champions, champions.length);
    const known = role && rows?.some((r) => r.position === role);
    const inRole = (c: Champion) => !role || (known ? !!tierOf(c.id) : opggPosition(roleOf(undefined, c)) === role);
    const fav = new Set(favorites);
    return champions.filter(inRole).sort((a, b) => Number(fav.has(b.id)) - Number(fav.has(a.id)) || a.name.localeCompare(b.name));
  }, [champions, query, role, rows, favorites, tierOf]);

  const open = (c: Champion) => openWithRole(c.id, mode, tierOf(c.id)?.position ?? role);
  const rate = tx(rateName(mode)).toLowerCase();

  return (
    <div className="view">
      <PageHeader title="Champions" sub="Pick a champion for its build, its counters and how to play it.">
        <PageMode mode={mode} />
      </PageHeader>
      <section className="section" aria-label={tx("All champions")}>
        <div className="ch-tools">
          <label className="search ch-find">
            <Icon name="search" size={16} />
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && query && list[0]) open(list[0]);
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
          {sr && (
            <RoleFilter<TierPosition | "all">
              all
              value={role ?? "all"}
              onChange={(r) => {
                setAll(r === "all");
                if (r !== "all") actions.setTierPosition(r);
              }}
            />
          )}
          {list.length > 0 && <span className="ch-count tnum">{query && role ? tf("{n} found in all roles", { n: list.length }) : tf("{n} champions", { n: list.length })}</span>}
        </div>
        {list.length ? (
          <ul className="ch-grid">
            {list.map((c) => (
              <Tile key={c.id} champ={c} row={tierOf(c.id)} rate={rate} onOpen={() => open(c)} />
            ))}
          </ul>
        ) : (
          <Empty
            icon="search"
            title={tf("No champion matches “{q}”", { q: query })}
            action={
              <button type="button" className="btn btn-sm" onClick={() => setQ("")}>
                {tx("Clear search")}
              </button>
            }
          >
            {tx("Check the spelling, or search by part of the name.")}
          </Empty>
        )}
      </section>
    </div>
  );
}
