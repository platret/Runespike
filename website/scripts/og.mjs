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
@font-face { font-family: G; font-weight: 100 900; src: url(${data("../node_modules/@fontsource-variable/geologica/files/geologica-latin-shrp-normal.woff2", "font/woff2")}); }
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: 630px; position: relative; overflow: hidden; color: #0c1216; background: radial-gradient(62% 60% at 72% 46%, #f9fbfc, #e8ecef); }
p { position: absolute; left: 62px; top: 196px; font: 420 104px/1 G; font-variation-settings: "SHRP" 100; letter-spacing: -.048em; }
.logo { position: absolute; left: 62px; top: 56px; width: 236px; }
.mark { position: absolute; left: 520px; top: -36px; width: 700px; }
.cast { position: absolute; left: -180px; top: 188px; width: 2100px; height: 756px; }
b { position: absolute; left: 66px; bottom: 58px; font: 380 27px/1 G; letter-spacing: -.015em; color: #4b565d; }
</style><img class="cast" src="${data("../public/scene/shadow/00.webp", "image/webp")}"><img class="mark" src="${data("../public/scene/hero.webp", "image/webp")}">
<img class="logo" src="${data("../public/logo.svg", "image/svg+xml")}"><p>Know what<br>to buy next.</p><b>For League of Legends on Windows. Free.</b>`;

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
