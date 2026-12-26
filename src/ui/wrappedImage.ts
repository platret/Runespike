import { matchMode } from "../engine/mode";
import type { MatchRecord, StaticData } from "../engine/types";
import { wrappedFacts } from "./wrappedFacts";

const W = 1080;
const H = 1350;
const PAD = 64;
const INNER = W - 2 * PAD;
const ART_H = 607;
const SPLASH = "https://ddragon.leagueoflegends.com/cdn/img/champion/centered";
const MODE_NAME: Record<string, string> = { mayhem: "ARAM: Mayhem", aram: "ARAM", sr: "Summoner's Rift", arena: "Arena" };
const FONT = `"Cinzel Variable", "Inter Variable", "Segoe UI", system-ui, sans-serif`;
const BG = "6, 13, 20";
const TEXT = "#f1ead9";
const SOFT = "#a9b4ba";
const FAINT = "#5f6b72";
const LINE = "#263037";
const GOOD = "#5fcf95";
const BAD = "#ee7070";

function loadImage(src: string | undefined, timeoutMs = 4000): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const t = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => (window.clearTimeout(t), resolve(img));
    img.onerror = () => (window.clearTimeout(t), resolve(null));
    img.src = src;
  });
}

async function draw(rec: MatchRecord, history: MatchRecord[], data: StaticData | null | undefined, withImages: boolean): Promise<Blob> {
  const f = wrappedFacts(rec, history, data);
  await Promise.all(["700", "500"].map((w) => document.fonts?.load(`${w} 32px "Cinzel Variable"`).catch(() => [])));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;

  const text = (value: string, x: number, y: number, size: number, color = TEXT, weight = 500, maxW = INNER) => {
    ctx.fillStyle = color;
    let s = size;
    do {
      ctx.font = `${weight} ${s}px ${FONT}`;
      if (ctx.measureText(value).width <= maxW) break;
      s -= 2;
    } while (s > 12);
    ctx.fillText(value, x, y);
    return x + ctx.measureText(value).width;
  };
  const line = (y: number) => {
    ctx.fillStyle = LINE;
    ctx.fillRect(PAD, y, INNER, 2);
  };
  const clipped = (x: number, y: number, size: number, img: HTMLImageElement | null, radius: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, radius);
    ctx.clip();
    ctx.fillStyle = LINE;
    ctx.fillRect(x, y, size, size);
    if (img) ctx.drawImage(img, x, y, size, size);
    ctx.restore();
  };

  ctx.fillStyle = `rgb(${BG})`;
  ctx.fillRect(0, 0, W, H);

  const champ = data?.championsById.get(rec.champion);
  const mode = matchMode(rec);
  const splash = withImages && champ ? await loadImage(`${SPLASH}/${champ.id}_0.jpg`) : null;
  const icon = withImages && !splash ? await loadImage(champ?.icon) : null;
  if (splash) {
    ctx.drawImage(splash, 0, 0, W, ART_H);
    const fade = ctx.createLinearGradient(0, ART_H * 0.35, 0, ART_H);
    fade.addColorStop(0, `rgba(${BG}, 0)`);
    fade.addColorStop(1, `rgb(${BG})`);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, ART_H + 1);
  } else if (icon) clipped(PAD, 200, 220, icon, 110);

  text(champ?.name ?? rec.champion, PAD, 540, 84, TEXT, 700);
  const date = new Date(rec.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const end = text(f.win ? "Victory" : "Defeat", PAD, 594, 32, f.win ? GOOD : BAD, 700);
  text(`  ·  ${mode ? MODE_NAME[mode] : "League"}  ·  ${date}`, end, 594, 32, SOFT, 500, W - PAD - end);

  let x = PAD;
  [rec.kills, "/", rec.deaths, "/", rec.assists].forEach((part, i) => {
    x = text(String(part), x, 748, 120, i % 2 ? FAINT : TEXT, i % 2 ? 500 : 700) + 22;
  });
  text(f.title, PAD, 822, 40, TEXT, 700);
  text(f.subtitle, PAD, 868, 30, SOFT);

  line(914);
  const col = INNER / f.tiles.length;
  f.tiles.forEach((t, i) => {
    text(t.value, PAD + i * col, 984, 48, TEXT, 700, col - 24);
    text(t.label, PAD + i * col, 1022, 26, SOFT, 500, col - 24);
  });
  line(1060);

  const items = rec.items
    .flatMap((id) => data?.items.get(id) ?? [])
    .filter((it) => !it.tags.includes("Trinket") && !it.tags.includes("Consumable"))
    .slice(0, 6);
  if (items.length && withImages) {
    const icons = await Promise.all(items.map((it) => loadImage(it.icon)));
    icons.forEach((img, i) => clipped(PAD + i * 112, 1092, 96, img, 12));
  }
  if (f.highlight) text(f.highlight, PAD, 1240, 28, TEXT);

  text("Runespike", PAD, 1302, 28, SOFT, 700);
  ctx.textAlign = "right";
  text("Free League of Legends companion", W - PAD, 1302, 26, SOFT);

  return await new Promise<Blob>((resolve, reject) => {
    try {
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png");
    } catch (e) {
      reject(e);
    }
  });
}

export async function wrappedPng(rec: MatchRecord, history: MatchRecord[], data: StaticData | null | undefined): Promise<Blob> {
  try {
    return await draw(rec, history, data, true);
  } catch {
    return draw(rec, history, data, false);
  }
}
