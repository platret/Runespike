// Turns the captures from capture.ts into the files the page loads (needs cwebp). The renders have their own script, scene/pictures.py.
//   SHOTS_DIR=<captures> node scripts/pictures.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../public/shots/", import.meta.url));
mkdirSync(out, { recursive: true });
const shot = (from, to, crop) =>
  execFileSync("cwebp", ["-quiet", "-m", "6", "-sharp_yuv", "-q", "90", ...(crop ? ["-crop", ...crop.map(String)] : []), join(process.env.SHOTS_DIR, `${from}.png`), "-o", join(out, `${to}.webp`)]);

// The captures are see-through at the edges, so the overlays are cut a few pixels inside their frame.
shot("overlay-panel", "panel", [17, 18, 846, 501]);
shot("overlay-full", "why", [6, 6, 1071, 878]);
shot("overlay-counter", "against", [6, 6, 1071, 417]);
shot("detail-best-counters", "counters", [0, 0, 705, 632]);
shot("detail-deaths", "deaths");
