import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DerivedModeProvider, MODE_LABEL, actions, hasAugments, useApp, useDerived, useLookup, type Derived } from "../app/store";
import type { AugmentScore } from "../engine/augments";
import { statRuns } from "../engine/statWords";
import type { AugmentRarity, Champion } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { te } from "../i18nText";
import { AugmentIcon } from "../ui/AugmentIcon";
import { gamesText, rateWord } from "../ui/OptionRow";
import { TurnOnStats, useStatsState } from "../ui/championControls";
import { Empty, Section, SkeletonCard } from "../ui/controls";
import { RARITY_LABEL, pct } from "../ui/format";
import { GameIcon } from "../ui/GameIcon";
import { Icon } from "../ui/icons";
import { Tip } from "../ui/Tip";
import { BuildSections } from "./Build";
import { ChampionGrid } from "./ChampionGrid";
import { ChampionHero, useTierRow } from "./ChampionHero";
import { CounterPanel } from "./CounterPanel";
import { laneOpponent, resolveRows, type MatchupRow } from "./Matchups";
import { TierBadge, fmtPct, wrTone } from "./TierList";
import "./champion.css";

const GuideSection = lazy(() => import("./Guide"));

export function ChampionPage({ d }: { d: Derived }) {
  const appMode = d.gameMode;
  const mode = useApp((s) => (s.champView && s.champView.base === appMode ? s.champView.mode : appMode));
  const lookup = useLookup();
  if (mode === appMode && !lookup) return <ChampionPageBody />;
  return (
    <DerivedModeProvider mode={mode} lookup={lookup}>
      <ChampionPageBody />
    </DerivedModeProvider>
  );
}

function ChampionPageBody() {
  const d = useDerived();
  const mode = d.gameMode;
  const base = d.baseChampion;
  const stored = useApp((s) => s.champSection ?? "build");
  const section = (stored === "augments" && !hasAugments(mode)) || (stored === "counters" && mode !== "sr") ? "build" : stored;
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void actions.loadTierList(mode);
  }, [mode]);
  useLayoutEffect(() => {
    const scroller = root.current?.closest("main");
    if (scroller) scroller.scrollTop = 0;
  }, [base?.id, section]);
  useEffect(() => {
    if (!base || d.mode !== "explore") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      actions.setExploreChampion("");
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".ch-find input")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [base, d.mode]);

  if (!base)
    return (
      <div ref={root}>
        <ChampionGrid d={d} />
      </div>
    );
  return (
    <div className="view" data-section={section} ref={root}>
      <ChampionHero d={d} section={section} />
      {section === "augments" ? (
        <AugmentsSection d={d} />
      ) : section === "counters" ? (
        <CountersSection key={`${base.id}-${d.mode}`} d={d} />
      ) : section === "guide" ? (
        <Suspense fallback={<SkeletonCard title="Guide" rows={4} label="" />}>
          <GuideSection embedded />
        </Suspense>
      ) : (
        <BuildSections d={d} />
      )}
    </div>
  );
}

const RARITIES: AugmentRarity[] = ["prismatic", "gold", "silver"];
const GRADE_RANK: Record<AugmentScore["grade"], number> = { S: 0, A: 1, B: 2, C: 3, D: 4 };
const FIRST = 12;
const WR_SOURCE: Record<string, string> = { champion: "this champion", global: "all champions", personal: "your games" };

function StatText({ text }: { text: string }) {
  return statRuns(text).map((r, i) =>
    r.tone ? (
      <span key={i} className={`sw sw-${r.tone}`}>
        {r.t}
      </span>
    ) : (
      r.t
    ),
  );
}

