import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useApp } from "../app/store";
import { t } from "../i18n";
import { CounterBlock, HudCard, hudHasContent, type HudModel } from "./MiniHud";
import { BigPicks } from "./PicksPanel";
import { besideItems, hudFrac, type HudSettings } from "./hudSettings";
import { counterRows } from "./hudLogic";
import { BIG, fullFit } from "./layoutMath";
import "./layer.css";

const EDGE = 14;
const SCORE = 30;
const MAP = 0.2;
const FONT = 13.8;
const GAME = { width: 1920, height: 1080 };

const TREES = [
  [28, 172, 34], [70, 204, 40], [20, 252, 38], [88, 262, 30], [130, 236, 34], [58, 316, 36], [14, 346, 30],
  [250, 24, 38], [306, 58, 34], [214, 70, 30], [286, 116, 32], [350, 20, 32], [336, 104, 24], [238, 128, 22],
  [566, 244, 40], [520, 280, 34], [584, 312, 34], [540, 340, 30], [486, 318, 24], [592, 376, 28],
  [330, 470, 36], [384, 506, 40], [300, 526, 32], [346, 560, 36], [420, 566, 34], [440, 474, 28], [396, 440, 24], [470, 530, 26],
] as const;
const STONES = [[92, 520, 9], [178, 452, 6], [262, 366, 8], [338, 306, 6], [424, 196, 9], [512, 128, 7], [204, 500, 5], [388, 262, 5]] as const;
const UNITS = [
  [250, 372, 7, "ally", 0.9], [272, 356, 7, "ally", 0.6], [236, 396, 7, "ally", 1], [226, 424, 14, "ally", 0.7],
  [336, 292, 7, "enemy", 0.5], [356, 280, 7, "enemy", 0.8], [330, 270, 7, "enemy", 1], [392, 226, 14, "enemy", 0.4], [426, 262, 14, "enemy", 0.8],
] as const;

export function OverlayScene() {
  return (
    <svg className="ov-scene" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="600" height="600" fill="#4b6a41" />
      <path d="M-40 60C120 120 210 250 320 300S520 440 660 560" stroke="#3c7884" strokeWidth="84" fill="none" />
      <path d="M-40 60C120 120 210 250 320 300S520 440 660 560" stroke="#478a95" strokeWidth="50" fill="none" />
      <path d="M-40 640C120 520 190 420 310 300S520 90 660-30" stroke="#8d7b54" strokeWidth="150" fill="none" />
      <path d="M-40 640C120 520 190 420 310 300S520 90 660-30" stroke="#b09a6b" strokeWidth="112" fill="none" />
      {TREES.map(([x, y, r]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x + r * 0.12} cy={y + r * 0.16} r={r} fill="#1f3428" />
          <circle cx={x} cy={y} r={r * 0.94} fill="#2f4d36" />
          <circle cx={x - r * 0.26} cy={y - r * 0.28} r={r * 0.46} fill="#3b5e40" />
        </g>
      ))}
      {STONES.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#c9b684" />
      ))}
      {UNITS.map(([x, y, r, side, hp]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r} fill={side === "ally" ? "#3d72c9" : "#c2483f"} stroke="#141a1e" strokeWidth="2" />
          <rect x={x - r * 1.5} y={y - r * 2} width={r * 3} height={r > 10 ? 6 : 4} fill="#141a1e" />
          <rect x={x - r * 1.5 + 1} y={y - r * 2 + 1} width={(r * 3 - 2) * hp} height={r > 10 ? 4 : 2} fill={side === "ally" ? "#6fd07c" : "#ee7070"} />
        </g>
      ))}
    </svg>
  );
}

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, size] as const;
}

export function OverlayStage({ hud, model, big, off }: { hud: HudSettings; model: HudModel; big: boolean; off: boolean }) {
  const [stage, screen] = useSize();
  const [slot, panel] = useSize();
  const version = useApp((s) => s.data?.version);
  const docked = !big && besideItems(hud);
  const { x, y } = docked ? { x: 0.5, y: 1 } : hudFrac(hud);
  const roof = x > 0.3 ? SCORE + 8 : EDGE;
  const room = { w: screen.w - 2 * EDGE, h: screen.h - roof - EDGE };
  const ready = panel.w > 0 && screen.w > 0;
  const k = ready ? Math.min(1, room.w / panel.w, room.h / panel.h) : 1;
  const left = Math.round(EDGE + x * (room.w - panel.w * k));
  const top = Math.round(roof + y * (room.h - panel.h * k));
  const map = MAP * screen.h;
  const overMap = !off && left + panel.w * k > screen.w - map && top + panel.h * k > screen.h - map;
  const font = FONT * hud.scale;
  const full = big && model.picks ? fullFit(GAME, { ...hudFrac(hud), scale: hud.scale }, 5, hud.showCounter && model.counter ? counterRows(model.counter) : 0) : null;
  const empty = !big && !hudHasContent(hud, model);
  return (
    <div ref={stage} className="ov-stage" role="img" aria-label={t("Preview of the overlay")}>
      <OverlayScene />
      {!(big && x < 0.7) && (
        <span className="ov-score">
          <i>12 vs 15</i>
          <i>4/2/3</i>
          <i>142</i>
          <i>18:24</i>
        </span>
      )}
      {version && !overMap && <img className="ov-map" src={`https://ddragon.leagueoflegends.com/cdn/${version}/img/map/map11.png`} alt="" width={512} height={512} draggable={false} onError={(e) => (e.currentTarget.hidden = true)} />}
      <div ref={slot} className="ov-slot nl-tokens" style={{ transform: `translate(${left}px, ${top}px) scale(${k})`, visibility: ready && !off ? undefined : "hidden" }} inert>
        {big && model.picks ? (
          <div className="nl-big-stack" style={{ width: BIG.width * font, fontSize: font, "--hud-a": String(hud.opacity) } as CSSProperties}>
            <BigPicks picks={model.picks} opacity={hud.opacity} fit={{ side: "left", edge: "top", sideGap: 0, edgeGap: 0, width: BIG.width * font, font, enemies: full?.fit.enemies ?? 5 }} />
            {full?.tips && model.counter && <CounterBlock counter={model.counter} />}
          </div>
        ) : (
          <HudCard hud={hud} model={model} inline />
        )}
      </div>
      {empty && !off && <p className="ov-stage-note">{t("Nothing to show. Turn something on under Contents.")}</p>}
    </div>
  );
}
