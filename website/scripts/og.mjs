// Draws public/og.jpg, the picture link previews show (1200 x 630). Needs `npm ci` in the repo root for Playwright.
//   node scripts/og.mjs
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(new URL("../../package.json", import.meta.url))("@playwright/test");
const file = (path) => fileURLToPath(new URL(path, import.meta.url));
const data = (path, type) => `data:${type};base64,${readFileSync(file(path)).toString("base64")}`;

const html = `<style>
@font-face { font-family: G; src: url(${data("../node_modules/@fontsource/grenze/files/grenze-latin-700-normal.woff2", "font/woff2")}); }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; position: relative; overflow: hidden; font: 700 158px/.8 G; letter-spacing: -.03em; color: #f5ecd6;
  background: linear-gradient(90deg, rgb(4 16 18 / .5), transparent 45%), url(${data("../public/scene/dusk.webp", "image/webp")}) 50% 40% / cover; }
p { position: absolute; top: 92px; }
.l { left: 52px; } .r { right: 52px; text-align: right; }
b { position: absolute; right: 54px; bottom: 46px; font-size: 40px; letter-spacing: 0; line-height: 1; }
</style><p class="l">Know<br>what to</p><p class="r">buy<br>next.</p><b>Runespike for League of Legends</b>`;

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
const png = file("../public/og.png");
await page.screenshot({ path: png });
await browser.close();
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", png, "-q:v", "3", file("../public/og.jpg")]);
rmSync(png);
