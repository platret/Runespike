import { useMemo, useState, type MouseEvent } from "react";
import { paceAt } from "../engine/pace";
import { t, tf } from "../i18n";
import { Segmented } from "../ui/controls";
import { clock, gold } from "../ui/format";
import { RoleTag } from "../ui/RoleIcon";
import { roleName, signed } from "./boardParts";
import type { BoardLane, BoardPace, BoardView } from "./boardView";

type Tab = "lead" | "cs" | "gold";

const MIN_POINTS = 3;
const AHEAD_OF_NOW = 180;

const paced = (pace?: BoardPace) => !!pace && pace.yours.length >= MIN_POINTS;

const useNearest = <T extends { t: number }>(list: T[], end: number) => {
  const [at, setAt] = useState<number | null>(null);
  const move = (e: MouseEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const target = ((e.clientX - box.left) / box.width) * end;
    setAt(list.reduce((best, h, i) => (Math.abs(h.t - target) < Math.abs(list[best]!.t - target) ? i : best), 0));
  };
  return { hovered: at !== null, shown: list[Math.min(at ?? list.length - 1, list.length - 1)]!, on: { onMouseMove: move, onMouseLeave: () => setAt(null) } };
};

function LeadPlot({ history }: { history: BoardView["goldHistory"] }) {
  const { path, area, max, end } = useMemo(() => {
    const top = Math.max(1000, ...history.map((h) => Math.abs(h.diff)));
    const last = history[history.length - 1]?.t ?? 1;
    const pts = history.map((h) => `${((h.t / last) * 100).toFixed(2)},${(50 - (h.diff / top) * 46).toFixed(2)}`);
    return { path: `M${pts.join("L")}`, area: `M${((history[0]?.t ?? 0) / last) * 100},50L${pts.join("L")}L100,50Z`, max: top, end: last };
  }, [history]);
  const { hovered, shown, on } = useNearest(history, end);
  const now = signed(shown.diff, gold(Math.abs(shown.diff)));
  return (
    <>
      <p className="bd-read tnum">
        <b>{now}</b> {clock(shown.t)}
      </p>
      <div className="bd-plot" {...on}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={tf("Item gold lead over time, now {gold}", { gold: now })}>
          <defs>
            <clipPath id="bd-ahead">
              <rect x="0" y="0" width="100" height="50" />
            </clipPath>
            <clipPath id="bd-behind">
              <rect x="0" y="50" width="100" height="50" />
            </clipPath>
          </defs>
          {(["ahead", "behind"] as const).map((side) => (
            <g key={side} clipPath={`url(#bd-${side})`} className={`is-${side}`}>
              <path d={area} className="bd-area" />
              <path d={path} className="bd-line" />
            </g>
          ))}
          <line x1="0" x2="100" y1="50" y2="50" className="bd-zero" />
          {hovered && <line x1={(shown.t / end) * 100} x2={(shown.t / end) * 100} y1="0" y2="100" className="bd-cross" />}
        </svg>
        <span className="bd-axis is-top tnum">
          {t("You")} +{gold(max)}
        </span>
        <span className="bd-axis is-bottom tnum">
          {t("Them")} +{gold(max)}
        </span>
      </div>
    </>
  );
}

