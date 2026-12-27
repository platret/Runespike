import { useEffect, useState } from "react";
import { DOWNLOAD } from "../links";
import { Mark } from "../Mark";

/** The small bar that keeps the download at hand between the hero and the closing scene. */
export function Dock() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const away = new Set<Element>();
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries) e.isIntersecting ? away.add(e.target) : away.delete(e.target);
      setOn(away.size === 0);
    });
    document.querySelectorAll("#top, #download").forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, []);
  return (
    <div className="dock" data-on={on || undefined} inert={!on}>
      <a className="dock-home" href="#top" aria-label="Runespike, back to the top">
        <Mark />
      </a>
      <a className="dock-get" href={DOWNLOAD}>
        Download
      </a>
    </div>
  );
}
