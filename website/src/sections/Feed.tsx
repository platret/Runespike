import { useEffect, useMemo, useRef, useState } from "react";
import { advise, championIcon } from "../demo/advice";
import { EVEN, situation } from "../demo/situations";
import { useFlip } from "../lib/flip";

const gold = (n: number) => n.toLocaleString("en-US");
/** The app's own danger number for an enemy (about 0.8 when even, 2.2 when far ahead) as a pillar height. */
const height = (fed: number) => Math.min(1, Math.max(0.42, 0.42 + (fed - 0.77) * 0.41));

export function Feed() {
  const [fed, setFed] = useState<string[]>(["Talon"]);
  const [seen, setSeen] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const pillars = useRef<HTMLDivElement>(null);
  const advice = useMemo(() => advise(situation(fed)), [fed]);
  const rows = advice.picks;
  useFlip(list, rows.map((r) => r.id).join());

  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => e!.isIntersecting && (setSeen(true), watch.disconnect()), { threshold: 0.35 });
    watch.observe(area.current!);
    return () => watch.disconnect();
  }, []);

  const reset = () => {
    setFed([]);
    pillars.current!.querySelector("button")!.focus({ preventScroll: true }); // "Start over" is about to disappear
  };
  const toggle = (id: string) => setFed((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  const { adPct, apPct, enemies } = advice.enemyRead;
  const top = rows[0]!;

  return (
    <section className="feed" id="feed">
      <div className="wrap">
        <div className="feed-head">
          <h2>
            Feed an enemy. <span>Watch the list change.</span>
          </h2>
          <p>
            You’re Vayne, three items in, with 1,450 gold. Tap whoever is getting out of hand. The answers come from the app’s own code, running in this page.
          </p>
        </div>

        <div className="feed-play" ref={area} data-seen={seen || undefined}>
          <div className="pillars" ref={pillars} role="group" aria-label="The enemy team. Press a champion to make them fed.">
            {EVEN.map((e) => {
              const now = enemies.find((x) => x.id === e.champion)!;
              const on = fed.includes(e.champion);
              return (
                <button key={e.champion} type="button" className="pillar" aria-pressed={on} aria-label={`${now.name}, ${now.kda.replaceAll("/", " ")}`} onClick={() => toggle(e.champion)}>
                  <span className="pillar-stone" style={{ "--h": height(now.fed) } as React.CSSProperties}>
                    <img src={championIcon(e.champion)} alt="" width="120" height="120" />
                    <span className="pillar-kda">{now.kda}</span>
                    <span className="pillar-name">{now.name}</span>
                    <span className="pillar-level">Level {now.level}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="advice">
            <div className="damage">
              <p>
                <b>{adPct}%</b> physical
              </p>
              <span className="damage-bar" aria-hidden="true">
                <i style={{ transform: `scaleX(${adPct / 100})` }} />
              </span>
              <p>
                <b>{apPct}%</b> magic
              </p>
            </div>
            <ol className="picks" ref={list}>
              {rows.map((r) => (
                <li key={r.id} data-key={r.id}>
                  <img src={r.icon} alt="" width="64" height="64" />
                  <div>
                    <strong>{r.name}</strong>
                    <span>{r.reason}</span>
                  </div>
                  <em aria-label={`Score ${Math.round(r.score)}`}>{Math.round(r.score)}</em>
                </li>
              ))}
            </ol>
            <p className="or">
              Or{" "}
              {advice.more.map((r) => (
                <span key={r.id}>
                  <img src={r.icon} alt="" width="64" height="64" />
                  {r.name}
                </span>
              ))}
            </p>
            <div className="path">
              <p>Buy next</p>
              <ul>
                {advice.buyNext.slice(0, 4).map((s, i) => (
                  <li key={`${s.id}${i}`} data-now={s.state === "now" || undefined}>
                    <img src={s.icon} alt="" width="64" height="64" />
                    <span>
                      {s.name}
                      <b>{gold(s.cost)}</b>
                      {s.state === "now" && <em>Buy now</em>}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <p className="feed-rule">
          With Vayne’s three items finished, their team counts for {advice.enemyWeightPct}% of each score and her build for the rest. With none finished it’s 15%. The same game always gives the same answer, and nothing is sent to an AI.
          {fed.length > 0 && (
            <button type="button" className="plain" onClick={reset}>
              Start over
            </button>
          )}
        </p>
        <p className="hidden" aria-live="polite">
          {seen ? `Buy next: ${top.name}. ${top.reason}` : ""}
        </p>
      </div>
    </section>
  );
}
