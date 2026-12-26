import { useEffect, useState, type CSSProperties } from "react";
import { useLayer } from "../app/layerStore";
import * as bridge from "../bridge";
import { shortGold } from "../engine/goldText";
import type { LayerGold } from "./layerView";
import "./scoreboard.css";

const FRAME_HEIGHT = 607;
const EVEN = 100;
const STEPS = [500, 1500];

export const SAMPLE_GOLD: LayerGold = { lanes: [-350, 1200, 40, 620, -1700], mine: 3, ally: 24300, enemy: 24490 };

function Arrow({ gold, right }: { gold: number; right: boolean }) {
  const count = 1 + STEPS.filter((s) => Math.abs(gold) >= s).length;
  return (
    <svg className="nl-sbg-arrow" viewBox={`0 0 ${count * 7 + 3} 12`} style={right ? { transform: "scaleX(-1)" } : undefined}>
      {Array.from({ length: count }, (_, i) => (
        <path key={i} d={`M${7 + i * 7} 1.5 L${2 + i * 7} 6 L${7 + i * 7} 10.5`} />
      ))}
    </svg>
  );
}

function Lead({ gold, flip }: { gold: number; flip: boolean }) {
  if (Math.abs(gold) < EVEN) return <span className="nl-sbg-lead is-even">=</span>;
  return (
    <span className={`nl-sbg-lead ${gold > 0 ? "is-ally" : "is-enemy"}`}>
      <Arrow gold={gold} right={gold > 0 === flip} />
      {shortGold(gold)}
    </span>
  );
}

function Totals({ gold, flip }: { gold: LayerGold; flip: boolean }) {
  const sides = [
    { gold: gold.ally, tone: "is-ally" },
    { gold: gold.enemy, tone: "is-enemy" },
  ];
  const [left, right] = flip ? [sides[1]!, sides[0]!] : [sides[0]!, sides[1]!];
  return (
    <>
      <b className={left.tone}>{shortGold(left.gold)}</b>
      <Lead gold={gold.ally - gold.enemy} flip={flip} />
      <b className={right.tone}>{shortGold(right.gold)}</b>
    </>
  );
}

export function ScoreboardSample({ gold }: { gold: LayerGold }) {
  return (
    <div className="nl-sbg-sample tnum">
      <div className="nl-sbg-total">
        <Totals gold={gold} flip={false} />
      </div>
      {gold.lanes.map((lane, i) => (
        <div key={i} className={`nl-sbg-sample-row ${i === gold.mine ? "is-mine" : ""}`}>
          <i />
          <i />
          {lane !== null && <Lead gold={lane} flip={false} />}
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}

export function ScoreboardGold() {
  const gold = useLayer((s) => s.view?.gold);
  const [spot, setSpot] = useState<bridge.ScoreboardSpot | null>(null);
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    void bridge.on<bridge.ScoreboardSpot | null>(bridge.SCOREBOARD_EVENT, setSpot).then((u) => (alive ? (off = u) : u()));
    return () => {
      alive = false;
      off?.();
    };
  }, []);
  if (!gold || !spot) return null;
  const flip = !!spot.mine?.right;
  const moved = !!spot.mine && gold.mine >= 0 && spot.mine.row !== gold.mine;
  const style = { left: `${spot.x * 100}%`, top: `${spot.y * 100}%`, width: `${spot.w * 100}%`, height: `${spot.h * 100}%`, "--k": `calc(${spot.h * 100}vh / ${FRAME_HEIGHT})` } as CSSProperties;
  return (
    <div className="nl-sbg tnum" style={style}>
      <div className="nl-sbg-total">
        <Totals gold={gold} flip={flip} />
      </div>
      {!moved &&
        gold.lanes.map(
          (lane, i) =>
            lane !== null && (
              <div key={i} className={`nl-sbg-row ${i === gold.mine ? "is-mine" : ""}`} style={{ "--row": i } as CSSProperties}>
                <Lead gold={lane} flip={flip} />
              </div>
            ),
        )}
    </div>
  );
}
