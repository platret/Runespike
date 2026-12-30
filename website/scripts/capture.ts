// Takes every product picture for the website from the running app, in a headless browser.
//
//   npx tsx website/scripts/capture.ts [name-part ...]      (from the repo root)
//
//   SHOTS_DIR=<folder>   where the PNGs go (default: <tmp>/runespike-shots)
//
// The app runs on its own Vite dev server and is driven like the e2e tests drive it: the sample game
// from src/app/demo.ts, `nexis:*` events and `window.__nexis`. Champion, item and rune pictures come
// from Riot's Data Dragon / CommunityDragon and are kept in a cache next to the pictures.
// Stats pages are answered here: the tier list and Ahri are the e2e fixtures; matchups, duos and the
// bot lane builds are made up below (every champion pair gets its own number). Players are made up too.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test";
import { RIFT_BUILDS, type RiftBuild } from "../../src/data/riftBuilds";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = join(ROOT, "e2e/fixtures");
const OUT = process.env.SHOTS_DIR ?? join(tmpdir(), "runespike-shots");
const CACHE = join(OUT, "../shots-cache");
const ONLY = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
mkdirSync(CACHE, { recursive: true });

const APP = { width: 1180, height: 760 }; // src-tauri/tauri.conf.json: main window
const BOARD = { width: 1240, height: 860 }; // match window
const GAME = { width: 1920, height: 1080 }; // the overlay layer covers the whole monitor

// ------------------------------------------------------------------ sample stats

const fixture = (name: string) => readFileSync(join(FIX, name), "utf8").replaceAll("16.23", "16.24");
const fixtureJson = <T>(name: string) => JSON.parse(readFileSync(join(FIX, name), "utf8")) as T;

/** A steady number 0..1 for a text, so every run gives the same pictures. */
const roll = (text: string) => createHash("md5").update(text).digest().readUInt32BE(0) / 2 ** 32;
const between = (text: string, lo: number, hi: number) => lo + roll(text) * (hi - lo);

interface TierRow {
  key: string;
  role: string;
  winRate: number;
  pickRate: number;
}
const TIERS: TierRow[] = [...fixture("opgg-sr-tierlist.html").matchAll(/\\"key\\":\\"(\w+)\\",\\"positionName\\":\\"(\w+)\\",\\"positionWinRate\\":([\d.]+),\\"positionPickRate\\":([\d.]+)/g)].map((m) => ({
  key: m[1]!,
  role: m[2]!.toLowerCase(),
  winRate: Number(m[3]),
  pickRate: Number(m[4]),
}));

let items = new Map<string, number>(); // item name → id
let champions = new Map<string, string>(); // "missfortune" → "MissFortune"

const img = (kind: string, id: string | number) => `<img src="https://opgg-static.akamaized.net/meta/images/lol/16.24.1/${kind}/${id}.png"/>`;
const count = (n: number) => Math.round(n).toLocaleString("en-US");

/** Win rate of a against b in a role: their overall gap plus a swing that is the same seen from both sides. */
function duel(a: string, b: string, role: string): number {
  const wr = (k: string) => TIERS.find((t) => t.key === k && t.role === role)?.winRate ?? 50;
  const [x, y] = [a, b].sort() as [string, string];
  const swing = between(`${x}|${y}|${role}`, -4.2, 4.2) * (a === x ? 1 : -1);
  return 50 + (wr(a) - wr(b)) * 0.7 + swing;
}
const duelGames = (a: string, b: string, role: string) => {
  const pick = (k: string) => TIERS.find((t) => t.key === k && t.role === role)?.pickRate ?? 0.5;
  return 260 + pick(a) * pick(b) * between([a, b].sort().join("+"), 60, 95);
};

function countersPage(champ: string, role: string): string {
  const rows = TIERS.filter((t) => t.role === role && t.key !== champ)
    .map((t) => ({ key: t.key, games: duelGames(champ, t.key, role), wr: duel(champ, t.key, role) }))
    .sort((a, b) => b.games - a.games)
    .map((r) => `<li>${img("champion", champions.get(r.key) ?? r.key)}<strong>${r.wr.toFixed(2)}%</strong><span>${count(r.games)}</span></li>`);
  return `<html><body><input id="championSearchAndFilter"/><ul>${rows.join("")}</ul></body></html>`;
}

function synergiesPage(champ: string): string {
  const supports = TIERS.filter((t) => t.role === "support")
    .map((t) => ({ key: t.key, pick: t.pickRate * between(`${champ}&${t.key}`, 0.5, 1.4), wr: 50 + (t.winRate - 50) * 0.7 + between(`${champ}&${t.key}?`, -2.6, 3.1) }))
    .sort((a, b) => b.pick - a.pick);
  const rows = supports.map((s) => `<tr><td>${img("champion", champions.get(s.key) ?? s.key)}</td><td><strong>${s.pick.toFixed(2)}%</strong><div>${count(s.pick * 1180)}</div></td><td><strong>${s.wr.toFixed(2)}%</strong></td></tr>`);
  return `<html><body><table><caption>Synergies with Support</caption><tbody>${rows.join("")}</tbody></table></body></html>`;
}

const RUNES = {
  onHit: { primary: 8000, sub: 8400, main: [8005, 9111, 9104, 8014], side: [8473, 8451] },
  crit: { primary: 8000, sub: 8300, main: [8008, 8009, 9103, 8014], side: [8304, 8345] },
  steady: { primary: 8000, sub: 8200, main: [8021, 8009, 9104, 8017], side: [8233, 8236] },
};

