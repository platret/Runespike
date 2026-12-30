// Turns the captures from capture.ts into the files the page loads (needs cwebp). The renders have their own script, scene/pictures.py.
//   SHOTS_DIR=<captures> node scripts/pictures.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../public/shots/", import.meta.url));
mkdirSync(out, { recursive: true });
const shot = (from, to, crop) =>
  execFileSync("cwebp", ["-quiet", "-m", "6", "-sharp_yuv", "-q", "86", "-blend_alpha", "0x060b12", ...(crop ? ["-crop", ...crop.map(String)] : []), join(process.env.SHOTS_DIR, `${from}.png`), "-o", join(out, `${to}.webp`)]);

// In a game the overlay is see-through. Here it stands on a dark ground, cut a few pixels inside its frame.
shot("overlay-panel", "panel", [34, 36, 1692, 1002]);
shot("overlay-full", "why", [12, 12, 2142, 1756]);
shot("overlay-counter", "against", [12, 12, 2142, 834]);
shot("detail-best-counters", "counters", [0, 0, 705, 632]);
shot("detail-deaths", "deaths");
