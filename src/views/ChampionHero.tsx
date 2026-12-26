import { useEffect, useMemo } from "react";
import { actions, hasAugments, useApp, useChampionDetail, type ChampSection, type Derived } from "../app/store";
import { findTierRow, type ChampionTierRow } from "../engine/sources/tierlists";
import { tf, t as tx } from "../i18n";
import { FavStar } from "../ui/FavStar";
import { SectionTabs, type SectionTab } from "../ui/SectionTabs";
import { ArenaPlacement, rateName } from "../ui/arenaText";
import { PageMode, RoleSelect, setChampionsMode, useRoleOfThisChampion, useStatsState, type StatsState } from "../ui/championControls";
import { displayPatch, relativeDate } from "../ui/format";
import { Icon } from "../ui/icons";
import { TIER_SOURCE, fmtPct, wrTone } from "./TierList";
import "./champion-hero.css";

const NO_STATS: Record<StatsState, string> = { off: "Live stats are off", loading: "Loading stats…", error: "Couldn't load the stats", ready: "No stats for this mode yet" };
const ART = "https://ddragon.leagueoflegends.com/cdn/img/champion";
const ART_ID: Record<string, string> = { Fiddlesticks: "FiddleSticks" };

export const championArt = (kind: "centered" | "tiles", id: string) => `${ART}/${kind}/${ART_ID[id] ?? id}_0.jpg`;

export function useTierRow(d: Derived): ChampionTierRow | undefined {
  const rows = useApp((s) => s.tierLists[d.gameMode]?.rows);
  const id = d.baseChampion?.id;
  return useMemo(() => findTierRow(rows, id, d.gameMode === "sr" ? d.position : undefined), [rows, id, d.gameMode, d.position]);
}

const openSection = (section: ChampSection) => {
  actions.setChampSection(section);
  actions.setTab("build");
};

function Facts({ d, row }: { d: Derived; row?: ChampionTierRow }) {
  const mode = d.gameMode;
  const list = useApp((s) => s.tierLists[mode]);
  const version = useApp((s) => s.data?.version);
  const stats = d.statsSource === "global" ? d.championStats : undefined;
  const wr = row?.winRate ?? (stats && stats.games > 0 ? stats.wins / stats.games : undefined);
  const pick = row?.pickRate ?? stats?.pickRate;
  const games = row?.games ?? stats?.games;
  const patch = displayPatch(list?.patch ?? version);
  const src = TIER_SOURCE[mode];
  const state = useStatsState(d);
  const provider = d.statsProvider === "hexmayhem" ? "HexMayhem" : d.statsProvider === "opgg" ? "OP.GG" : "Riot";
  return (
    <>
      <p className="ch-facts">
        {row && (
          <span>
            <b>{row.tier}</b> {tx("tier||after the letter")}
          </span>
        )}
        {wr !== undefined && (
          <span>
            <b className={wrTone(wr)}>{fmtPct(wr)}</b> {tx(rateName(mode)).toLowerCase()}
          </span>
        )}
        {pick !== undefined && (
          <span>
            <b>{fmtPct(pick)}</b> {tx("pick rate")}
          </span>
        )}
        {!!games && (
          <span>
            <b>{games.toLocaleString("en-US")}</b> {tx("games")}
          </span>
        )}
      </p>
      {mode === "arena" && <ArenaPlacement stats={d.championStats} className="ch-arena" showTop4={false} />}
      <p className="ch-source">
        {[
          row ? src.name : stats ? provider : tx(NO_STATS[state === "ready" && list?.status !== "ok" ? (list?.status ?? "loading") : state]),
          row && tx(src.note),
          patch && tf("Patch {patch}", { patch }),
          list?.fetchedAt && tf("Updated {t}", { t: relativeDate(new Date(list.fetchedAt).toISOString()) }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </>
  );
}

export function ChampionHero({ d, section }: { d: Derived; section: ChampSection }) {
  const base = d.baseChampion;
  const mode = d.gameMode;
  const detail = useChampionDetail(base?.id);
  const row = useTierRow(d);
  const mine = useApp((s) => s.champSelect?.me ?? s.champSelect?.hover);
  const picked = useApp((s) => s.explore.source === "manual" && !!s.explore.champion);
  useRoleOfThisChampion(d);
  useEffect(() => {
    void actions.loadTierList(mode);
  }, [mode]);
  if (!base) return null;
  const canLeave = d.mode === "explore" || (d.mode === "champselect" && picked);
  const tabs: Array<SectionTab<ChampSection>> = [
    { id: "build", label: "Build" },
    ...(mode === "sr" || section === "counters" ? [{ id: "counters" as const, label: "Counters" }] : []),
    { id: "guide", label: "How to play" },
    ...(hasAugments(mode) || section === "augments" ? [{ id: "augments" as const, label: "Augments" }] : []),
  ];
  return (
    <>
      <header className="ch-hero" aria-label={tf("{name} champion page", { name: base.name })}>
        <img key={base.id} className="ch-splash" src={championArt("centered", base.id)} alt="" width={1280} height={720} draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />
        <div className="ch-hero-in">
          {canLeave ? (
            <button type="button" className="btn btn-ghost btn-sm ch-back" onClick={() => actions.setExploreChampion("")}>
              <Icon name="chevron" size={14} />
              {d.mode === "champselect" && mine ? tf("Back to {name}", { name: mine.name }) : tx("All champions")}
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm ch-back" onClick={() => actions.setTab("tiers")}>
              <Icon name="chevron" size={14} />
              {tx("Tier list")}
            </button>
          )}
          <div className="ch-id">
            <h1 className="ch-name">
              {base.name}
              <FavStar id={base.id} name={base.name} size={18} />
            </h1>
            {detail?.title && <p className="ch-title">{detail.title}</p>}
            <Facts d={d} row={row} />
          </div>
        </div>
      </header>
      <div className="ch-bar">
        <SectionTabs<ChampSection> idPrefix="ch" label="Champion sections" sections={tabs} value={section} onChange={openSection} />
        <div className="ch-bar-end">
          <RoleSelect d={d} main={row?.position} />
          <PageMode
            mode={mode}
            onChange={(m) => {
              setChampionsMode(m);
              openSection(section);
            }}
          />
        </div>
      </div>
    </>
  );
}