/** A bot laner's build page: the app's own builds for the champion, with made-up games and win rates. */
function buildPage(champ: string, page: string, versus?: string): string {
  const id = champions.get(champ) ?? champ;
  const builds = (RIFT_BUILDS[id]?.bot ?? []) as RiftBuild[];
  const row = TIERS.find((t) => t.key === champ && t.role === "adc");
  const wr = versus ? duel(champ, versus, "adc") : (row?.winRate ?? 50.4);
  const total = versus ? duelGames(champ, versus, "adc") * 2 : 24_800 * (0.4 + (row?.pickRate ?? 4) / 8);
  const seed = `${champ}/${versus ?? ""}`;
  const tr = (ids: Array<number | undefined>, share: number, up: number, kind = "item") =>
    ids.some((x) => !x) ? "" : `<tr>${ids.map((x) => img(kind, x!)).join("")}<strong>${(share * 100).toFixed(2)}%</strong><span>${count(total * share)} Games</span><strong>${(wr + up).toFixed(2)}%</strong></tr>`;
  const it = (name: string) => items.get(name);
  const table = (caption: string, rows: string[], head = "") => `<div>${head}</div><table><caption>${caption}</caption>${rows.join("")}</table>`;

  // Core builds: each of the app's builds, then the same start with another third item.
  const cores: string[][] = [];
  for (const b of builds) cores.push(b.core, [b.core[0]!, b.core[1]!, b.flex[versus ? 4 : 0]!]);
  if (versus) cores.reverse();
  const coreRows = cores.slice(0, 6).map((c, i) => tr(c.map(it), [0.214, 0.121, 0.083, 0.052, 0.031, 0.024][i]!, between(`${seed}${c.join()}`, 0.4, 3.4)));
  const boots = [...new Set(builds.flatMap((b) => b.boots))].slice(0, 4).map((n, i) => tr([it(n)], [0.62, 0.17, 0.09, 0.05][i]!, between(`${seed}${n}`, -0.6, 1.7)));
  const starts = (builds.length ? [builds[0]!.start, ["Doran's Blade", "Health Potion"]] : []).map((s, i) => tr(s.map(it), [0.71, 0.24][i]!, between(`${seed}s${i}`, -0.3, 0.6)));
  const single = [...new Set(builds.flatMap((b) => [...b.core, ...b.flex]))].map((n, i) => tr([it(n)], Math.max(0.03, 0.52 - i * 0.045), between(`${seed}${n}!`, -0.4, 4.6)));
  const later = [4, 5].map((depth) => {
    const rows = (builds[0]?.flex ?? []).slice(0, 6).map((n, i) => (it(n) ? `<tr>${img("item", it(n)!)}<strong>${(wr + between(`${seed}${n}${depth}`, 1, 6.4)).toFixed(2)}%</strong><span>${count(total * (0.13 - i * 0.018))} Games</span></tr>` : ""));
    return `<table><caption>Depth ${depth} Items Table</caption>${rows.join("")}</table>`;
  });
  const spells = [["SummonerFlash", "SummonerHeal"], ["SummonerFlash", "SummonerBarrier"], ["SummonerFlash", "SummonerCleanse"]].map(
    (s, i) => `<tr>${s.map((k) => img("spell", k)).join("")}<strong>${[58.3, 27.1, 6.4][i]}%</strong><span>${count(total * [0.583, 0.271, 0.064][i]!)} Games</span><strong>${(wr + between(`${seed}${s[1]}`, -0.7, 0.9)).toFixed(2)}%</strong></tr>`,
  );
  const levels = champ === "vayne" ? "Q E W Q Q R Q W Q W R W W E E R E E" : "Q W E Q Q R Q W Q W R W W E E R E E";
  const order = champ === "vayne" ? "Q W E" : "Q W E";
  const skill = `<table><caption>SkillOrder Table</caption><tr>${`${order} ${levels}`.split(" ").map((k) => `<strong>${k}</strong>`).join("")}<strong>61.40%</strong><span>${count(total * 0.41)} Games</span><strong>${(wr + 2.3).toFixed(2)}%</strong></tr></table>`;
  const runePages = Object.values(champ === "vayne" ? RUNES : { a: RUNES.steady, b: RUNES.crit, c: RUNES.onHit }).map((r, i) => ({
    play: Math.round(total * [0.57, 0.22, 0.09][i]!),
    pick_rate: [0.57, 0.22, 0.09][i],
    win_rate: (wr + between(`${seed}r${i}`, -0.4, 1.6)) / 100,
    builds: [{ play: 10, primary_page_id: r.primary, secondary_page_id: r.sub, primary_rune_ids: r.main, secondary_rune_ids: r.side, stat_mod_ids: [5005, 5008, 5001] }],
  }));
  // Lane matchups, as listed on the champion page: the eight most played hard ones and good ones.
  const foes = TIERS.filter((t) => t.role === "adc" && t.key !== champ && t.pickRate > 0.8).map((t) => ({ key: t.key, wr: duel(champ, t.key, "adc"), games: duelGames(champ, t.key, "adc") }));
  const against = (title: string, list: typeof foes) =>
    `<h4>${title}</h4><ul>${list.map((x) => `<li>${img("champion", champions.get(x.key) ?? x.key)}<strong>${x.wr.toFixed(1)}%</strong><span>${count(x.games)} Games</span></li>`).join("")}</ul>`;
  foes.sort((a, b) => b.games - a.games);
  const eight = (hard: boolean) => foes.filter((x) => x.wr < 50 === hard).slice(0, 8).sort((a, b) => (hard ? a.wr - b.wr : b.wr - a.wr));
  const matchups = against("Weak against", eight(true)) + against("Strong against", eight(false));
  const rsc = `<script>self.__next_f.push([1,${JSON.stringify(`55:["$",{"positions":[{"name":"ADC","percentage":"100%"}],"position":"adc"},{"data":{"rune_pages":${JSON.stringify(runePages)}}}]\n`)}])</script>`;
  const head = `<html><head><title>${id} Patch 16.24</title></head><body><span>${wr > 51.5 ? 1 : 2} Tier</span><em>Win rate</em><b>${wr.toFixed(2)}%</b><em>Pick rate</em><b>${(row?.pickRate ?? 4).toFixed(2)}%</b><em>Ban rate</em><b>${between(`${seed}ban`, 2, 14).toFixed(2)}%</b>`;
  if (page === "runes") return `${head}${rsc}</body></html>`;
  if (page === "items") return `${head}${table("Core Items Table", coreRows, "Core builds")}${table("Core Items Table", boots, "Boots")}${table("Core Items Table", starts, "Starter items")}${table("Core Items Table", single, "Items")}</body></html>`;
  return `${head}<table><caption>SummonerSpells Table</caption>${spells.join("")}</table>${skill}${table("Items Table", starts)}${table("Boots Table", boots)}${table("Builds Table", coreRows)}${later.join("")}${versus ? "" : matchups}${rsc}</body></html>`;
}

