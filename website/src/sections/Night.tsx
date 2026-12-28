import { useEffect, useRef } from "react";
import { scene } from "../lib/scene";
import { DOWNLOAD } from "../links";

/** The studio lights are off: the crystal is the only lamp, and comes on when you get here. */
export function Night() {
  const night = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = night.current!;
    if (!document.documentElement.classList.contains("motion")) return;
    if (el.getBoundingClientRect().top > innerHeight) el.dataset.dark = "";
    const watch = new IntersectionObserver(([e]) => e!.isIntersecting && (delete el.dataset.dark, watch.disconnect()), { rootMargin: "0px 0px -45% 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <section className="night" id="download" ref={night}>
      <picture>
        <source media="(max-aspect-ratio: 13/20)" srcSet={scene("night-tall.webp")} />
        <img src={scene("night.webp")} width="2560" height="1600" alt="" loading="lazy" />
      </picture>
      <h2>Ready when your game starts.</h2>
      <div className="get">
        <a className="button" href={DOWNLOAD}>
          Download for Windows
        </a>
        <p className="free">Version {__APP_VERSION__} for Windows 10 and 11</p>
      </div>
    </section>
  );
}
