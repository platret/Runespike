import { useLayoutEffect, useRef, type RefObject } from "react";

const useIsoLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;

/** Slides the rows of a list from where they were to where they are now. Rows need data-key. */
export function useFlip(list: RefObject<HTMLElement | null>, order: string) {
  const was = useRef(new Map<string, number>());
  useIsoLayoutEffect(() => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-key]") ?? [])];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const now = new Map<string, number>();
    for (const row of rows) {
      const key = row.dataset.key!;
      const top = row.offsetTop;
      now.set(key, top);
      if (still || was.current.size === 0) continue;
      const before = was.current.get(key);
      if (before === top) continue;
      // Start from what is on screen, so a second tap in mid-air carries on instead of jumping.
      const flying = new DOMMatrix(getComputedStyle(row).transform).m42;
      row.getAnimations().forEach((a) => a.cancel());
      if (before === undefined) row.animate([{ opacity: 0, transform: "translateX(24px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
      else row.animate([{ transform: `translateY(${before - top + flying}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.22,1.12,.36,1)" });
    }
    was.current = now;
  }, [order]);
}
