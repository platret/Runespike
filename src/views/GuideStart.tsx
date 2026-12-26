import { useEffect, useMemo, useState } from "react";
import { tf, t as tx } from "../i18n";
import { MODE_LABEL, actions, useApp, type Derived } from "../app/store";
import { CLASS_TAGS, guideGrid, yourChampions, type ClassTag, type GridSort } from "../engine/guideFacts";
import { recentChampions, topPicks } from "../engine/home";
import { TIER_POSITIONS, findTierRow, type ChampionTierRow, type TierPosition } from "../engine/sources/tierlists";
import { findChampion } from "../engine/staticData";
import type { Champion } from "../engine/types";
import { ChampionSearch } from "../ui/ChampionSearch";
import { ROLE_LABEL } from "../ui/championControls";
import { Section, Segmented } from "../ui/controls";
import { Dropdown } from "../ui/Dropdown";
import { GameIcon } from "../ui/GameIcon";
import { PageHeader } from "../ui/PageHeader";
import { rateLabel } from "../ui/arenaText";
import { TIER_SOURCE, fmtPct } from "./TierList";

interface Entry {
  champion: Champion;
  row?: ChampionTierRow;
  sub?: string;
}

type RoleFilter = "all" | TierPosition;

function Tile({ champion: c, row, sub, size = 52 }: Entry & { size?: number }) {
  return (
    <li>
      <button
        type="button"
        className="gd-tile"
        onClick={() => actions.setExploreChampion(c.id)}
        aria-label={tf("{name} guide", { name: c.name })}
        title={row ? `${c.name} · ${tx("Tier")} ${row.tier} · ${fmtPct(row.winRate)}` : c.name}
      >
        <GameIcon src={c.icon} name={c.name} size={size} />
        <span className="gd-tile-name">{c.name}</span>
        <span className="gd-tile-sub tnum">
          {row && <b>{row.tier}</b>} {row ? fmtPct(row.winRate) : (sub ?? "–")}
        </span>
      </button>
    </li>
  );
}

function QuickRow({ title, note, items }: { title: string; note?: string; items: Entry[] }) {
  if (!items.length) return null;
  return (
    <li className="row gd-start-row">
      <span className="gd-quick-label">
        {tx(title)}
        {note && <small>{note}</small>}
      </span>
      <ul className="gd-tiles row-main" aria-label={tx(title)}>
        {items.map((x) => (
          <Tile key={x.champion.id} {...x} size={40} />
        ))}
      </ul>
    </li>
  );
}