function AugmentCard({ s }: { s: AugmentScore }) {
  const a = s.augment;
  const w = s.winRate;
  return (
    <div className="tt">
      <div className="ch-aug-head">
        <AugmentIcon name={a.name} rarity={a.rarity} size={40} />
        <span className="row-main">
          <strong>{a.name}</strong>
          <span className="row-note">{tx(RARITY_LABEL[a.rarity])}</span>
        </span>
        <TierBadge tier={s.grade} />
      </div>
      <p className="tt-desc">{a.desc ? <StatText text={a.desc} /> : tx("No description available.")}</p>
      {s.reasons.length > 0 && (
        <ul className="tt-list">
          {s.reasons.slice(0, 2).map((r, i) => (
            <li key={i}>{te(r)}</li>
          ))}
        </ul>
      )}
      {w && (
        <div className="tt-foot">
          {pct(w.rate, 1)} {rateWord(w.metric === "top3")}
          {w.pickRate !== undefined && ` · ${pct(w.pickRate, 1)} ${tx("picked")}`} · {gamesText(w.games)} {tx("games")} · {tx(WR_SOURCE[w.source])}
        </div>
      )}
    </div>
  );
}

function AugmentsSection({ d }: { d: Derived }) {
  const [all, setAll] = useState<AugmentRarity[]>([]);
  const loading = useStatsState(d) === "loading";
  const groups = useMemo(
    () =>
      RARITIES.map((r) => ({
        r,
        items: d.allRanked.filter((s) => s.augment.rarity === r).sort((a, b) => GRADE_RANK[a.grade] - GRADE_RANK[b.grade] || b.score - a.score),
      })).filter((g) => g.items.length > 0),
    [d.allRanked],
  );
  const name = d.baseChampion?.name ?? "";
  if (loading && d.statsProvider === "none") return <SkeletonCard title="Augments" rows={4} label={tf("Rating augments for {name}…", { name })} />;
  return (
    <>
      <div className="ch-intro">
        <p>{tf("Ranked for {name} in {mode}, best first. Point at an augment for its details.", { name, mode: tx(MODE_LABEL[d.gameMode]) })}</p>
        <button type="button" className="btn" onClick={() => actions.setTab("augments")}>
          {tx("Compare your offers")}
        </button>
      </div>
      {groups.map(({ r, items }) => {
        const open = all.includes(r);
        return (
          <Section
            key={r}
            title={RARITY_LABEL[r]}
            extra={
              items.length > FIRST && (
                <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setAll((x) => (open ? x.filter((y) => y !== r) : [...x, r]))}>
                  {open ? tx("Show less") : `${tx("Show all")} (${items.length})`}
                </button>
              )
            }
          >
            <ul className="ch-augs" aria-label={tx(RARITY_LABEL[r])}>
              {(open ? items : items.slice(0, FIRST)).map((s) => (
                <li key={s.augment.name}>
                  <Tip block content={<AugmentCard s={s} />}>
                    <div className="ch-aug" tabIndex={0} data-augment={s.augment.name}>
                      <AugmentIcon name={s.augment.name} rarity={s.augment.rarity} size={40} />
                      <span className="row-main">
                        <span className="ch-aug-name">{s.augment.name}</span>
                        <span className="row-note tnum">{s.winRate ? `${pct(s.winRate.rate, 1)} ${rateWord(s.winRate.metric === "top3")}` : tx("No data yet")}</span>
                      </span>
                      <TierBadge tier={s.grade} />
                    </div>
                  </Tip>
                </li>
              ))}
            </ul>
          </Section>
        );
      })}
    </>
  );
}

