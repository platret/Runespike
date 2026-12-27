// Turns the captures from capture.ts and the renders from scene/lane.py into the files the page loads (needs cwebp and ffmpeg).
//   SHOTS_DIR=<captures> node scripts/pictures.mjs shots
//   SCENE_DIR=<renders>  node scripts/pictures.mjs scene
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const pub = fileURLToPath(new URL("../public/", import.meta.url));
const webp = (from, to, { q = 82, crop, width } = {}) =>
  execFileSync("cwebp", ["-quiet", "-m", "6", "-sharp_yuv", "-q", q, ...(crop ? ["-crop", ...crop] : []), ...(width ? ["-resize", width, 0] : []), from, "-o", join(pub, to)].map(String));

if (process.argv[2] === "shots") {
  const shots = process.env.SHOTS_DIR;
  mkdirSync(join(pub, "shots"), { recursive: true });
  const shot = (from, to, opts) => webp(join(shots, `${from}.png`), `shots/${to}.webp`, opts);
  shot("overlay-panel", "panel", { q: 90 });
  shot("overlay-timers", "timers", { q: 90 });
  shot("match-players-tall", "players", {});
  // The row of enemies, and how to counter the one in your lane.
  shot("match-counters", "champ-select", { crop: [993, 1040, 1480, 1027] });
  shot("match-locked-in-tall", "locked-in", { crop: [0, 980, 1860, 1290] });
  shot("match-game", "in-game", { width: 1860 });
  shot("app-match-report", "after", { crop: [430, 150, 1930, 1370], width: 1860 });
  // Phones get the part the sentence is about, large enough to read.
  shot("match-champ-select", "champ-select-phone", { crop: [1480, 880, 986, 566] });
  shot("match-locked-in", "locked-in-phone", { crop: [28, 836, 924, 656] });
  shot("match-game", "in-game-phone", { crop: [1251, 320, 700, 1026] });
  shot("detail-deaths", "after-phone", {});
}

if (process.argv[2] === "scene") {
  const scene = process.env.SCENE_DIR;
  // The scroll sequence is AVIF: about half of what WebP needs for these dark, detailed frames.
  for (const [dir, size] of [["climb", "1600:900"], ["climb-tall", "720:1280"]]) {
    mkdirSync(join(pub, "scene", dir), { recursive: true });
    readdirSync(join(scene, dir)).filter((f) => f.endsWith(".png")).sort().forEach((f, i) =>
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(scene, dir, f), "-vf", `scale=${size}:flags=lanczos,format=yuv420p10le`, "-c:v", "libsvtav1", "-crf", "39", "-preset", "3", "-frames:v", "1", join(pub, `scene/${dir}/${String(i).padStart(3, "0")}.avif`)], { env: { ...process.env, SVT_LOG: "1" } }));
  }
  const last = (dir) => readdirSync(join(scene, dir)).filter((f) => f.endsWith(".png")).sort();
  for (const [dir, tail, width] of [["climb", "", 1920], ["climb-tall", "-tall", 900]]) {
    webp(join(scene, dir, last(dir)[0]), `scene/dusk${tail}.webp`, { q: 78, width });
    webp(join(scene, dir, last(dir).at(-1)), `scene/lane${tail}.webp`, { q: 74, width });
  }
  webp(join(scene, "night.png"), "scene/night.webp", { q: 76, width: 2560 });
  webp(join(scene, "night-tall.png"), "scene/night-tall.webp", { q: 76, width: 1080 });
  for (const [dir, tail] of [["loop", ""], ["loop-tall", "-tall"]])
    execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "20", "-pattern_type", "glob", "-i", join(scene, dir, "*.png"), "-c:v", "libx264", "-preset", "veryslow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", join(pub, `scene/loop${tail}.mp4`)]);
}