function PacePlot({ pace: { usual, yours, games, champion }, of }: { pace: BoardPace; of: "cs" | "gold" }) {
  const end = yours[yours.length - 1]!.t + AHEAD_OF_NOW;
  const before = usual.filter((p) => p.t <= end);
  const top = Math.max(1, ...before.map((p) => p[of]), ...yours.map((p) => p[of]));
  const line = (list: BoardPace["yours"]) => `M${list.map((p) => `${((p.t / end) * 100).toFixed(2)},${(97 - (p[of] / top) * 92).toFixed(2)}`).join("L")}`;
  const { hovered, shown, on } = useNearest(yours, end);
  const then = paceAt(usual, shown.t);
  const diff = then && Math.round(shown[of] - then[of]);
  return (
    <>
      <p className="bd-read tnum">
        <span className="bd-key is-yours">
          {t("You")} <b>{gold(shown[of])}</b>
        </span>
        {then && (
          <span className="bd-key">
            {t("Usually")} <b>{gold(Math.round(then[of]))}</b>
          </span>
        )}
        {diff !== undefined && <b className={diff > 0 ? "is-good" : diff < 0 ? "is-bad" : ""}>{signed(diff, gold(Math.abs(diff)))}</b>}
        <span>{clock(shown.t)}</span>
      </p>
      <div className="bd-plot" {...on}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={tf("You {now}, usually {usual} at this time", { now: gold(shown[of]), usual: then ? gold(Math.round(then[of])) : "–" })}>
          <line x1="0" x2="100" y1="97" y2="97" className="bd-zero" />
          <path d={line(before)} className="bd-line is-usual" />
          <path d={line(yours)} className="bd-line is-yours" />
          {hovered && <line x1={(shown.t / end) * 100} x2={(shown.t / end) * 100} y1="0" y2="100" className="bd-cross" />}
        </svg>
      </div>
      <p className="bd-dim">{tf(champion ? "Usually is the average of your last {n} games on this champion" : "Usually is the average of your last {n} games", { n: games })}</p>
    </>
  );
}

function Lanes({ lanes }: { lanes: BoardLane[] }) {
  if (!lanes.length) return null;
  const farmed = lanes.some((l) => l.cs !== undefined);
  const top = Math.max(1000, ...lanes.map((l) => Math.abs(l.gold)));
  return (
    <table className="bd-lanes">
      <thead>
        <tr>
          <th>{t("Lane")}</th>
          <th>{t("Item gold lead")}</th>
          <th className="tnum">{t("Gold")}</th>
          {farmed && <th className="tnum">CS</th>}
          <th className="tnum">{t("Level")}</th>
        </tr>
      </thead>
      <tbody>
        {lanes.map((l) => (
          <tr key={l.role} className={l.mine ? "is-mine" : ""}>
            <td>
              <RoleTag position={l.role}>{roleName(l.role)}</RoleTag>
            </td>
            <td>
              <span className="bd-diff">
                <i className={l.gold >= 0 ? "is-ahead" : "is-behind"} style={{ width: `${(Math.abs(l.gold) / top) * 50}%` }} />
              </span>
            </td>
            <td className="tnum">{signed(l.gold, gold(Math.abs(l.gold)))}</td>
            {farmed && <td className="tnum">{l.cs !== undefined && signed(l.cs, String(Math.abs(l.cs)))}</td>}
            <td className="tnum">{signed(l.level, String(Math.abs(l.level)))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Graph({ v: { gold: teams, goldHistory, pace } }: { v: BoardView }) {
  const [wanted, setWanted] = useState<Tab>("lead");
  const tabs: Array<{ value: Tab; label: string }> = [
    ...(teams ? [{ value: "lead" as const, label: "Item gold lead" }] : []),
    ...(paced(pace)
      ? [
          { value: "cs" as const, label: "Your CS" },
          { value: "gold" as const, label: "Your item gold" },
        ]
      : []),
  ];
  if (!tabs.length) return null;
  const tab = tabs.some((x) => x.value === wanted) ? wanted : tabs[0]!.value;
  return (
    <figure className="bd-graph">
      <figcaption>
        {tabs.length > 1 ? <Segmented<Tab> size="sm" label={t("Graph")} value={tab} onChange={setWanted} options={tabs} /> : <span>{t(tabs[0]!.label)}</span>}
      </figcaption>
      {tab !== "lead" ? (
        <PacePlot pace={pace!} of={tab} />
      ) : goldHistory.length < MIN_POINTS ? (
        <p className="bd-dim">{t("The gold graph starts a minute into the game.")}</p>
      ) : (
        <LeadPlot history={goldHistory} />
      )}
    </figure>
  );
}

export function BoardGold({ v }: { v: BoardView }) {
  if (!v.lanes.length && !v.gold && !paced(v.pace)) return null;
  return (
    <section className="bd-gold" aria-label={t("Lanes and gold")}>
      <Lanes lanes={v.lanes} />
      <Graph v={v} />
    </section>
  );
}
