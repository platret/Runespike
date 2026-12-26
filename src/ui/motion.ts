import { flushSync } from "react-dom";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function fadeOver(change: () => void) {
  if (!document.startViewTransition || document.hidden || calm()) return change();
  const fade = document.startViewTransition(() => flushSync(change));
  for (const step of [fade.ready, fade.finished]) step.catch(() => {});
}
