import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { advise, championIcon } from "../demo/advice";
import { EVEN, situation } from "../demo/situations";

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;
const LEAVE = 130;

/** The last word goes on its own line on a phone. */
const split = (name: string) => {
  const at = name.lastIndexOf(" ");
  return at < 0 ? ["", name] : [name.slice(0, at), name.slice(at + 1)];
};

export function Answer() {
  const [ahead, setAhead] = useState<string | null>("Talon");
  const [shown, setShown] = useState(ahead); // follows `ahead` once the old answer has left
  const [touched, setTouched] = useState(false);
  const big = useRef<HTMLParagraphElement>(null);
  const best = useMemo(() => advise(situation(shown ? [shown] : [])).picks[0]!, [shown]);
  const [first, last] = split(best.name);

  useEffect(() => {
    if (shown === ahead) return;
    const wait = setTimeout(() => setShown(ahead), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : LEAVE);
    return () => clearTimeout(wait);
  }, [ahead, shown]);

  // As large as the page allows.
  useBeforePaint(() => {
    const p = big.current!;
    const fit = () => {
      p.style.setProperty("--fit", "var(--cap)");
      const widest = Math.max(...[...p.querySelectorAll<HTMLElement>("[data-line]")].map((x) => x.offsetWidth));
      const size = parseFloat(getComputedStyle(p).fontSize);
      p.style.setProperty("--fit", `${Math.min(size, (size * p.clientWidth) / widest)}px`);
    };
    fit();
    let live = true;
    void document.fonts.ready.then(() => live && fit());
    addEventListener("resize", fit);
    return () => {
      live = false;
      removeEventListener("resize", fit);
    };
  }, [best.name]);

  return (
    <section className="answer" id="answer" data-leaving={ahead !== shown || undefined} data-touched={touched || undefined}>
      <div aria-live="polite" aria-atomic="true">
        <h2>
          <span key={shown} className="swap">
            {shown ?? "Nobody"} is ahead.
          </span>
        </h2>
        <p className="item" ref={big}>
          <span key={best.name} className="swap" data-line>
            {first && <span data-line>{first}</span>} <span data-line>{last}</span>
          </span>
        </p>
        <span className="unseen">{best.reason}</span>
      </div>
      <div className="below">
        <p className="because" aria-hidden="true">
          <span key={`${shown}${best.id}`} className="swap">
            <img src={best.icon} alt="" width="64" height="64" />
            {best.reason}
          </span>
        </p>
        <div className="foes">
          <p>You are Vayne, with 1,450 gold. Tap the enemy who is getting ahead.</p>
          <ul>
            {EVEN.map(({ champion }) => (
              <li key={champion}>
                <button
                  type="button"
                  aria-pressed={ahead === champion}
                  onClick={() => {
                    setTouched(true);
                    setAhead(ahead === champion ? null : champion);
                  }}
                >
                  <img src={championIcon(champion)} alt="" width="110" height="110" />
                  {champion}
                </button>
              </li>
            ))}
          </ul>
          <p className="real">The app’s own code answers, right here on the page.</p>
        </div>
      </div>
    </section>
  );
}
