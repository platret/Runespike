// The scroll scene: draws the rendered camera climb on a canvas, one frame per bit of scroll.

/** Files in public/scene are cached for a year. __SCENE__ is the render they come from (vite.config.ts). */
export const scene = (file: string) => `/scene/${file}?v=${__SCENE__}`;

export interface Reel {
  dir: string;
  count: number;
  width: number;
  height: number;
}

export const REELS: Record<"wide" | "tall", Reel> = {
  wide: { dir: "climb", count: 96, width: 1600, height: 900 },
  tall: { dir: "climb-tall", count: 64, width: 720, height: 1280 },
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** Which part of the scroll moves the camera. Before it the words leave, after it the overlay arrives. */
const FROM = 0.06;
const TO = 0.74;

/** Decoded frames held around the one on screen. All of them at once would take over 500 MB. */
const NEAR = 6;
const DROP = 9;

export function climb(track: HTMLElement, canvas: HTMLCanvasElement, reel: Reel): () => void {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  canvas.width = reel.width;
  canvas.height = reel.height;
  const files: Array<Blob | undefined> = new Array(reel.count);
  const ready = new Map<number, ImageBitmap>();
  const decoding = new Set<number>();
  const stop = new AbortController();
  let shown = -1;
  let p = 0;
  let raf = 0;

  const want = () => Math.round(clamp((p - FROM) / (TO - FROM)) * (reel.count - 1));
  const target = () => {
    const box = track.getBoundingClientRect();
    return clamp(-box.top / Math.max(1, box.height - innerHeight));
  };

  const decode = async (i: number) => {
    if (!files[i] || ready.has(i) || decoding.has(i) || decoding.size >= 4) return;
    decoding.add(i);
    const bitmap = await createImageBitmap(files[i]!).catch(() => undefined);
    decoding.delete(i);
    if (!bitmap) files[i] = undefined; // a broken frame: its neighbour is drawn instead
    else if (stop.signal.aborted) return bitmap.close();
    else ready.set(i, bitmap);
    wake();
  };
  /** Decodes the frames around the current one, nearest first, and lets go of the ones far away. */
  const gather = (at: number) => {
    for (const [i, bitmap] of ready) {
      if (Math.abs(i - at) > DROP && i !== shown) {
        bitmap.close();
        ready.delete(i);
      }
    }
    for (let d = 0; d <= NEAR; d++) {
      void decode(at + d);
      if (d) void decode(at - d);
    }
  };
  const nearest = (at: number) => {
    let best = -1;
    for (const i of ready.keys()) if (best < 0 || Math.abs(i - at) < Math.abs(best - at)) best = i;
    return best;
  };
  const paint = () => {
    track.style.setProperty("--p", p.toFixed(4));
    track.toggleAttribute("data-away", p > 0.1); // the opening has left, so its links may not be clicked any more
    track.toggleAttribute("data-still", shown < 0 && p > 0.5); // no frame arrived: the still picture of the lane steps in
    const at = want();
    gather(at);
    const frame = nearest(at);
    if (frame < 0 || frame === shown) return;
    ctx.drawImage(ready.get(frame)!, 0, 0, reel.width, reel.height);
    if (shown < 0) canvas.dataset.ready = "";
    shown = frame;
  };
  const step = () => {
    raf = 0;
    const to = target();
    // A short glide evens out mouse wheels that jump 100 pixels at a time.
    p = Math.abs(to - p) < 0.0006 ? to : p + (to - p) * 0.22;
    paint();
    if (p !== to) wake();
  };
  const wake = () => {
    if (!raf && !stop.signal.aborted) raf = requestAnimationFrame(step);
  };

  const load = async (i: number) => {
    const got = await fetch(scene(`${reel.dir}/${String(i).padStart(3, "0")}.avif`), { signal: stop.signal }).catch(() => undefined);
    if (!got?.ok || !got.headers.get("content-type")?.startsWith("image/")) return;
    files[i] = await got.blob().catch(() => undefined);
    if (Math.abs(i - want()) <= NEAR || ready.size === 0) {
      void decode(i);
    }
  };
  // Every 8th frame first, so a fast scroll already moves, then the ones in between.
  const order = [8, 4, 2, 1].flatMap((gap) => Array.from({ length: reel.count }, (_, i) => i).filter((i) => i % gap === 0 && (gap === 8 || i % (gap * 2) !== 0)));
  let next = 0;
  const worker = async () => {
    while (!stop.signal.aborted && next < order.length) await load(order[next++]!);
  };
  for (let n = 0; n < 6; n++) void worker();

  p = target();
  paint();
  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", wake);
  return () => {
    stop.abort();
    cancelAnimationFrame(raf);
    for (const bitmap of ready.values()) bitmap.close();
    ready.clear();
    removeEventListener("scroll", wake);
    removeEventListener("resize", wake);
  };
}