function statsPage(url: URL): string | null {
  const p = url.pathname.replace(/\/+$/, "");
  if (url.hostname.endsWith("hexmayhem.com")) {
    if (/^\/champions\/\w+$/.test(p)) return fixture("hexmayhem-champion-ahri.html");
    const name = /^\/(augments|must-play|champions)$/.exec(p)?.[1];
    return name ? fixture(`hexmayhem-${name}.html`) : null;
  }
  if (p === "/lol/champions") return fixture("opgg-sr-tierlist.html");
  if (p === "/lol/modes/aram") return fixture("opgg-aram-tierlist.html");
  if (p === "/lol/modes/arena") return fixture("opgg-arena-tierlist.html");
  const m = /^\/lol\/champions\/(\w+)\/(build|items|runes|counters|synergies)(?:\/(\w+))?$/.exec(p);
  if (!m) return null;
  const [, champ, page, role] = m as unknown as [string, string, string, string?];
  if (page === "counters") return countersPage(champ, role ?? "mid");
  if (page === "synergies") return synergiesPage(champ);
  if (champ === "ahri") return fixture(`opgg-sr-ahri-${page}.html`);
  if (!RIFT_BUILDS[champions.get(champ) ?? ""]?.bot || (role && role !== "adc")) return null;
  return buildPage(champ, page, url.searchParams.get("target_champion") ?? undefined);
}

// ------------------------------------------------------------------ network

/** Riot's static files (data and pictures), kept on disk. */
const loading = new Map<string, ReturnType<typeof loadRiotFile>>();
function riotFile(url: string) {
  let file = loading.get(url);
  if (!file) loading.set(url, (file = loadRiotFile(url)));
  return file;
}

let busy = 0;
async function loadRiotFile(url: string): Promise<{ body: Buffer; type: string } | null> {
  const file = join(CACHE, createHash("md5").update(url).digest("hex"));
  if (existsSync(file)) return { body: readFileSync(file), type: readFileSync(`${file}.type`, "utf8") };
  while (busy >= 8) await new Promise((r) => setTimeout(r, 25));
  busy++;
  try {
    return await download(url, file);
  } finally {
    busy--;
  }
}

async function download(url: string, file: string): Promise<{ body: Buffer; type: string } | null> {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) return null;
      const body = Buffer.from(await r.arrayBuffer());
      const type = r.headers.get("content-type") ?? "application/octet-stream";
      writeFileSync(file, body);
      writeFileSync(`${file}.type`, type);
      return { body, type };
    } catch {
      await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  return null;
}

const missing = new Set<string>();
async function answer(route: Route) {
  const url = new URL(route.request().url());
  const headers = { "access-control-allow-origin": "*" };
  if (url.hostname === "ddragon.leagueoflegends.com" || url.hostname === "raw.communitydragon.org") {
    const got = await riotFile(url.href);
    if (got) return route.fulfill({ status: 200, contentType: got.type, body: got.body, headers });
  } else {
    const html = statsPage(url);
    if (html) return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: html, headers });
  }
  missing.add(url.href);
  return route.fulfill({ status: 404, contentType: "text/plain", body: "", headers });
}

// ------------------------------------------------------------------ sample account and matches

const HOUR = 3_600_000;

/** What the League client would report for the sample player. */
const ACCOUNT = (() => {
  const pool: Array<[key: number, build: number[]]> = [
    [67, [3153, 3006, 3124, 3302, 3091]],
    [67, [3153, 3006, 3124, 6665, 3302]],
    [21, [6676, 3009, 3031, 3036, 3072]],
    [895, [6676, 3006, 3031, 3033, 3072]],
    [81, [3078, 3158, 3042, 6694, 3156]],
  ];
  const order = [0, 2, 1, 0, 4, 1, 2, 0, 3, 1, 0, 2, 4, 1, 0, 3, 2, 1, 0, 2];
  const won = "WLWWWLWWWWLWLWLLWWLL";
  return order.map((n, i) => {
    const [championId, build] = pool[n]!;
    const win = won[i] === "W";
    const r = (k: string, lo: number, hi: number) => Math.round(between(`${i}${k}`, lo, hi));
    const sec = r("time", 1390, 2260);
    return {
      gameId: 9100 - i,
      ago: (i * 9 + 3) * HOUR + r("ago", 0, 50) * 60_000,
      gameDuration: sec,
      gameMode: "CLASSIC",
      gameVersion: "16.24.1",
      queueId: i % 5 === 3 ? 440 : 420,
      participants: [
        {
          participantId: 1,
          championId,
          stats: {
            win,
            kills: win ? r("k", 5, 12) : r("k", 2, 7),
            deaths: win ? r("d", 2, 6) : r("d", 5, 9),
            assists: r("a", 4, 13),
            totalMinionsKilled: Math.round((sec / 60) * between(`${i}cs`, 6.6, 8.6)),
            neutralMinionsKilled: r("n", 0, 14),
            ...Object.fromEntries(build.slice(0, sec > 1700 ? 5 : 4).map((id, k) => [`item${k}`, id])),
          },
        },
      ],
      participantIdentities: [{ participantId: 1, player: {} }],
    };
  });
})();

function installAccount(games: typeof ACCOUNT) {
  const list = games.map(({ ago, ...g }) => ({ ...g, gameCreation: Date.now() - ago }));
  const queue = (queueType: string, tier: string, division: string, leaguePoints: number, wins: number, losses: number) => ({ queueType, tier, division, leaguePoints, wins, losses });
  (window as unknown as { __NEXIS_LCU__: unknown }).__NEXIS_LCU__ = {
    status: () => ({ connected: true }),
    me: () => ({
      summoner: { gameName: "Night Hunter", tagLine: "DEMO", summonerLevel: 212, profileIconId: 588 },
      ranked: { queues: [queue("RANKED_SOLO_5x5", "GOLD", "II", 44, 61, 55), queue("RANKED_FLEX_SR", "SILVER", "I", 71, 18, 14)] },
    }),
    matchHistory: ({ beg, end }: { beg: number; end: number }) => ({ games: { games: list.slice(beg, end + 1) } }),
    replayState: () => ({ status: "ready", controls: true }),
    applyRunes: () => ({}),
    applyItemSet: () => ({}),
  };
}

// ------------------------------------------------------------------ browser

type Store = { actions: Record<string, (...a: unknown[]) => unknown>; getState: () => Record<string, any> };
type AppWindow = Window & { __nexis?: Store };

