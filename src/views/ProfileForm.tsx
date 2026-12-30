import { useMemo, useState, type PointerEvent } from "react";
import { FORM_METRICS, byPatch, formGames, formSeries, type FormMetric, type FormSeries } from "../engine/profile";
import type { MatchRecord, StaticData } from "../engine/types";
import { tf, t as tx } from "../i18n";
import { Dropdown } from "../ui/Dropdown";
import { Segmented } from "../ui/controls";
import { displayPatch, relativeDate, winRate } from "../ui/format";
import { useWidth } from "../ui/useWidth";
import { champName, gamesWord, ratioText, resultWord, wl } from "./profileParts";
import "./timeline.css";

const RANGES = ["20", "50", "100"] as const;
type Range = (typeof RANGES)[number];

const METRIC: Record<FormMetric, string> = { wr: "Win rate", kda: "KDA", cs: "CS per minute", deaths: "Deaths", kp: "Kill participation", vision: "Vision per minute" };
const share = (metric: FormMetric) => metric === "wr" || metric === "kp";
const metricText = (metric: FormMetric, v: number) => (share(metric) ? winRate(v) : metric === "deaths" && Number.isInteger(v) ? String(v) : ratioText(v));
const STEP: Partial<Record<FormMetric, number>> = { vision: 1 };

const H = 190;
const PAD = { l: 44, r: 16, t: 20, b: 34 };
const BASE = H - PAD.b;
const TICK = 7;