export function GuideStart({ d }: { d: Derived }) {
  const data = useApp((s) => s.data);
  const history = useApp((s) => s.history);
  const picks = useApp((s) => s.recentPicks);
  const favorites = useApp((s) => s.settings.favorites);
  const mode = d.gameMode;
  const list = useApp((s) => s.tierLists[mode]);
  const rows = list?.rows;
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<ClassTag | "all">("all");
  const [role, setRole] = useState<RoleFilter>("all");
  const [sortPick, setSort] = useState<GridSort>("tier");
  const hasRows = !!rows?.length;
  const sort: GridSort = hasRows ? sortPick : "name";
  const roles = mode === "sr" && !!rows?.some((r) => r.position);
  const rate = rateLabel(mode, "WR");
  const src = TIER_SOURCE[mode];

  const quick = useMemo(() => {
    if (!data) return { mine: [] as Entry[], favs: [] as Entry[], top: [] as Entry[] };
    const champ = (id: string) => findChampion(data, id);
    const known = (id: string) => !!champ(id);
    const games = yourChampions(history, known, 8);
    const mine: Entry[] = games.length
      ? games.map((g) => ({ champion: champ(g.id)!, sub: tf("{wr} of {n}", { n: g.games, wr: fmtPct(g.wins / g.games, 0) }) }))
      : recentChampions([], picks, { limit: 8, known }).map((r) => ({ champion: champ(r.id)!, sub: tx("Recent") }));
    const seen = new Set(mine.map((x) => x.champion.id));
    const favs = (favorites ?? [])
      .map(champ)
      .filter((c): c is Champion => !!c && !seen.has(c.id))
      .slice(0, 8)
      .map((c) => ({ champion: c, row: findTierRow(rows, c.id) }));
    const top = topPicks(rows, 8, mode === "sr" ? "mid" : undefined)
      .map((r) => ({ champion: champ(r.championKey), row: r }))
      .filter((x): x is { champion: Champion; row: ChampionTierRow } => !!x.champion);
    return { mine, favs, top };
  }, [data, history, picks, favorites, rows, mode]);

  const grid = useMemo(
    () => guideGrid(data?.champions ?? [], rows, { query, tag: tag === "all" ? undefined : tag, position: roles && role !== "all" ? role : undefined, sort }),
    [data, rows, query, tag, role, roles, sort],
  );
  useEffect(() => {
    if (!roles) setRole("all");
  }, [roles]);

  const total = data?.champions.length ?? 0;
  const filtered = !!query || tag !== "all" || role !== "all";
  const source = hasRows
    ? tf("Tier and {rate} for {mode}: {source} · {note}. Champions without a tier aren't in that list.", { rate: tx(rate), mode: tx(MODE_LABEL[mode]), source: src.name, note: tx(src.note) })
    : list?.status === "loading"
      ? tx("Loading the tier list…")
      : tx("Tier data isn't available right now (turn on web stats in Settings to see tiers and win rates).");
  return (
    <div className="view view-guide">
      <PageHeader title="Champion guides" sub="Abilities, skill order, combos, core build and matchup tips for every champion." />
      <div className="gd-filters">
        <ChampionSearch champions={data?.champions ?? []} onPick={(c) => actions.setExploreChampion(c.id)} label={tx("Search champions for a guide")} slashFocus onQuery={setQuery} />
        <Dropdown<ClassTag | "all">
          label="Class"
          className="tl-class-filter"
          value={tag}
          options={[{ value: "all", label: "All classes" }, ...CLASS_TAGS.map((c) => ({ value: c, label: c }))]}
          onChange={setTag}
        />
        {roles && (
          <Dropdown<RoleFilter> label="Role" value={role} options={[{ value: "all", label: "All roles" }, ...TIER_POSITIONS.map((p) => ({ value: p, label: ROLE_LABEL[p] }))]} onChange={setRole} />
        )}
      </div>
      {!filtered && (quick.mine.length > 0 || quick.favs.length > 0 || quick.top.length > 0) && (
        <ul className="panel card-flush rows">
          <QuickRow title="Your champions" note={history.length ? tx("from your games") : undefined} items={quick.mine} />
          <QuickRow title="Favorites" items={quick.favs} />
          <QuickRow title="Strong this patch" note={src.name} items={quick.top} />
        </ul>
      )}
      <Section
        title="All champions"
        extra={
          <>
            <span className="row-note gd-count tnum">{filtered ? tf("{n} of {total}", { n: grid.length, total }) : total}</span>
            {hasRows && (
              <Segmented<GridSort>
                size="sm"
                label={tx("Sort champions")}
                value={sort}
                onChange={setSort}
                options={[
                  { value: "tier", label: tx("Tier") },
                  { value: "winrate", label: tx(rate) },
                  { value: "name", label: tx("Name") },
                ]}
              />
            )}
          </>
        }
      >
        {grid.length ? (
          <ul className="gd-tiles" aria-label={tx("Champions")}>
            {grid.map((x) => (
              <Tile key={x.champion.id} {...x} />
            ))}
          </ul>
        ) : (
          <p className="note">{query ? tf("No champion matches “{q}”.", { q: query }) : tx("No champion matches these filters.")}</p>
        )}
        <p className="gd-foot">{source}</p>
      </Section>
    </div>
  );
}