let browser: Browser;
let base = "";

interface Open {
  size?: { width: number; height: number };
  scale?: number;
  settings?: Record<string, unknown>;
  account?: boolean;
  /** With a second monitor the main window stays free during a game. */
  secondScreen?: boolean;
}

async function context({ size = APP, scale = 2, settings = {}, account = true, secondScreen = false }: Open): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: scale, reducedMotion: "reduce", colorScheme: "dark", locale: "en-US", serviceWorkers: "block" });
  await ctx.route((url) => !["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol.startsWith("http"), answer);
  await ctx.route((url) => url.pathname === "/src/app/demo.ts", realisticGold);
  await ctx.addInitScript("globalThis.__name = (f) => f"); // tsx names inner functions with this helper
  await ctx.addInitScript(
    ([s, second]) => {
      if (!sessionStorage.getItem("shots")) {
        sessionStorage.setItem("shots", "1");
        // The windows of one test share storage: only the first one starts it fresh.
        if (!localStorage.getItem("nexis:settings.json")) localStorage.setItem("nexis:settings.json", JSON.stringify({ onboarded: true, setupDone: true, language: "en", leagueImport: { runes: true, itemSets: true, auto: true }, ...s }));
      }
      if (second) Object.assign(window, { __NEXIS_SECOND_SCREEN__: true });
    },
    [settings, secondScreen] as const,
  );
  if (account) await ctx.addInitScript(installAccount, ACCOUNT);
  return ctx;
}

/** The app's sample gold graph is a plain sine that ends 1,900 ahead while the sample scoreboard is 450
 *  behind. Draw a believable game that ends where the scoreboard does. */
async function realisticGold(route: Route) {
  const r = await route.fetch();
  const js = await r.text();
  // Per player: the graph multiplies it by the five of a team.
  const curve = "(([a, b, k]) => (a + (b - a) * k) / 5)(((g, x) => [g[Math.floor(x)], g[Math.ceil(x)], x % 1])([0, 0, -150, -350, -350, 250, 600, 450, 1250, 1650, 1400, 1900, 2350, 1500, 1350, 400, -500, -900, -250, -450], ((t - 30) / 1140) * 19))";
  const body = js.replace(/Math\.sin\(t \/ 170\) \* 220 \+ \(t - 420\) \* 0?\.35/, () => curve);
  if (body === js) console.log("  ! the sample gold graph changed in src/app/demo.ts");
  return route.fulfill({ response: r, body });
}

async function open(ctx: BrowserContext, path = "/", size?: { width: number; height: number }): Promise<Page> {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log(`  ! ${e.message}`));
  if (size) await page.setViewportSize(size);
  await page.goto(base + path);
  if (path === "/?view=board") await page.locator(".board").waitFor();
  else await page.waitForFunction(() => (window as AppWindow).__nexis?.getState().status === "ready", undefined, { timeout: 60_000 });
  return page;
}

const act = (page: Page, name: string, ...args: unknown[]) => page.evaluate(([n, a]) => void (window as AppWindow).__nexis!.actions[n]!(...a), [name, args] as const);
const emit = (page: Page, name: string, detail: unknown) => page.evaluate(([n, d]) => void window.dispatchEvent(new CustomEvent(`nexis:${n}`, { detail: d })), [name, detail] as const);
const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name }).click();

/** Everything loaded: no requests left, no placeholders, every picture on the page decoded, fonts in. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    const until = Date.now() + 15_000;
    const waiting = () => [...document.images].filter((i) => i.loading !== "lazy" || i.getBoundingClientRect().top < innerHeight).some((i) => !i.complete);
    while (Date.now() < until && (waiting() || document.querySelector(".skeleton, .skel, [aria-label='Loading']"))) await new Promise((r) => setTimeout(r, 80));
    await Promise.all([...document.images].filter((i) => i.complete && i.naturalWidth).map((i) => i.decode().catch(() => {})));
  });
  await page.waitForTimeout(450);
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && !i.naturalWidth && i.getClientRects().length).map((i) => i.src));
  if (broken.length) console.log("  ! pictures that didn't load:", broken.slice(0, 5));
}

const done: Array<{ file: string; size: string }> = [];
async function save(target: Page | Locator, name: string, transparent = false) {
  const path = join(OUT, `${name}.png`);
  const png = await target.screenshot({ path, omitBackground: transparent, animations: "disabled", caret: "hide" });
  const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
  done.push({ file: `${name}.png`, size });
  console.log(`  ${name}.png ${size}`);
}

/** A part of the page (the area around every match), including anything that reaches past it by `pad` px. */
async function saveArea(page: Page, target: Locator, name: string, pad = 0, transparent = true) {
  await target.first().waitFor();
  const boxes = (await Promise.all((await target.all()).map((t) => t.boundingBox()))).filter((x) => x !== null);
  const [x0, y0] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
  const b = { x: x0, y: y0, width: Math.max(...boxes.map((b) => b.x + b.width)) - x0, height: Math.max(...boxes.map((b) => b.y + b.height)) - y0 };
  const path = join(OUT, `${name}.png`);
  const clip = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + pad * 2, height: b.height + pad * 2 };
  const png = await page.screenshot({ path, clip, omitBackground: transparent, animations: "disabled" });
  const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
  done.push({ file: `${name}.png`, size });
  console.log(`  ${name}.png ${size}`);
}

// ------------------------------------------------------------------ the sample game, as League reports it

interface Seat {
  champ: string;
  name: string;
  role: string;
  level: number;
  items: string[];
  kda: [number, number, number];
  cs: number;
}
const seat = (champ: string, name: string, role: string, level: number, kda: [number, number, number], cs: number, ...own: string[]): Seat => ({ champ, name, role, level, kda, cs, items: own });

