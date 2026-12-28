import { scene } from "./scene";

/** Half a turn of the mark in 60 pictures, 3 degrees apart. It looks the same from behind, so 60 is a full circle. */
const FRAMES = 60;
/** Page pixels for one picture. */
const PACE = 34;

type Kind = "turn" | "shadow";

/** Turns the mark, and the light it lets through, with the page and with a drag. Returns a function that stops it. */
export function turn(mark: HTMLElement): () => void {
  const grip = mark.querySelector<HTMLElement>("i")!;
  const contexts = [...mark.querySelectorAll("canvas")].map((c) => c.getContext("2d")!);
  const kinds: Kind[] = ["shadow", "turn"];
  const pictures = new Map<string, ImageBitmap | null>();
  // Decoded pictures are large. A phone gets them at the size it can show.
  const shrink = matchMedia("(max-width: 640px)").matches ? 0.64 : 1;
  let at = 0, drawn = 0, spin = 0, speed = 0, held = false, request = 0;
  let start = 0, last = 0, moved = 0, before = 0, whole = false;

  const load = (n: number) =>
    kinds.map(async (kind, i) => {
      const key = `${kind}/${String(n).padStart(2, "0")}`;
      if (pictures.has(key)) return;
      pictures.set(key, null);
      try {
        const { width, height } = contexts[i]!.canvas;
        const file = await fetch(scene(`${key}.webp`));
        if (!file.ok) throw new Error(key);
        pictures.set(key, await createImageBitmap(await file.blob(), { resizeWidth: width * shrink, resizeHeight: height * shrink, resizeQuality: "high" }));
        wake();
      } catch {
        pictures.delete(key);
      }
    });
  const loadAll = async (order: number[]) => {
    for (let k = 0; k < order.length; k += 6) await Promise.all(order.slice(k, k + 6).flatMap(load));
  };
  /** As many pictures as it takes to scroll the mark out of sight. */
  const loadForScroll = () => {
    const travel = mark.getBoundingClientRect().bottom + scrollY;
    void loadAll(Array.from({ length: Math.min(FRAMES, Math.ceil(travel / PACE) + 2) }, (_, n) => n));
  };
  /** The full circle, from both ends: a drag can go either way. */
  const loadForDrag = () => {
    if (whole) return;
    whole = true;
    void loadAll(Array.from({ length: FRAMES }, (_, n) => (n % 2 ? FRAMES - (n + 1) / 2 : n / 2)));
  };
  const picture = (kind: Kind, n: number) => pictures.get(`${kind}/${String(n).padStart(2, "0")}`);

  /** A true mix of the two nearest pictures, so nothing flickers between them. */
  const draw = () => {
    const q = ((at % FRAMES) + FRAMES) % FRAMES;
    const a = Math.floor(q), b = (a + 1) % FRAMES, part = q - a;
    const pairs = kinds.map((kind) => [picture(kind, a), picture(kind, part ? b : a)] as const);
    if (pairs.some(([x, y]) => !x || !y)) return false;
    pairs.forEach(([x, y], i) => {
      const g = contexts[i]!, { width, height } = g.canvas;
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, width, height);
      g.globalAlpha = 1 - part;
      g.drawImage(x!, 0, 0, width, height);
      if (!part) return;
      g.globalCompositeOperation = "lighter";
      g.globalAlpha = part;
      g.drawImage(y!, 0, 0, width, height);
    });
    return true;
  };

  const step = () => {
    request = 0;
    if (mark.getBoundingClientRect().bottom < -200) return;
    if (!held) {
      spin += speed;
      speed = Math.abs(speed) < 0.01 ? 0 : speed * 0.94;
    }
    const goal = Math.round(Math.max(0, scrollY) / PACE + spin); // it always comes to rest on a real picture
    at = Math.abs(goal - at) < 0.01 ? goal : at + (goal - at) * 0.16;
    if (at !== drawn && draw()) {
      drawn = at;
      mark.toggleAttribute("data-moving", ((at % FRAMES) + FRAMES) % FRAMES !== 0);
    }
    if (held || speed || at !== goal) wake();
  };
  const wake = () => (request ||= requestAnimationFrame(step));

  const grab = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return;
    held = true;
    start = last = e.clientX;
    before = spin;
    speed = 0;
    grip.setPointerCapture(e.pointerId);
  };
  const drag = (e: PointerEvent) => {
    if (!held) return;
    if (Math.abs(e.clientX - start) > 8) loadForDrag();
    speed = ((e.clientX - last) * -60) / mark.offsetWidth;
    last = e.clientX;
    moved = performance.now();
    spin += speed;
    wake();
  };
  const release = () => {
    if (performance.now() - moved > 80) speed = 0; // held still before letting go
    held = false;
    wake();
  };
  /** The finger was scrolling the page, not turning the mark. */
  const cancel = () => {
    held = false;
    spin = before;
    speed = 0;
    wake();
  };

  const stop = new AbortController();
  const on = { signal: stop.signal };
  grip.addEventListener("pointerdown", grab, on);
  grip.addEventListener("pointermove", drag, on);
  grip.addEventListener("pointerup", release, on);
  grip.addEventListener("pointercancel", cancel, on);
  addEventListener("scroll", wake, { ...on, passive: true });
  addEventListener("resize", wake, on);
  // The page first, the turning second.
  if (document.readyState === "complete") loadForScroll();
  else addEventListener("load", loadForScroll, on);

  return () => {
    stop.abort();
    cancelAnimationFrame(request);
  };
}