const points = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}`;

function CounterTable({ title, rows, avg, laneId, onPick }: { title: string; rows: MatchupRow[]; avg?: number; laneId?: string; onPick: (c: Champion) => void }) {
  return (
    <Section title={title}>
      <div className="panel card-flush">
        {rows.length === 0 ? (
          <p className="ch-none">{tx("None listed for this patch.")}</p>
        ) : (
          <table className="table ch-counters">
            <thead>
              <tr>
                <th scope="col">{tx("Champion")}</th>
                <th scope="col" className="num">
                  {tx("Win rate")}
                </th>
                {avg !== undefined && (
                  <th scope="col" className="num" title={tx("Win rate in this matchup minus the champion's overall win rate, in points")}>
                    {tx("vs average")}
                  </th>
                )}
                <th scope="col" className="num">
                  {tx("Games")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.champion.id}>
                  <th scope="row">
                    <button type="button" className="ch-foe" title={tf("How to counter {name}", { name: r.champion.name })} onClick={() => onPick(r.champion)}>
                      <GameIcon src={r.champion.icon} name={r.champion.name} size={32} round />
                      {r.champion.name}
                      {r.champion.id === laneId && <span className="badge">{tx("Lane opponent")}</span>}
                    </button>
                  </th>
                  <td className="num">{fmtPct(r.winRate)}</td>
                  {avg !== undefined && <td className={`num ${wrTone(0.5 + r.winRate - avg)}`}>{points(r.winRate - avg)}</td>}
                  <td className="num dim">{r.games.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Section>
  );
}

function CountersSection({ d }: { d: Derived }) {
  const data = useApp((s) => s.data);
  const rows = useMemo(() => (data ? resolveRows(d.championStats?.counters, data) : []), [data, d.championStats?.counters]);
  const [picked, setPicked] = useState<Champion>();
  const panel = useRef<HTMLDivElement>(null);
  const lane = d.laner ?? laneOpponent(d);
  const show = (c: Champion) => {
    setPicked(c);
    panel.current?.scrollIntoView({ block: "nearest" });
  };
  return (
    <>
      <div className="ch-counter" ref={panel}>
        <CounterPanel d={d} rows={rows} lane={lane} picked={picked} onPick={setPicked} />
      </div>
      <CounterTables d={d} rows={rows} laneId={lane?.id} onPick={show} />
    </>
  );
}

function CounterTables({ d, rows, laneId, onPick }: { d: Derived; rows: MatchupRow[]; laneId?: string; onPick: (c: Champion) => void }) {
  const me = d.baseChampion!;
  const state = useStatsState(d);
  const row = useTierRow(d);
  if (!rows.length && state === "loading") return <SkeletonCard title="Counters" rows={5} label={tf("Loading {name} stats…", { name: me.name })} />;
  if (!rows.length && state === "off")
    return (
      <Empty icon="power" title="Live stats are off" action={<TurnOnStats />}>
        {tx("Matchups come from OP.GG. Turn live stats on to see them.")}
      </Empty>
    );
  if (!rows.length && state === "error")
    return (
      <Empty
        icon="warning"
        tone="error"
        title="Couldn't load the matchups"
        action={
          <button type="button" className="btn" onClick={actions.retryNetwork}>
            <Icon name="refresh" size={16} />
            {tx("Try again")}
          </button>
        }
      >
        {tx("OP.GG didn't answer. Check your internet connection.")}
      </Empty>
    );
  if (!rows.length)
    return (
      <Empty icon="info" title={tf("No matchups for {name} yet", { name: me.name })}>
        {tx("OP.GG lists matchups once enough games are played in this role. Try another role or data source.")}
      </Empty>
    );
  const stats = d.statsSource === "global" ? d.championStats : undefined;
  const avg = stats && stats.games > 0 ? stats.wins / stats.games : row?.winRate;
  const strong = rows.filter((r) => r.winRate >= 0.5).sort((a, b) => b.winRate - a.winRate).slice(0, 10);
  const weak = rows.filter((r) => r.winRate < 0.5).sort((a, b) => a.winRate - b.winRate).slice(0, 10);
  return (
    <>
      <div className="build-cols">
        <CounterTable title="Hard matchups" rows={weak} avg={avg} laneId={laneId} onPick={onPick} />
        <CounterTable title="Good matchups" rows={strong} avg={avg} laneId={laneId} onPick={onPick} />
      </div>
      <p className="ch-foot">
        {tf("{name}'s win rate", { name: me.name })} · {tx("Lane matchups for this role")} · OP.GG
      </p>
    </>
  );
}

