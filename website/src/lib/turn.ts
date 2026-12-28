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
  const pictures = new Map<string, HTMLImageElement | null>();
  let at = 0, drawn = 0, spin = 0, speed = 0, grabbed = 0, held = false, request = 0;

  const load = (n: number) =>
    kinds.map(async (kind) => {
      const key = `${kind}/${String(n).padStart(2, "0")}`;
      if (pictures.has(key)) return;
      pictures.set(key, null);
      const image = new Image();
      image.src = scene(`${key}.webp`);
      await image.decode().then(() => pictures.set(key, image), () => pictures.delete(key));
      wake();
    });
  const loadFrom = async (first: number, last: number) => {
    for (let n = first; n < last; n += 6) await Promise.all(Array.from({ length: 6 }, (_, i) => load(n + i)).flat());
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
    const wanted = Math.max(0, scrollY) / PACE + spin;
    const goal = held ? wanted : Math.round(wanted); // it always comes to rest on a real picture
    at = Math.abs(goal - at) < 0.01 ? goal : at + (goal - at) * 0.16;
    if (at !== drawn && draw()) {
      drawn = at;
      mark.toggleAttribute("data-moving", ((at % FRAMES) + FRAMES) % FRAMES !== 0);
    }
    if (held || speed || at !== goal) wake();
  };
  const wake = () => (request ||= requestAnimationFrame(step));

  const grab = (e: PointerEvent) => {
    held = true;
    grabbed = e.clientX;
    speed = 0;
    grip.setPointerCapture(e.pointerId);
    void loadFrom(0, FRAMES);
  };
  const drag = (e: PointerEvent) => {
    if (!held) return;
    speed = ((e.clientX - grabbed) * -60) / mark.offsetWidth;
    grabbed = e.clientX;
    spin += speed;
    wake();
  };
  const release = () => {
    held = false;
    wake();
  };

  const stop = new AbortController();
  const on = { signal: stop.signal };
  grip.addEventListener("pointerdown", grab, on);
  grip.addEventListener("pointermove", drag, on);
  grip.addEventListener("pointerup", release, on);
  grip.addEventListener("pointercancel", release, on);
  addEventListener("scroll", wake, { ...on, passive: true });
  addEventListener("resize", wake, on);
  // Scrolling past needs about half of the pictures. The rest wait for somebody to turn it by hand.
  if (document.readyState === "complete") void loadFrom(0, 30);
  else addEventListener("load", () => void loadFrom(0, 30), on);

  return () => {
    stop.abort();
    cancelAnimationFrame(request);
  };
}
