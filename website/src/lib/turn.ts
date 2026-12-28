import { scene } from "./scene";

/** Half a turn of the mark in 60 pictures, 3 degrees apart. It looks the same from behind, so 60 is a full circle. */
const FRAMES = 60;
/** Page pixels for one picture. */
const PACE = 34;
/** A click: once all the way around. */
const SPIN = 2 * FRAMES;
/** Seconds a spin takes, and how hard it sets off (pictures per second, per second). */
const LASTS = 1.6;
const PUSH = 900;
/** Pictures mixed into one while it turns fast, like the open shutter of a camera. */
const SHUTTER = 8;

/** Turns the mark, and the light it lets through: with the page, with a drag, and all the way around with a click. Returns a function that stops it. */
export function turn(mark: HTMLElement, home: HTMLElement): () => void {
  const grip = mark.querySelector("button")!;
  const contexts = [...mark.querySelectorAll("canvas")].map((c) => c.getContext("2d")!);
  /** The shadow and the mark, for every angle that has loaded. */
  const pictures = new Map<number, ImageBitmap[]>();
  const loading = new Map<number, Promise<void>>();
  // Decoded pictures are large. A phone gets them at the size it can show, and the shadow is soft anyway.
  const small = matchMedia("(max-width: 640px)").matches;
  const shrink = small ? [0.32, 0.64] : [0.5, 1];
  let at = 0, base = 0, drag = 0, speed = 0, held = false; // the page and the hand
  let whirl = 0, rate = 0, end = 0, from = 0, first = 0, push = 0, clock = 0; // the click
  let drawn = 0, exact = true, request = 0, then = 0;
  let start = 0, last = 0, moved = 0, before = 0, dragged = false;

  const load = (n: number) => {
    if (!loading.has(n)) loading.set(n, fetchPair(n));
    return loading.get(n)!;
  };
  const fetchPair = async (n: number) => {
    try {
      const pair = await Promise.all(
        ["shadow", "turn"].map(async (kind, i) => {
          const { width, height } = contexts[i]!.canvas;
          const file = await fetch(scene(`${kind}/${String(n).padStart(2, "0")}.webp`));
          if (!file.ok) throw new Error(`${kind} ${n}`);
          return createImageBitmap(await file.blob(), { resizeWidth: width * shrink[i]!, resizeHeight: height * shrink[i]!, resizeQuality: "high" });
        }),
      );
      pictures.set(n, pair);
      if (!exact) wake();
    } catch {
      loading.delete(n); // the next one who needs it tries again
    }
  };
  const loadAll = async (order: number[]) => {
    for (let k = 0; k < order.length; k += 6) await Promise.all(order.slice(k, k + 6).map(load));
  };
  const every = (step: number) => Array.from({ length: FRAMES / step }, (_, n) => n * step);
  /** As many pictures as it takes to scroll the mark out of sight. */
  const loadForScroll = async () => {
    await loadAll(every(5)); // enough for a spin, should somebody click right away
    const travel = mark.getBoundingClientRect().bottom + scrollY;
    void loadAll(every(1).slice(0, Math.ceil(travel / PACE) + 2));
  };
  /** The full circle, coarse first, so a spin can start before the last picture is there. */
  const loadCircle = async () => {
    await loadAll(every(5));
    void loadAll(every(1));
  };

  /** The picture for an angle, or the closest one that has loaded. */
  const nearest = (n: number) => {
    for (let d = 0; d <= FRAMES / 2; d++)
      for (const k of [n + d, n - d]) {
        const pair = pictures.get((k + FRAMES) % FRAMES);
        if (pair) {
          if (d) exact = false;
          return pair;
        }
      }
    return null;
  };

  /** A true mix of the nearest pictures, so nothing flickers between them. A fast turn mixes all the angles it passed. */
  const draw = () => {
    exact = true;
    const passed = (at - drawn) / 2;
    const count = Math.min(SHUTTER, Math.max(1, Math.round(Math.abs(passed))));
    if (count > 1) exact = false; // blurred: once it stands still it is drawn again
    const mix = new Map<ImageBitmap[], number>();
    for (let s = 0; s < count; s++) {
      const q = (((at - (passed * s) / count) % FRAMES) + FRAMES) % FRAMES;
      const a = Math.floor(q), part = q - a;
      for (const [n, weight] of [[a, 1 - part], [(a + 1) % FRAMES, part]] as const) {
        if (!weight) continue;
        const pair = nearest(n % FRAMES);
        if (!pair) return (exact = false); // the first one that loads wakes it
        mix.set(pair, (mix.get(pair) ?? 0) + weight / count);
      }
    }
    contexts.forEach((g, i) => {
      const { width, height } = g.canvas;
      g.clearRect(0, 0, width, height);
      g.globalCompositeOperation = "lighter";
      for (const [pair, weight] of mix) {
        g.globalAlpha = Math.min(1, weight);
        g.drawImage(pair[i]!, 0, 0, width, height);
      }
    });
    return true;
  };

  const step = (now: number) => {
    request = 0;
    // Everything is worked out in sixtieths of a second, so a 120 Hz screen turns it at the same pace.
    const beat = Math.min(now - then, 50) / (1000 / 60);
    then = now;
    if (mark.getBoundingClientRect().bottom < -200) return;

    if (!held) {
      drag += (speed * (1 - 0.94 ** beat)) / 0.06;
      speed = Math.abs(speed) < 0.01 ? 0 : speed * 0.94 ** beat;
    }
    const goal = Math.round(Math.max(0, scrollY) / PACE + drag); // it always comes to rest on a real picture
    base = Math.abs(goal - base) < 0.01 ? goal : goal + (base - goal) * 0.84 ** beat;

    // One curve from where it is, at the speed it has, to a standstill: another click can come at any moment.
    if (whirl !== end) {
      const t = beat / 60, old = whirl;
      clock += t;
      const u = Math.min(1, clock / LASTS), v = 1 - u;
      whirl = u === 1 ? end : from + first * LASTS * u * v ** 3 * (1 + 3 * u) + (push * LASTS ** 2 * u ** 2 * v ** 3) / 2 + (end - from) * u ** 3 * (10 - 15 * u + 6 * u ** 2);
      if (t) rate = (whirl - old) / t;
      if (whirl === end) {
        drawn -= end;
        whirl = end = rate = 0;
      }
    }

    at = base + whirl;
    let fast = false;
    if ((at !== drawn || !exact) && draw()) {
      fast = Math.abs(at - drawn) > 1;
      drawn = at;
      mark.toggleAttribute("data-moving", ((at % FRAMES) + FRAMES) % FRAMES !== 0);
    }
    if (held || fast || speed || whirl !== end || base !== goal) wake();
  };
  const wake = () => {
    if (request) return;
    if (performance.now() - then > 100) then = performance.now();
    request = requestAnimationFrame(step);
  };

  const spin = async () => {
    await loadCircle();
    from = whirl;
    first = rate;
    push = whirl === end ? PUSH : 0; // it already moves: only further, not harder
    clock = 0;
    end += SPIN;
    wake();
  };

  const grab = (e: PointerEvent) => {
    dragged = false;
    if (e.button !== 0 || !e.isPrimary) return;
    held = true;
    start = last = e.clientX;
    moved = performance.now();
    before = drag;
    speed = 0;
    grip.setPointerCapture(e.pointerId);
  };
  const pull = (e: PointerEvent) => {
    if (!held) return;
    if (!dragged && Math.abs(e.clientX - start) < 8) return;
    if (!dragged) {
      dragged = true;
      last = e.clientX;
      // The hand catches a spin right where it is.
      drag += whirl;
      base += whirl;
      before += whirl;
      whirl = end = rate = 0;
      void loadCircle();
    }
    const by = ((e.clientX - last) * -60) / mark.offsetWidth, now = performance.now();
    speed = (by * (1000 / 60)) / Math.min(50, Math.max(4, now - moved)); // a mouse may report more often than the screen draws
    last = e.clientX;
    moved = now;
    drag += by;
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
    drag = before;
    speed = 0;
    wake();
  };

  const stop = new AbortController();
  const on = { signal: stop.signal };
  grip.addEventListener("pointerenter", () => void loadCircle(), on);
  grip.addEventListener("pointerdown", grab, on);
  grip.addEventListener("pointermove", pull, on);
  grip.addEventListener("pointerup", release, on);
  grip.addEventListener("pointercancel", cancel, on);
  grip.addEventListener("click", (e) => (e.detail === 0 || !dragged) && void spin(), on);
  home.addEventListener("click", (e) => e.metaKey || e.ctrlKey || e.shiftKey || void spin(), on); // not when it opens a new tab
  addEventListener("scroll", wake, { ...on, passive: true });
  addEventListener("resize", wake, on);
  // The page first, the turning second.
  if (document.readyState === "complete") void loadForScroll();
  else addEventListener("load", () => void loadForScroll(), on);

  return () => {
    stop.abort();
    cancelAnimationFrame(request);
  };
}