/** Same ten players as the app's own sample game (src/app/demo.ts). */
const BLUE = [
  seat("Ornn", "Forge Friend", "TOP", 13, [1, 4, 8], 142, "Sunfire Aegis", "Plated Steelcaps"),
  seat("LeeSin", "Blind Ambition", "JUNGLE", 12, [4, 3, 7], 118, "Black Cleaver", "Boots of Swiftness"),
  seat("Ahri", "Nine Tales", "MIDDLE", 13, [4, 4, 5], 158, "Luden's Echo", "Sorcerer's Shoes"),
  seat("Vayne", "Night Hunter", "BOTTOM", 12, [5, 2, 4], 171, "Blade of The Ruined King", "Guinsoo's Rageblade", "Berserker's Greaves"),
  seat("Lulu", "Pix Please", "UTILITY", 10, [1, 3, 12], 21, "Moonstone Renewer", "Ionian Boots of Lucidity"),
];
const RED = [
  seat("Mordekaiser", "Death Metal", "TOP", 13, [3, 3, 2], 149, "Rylai's Crystal Scepter", "Plated Steelcaps"),
  seat("Vi", "Piltover Punch", "JUNGLE", 12, [2, 3, 6], 109, "Sundered Sky", "Mercury's Treads"),
  seat("Syndra", "Dark Sovereign", "MIDDLE", 14, [7, 1, 3], 176, "Luden's Echo", "Shadowflame", "Sorcerer's Shoes"),
  seat("Jinx", "Powder", "BOTTOM", 11, [3, 4, 3], 152, "Yun Tal Wildarrows", "Berserker's Greaves"),
  seat("Nautilus", "Deep Dive", "UTILITY", 10, [0, 4, 9], 24, "Locket of the Iron Solari", "Plated Steelcaps"),
];
const EVENTS = [
  { EventName: "DragonKill", EventTime: 402, KillerName: "Blind Ambition", DragonType: "Fire" },
  { EventName: "HordeKill", EventTime: 541, KillerName: "Piltover Punch" },
  { EventName: "DragonKill", EventTime: 744, KillerName: "Piltover Punch", DragonType: "Earth" },
  { EventName: "HeraldKill", EventTime: 963, KillerName: "Blind Ambition" },
  { EventName: "DragonKill", EventTime: 1068, KillerName: "Blind Ambition", DragonType: "Fire" },
];

interface Live {
  time?: number;
  gold?: number;
  blue?: Seat[];
  red?: Seat[];
  events?: object[];
  dead?: string[];
  abilities?: Record<string, number>;
}
function liveGame({ time = 1184, gold = 1450, blue = BLUE, red = RED, events = EVENTS, dead = [], abilities }: Live = {}) {
  const player = (s: Seat, team: string) => ({
    championName: s.champ,
    rawChampionName: `game_character_displayname_${s.champ}`,
    riotId: `${s.name}#DEMO`,
    riotIdGameName: s.name,
    riotIdTagLine: "DEMO",
    summonerName: `${s.name}#DEMO`,
    team,
    position: s.role,
    level: s.level,
    isBot: false,
    isDead: dead.includes(s.champ),
    respawnTimer: dead.includes(s.champ) ? 21 : 0,
    items: s.items.map((displayName, slot) => ({ itemID: items.get(displayName) ?? 0, displayName, count: 1, slot, price: 0, canUse: false, consumable: false })),
    scores: { kills: s.kda[0], deaths: s.kda[1], assists: s.kda[2], creepScore: s.cs, wardScore: s.role === "UTILITY" ? 31 : 14 },
  });
  const me = blue.find((s) => s.name === "Night Hunter")!;
  const ranks = abilities ?? { Q: 5, W: 3, E: 2, R: 2 };
  return {
    activePlayer: {
      riotId: "Night Hunter#DEMO",
      riotIdGameName: "Night Hunter",
      riotIdTagLine: "DEMO",
      summonerName: "Night Hunter#DEMO",
      currentGold: gold,
      level: me.level,
      championStats: {},
      abilities: Object.fromEntries(Object.entries(ranks).map(([k, abilityLevel]) => [k, { abilityLevel }])),
    },
    allPlayers: [...blue.map((s) => player(s, "ORDER")), ...red.map((s) => player(s, "CHAOS"))],
    gameData: { gameMode: "CLASSIC", gameTime: time, mapName: "Map11", mapNumber: 11 },
    events: { Events: events },
  };
}

// ------------------------------------------------------------------ helpers for the pictures

async function sampleGame(page: Page, stage = "game") {
  await act(page, "setDemoStage", stage);
}

async function board(ctx: BrowserContext): Promise<Page> {
  return open(ctx, "/?view=board", BOARD);
}

/** Leaves only one part in an overlay panel, so the panel closes around it. */
const onlyPart = (page: Page, panel: string, part: string) =>
  page.evaluate(
    ([p, x]) => {
      const root = document.querySelector(p)!;
      const keep = root.querySelector<HTMLElement>(x)!;
      for (let e = keep; e !== root; e = e.parentElement!) {
        Object.assign(e.style, { borderTop: "0", paddingTop: "0" }); // the divider to the part above
        for (const other of e.parentElement!.children) if (other !== e) (other as HTMLElement).style.display = "none";
      }
    },
    [panel, part] as const,
  );

/** Cards cut out of a window get see-through corners. */
const cutOut = (page: Page) => page.addStyleTag({ content: "html, body, #root, .board, .shell, .content { background: transparent !important; }" });

/** The whole window content without scrolling, as one tall picture. */
async function tall(page: Page, width: number) {
  for (let i = 0; i < 4; i++) {
    const more = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("*")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight - e.clientHeight)));
    if (!more) return;
    await page.setViewportSize({ width, height: page.viewportSize()!.height + more });
    await settle(page);
  }
}

/** The overlay layer over a 1080p monitor, following one of the app's own sample stages. */
async function sampleLayer(stage: string, settings: Record<string, unknown> = {}, scale = 3) {
  const ctx = await context({ scale, settings });
  const main = await open(ctx);
  const hud = await ctx.newPage();
  await hud.setViewportSize(GAME);
  await hud.goto(`${base}/?view=hud`);
  await hud.waitForFunction(() => (window as AppWindow).__nexis?.getState().view != null);
  await sampleGame(main, stage);
  return { main, hud };
}

/** The overlay layer over a 1080p monitor, fed by a main window that sees a live game. */
async function overlay(game: Live, { scale = 3, settings = {} }: { scale?: number; settings?: Record<string, unknown> } = {}) {
  const ctx = await context({ scale, settings });
  const main = await open(ctx);
  const hud = await ctx.newPage();
  await hud.setViewportSize(GAME);
  await hud.goto(`${base}/?view=hud`);
  await hud.waitForFunction(() => (window as AppWindow).__nexis?.getState().view != null);
  const send = (g: Live = game) => emit(main, "live-game", liveGame(g));
  await send();
  await hud.locator(".nl-hud").waitFor();
  await settle(main);
  await send();
  await settle(hud);
  return { ctx, main, hud, send };
}

