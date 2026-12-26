import { useEffect, useState, type CSSProperties, type Ref } from "react";
import { useLayer } from "../app/layerStore";
import type { DownInhibitor, ObjectiveTimer } from "../engine/objectives";
import { t } from "../i18n";
import { ObjectiveIcon } from "../ui/ObjectiveIcon";
import { clock } from "../ui/format";
import { topRowStyle } from "./layerParts";
import type { LayerTimers } from "./layerView";
import "./scoreboard.css";

const SOON = 60;
const TICK_MS = 200;
const EARLY: Partial<Record<ObjectiveTimer["id"], number>> = { grubs: 180, herald: 120 };
const LANE: Record<NonNullable<DownInhibitor["lane"]>, string> = { top: "Top", mid: "Mid", bot: "Bot" };

export const SAMPLE_TIMERS: LayerTimers = {
  started: 0,
  timers: [
    { id: "dragon", at: 48, up: false },
    { id: "baron", at: 214, up: false },
  ],
  buffs: [{ id: "baron", ends: 97, ally: true }],
  inhibitors: [{ lane: "mid", back: 171, ally: false }],
};

export function useGameTime(started: number): number {
  const read = () => Math.floor((Date.now() - started) / 1000);
  const [now, setNow] = useState(read);
  useEffect(() => {
    setNow(read());
    const id = window.setInterval(() => setNow(read()), TICK_MS);
    return () => window.clearInterval(id);
  }, [started]);
  return now;
}

const owner = (ally: boolean) => (ally ? "is-ally" : "is-enemy");

export function TimerBar({ timers: view, now, style, barRef }: { timers: LayerTimers; now: number; style?: CSSProperties; barRef?: Ref<HTMLDivElement> }) {
  const timers = view.timers.filter((x) => now >= x.at - (EARLY[x.id] ?? Infinity) && (!x.leaves || now < x.leaves));
  const buffs = view.buffs.filter((b) => now < b.ends);
  const inhibitors = view.inhibitors.filter((i) => now < i.back);
  return (
    <div className="nl-timers tnum" style={style} ref={barRef}>
      {timers.map(({ id, at }) => (
        <span key={id} className={`nl-timer is-${id} ${now >= at ? "is-up" : at - now <= SOON ? "is-soon" : ""}`}>
          <ObjectiveIcon id={id} />
          {now >= at ? t("Up") : clock(at - now)}
        </span>
      ))}
      {buffs.map((b) => (
        <span key={`buff-${b.id}`} className={`nl-timer is-buff ${owner(b.ally)}`}>
          <ObjectiveIcon id={b.id} />
          {clock(b.ends - now)}
        </span>
      ))}
      {inhibitors.map((i) => (
        <span key={`${i.ally}-${i.lane}`} className={`nl-timer is-inhibitor ${owner(i.ally)}`}>
          <ObjectiveIcon id="inhibitor" />
          {i.lane && <small>{t(LANE[i.lane])}</small>}
          {clock(i.back - now)}
        </span>
      ))}
    </div>
  );
}

function RunningTimers({ view }: { view: LayerTimers }) {
  const spot = useLayer((s) => s.settings.hud.layout.timers);
  return <TimerBar timers={view} now={useGameTime(view.started)} style={topRowStyle(spot)} />;
}

export function ObjectiveTimers() {
  const view = useLayer((s) => s.view?.timers);
  return view ? <RunningTimers view={view} /> : null;
}
