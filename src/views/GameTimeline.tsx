import { checkAdvice, type Followed } from "../engine/adviceLog";
import { useMemo, useState, type PointerEvent } from "react";
import { kdaRatio, summarizeTimeline, type GameTimeline, type ItemTiming } from "../engine/timeline";
import type { Item, MatchRecord, StaticData } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { Segmented } from "../ui/controls";
import { clock, gold } from "../ui/format";
import { ItemIcon } from "../ui/ItemIcon";
import { useWidth } from "../ui/useWidth";
import { builtItems } from "./profileParts";
import "./timeline.css";

const H = 190;
const PAD = { l: 48, r: 12, t: 20, b: 24 };

type Point = { t: number; v: number };
type Metric = "gold" | "cs" | "kda";
interface Line {
  key: "you" | "team" | "enemy";
  label: string;
  pts: Point[];
}

const METRICS: Array<{ value: Metric; label: string }> = [
  { value: "gold", label: "Item gold" },
  { value: "cs", label: "CS per minute" },
  { value: "kda", label: "KDA" },
];

const FORMAT: Record<Metric, (v: number) => string> = {
  gold,
  cs: (v) => v.toFixed(1),
  kda: (v) => v.toFixed(2),
};

function niceStep(max: number): number {
  const raw = Math.max(max, 0.1) / 3;
  const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * p >= raw) ?? 10) * p;
}

const tick = (v: number) => (v >= 1000 ? `${v / 1000}k` : String(Math.round(v * 10) / 10));

function valueAt(pts: Point[], t: number): number {
  const i = pts.findIndex((p) => p.t >= t);
  if (i < 0) return pts.at(-1)?.v ?? 0;
  if (i === 0) return pts[0].v;
  const [a, b] = [pts[i - 1], pts[i]];
  return a.v + ((b.v - a.v) * (t - a.t)) / Math.max(1, b.t - a.t);
}