/** Three augments that rate badly on Vayne, for the reroll hint. */
const WEAK = ["Goliath", "Ice Cold", "Heavy Hitter"];

const SCENES: Record<string, () => Promise<void>> = {
  "app-play": async () => {
    const page = await open(await context({}));
    await page.getByRole("region", { name: "Match history" }).getByRole("listitem").first().waitFor();
    await settle(page);
    await save(page, "app-play");
  },

  "app-game": async () => {
    const page = await open(await context({}));
    await sampleGame(page);
    const tab = (name: RegExp) => page.getByRole("tab", { name });
    await page.locator(".live-game").waitFor();
    await settle(page);
    await save(page, "app-game");
    await tab(/Players/).click();
    await settle(page);
    await save(page, "app-game-players");
    await tab(/Build and runes/).click();
    await settle(page);
    await save(page, "app-game-build");
  },

  "app-champions": async () => {
    const page = await open(await context({}));
    await act(page, "setExploreChampion", "");
    await nav(page, "Champions");
    await page.locator(".ch-tile").first().waitFor();
    await settle(page);
    await save(page, "app-champions");
    await page.getByRole("tab", { name: "Tier list" }).click();
    await page.locator(".tl-row .tl-champ").first().waitFor();
    await settle(page);
    await save(page, "app-tierlist");
    await page.getByRole("radio", { name: "Table" }).click();
    await settle(page);
    await save(page, "app-tierlist-table");
  },

  "app-champion": async () => {
    const page = await open(await context({}));
    for (const [id, name] of [
      ["Vayne", "app-champion-vayne"],
      ["Ahri", "app-champion-ahri"],
    ] as const) {
      await act(page, "setExploreChampion", id);
      await act(page, "setTab", "build");
      await page.locator(".ch-name").getByText(id).waitFor();
      await settle(page);
      await save(page, name);
    }
    await act(page, "setExploreChampion", "Vayne");
    const section = (name: string) => page.getByRole("tablist", { name: "Champion sections" }).getByRole("tab", { name }).click();
    await section("Counters");
    await page.locator(".ch-counters .ch-foe", { hasText: "Jinx" }).first().click();
    await settle(page);
    await save(page, "app-champion-counters");
    await section("How to play");
    await settle(page);
    await save(page, "app-champion-guide");
  },

  "app-matches": async () => {
    const page = await open(await context({}));
    await page.waitForFunction((n) => (window as AppWindow).__nexis!.getState().history.length >= n, ACCOUNT.length);
    // The app's own sample recap, saved as the newest match, with deaths for the replay list.
    await act(page, "setDemoStage", "postgame");
    await page.getByRole("dialog").waitFor();
    await settle(page);
    await save(page, "app-postgame");
    await page.evaluate(async () => {
      const app = (window as AppWindow).__nexis!;
      const record = structuredClone(app.getState().postGame);
      app.actions.setDemoStage!(null);
      record.id = "sample";
      record.gameId = 9200;
      record.date = new Date(Date.now() - 48 * 60_000).toISOString();
      record.goal = { kind: "cs", target: 7.2 };
      record.cs = 218;
      record.players[0].n = "Night Hunter";
      record.timeline.fights = { deaths: [{ t: 512, by: "Jinx" }, { t: 903, by: "Vi" }, { t: 1397, by: "Syndra" }], takedowns: [300, 640, 1010, 1220, 1500] };
      record.timeline.coach = [{ t: 495, push: 22, why: ["missing"] }];
      await app.actions.importHistory!([record]);
    });
    await act(page, "setTab", "history");
    await page.locator('[data-match="sample"]').waitFor();
    await settle(page);
    await save(page, "app-matches");
    await page.locator('[data-match="sample"]').click();
    await page.locator(".pf-match").waitFor();
    await settle(page);
    await save(page, "app-match-report");
    // The same list in a narrow column, so it can be read on a phone.
    await page.setViewportSize({ width: APP.width, height: 1400 });
    const deaths = page.locator("section.section", { has: page.locator("#deaths") });
    await deaths.evaluate((e) => (e.style.width = "440px"));
    await settle(page);
    await saveArea(page, deaths, "detail-deaths", 14, false);
  },

  "app-overlay": async () => {
    const page = await open(await context({}));
    await nav(page, "Overlay");
    await page.locator(".ov-stage .nl-pick").first().waitFor();
    await settle(page);
    await save(page, "app-overlay");
    await page.getByRole("radio", { name: "Holding Tab" }).click();
    await settle(page);
    await save(page, "app-overlay-tab");
  },

  "app-settings": async () => {
    const page = await open(await context({}));
    await nav(page, "Settings");
    await settle(page);
    await save(page, "app-settings");
  },

  "app-intro": async () => {
    const page = await open(await context({ settings: { onboarded: false, setupDone: false } }));
    const main = page.getByRole("main", { name: "Welcome to Runespike" });
    await main.waitFor();
    await settle(page);
    await save(page, "app-intro-1");
    await main.getByRole("button", { name: "Get started" }).click();
    await settle(page);
    await save(page, "app-intro-2");
    await main.getByRole("button", { name: "Continue" }).click();
    await settle(page);
    await save(page, "app-intro-3");
  },

  "match-champ-select": async () => {
    const ctx = await context({ size: BOARD, settings: { favorites: ["Vayne", "Nilah"] } });
    const page = await open(ctx);
    const win = await board(ctx);
    await sampleGame(page, "champselect");
    await win.locator(".bd-pick").first().waitFor();
    await settle(page);
    await settle(win);
    await save(win, "match-champ-select");
    await tall(win, BOARD.width);
    await save(win, "match-champ-select-tall");
    // The website crops this to the enemies and "How to counter"; without the list of picks no half of it shows.
    const hide = await win.addStyleTag({ content: `.bd-center[aria-label="Best ADC picks"] { visibility: hidden }` });
    await save(win, "match-counters");
    await hide.evaluate((e) => (e as Element).remove());
    await win.setViewportSize(BOARD);
    await act(page, "demoHover", "Vayne");
    await act(page, "demoLockIn");
    await win.locator(".bd-builds").first().waitFor();
    await settle(page);
    await settle(win);
    await save(win, "match-locked-in");
    await tall(win, BOARD.width);
    await save(win, "match-locked-in-tall");
  },

  "match-game": async () => {
    const ctx = await context({ size: BOARD });
    const page = await open(ctx);
    const win = await board(ctx);
    await sampleGame(page);
    await win.locator(".bd-clock").waitFor();
    await settle(page);
    await settle(win);
    await save(win, "match-game");
    await win.getByRole("tab", { name: /Players/ }).click();
    await settle(win);
    await save(win, "match-players");
    await tall(win, BOARD.width);
    await save(win, "match-players-tall");
  },

  "match-details": async () => {
    const ctx = await context({ size: BOARD, scale: 3, settings: { favorites: ["Vayne", "Nilah"] } });
    const page = await open(ctx);
    const win = await board(ctx);
    const part = (name: string) => win.getByRole("region", { name });
    await sampleGame(page, "champselect");
    await win.locator(".bd-pick").first().waitFor();
    await cutOut(win);
    await settle(page);
    await tall(win, BOARD.width);
    const mates = win.locator(".pc");
    for (const [i, who] of ["ornn", "leesin", "ahri", "you-picking", "lulu"].entries()) await save(mates.nth(i), `detail-player-${who}`, true);
    await save(win.locator(".pc.is-lane"), "detail-best-counters", true);
    await save(part("How to counter Jinx"), "detail-how-to-counter", true);
    await save(part("Best ADC picks"), "detail-best-picks", true);
    await act(page, "demoHover", "Vayne");
    await act(page, "demoLockIn");
    await win.locator(".bd-builds").waitFor();
    await settle(page);
    await tall(win, BOARD.width);
    await save(win.locator(".bd-builds"), "detail-builds", true);
    await save(part("Bot lane, two against two"), "detail-bot-lane", true);
    await save(mates.nth(3), "detail-player-vayne", true);
    await sampleGame(page);
    await win.locator(".bd-clock").waitFor();
    await settle(page);
    await tall(win, BOARD.width);
    await save(part("How you're doing"), "detail-how-youre-doing", true);
    await save(part("Buy next"), "detail-buy-next", true);
    await save(win.locator(".bd-graph"), "detail-gold-lead", true);
    await save(win.locator(".bd-lanes"), "detail-lanes", true);
    await win.getByRole("tab", { name: /Players/ }).click();
    await settle(win);
    await tall(win, BOARD.width);
    await save(mates.nth(3), "detail-player-ingame-vayne", true);
    await save(mates.nth(8), "detail-player-ingame-jinx", true);
  },

  "match-pick-bar": async () => {
    const page = await open(await context({ scale: 3, settings: { favorites: ["Vayne", "Nilah"] } }));
    await sampleGame(page, "champselect");
    await act(page, "demoHover", "Vayne");
    await settle(page);
    await page.setViewportSize({ width: 680, height: 120 }); // src-tauri/src/window.rs: MINI_SIZE
    await emit(page, "mini-mode", true);
    await page.locator(".csm-chip:not(.csm-chip-skel)").first().waitFor();
    await page.addStyleTag({ content: "html, body, #root { background: transparent !important; }" });
    await settle(page);
    await save(page, "overlay-pick-bar", true);
  },

  "overlay-panel": async () => {
    const { hud } = await overlay({}, { scale: 6 });
    await hud.locator(".nl-hud .nl-pick").first().waitFor();
    await saveArea(hud, hud.locator(".nl-hud"), "overlay-panel", 6);
    await emit(hud, "hud-big", true);
    await hud.locator(".nl-big").first().waitFor();
    await settle(hud);
    await saveArea(hud, hud.locator(".nl-big-stack"), "overlay-full", 2);
    await onlyPart(hud, ".nl-big-stack", ".nl-counter");
    await saveArea(hud, hud.locator(".nl-big-stack"), "overlay-counter", 2);
  },

  "overlay-coach": async () => {
    const early = (seats: Seat[], level: number, ...own: string[]) => seats.map((s) => ({ ...s, level: s.name === "Night Hunter" ? level : 6, kda: (s.name === "Night Hunter" ? [2, 0, 1] : s.champ === "Jinx" ? [0, 2, 0] : [0, 0, 1]) as Seat["kda"], cs: Math.round(s.cs / 3), items: s.name === "Night Hunter" ? own : s.items.slice(-1) }));
    const push = await overlay({ time: 420, dead: ["Jinx", "Nautilus"], gold: 640, events: [], blue: early(BLUE, 6, "Berserker's Greaves", "Recurve Bow"), red: early(RED, 6), abilities: { Q: 3, W: 1, E: 1, R: 1 } });
    await push.hud.locator(".nl-coach").waitFor();
    await saveArea(push.hud, push.hud.locator(".nl-coach"), "overlay-coach-push", 2);
    await saveArea(push.hud, push.hud.locator(".nl-coach, .nl-timers"), "overlay-coach-timers", 2);
    const freeze = await overlay({ time: 543, gold: 210, events: EVENTS.slice(0, 1), blue: early(BLUE, 8, "Blade of The Ruined King", "Berserker's Greaves"), red: early(RED, 7), abilities: { Q: 4, W: 1, E: 2, R: 1 } });
    await freeze.hud.locator(".nl-coach").waitFor();
    await saveArea(freeze.hud, freeze.hud.locator(".nl-coach"), "overlay-coach-freeze", 2);
  },

  "overlay-timers": async () => {
    const { hud, send } = await overlay({});
    await saveArea(hud, hud.locator(".nl-timers"), "overlay-timers", 2);
    const late = [
      { EventName: "DragonKill", EventTime: 1372, KillerName: "Blind Ambition", DragonType: "Fire" },
      { EventName: "BaronKill", EventTime: 1420, KillerName: "Blind Ambition" },
      { EventName: "InhibKilled", EventTime: 1486, KillerName: "Night Hunter", InhibKilled: "Inhib_TChaos_L1_P1_1931666598_0" },
      { EventName: "TurretKilled", EventTime: 1503, KillerName: "Night Hunter", TurretKilled: "Turret_TChaos_L1_P5_1510912913_0" },
    ];
    await send({ time: 1512, events: [...EVENTS, ...late] });
    await hud.locator(".nl-timer.is-inhibitor").waitFor();
    await settle(hud);
    await saveArea(hud, hud.locator(".nl-timers"), "overlay-timers-late", 2);
  },

  "overlay-scoreboard": async () => {
    const { hud } = await overlay({}, { scale: 3 });
    // Where League's scoreboard sits on a 1920x1080 screen (src-tauri: 1514x607 at 203,190).
    await emit(hud, "scoreboard", { x: 203 / GAME.width, y: 190 / GAME.height, w: 1514 / GAME.width, h: 607 / GAME.height, mine: { right: false, row: 3 } });
    await hud.locator(".nl-sbg-row").first().waitFor();
    await hud.addStyleTag({ content: ".nl-hud, .nl-timers { visibility: hidden !important; }" });
    await settle(hud);
    await saveArea(hud, hud.locator(".nl-sbg-row, .nl-sbg-total"), "overlay-scoreboard-gold", 8);
    await saveArea(hud, hud.locator(".nl-sbg-total"), "overlay-scoreboard-total", 2);
    await saveArea(hud, hud.locator(".nl-sbg-row").nth(3), "overlay-scoreboard-arrow", 8);
    await save(hud, "overlay-scoreboard-layer", true);
  },

  "overlay-loading": async () => {
    const { hud } = await sampleLayer("loading");
    await hud.locator(".nl-lt").first().waitFor();
    await settle(hud);
    await save(hud, "overlay-loading-layer", true);
    await saveArea(hud, hud.locator(".nl-lt"), "overlay-loading-tags", 2);
  },

  "overlay-level": async () => {
    const { hud } = await overlay({ abilities: { Q: 5, W: 2, E: 2, R: 2 } }, { settings: { hud: { levelArrows: true } } });
    await hud.locator(".nl-lvl-arrow").waitFor();
    await saveArea(hud, hud.locator(".nl-lvl-arrow"), "overlay-level-arrow", 24);
  },

  "overlay-stats": async () => {
    const { hud } = await overlay({}, { settings: { hud: { showStats: true } } });
    await hud.locator(".nl-stats").waitFor();
    await saveArea(hud, hud.locator(".nl-hud"), "overlay-panel-with-stats", 6);
    await onlyPart(hud, ".nl-hud", ".nl-stats");
    await saveArea(hud, hud.locator(".nl-hud"), "overlay-stats-box", 2);
  },

  "overlay-augments": async () => {
    const { main, hud } = await sampleLayer("augments");
    // What the screen reader reports with three cards up (it asks for the same cards twice).
    const cards = async (...names: string[]) => {
      const lines = names.map((text, i) => ({ text, x: [0.25, 0.5, 0.75][i]! - 0.06, y: 0.45, w: 0.12, h: 0.02 }));
      for (let i = 0; i < 2; i++) await emit(main, "augment-scan", { ok: true, auto: true, scan: { lines, millis: 40 } });
    };
    await cards("Jeweled Gauntlet", "Infinite Recursion", "Draw Your Sword");
    await hud.locator(".nl-badge").first().waitFor();
    await settle(main);
    await settle(hud);
    await saveArea(hud, hud.locator(".nl-badge"), "overlay-augment-badges", 12);
    for (let i = 0; i < 3; i++) await saveArea(hud, hud.locator(".nl-badge").nth(i), `overlay-augment-badge-${i + 1}`, 12);
    await hud.waitForTimeout(3000);
    await act(main, "takeAugment", "Jeweled Gauntlet");
    await saveArea(hud, hud.locator(".nl-picked"), "overlay-picked-notice", 6);
    await hud.waitForTimeout(4500);
    await cards(...WEAK);
    await hud.locator(".nl-reroll").waitFor();
    await saveArea(hud, hud.locator(".nl-reroll"), "overlay-reroll-notice", 6);
  },

  "overlay-anvil": async () => {
    const { main, hud } = await sampleLayer("stats");
    await hud.locator(".nl-stat-badges .nl-badge").first().waitFor();
    await settle(main);
    await settle(hud);
    await saveArea(hud, hud.locator(".nl-stat-badges .nl-badge"), "overlay-stat-badges", 12);
  },
};

