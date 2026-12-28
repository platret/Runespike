import { useEffect, useRef } from "react";
import { scene } from "../lib/scene";
import { turn } from "../lib/turn";
import { DOWNLOAD, REPO } from "../links";

export function Opening() {
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => (document.documentElement.classList.contains("motion") ? turn(mark.current!) : undefined), []);

  return (
    <section className="opening" id="top">
      <header>
        <a href="#top">
          <img src="/logo.svg" width="1349" height="256" alt="Runespike" />
        </a>
        <a href={REPO}>GitHub</a>
      </header>
      <div className="mark" ref={mark} role="img" aria-label="The Runespike mark: a gold square split in two, with a cut glass spike standing between the halves">
        <img className="cast" src={scene("shadow/00.webp")} width="1500" height="540" alt="" />
        <canvas className="cast" width="1500" height="540" />
        <canvas width="1000" height="1000" />
        <img src={scene("hero.webp")} width="2000" height="2000" alt="" fetchPriority="high" />
        <i />
      </div>
      <div className="say">
        <h1>
          Know what <br />
          to buy next.
        </h1>
        <p>Runespike shows you the one item to buy, and why, while you play League of Legends.</p>
        <a className="button" href={DOWNLOAD}>
          Download for Windows
        </a>
        <p className="free">Free and open source</p>
      </div>
    </section>
  );
}