function Chart({ metric, lines, levels, bought, summary }: { metric: Metric; lines: Line[]; levels: GameTimeline["levels"]; bought: number[]; summary: string }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const W = Math.max(240, width);
  const you = lines[0].pts;
  const end = Math.max(60, you.at(-1)!.t);
  const max = Math.max(...lines.flatMap((l) => l.pts.map((p) => p.v)));
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const x = (t: number) => PAD.l + (t / end) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / top) * (H - PAD.t - PAD.b);
  const every = end > 1800 ? 600 : end > 600 ? 300 : 120;
  const fmt = FORMAT[metric];
  const at = hover === null ? undefined : you[hover];

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const t = ((e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.l) / (W - PAD.l - PAD.r)) * end;
    setHover(you.reduce((near, p, i) => (Math.abs(p.t - t) < Math.abs(you[near].t - t) ? i : near), 0));
  };

  return (
    <>
      {metric === "gold" && (
        <div className="gtl-keys tnum">
          {lines.map((l) => (
            <span key={l.key} className="gtl-key">
              <i className={`gtl-swatch gtl-${l.key}`} />
              {l.label} <b>{fmt(l.pts.at(-1)!.v)}</b>
            </span>
          ))}
          {bought.length > 0 && (
            <span className="gtl-key">
              <i className="gtl-swatch gtl-buy" />
              {tx("Item done")}
            </span>
          )}
        </div>
      )}
      <div className="gtl-plot" ref={box} style={{ height: H }}>
        {width > 0 && (
          <svg width={W} height={H} role="img" aria-label={summary} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
            {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
              <g key={v}>
                <line className="gtl-grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
                <text x={PAD.l - 10} y={y(v) + 4} textAnchor="end">
                  {tick(v)}
                </text>
              </g>
            ))}
            {Array.from({ length: Math.floor(end / every) + 1 }, (_, i) => i * every).map((t) => (
              <text key={t} x={x(t)} y={H - 4} textAnchor={t ? "middle" : "start"}>
                {t / 60}m
              </text>
            ))}
            {levels.map((l) => (
              <g key={l.level} className="gtl-level">
                <line x1={x(l.t)} x2={x(l.t)} y1={PAD.t - 12} y2={H - PAD.b} />
                <text x={x(l.t) + 6} y={PAD.t - 6}>
                  {tf("Level {n}", { n: l.level })}
                </text>
              </g>
            ))}
            {[...lines].reverse().map((l) => (
              <path key={l.key} className={`gtl-line gtl-${l.key}`} d={l.pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("")} />
            ))}
            {metric === "gold" && bought.map((t) => <circle key={t} className="gtl-dot gtl-buy" cx={x(t)} cy={y(valueAt(you, t))} r={5} />)}
            {at && (
              <>
                <line className="gtl-cross" x1={x(at.t)} x2={x(at.t)} y1={PAD.t} y2={H - PAD.b} />
                {lines.map((l) => (
                  <circle key={l.key} className={`gtl-dot gtl-${l.key}`} cx={x(at.t)} cy={y(l.pts[hover!].v)} r={4} />
                ))}
              </>
            )}
          </svg>
        )}
        {at && (
          <div className={`gtl-tip tnum ${x(at.t) > W / 2 ? "gtl-tip-left" : ""}`} style={{ left: x(at.t) }}>
            <strong>{clock(at.t)}</strong>
            {lines.map((l) => (
              <span key={l.key} className="gtl-key">
                <i className={`gtl-swatch gtl-${l.key}`} />
                {l.label} <b>{fmt(l.pts[hover!].v)}</b>
              </span>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function endingAt(pts: Point[], t: number, v: number): Point[] {
  const last = pts.at(-1);
  return last && last.t >= t ? [...pts.slice(0, -1), { t: last.t, v }] : [...pts, { t, v }];
}

export function GameTimelinePanel({ record: m, data }: { record: MatchRecord; data: StaticData | null | undefined }) {
  const [metric, setMetric] = useState<Metric>("gold");
  const timeline = m.timeline;
  const sum = useMemo(() => timeline && summarizeTimeline(timeline, data ?? null), [timeline, data]);
  if (!timeline || !sum || timeline.samples.length < 2) return null;
  const { samples, levels } = timeline;
  const last = samples.at(-1)!;
  const cs = sum.csPerMin;
  const kda = m.durationSec > 0 ? endingAt(sum.kda, m.durationSec, kdaRatio(m.kills, m.deaths, m.assists)) : sum.kda;
  const single = (pts: Point[]): Line[] => [{ key: "you", label: tx("You"), pts }];
  const lines: Record<Metric, Line[]> = {
    gold: [
      { key: "you", label: tx("You"), pts: samples.map((s) => ({ t: s.t, v: s.itemGold })) },
      { key: "team", label: tx("Team avg"), pts: samples.map((s) => ({ t: s.t, v: s.teamItemGold })) },
      { key: "enemy", label: tx("Enemy avg"), pts: samples.map((s) => ({ t: s.t, v: s.enemyItemGold })) },
    ],
    cs: single(cs),
    kda: single(kda),
  };
  const offered = METRICS.filter((o) => lines[o.value][0].pts.length > 1);
  const lead = last.itemGold - last.enemyItemGold;
  const summary: Record<Metric, string> = {
    gold: tf("Item gold over {time}. At the end: you {you}, your team's average {team}, the enemy average {enemy}.", { time: clock(last.t), you: gold(last.itemGold), team: gold(last.teamItemGold), enemy: gold(last.enemyItemGold) }),
    cs: `${tx("CS per minute")} ${FORMAT.cs(cs.at(-1)?.v ?? 0)}`,
    kda: `KDA ${FORMAT.kda(kda.at(-1)?.v ?? 0)}`,
  };
  return (
    <section className="section gtl" aria-label={tx("Game timeline")}>
      <header className="section-head">
        <h2 className="section-title">{metric === "gold" ? tf(lead >= 0 ? "{gold} gold ahead of the enemy average" : "{gold} gold behind the enemy average", { gold: gold(Math.abs(lead)) }) : tx(METRICS.find((o) => o.value === metric)!.label)}</h2>
        <Segmented<Metric> size="sm" label={tx("Chart")} value={metric} onChange={setMetric} options={offered} />
      </header>
      <Chart key={metric} metric={metric} lines={lines[metric]} levels={levels} bought={sum.timings.filter((x) => x.legendaryNo).map((x) => x.t)} summary={summary[metric]} />
    </section>
  );
}

function spikeNote(timing: ItemTiming | undefined): string | undefined {
  if (!timing?.spike) return undefined;
  return timing.legendaryNo === 3 ? tx("Power spike: completes your 3-item core") : tx("Power spike: high-impact item");
}

export function coreTiming(m: MatchRecord, data: StaticData | null | undefined): string | undefined {
  const sum = m.timeline && summarizeTimeline(m.timeline, data ?? null);
  if (sum?.coreDoneAt !== undefined) return tf("Three items at {time}", { time: clock(sum.coreDoneAt) });
  return sum?.firstItemAt !== undefined ? tf("First item at {time}", { time: clock(sum.firstItemAt) }) : undefined;
}

const FOLLOWED: Record<Followed, string> = { first: "Runespike's top pick", listed: "In Runespike's top 3", own: "Your own pick" };

export function BuiltItems({ record: m, data, core }: { record: MatchRecord; data: StaticData | null | undefined; core?: Set<string> }) {
  const rows = useMemo(() => {
    const timings = m.timeline ? summarizeTimeline(m.timeline, data ?? null).timings : [];
    const left = [...timings];
    const kept = builtItems(data, m.items).map((item): { item: Item; timing?: ItemTiming; sold?: boolean } => {
      const i = left.findIndex((x) => x.itemId === item.id);
      return { item, timing: i >= 0 ? left.splice(i, 1)[0] : undefined };
    });
    const sold = left.flatMap((timing) => (timing.item ? { item: timing.item, timing, sold: true } : []));
    return [...kept.sort((a, b) => (a.timing?.t ?? Infinity) - (b.timing?.t ?? Infinity)), ...sold];
  }, [m, data]);
  const checks = useMemo(() => checkAdvice(m.timeline, data), [m, data]);
  if (!rows.length) return <p className="dim no-margin">{tx("No items recorded")}</p>;
  return (
    <ol className="gtl-build">
      {rows.map(({ item, timing, sold }, i) => {
        const check = timing && checks.find((c) => c.itemId === item.id && c.t === timing.t);
        const notes = [timing && clock(timing.t), sold && tx("sold"), core?.has(item.name) && tx("Core||item note")].filter(Boolean);
        return (
          <li key={`${item.id}-${i}`} className={`gtl-item ${sold ? "is-sold" : ""}`}>
            <ItemIcon item={item} size={44} note={spikeNote(timing)} />
            <span className="gtl-item-name">{item.name}</span>
            {notes.length > 0 && <span className="gtl-item-note tnum">{notes.join(", ")}</span>}
            {check && (
              <span className="gtl-item-note" data-followed={check.followed}>
                {tx(FOLLOWED[check.followed])}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