// ------------------------------------------------------------------ run

const freePort = () =>
  new Promise<number>((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

async function devServer(): Promise<ChildProcess> {
  const port = await freePort();
  base = `http://localhost:${port}`;
  const child = spawn(join(ROOT, "node_modules/.bin/vite"), ["--port", String(port), "--strictPort"], { cwd: ROOT, stdio: "ignore" });
  for (let i = 0; i < 120; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error("The dev server didn't start");
}

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    return chromium.launch({ headless: true, channel: "chrome" });
  }
}

async function main() {
  const [version] = JSON.parse((await riotFile("https://ddragon.leagueoflegends.com/api/versions.json"))!.body.toString()) as string[];
  const data = async <T>(file: string) => (JSON.parse((await riotFile(`https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/${file}.json`))!.body.toString()) as { data: T }).data;
  champions = new Map(Object.keys(await data<Record<string, unknown>>("champion")).map((id) => [id.toLowerCase(), id]));
  for (const [id, it] of Object.entries(await data<Record<string, { name: string; maps: Record<string, boolean>; gold: { purchasable: boolean } }>>("item")))
    if (it.maps["11"] && it.gold.purchasable && !items.has(it.name)) items.set(it.name, Number(id));

  const server = await devServer();
  browser = await launch();
  const failed: string[] = [];
  try {
    for (const [name, scene] of Object.entries(SCENES)) {
      if (ONLY.length && !ONLY.some((o) => name.includes(o))) continue;
      console.log(name);
      try {
        await scene();
      } catch (e) {
        failed.push(name);
        console.log(`  ✘ ${e instanceof Error ? e.message.slice(0, 600) : e}`);
      }
      for (const c of browser.contexts()) await c.close();
    }
  } finally {
    await browser.close();
    server.kill();
  }
  if (missing.size) console.log(`\nAnswered with 404:\n${[...missing].slice(0, 30).join("\n")}`);
  console.log(`\n${done.length} pictures in ${OUT}`);
  if (failed.length) {
    console.log(`Failed: ${failed.join(", ")}`);
    process.exitCode = 1;
  }
}

await main();