function FormChart({ games, data, metric, series }: { games: MatchRecord[]; data: StaticData; metric: FormMetric; series: FormSeries }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const byId = useMemo(() => new Map(games.map((m) => [m.id, m])), [games]);
  const pts = series.points;
  const W = Math.max(220, width);
  const span = W - PAD.l - PAD.r;
  const rate = metric === "wr";
  const pct = share(metric);
  const step = STEP[metric] ?? 4;
  const top = pct ? 1 : Math.max(1, Math.ceil(Math.max(...pts.map((p) => p.value)) / step)) * step;
  const ticks = [0, top / 2, top];
  const slot = span / Math.max(1, pts.length);
  const x = (i: number) => PAD.l + slot * (i + 0.5);
  const y = (v: number) => PAD.t + (1 - Math.min(v, top) / top) * (BASE - PAD.t);
  const last = pts.length - 1;
  const at = hover === null ? undefined : pts[hover];
  const match = at && byId.get(at.id);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.average).toFixed(1)}`).join("");
  const bar = Math.min(24, Math.max(3, slot - 6));

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const left = e.currentTarget.getBoundingClientRect().left;
    setHover(Math.max(0, Math.min(last, Math.floor((e.clientX - left - PAD.l) / slot))));
  };

  return (
    <div className="gtl-plot" ref={box} style={{ height: H }}>
      {width > 0 && (
        <svg
          width={W}
          height={H}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          role="img"
          aria-label={
            rate
              ? tf("Rolling win rate, currently {wr}", { wr: winRate(pts[last].value) })
              : tf("{metric} per game, average {n}", { metric: tx(METRIC[metric]), n: metricText(metric, pts.reduce((s, p) => s + p.value, 0) / pts.length) })
          }
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={rate && v === 0.5 ? "gtl-half" : "gtl-grid"} />
              <text x={PAD.l - 10} y={y(v) + 4} textAnchor="end">
                {pct ? `${v * 100}%` : v}
              </text>
            </g>
          ))}
          {series.patchMarks.map((mark) => (
            <g key={mark.index} className="pf-patch-mark">
              <line x1={x(mark.index) - slot / 2} x2={x(mark.index) - slot / 2} y1={PAD.t - 12} y2={BASE} />
              <text x={x(mark.index) - slot / 2 + 6} y={PAD.t - 6}>
                {displayPatch(mark.patch)}
              </text>
            </g>
          ))}
          {hover !== null && <rect x={x(hover) - slot / 2} y={PAD.t} width={slot} height={H - PAD.t} className="gtl-band" />}
          {!rate &&
            pts.map((p, i) => <path key={p.id} className={p.win ? "pf-kda-win" : "pf-kda-loss"} d={`M${x(i) - bar / 2},${BASE}V${y(p.value) + 2}q0,-2 2,-2h${bar - 4}q2,0 2,2V${BASE}Z`} />)}
          {!rate && <path d={line} className="gtl-line pf-average-ring" />}
          <path d={line} className="gtl-line gtl-you" />
          {pts.map((p, i) => (
            <rect key={p.id} x={x(i) - 2} y={H - TICK - (p.win ? TICK + 1 : 0)} width={4} height={TICK} rx={1} className={p.win ? "pf-tick-win" : "pf-tick-loss"} />
          ))}
          <circle cx={x(hover ?? last)} cy={y(pts[hover ?? last].average)} r={4} className="gtl-dot gtl-you" />
        </svg>
      )}
      {at && match && hover !== null && (
        <div className={`gtl-tip tnum ${x(hover) > W / 2 ? "gtl-tip-left" : ""}`} style={{ left: x(hover) }}>
          <strong className={at.win ? "ok" : "bad"}>{resultWord(at.win)}</strong>
          <span>
            {champName(data, match.champion)}, {match.kills} / {match.deaths} / {match.assists}
          </span>
          <span>
            {rate ? tx("Rolling WR") : tx(METRIC[metric])} <b>{metricText(metric, at.value)}</b>
          </span>
          {!rate && (
            <span>
              {tf("{n}-game average", { n: series.window })} <b>{metricText(metric, at.average)}</b>
            </span>
          )}
          <span className="dim">{[relativeDate(match.date), match.patch && tf("Patch {patch}", { patch: displayPatch(match.patch) ?? match.patch })].filter(Boolean).join(", ")}</span>
        </div>
      )}
    </div>
  );
}

export function ProfileForm({ games, data }: { games: MatchRecord[]; data: StaticData }) {
  const [picked, setMetric] = useState<FormMetric>("wr");
  const [range, setRange] = useState<Range>("20");
  const metrics = useMemo(() => FORM_METRICS.filter((m) => formGames(games, m).length > 1), [games]);
  const metric = metrics.includes(picked) ? picked : "wr";
  const series = useMemo(() => formSeries(games, metric, Number(range)), [games, metric, range]);
  const shown = series.points.length;
  const wins = series.points.filter((p) => p.win).length;
  const enough = metrics.length > 0;
  const ranges = RANGES.filter((_, i) => i === 0 || games.length > Number(RANGES[i - 1]));
  return (
    <section className="section pf-form" aria-labelledby="pf-form">
      <header className="section-head">
        <h2 className="section-title" id="pf-form">
          {tx("Form")}
        </h2>
        {enough && (
          <div className="pf-form-controls">
            <Dropdown<FormMetric> label="Chart" align="right" value={metric} onChange={setMetric} options={metrics.map((value) => ({ value, label: METRIC[value] }))} />
            {ranges.length > 1 && <Segmented<Range> size="sm" label="Games shown" value={range} onChange={setRange} options={ranges.map((r) => ({ value: r, label: tf("Last {n}", { n: r }) }))} />}
          </div>
        )}
      </header>
      <div className="panel">
        {enough && shown > 1 ? (
          <>
            <FormChart games={games} data={data} metric={metric} series={series} />
            <p className="pf-form-note">
              {[
                `${gamesWord(shown)}, ${wl(wins, shown - wins)}`,
                metric === "wr" ? tf("Rolling {n}-game average", { n: series.window }) : tf("One bar per game, the line is the {n}-game average", { n: series.window }),
                tx("Marks below: up is a win, down is a loss"),
                series.patchMarks.length > 0 && tx("Dashed lines mark a new patch"),
              ]
                .filter(Boolean)
                .join(". ")}
              .
            </p>
          </>
        ) : (
          <p className="pf-empty">{tx("Play a couple more games to see your trend.")}</p>
        )}
      </div>
    </section>
  );
}

export function PatchTable({ games }: { games: MatchRecord[] }) {
  const patches = useMemo(() => byPatch(games), [games]);
  return (
    <section className="section" aria-labelledby="pf-patch">
      <h2 className="section-title" id="pf-patch">
        {tx("By patch")}
      </h2>
      {patches.length === 0 ? (
        <p className="pf-empty">{tx("The patch is saved with each new game (and with games imported from the client), so this fills in as you play.")}</p>
      ) : (
        <div className="panel card-flush">
          <table className="table pf-patch-table">
            <thead>
              <tr>
                <th>{tx("Patch")}</th>
                <th className="num">{tx("Games")}</th>
                <th className="num">{tx("Win rate||table header")}</th>
                <th className="num">KDA</th>
                <th className="num">CS/min</th>
              </tr>
            </thead>
            <tbody>
              {patches.map((p) => (
                <tr key={p.patch}>
                  <td>{displayPatch(p.patch)}</td>
                  <td className="num" title={wl(p.wins, p.games - p.wins)}>
                    {p.games}
                  </td>
                  <td className="num">{winRate(p.wins / p.games)}</td>
                  <td className="num">{p.kda.toFixed(2)}</td>
                  <td className="num">{p.csPerMin !== undefined ? p.csPerMin.toFixed(1) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
