// Reads each voice clip on the page and writes how loud it is over time, for the bars under the words (needs ffmpeg).
//   node scripts/voice-shapes.mjs
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BARS = 72;
const RATE = 8000;
const out = {};
for (const lang of ["en", "es", "pt"])
  for (const clip of ["dragon-60", "buy", "lane-dead", "lane-back"]) {
    const file = fileURLToPath(new URL(`../public/voice/${lang}/${clip}.mp3`, import.meta.url));
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"]);
    const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length >> 1);
    const size = pcm.length / BARS;
    const loud = Array.from({ length: BARS }, (_, i) => {
      const part = pcm.subarray(Math.floor(i * size), Math.floor((i + 1) * size));
      return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length);
    });
    const max = Math.max(...loud);
    out[`${lang}/${clip}`] = { seconds: Math.round((pcm.length / RATE) * 100) / 100, bars: loud.map((x) => Math.round((x / max) * 100)) };
  }
writeFileSync(new URL("../src/demo/voice.json", import.meta.url), JSON.stringify(out));
