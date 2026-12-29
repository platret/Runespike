import { useEffect, useState, type CSSProperties, type Ref } from "react";
import { useLayer } from "../app/layerStore";
import type { DownBuilding, ObjectiveTimer } from "../engine/objectives";
import { t } from "../i18n";
import { ObjectiveIcon } from "../ui/ObjectiveIcon";
import { clock } from "../ui/format";
import { Icon, topRowStyle } from "./layerParts";
import type { LayerTimers } from "./layerView";
import "./scoreboard.css";

const SOON = 60;
const MOST_DOWN = 4;
const DOWN_PER_BUFF = 2;
const TICK_MS = 200;
const EARLY: Partial<Record<ObjectiveTimer["id"], number>> = { grubs: 180, herald: 120 };
const LANE: Record<NonNullable<DownBuilding["lane"]>, string> = { top: "Top", mid: "Mid", bot: "Bot" };

const TILES = "https://ddragon.leagueoflegends.com/cdn/img/champion/tiles";
const HOLDERS = ["Vayne", "Ahri", "Ornn"].map((name) => ({ name, icon: `${TILES}/${name}_0.jpg` }));

export const SAMPLE_TIMERS: LayerTimers = {
  started: 0,
  timers: [
    { id: "dragon", at: 48, up: false },
    { id: "baron", at: 214, up: false },
  ],
  buffs: [{ id: "baron", ends: 97, ally: true, holders: HOLDERS }],
  down: [
    { id: "nexusTower", back: 88, ally: false },
    { id: "inhibitor", lane: "mid", back: 171, ally: false },
  ],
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
  const down = view.down.filter((b) => now < b.back).slice(0, MOST_DOWN - buffs.length * DOWN_PER_BUFF);
  if (!timers.length && !buffs.length && !down.length) return null;
  return (
    <div className="nl-timers tnum" style={style} ref={barRef}>
      {buffs.map((b) => (
        <span key={`${b.id}-${b.ends}`} className={`nl-timer is-buff ${owner(b.ally)}`}>
          <ObjectiveIcon id={b.id} />
          {clock(b.ends - now)}
          <span className="nl-holders">
            {b.holders.map((h) => (
              <Icon key={h.name} src={h.icon} name={h.name} />
            ))}
          </span>
        </span>
      ))}
      {timers.map(({ id, at }) => (
        <span key={id} className={`nl-timer is-${id} ${now >= at ? "is-up" : at - now <= SOON ? "is-soon" : ""}`}>
          <ObjectiveIcon id={id} />
          {now >= at ? t("Up") : clock(at - now)}
        </span>
      ))}
      {down.map((b) => (
        <span key={`${b.id}-${b.ally}-${b.lane}-${b.back}`} className={`nl-timer is-${b.id} ${owner(b.ally)} ${b.back - now <= SOON ? "is-soon" : ""}`}>
          <ObjectiveIcon id={b.id} />
          {b.lane && <small>{t(LANE[b.lane])}</small>}
          {clock(b.back - now)}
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
