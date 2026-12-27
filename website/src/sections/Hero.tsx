import { useEffect, useRef } from "react";
import { climb, REELS, scene } from "../lib/climb";
import { DOWNLOAD, REPO } from "../links";
import { Mark } from "../Mark";

const TALL = "not all and (min-aspect-ratio: 4/5)";

export function Hero() {
  const track = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const film = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!document.documentElement.classList.contains("motion")) return;
    const tall = matchMedia(TALL);
    let stop = () => {};
    const start = () => {
      stop();
      const kind = tall.matches ? "tall" : "wide";
      delete canvas.current!.dataset.ready;
      const video = film.current!;
      video.src = scene(tall.matches ? "loop-tall.mp4" : "loop.mp4");
      const seen = new IntersectionObserver(([e]) => (e!.isIntersecting ? void video.play().catch(() => {}) : video.pause()));
      seen.observe(stage.current!);
      const end = climb(track.current!, canvas.current!, REELS[kind]);
      stop = () => {
        seen.disconnect();
        end();
      };
    };
    start();
    tall.addEventListener("change", start);
    return () => {
      tall.removeEventListener("change", start);
      stop();
    };
  }, []);

  return (
    <section className="hero" id="top" ref={track} aria-label="Runespike">
      <div className="stage" ref={stage} onFocus={() => track.current!.hasAttribute("data-away") && scrollTo({ top: 0, behavior: "instant" })}>
        <div className="scene" aria-hidden="true">
          <picture>
            <source media={TALL} srcSet={scene("dusk-tall.webp")} />
            <img src={scene("dusk.webp")} alt="" width="1920" height="1080" fetchPriority="high" />
          </picture>
          <video ref={film} muted loop playsInline preload="none" onPlaying={(e) => (e.currentTarget.dataset.ready = "")} />
          <canvas ref={canvas} />
        </div>

        <header className="bar">
          <a className="brand" href="#top" aria-label="Runespike">
            <Mark />
            <span>Runespike</span>
          </a>
          <nav aria-label="On this page">
            <a href="#feed">Try it</a>
            <a href="#game">Screens</a>
            <a href="#voice">Voice</a>
            <a href={REPO}>GitHub</a>
          </nav>
        </header>

        <div className="opening">
          <h1>
            <span className="left">
              Know <br />
              what to{" "}
            </span>
            <span className="right">
              buy <br />
              next.
            </span>
          </h1>
          <div className="pitch">
            <p>Runespike reads the enemy team while you play League of Legends. Your next item stays on screen. Hold Tab to see why.</p>
            <a className="button" href={DOWNLOAD}>
              Download for Windows
            </a>
            <p className="fine">Free and open source. 3 MB, nothing to install.</p>
          </div>
        </div>
      </div>

      <div className="ingame">
        <picture className="ingame-scene" aria-hidden="true">
          <source media={TALL} srcSet={scene("lane-tall.webp")} />
          <img src={scene("lane.webp")} alt="" width="1920" height="1080" loading="lazy" />
        </picture>
        <img className="hud-timers" src="/shots/timers.webp" width="504" height="102" alt="Timers from the app: Baron in 0:15, dragon in 3:03" />
        <div className="hud-note">
          <h2>This is what you see in game.</h2>
          <p>Your next buy, what it builds into and what it costs, beside the items you own. Timers sit at the top. Hold Tab for the full view, with the reasons for your top picks.</p>
        </div>
        <img
          className="hud-panel"
          src="/shots/panel.webp"
          width="846"
          height="498"
          alt="The overlay from the app. Next item: Terminus, 3,000 gold. Buy Hearthbound Axe for 1,200 and a Dagger for 250 now. After that Wit’s End or Jak’Sho."
        />
      </div>
    </section>
  );
}
