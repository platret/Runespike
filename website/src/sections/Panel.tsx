import { useRef, useState } from "react";
import { Slab } from "../Slab";

/** Under this many milliseconds a press counts as a tap and leaves the key down. */
const TAP = 260;

export function Panel() {
  const [held, setHeld] = useState(false);
  const press = useRef<{ since: number; before: boolean } | null>(null);
  const down = () => {
    press.current = { since: performance.now(), before: held };
    setHeld(true);
  };
  const up = () => {
    if (!press.current) return;
    setHeld(performance.now() - press.current.since < TAP && !press.current.before);
    press.current = null;
  };

  return (
    <section className="panel">
      <div className="device" id="device" data-held={held || undefined}>
        <Slab className="now" name="panel" width={1692} height={1002} hidden={held} alt="The Runespike panel. Next item: Terminus, 3,000 gold. Buy now: Hearthbound Axe for 1,200 and a Dagger for 250. After that Wit’s End or Jak’Sho." />
        <Slab className="why" name="why" width={2142} height={1756} hidden={!held} alt="The same panel with a reason under every item. Wit’s End: helps against Syndra, 7/1. 65% AP, Syndra is 7/1. Common pick on Vayne." />
      </div>
      <div>
        <h2>It sits beside your items.</h2>
        <p>The next item, what it costs, and the part you can buy now.</p>
        <p className="hold">
          Hold
          <button
            type="button"
            aria-pressed={held}
            aria-controls="device"
            aria-label="Tab: show the reasons"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              down();
            }}
            onPointerUp={up}
            onPointerCancel={up}
            onBlur={up}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => e.detail === 0 && !press.current && setHeld(!held)}
          >
            Tab
          </button>
          for the reasons.
        </p>
      </div>
    </section>
  );
}
