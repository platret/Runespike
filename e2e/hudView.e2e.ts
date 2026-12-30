// The HUD layer (?view=hud) draws only what the main window sends it (`hud-view`): it never loads
// game data or runs the engine itself.

import type { Page } from "@playwright/test";
import { act, emit, expect, liveGame, nav, openHud, ready, riftGame, storeValue, test } from "./support";

/** Every request the page makes (external hosts and dev-server modules). */
function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url()));
  return urls;
}

const ENGINE = /\/src\/(app\/store|engine\/(staticData|augments|build|threat|ocrMatch|statPicks)|app\/demo)\.ts/;
const GAME_DATA = /ddragon\.leagueoflegends\.com|communitydragon\.org|hexmayhem\.com|op\.gg/;

const EXTRAS = { hud: { showStats: true, levelArrows: true } };

test("HUD layer renders a pushed view without loading game data or the engine", async ({ start }) => {
  const page = await start({ path: "/?view=hud", settings: EXTRAS });
  const urls = recordRequests(page);
  await page.reload();
  await ready(page);
  const settings = await storeValue<Record<string, unknown>>(page, "(s) => s.settings");
  const model = {
    path: [],
    threats: [],
    augments: [],
    canShop: true,
    stats: [{ key: "kda", label: "KDA", mine: "3.0", avg: "2.0", diff: "+1.0", tone: "up" }],
    next: { item: { id: 3089, name: "Rabadon's Deathcap", icon: "" }, affordable: true, costLeft: 3600, missingGold: 0 },
    skill: { max: ["Q", "E", "W"], start: ["Q", "E", "W"], pending: 1, levelUp: "Q" },
  };
  const view = {
    settings,
    augments: true,
    live: { loading: false },
    game: { dead: false },
    demo: false,
    model,
    sample: model,
    wake: true,
    shopOpen: false,
    cards: ["Clown College"],
    cardsUp: true,
    augmentBadges: [{ name: "Clown College", x: 0.5, best: false, grade: "S", line: { k: "wr", rate: 0.55, games: 1200, source: "global" } }],
    statBadges: [],
    reroll: null,
    myAugments: [],
    loadingTags: [],
  };
  await emit(page, "hud-view", { full: true, view });
  await expect(page.locator(".nl-stats")).toContainText("KDA");
  await expect(page.locator(".nl-stats")).toContainText("Rabadon's Deathcap");
  await expect(page.locator(".nl-badges .nl-name")).toHaveText("Clown College");
  await expect(page.locator(".nl-badges .nl-stat")).toContainText("55.0% WR");
  await expect(page.locator(".nl-lvl-arrow")).toHaveCount(1);
  // Only what changed comes after that: you died.
  await emit(page, "hud-view", { full: false, view: { game: { dead: true, respawnIn: 20 } } });
  await expect(page.locator(".nl-dead")).toContainText("Dead");
  await expect(page.locator(".nl-badges .nl-name")).toHaveText("Clown College");

  expect(urls.filter((u) => GAME_DATA.test(u))).toEqual([]);
  expect(urls.filter((u) => ENGINE.test(u))).toEqual([]);
});

test("main window sends the HUD only what changed, from events alone (no timers or frames)", async ({ start, context }) => {
  const page = await start({ settings: EXTRAS });
  const hud = await context.newPage();
  await hud.goto("/?view=hud");
  await hud.waitForFunction(() => (window as unknown as { __nexis?: { getState(): { status: string; view: unknown } } }).__nexis?.getState().view != null);
  // A hidden main window gets its timers throttled and no animation frames: take them away.
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.setTimeout = () => 0;
    w.setInterval = () => 0;
    w.requestAnimationFrame = () => 0;
  });
  await hud.evaluate(() => {
    const got: string[][] = [];
    (window as unknown as { __got: string[][] }).__got = got;
    new BroadcastChannel("nexis").addEventListener("message", (e) => {
      if (e.data?.event === "hud-view") got.push(Object.keys(e.data.payload.view));
    });
  });
  const game = liveGame() as ReturnType<typeof liveGame> & { activePlayer: Record<string, unknown> };
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 1 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-stats")).toContainText("KDA");
  await expect(hud.locator(".nl-lvl-arrow")).toHaveCount(1);
  // The same poll again: nothing to send.
  const before = await hud.evaluate(() => (window as unknown as { __got: string[][] }).__got.length);
  expect(before).toBeGreaterThan(0);
  await emit(page, "live-game", game);
  await emit(page, "shop-open", true);
  await expect(hud.locator(".nl-stats")).toContainText("Buy");
  const sent = await hud.evaluate(() => (window as unknown as { __got: string[][] }).__got);
  // Only the shop state (and what depends on it) changed: never the sample or the settings.
  const after = sent.slice(before).flat();
  expect(after).toContain("shopOpen");
  expect(after).not.toContain("sample");
  expect(after).not.toContain("settings");
  // Ability point spent (the fast ability watch): the arrow goes.
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 2 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-lvl-arrow")).toHaveCount(0);
});

test("a reloaded HUD layer asks for the whole view again", async ({ start, context }) => {
  const page = await start({ settings: EXTRAS });
  await emit(page, "live-game", liveGame());
  const hud = await context.newPage();
  await hud.goto("/?view=hud");
  await expect(hud.locator(".nl-stats")).toContainText("KDA");
  await hud.reload();
  await expect(hud.locator(".nl-stats")).toContainText("KDA");
});

test("stats box options: only the stats switched on are sent, in the chosen detail, labelled", async ({ start, context }) => {
  const hudSettings = { showStats: true, bench: { mode: "detailed", gpm: false, vis: true, compare: "champion" } };
  const page = await start({ settings: { hud: hudSettings } });
  const hud = await context.newPage();
  await hud.goto("/?view=hud");
  await emit(page, "live-game", liveGame());
  const box = hud.locator(".nl-stats");
  await expect(box).toContainText("KDA");
  // Mayhem: no CS/min; gold/min switched off; vision on (your own number only: no games yet).
  await expect(box.locator("[data-stat]")).toHaveText([/KP/, /KDA/, /Vision/]);
  await expect(box.locator('[data-stat="kda"] .nl-stats-diff')).toHaveText(/^[+−±]/);
  await expect(box.locator('[data-stat="vis"] .nl-stats-avg')).toHaveText("–");
  // Too few games on Ahri: the game average, and the box says so.
  await expect(box.locator(".nl-stats-note")).toContainText("3+ games on Ahri needed");
  // The layer only got those rows (no level, no gold/min).
  expect(await storeValue<string[]>(hud, "(s) => s.view.model.stats.map((r) => r.key)")).toEqual(["kp", "kda", "vis"]);
  // Simple: your number and an arrow, no average column.
  await act(page, "updateSettings", { hud: { ...(await storeValue<Record<string, unknown>>(page, "(s) => s.settings.hud")), bench: { ...hudSettings.bench, mode: "simple", compare: "game" } } });
  await expect(box.locator(".nl-stats-arrow")).not.toHaveCount(0);
  await expect(box.locator(".nl-stats-avg")).toHaveCount(0);
  await expect(box.locator(".nl-stats-note")).toHaveCount(0);
  await expect(box.locator('[data-stat="kda"] .nl-stats-arrow')).toHaveText(/[▲▼•]/);
});

test("item panel by default, full view beside the scoreboard while the key is held", async ({ start }) => {
  const page = await start({ path: "/?view=hud" });
  await page.setViewportSize({ width: 1920, height: 1080 });
  const settings = await storeValue<Record<string, unknown>>(page, "(s) => s.settings");
  const pick = (id: number, name: string, affordable: boolean) => ({
    id, name, icon: "", cost: 3000, score: 90, kind: "damage", reason: "Hits tanks hard", reasons: ["Hits tanks hard", "Good into 3 bruisers"],
    remaining: affordable ? 1200 : 3000, affordable, ...(affordable ? {} : { buyNow: { id: 1018, name: "Cloak of Agility", icon: "", cost: 600 } }),
  });
  const enemy = (name: string) => ({ championId: name, name, icon: "", level: 11, kills: 3, deaths: 2, assists: 4, fed: 0, fedLevel: "even", damage: "ad", items: [], armor: 90, magicResist: 45, health: 2100 });
  const picks = {
    status: "ok",
    top: [pick(1, "Blade of The Ruined King", true), pick(2, "Infinity Edge", false), pick(3, "Lord Dominik's Regards", false)],
    more: [pick(4, "Terminus", false)],
    team: { apShare: 0.4, enemies: ["A", "B", "C", "D", "E"].map(enemy), notes: [] },
    baseline: null,
  };
  const model = { path: [], threats: [], augments: [], canShop: false, stats: [], picks };
  const view = { settings, augments: false, live: { loading: false }, game: { dead: false }, demo: false, model, sample: model, wake: true, shopOpen: false, cards: [], cardsUp: false, augmentBadges: [], statBadges: [], reroll: null, myAugments: [], loadingTags: [] };
  await emit(page, "hud-view", { full: true, view });
  await expect(page.locator(".nl-hud .nl-pick")).toHaveCount(3);
  await expect(page.locator(".nl-hud .nl-pick").first()).toContainText("Hits tanks hard");
  await expect(page.locator(".nl-hud .nl-pick").nth(1)).toHaveText(/^(IE)?Infinity Edge3,000$/);
  await expect(page.locator(".nl-stats")).toHaveCount(0);

  await emit(page, "hud-big", true);
  await expect(page.locator(".nl-big .nl-foe")).toHaveCount(5);
  await expect(page.locator(".nl-hud")).toHaveCount(0);
  await expect(page.locator(".nl-big")).toContainText("est. 90 armor / 45 MR");
  const big = (await page.locator(".nl-big").boundingBox())!;
  expect(big.x).toBeGreaterThanOrEqual(1440);
  expect(big.y + big.height).toBeLessThanOrEqual(0.74 * 1080);

  const long = "The bolt flies in a curve and marks you. Step inside the curve, then walk away.";
  const counter = { name: "Diana", icon: "", dodge: [{ key: "Q", text: long, answer: { key: "E", text: "dash sideways out of it" } }, { key: "R", text: long }], wait: { key: "E", text: long } };
  await emit(page, "hud-view", { full: false, view: { model: { ...model, counter } } });
  await expect(page.locator(".nl-counter")).toContainText("Your E: dash sideways out of it");
  await expect(page.locator(".nl-big .nl-foe")).toHaveCount(5);
  const stack = (await page.locator(".nl-big-stack").boundingBox())!;
  expect(stack.x).toBeGreaterThanOrEqual(1440);
  expect(stack.width).toBeCloseTo(big.width, 0);
  expect(stack.y + stack.height).toBeLessThanOrEqual(0.74 * 1080);

  await emit(page, "hud-big", false);
  await expect(page.locator(".nl-big")).toHaveCount(0);
  await expect(page.locator(".nl-hud .nl-pick")).toHaveCount(3);
  await emit(page, "hud-view", { full: false, view: { game: null, live: null } });
  await expect(page.locator(".nl-hud")).toHaveCount(0);
});

test("the full view says how to counter the lane opponent, the small one doesn't, and a switch hides it", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  await hud.setViewportSize({ width: 1920, height: 1080 });
  await emit(page, "live-game", riftGame());
  await expect(hud.locator(".nl-hud .nl-pick")).toHaveCount(3);
  await expect.poll(() => storeValue<string | undefined>(hud, "(s) => s.view.model.counter?.name")).toBe("Zed");
  const counter = hud.locator(".nl-counter");
  await expect(counter).toHaveCount(0);

  await emit(hud, "hud-big", true);
  await expect(counter).toContainText("Against Zed");
  await expect(counter.locator(".nl-cue")).toHaveText(["Avoid Q", "Avoid R", "Wait for W"]);
  await expect(hud.locator(".nl-big .nl-foe")).toHaveCount(5);

  await nav(page, "Overlay").click();
  await page.getByRole("switch", { name: "How to counter your lane opponent" }).click();
  await expect(counter).toHaveCount(0);
  await expect(hud.locator(".nl-big .nl-foe")).toHaveCount(5);
});

test("objective timers run at the top of the screen and leave with their switch", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = riftGame();
  game.gameData.gameTime = 1430;
  Object.assign(game, { events: { Events: [{ EventName: "BaronKill", EventTime: 1400, KillerName: "Nobody" }, { EventName: "InhibKilled", EventTime: 1420, InhibKilled: "Inhib_TChaos_L1_P1_1931666598_0" }, { EventName: "TurretKilled", EventTime: 1425, TurretKilled: "Turret_TChaos_L1_P4_392430785_0" }] } });
  await emit(page, "live-game", game);
  const bar = hud.locator(".nl-timers");
  await expect(bar.locator(".nl-timer.is-dragon")).toHaveText("Up");
  await expect(bar.locator(".nl-timer.is-baron")).toHaveText(/^5:[23]\d$/);
  await expect(bar.locator(".is-inhibitor.is-enemy")).toHaveText(/^Mid4:[45]\d$/);
  await expect(bar.locator(".is-nexusTower.is-enemy")).toHaveText(/^2:[45]\d$/);
  await expect(bar.locator(".nl-timer.is-baron")).toHaveText("5:27");
  await act(page, "updateSettings", { objectiveTimers: false });
  await expect(bar).toHaveCount(0);
});

test("a team buff counts down left of the timers with the faces of who still has it", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = riftGame();
  const players = game.allPlayers as Array<(typeof game.allPlayers)[number] & { team: string }>;
  const foes = players.filter((p) => p.team === "CHAOS");
  const poll = async (time: number, dead: string[] = []) => {
    game.gameData.gameTime = time;
    for (const p of players) Object.assign(p, { isDead: dead.includes(p.riotId), respawnTimer: dead.includes(p.riotId) ? 30 : 0 });
    await emit(page, "live-game", structuredClone(game));
  };
  Object.assign(game, { events: { Events: [{ EventName: "BaronKill", EventTime: 1400, KillerName: foes[0]!.riotId }] } });
  await poll(1410);
  const buff = hud.locator(".nl-timer.is-buff");
  await expect(buff).toHaveClass(/is-enemy/);
  await expect(buff).toHaveText(/^2:[45]\d/);
  await expect(buff.locator(".nl-icon")).toHaveCount(foes.length);
  expect((await buff.boundingBox())!.x).toBeLessThan((await hud.locator(".nl-timer.is-baron").boundingBox())!.x);
  await poll(1412, [foes[1]!.riotId]);
  await expect(buff.locator(".nl-icon")).toHaveCount(foes.length - 1);
  await poll(1450);
  await expect(buff).toHaveText(/^2:[01]\d/);
  await expect(buff.locator(".nl-icon")).toHaveCount(foes.length - 1);
  await poll(1452, foes.map((p) => p.riotId));
  await expect(buff).toHaveCount(0);
});

test("ARAM shows only the inhibitors that are down", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = liveGame();
  game.gameData.gameMode = "ARAM";
  game.gameData.gameTime = 700;
  await emit(page, "live-game", game);
  const bar = hud.locator(".nl-timers");
  await expect(hud.locator(".nl-hud")).toBeVisible();
  await expect(bar).toHaveCount(0);
  await emit(page, "live-game", { ...game, events: { Events: [{ EventName: "InhibKilled", EventTime: 690, InhibKilled: "Inhib_TOrder_L1_P1_196971597_0" }] } });
  await expect(bar.locator(".nl-timer")).toHaveCount(1);
  await expect(bar.locator(".nl-timer.is-inhibitor")).toHaveText(/^[34]:\d\d$/);
});

test("lane coach: push against freeze under the timers, away while Tab is held", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = riftGame();
  game.gameData.gameTime = 420;
  const players = game.allPlayers as Array<(typeof game.allPlayers)[number] & { team: string }>;
  const me = players.find((p) => p.riotId === game.activePlayer.riotId)!;
  const bot = ["BOTTOM", "UTILITY"];
  const inLane = (position = "") => (bot.includes(me.position ?? "") ? bot.includes(position) : position === me.position);
  for (const p of players.filter((x) => x.team !== me.team && inLane(x.position))) Object.assign(p, { isDead: true, respawnTimer: 20 });
  await emit(page, "live-game", game);
  const card = hud.locator(".nl-coach");
  const lane = card.locator(".is-lane");
  await expect(lane.locator(".nl-coach-head b")).toContainText("is dead");
  await expect(lane.locator(".nl-coach-head")).toContainText(/back ~0:[34]\d/);
  await expect(lane.locator(".nl-coach-odds .is-best")).toHaveText(/^Push (8|9)\d%$/);
  await expect(lane.locator("li").first()).toHaveText("No lane opponent to stop your wave");

  const timers = (await hud.locator(".nl-timers").boundingBox())!;
  const box = (await card.boundingBox())!;
  const width = await hud.evaluate(() => window.innerWidth);
  expect(timers.x + timers.width).toBeCloseTo(width * 0.365, 0);
  expect(box.y).toBeGreaterThanOrEqual(timers.y + timers.height);

  await emit(hud, "hud-big", true);
  await expect(card).toHaveCount(0);
  await emit(hud, "hud-big", false);
  await expect(card).toHaveCount(1);
  await act(page, "updateSettings", { laneCoach: false });
  await expect(card).toHaveCount(0);
});

test("lane coach: after laning it talks about any lane, not the one you started in", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = riftGame();
  game.gameData.gameTime = 1430;
  const foe = (game.allPlayers as Array<(typeof game.allPlayers)[number] & { team: string }>).find((p) => p.team === "CHAOS")!;
  Object.assign(game, { events: { Events: [{ EventName: "BaronKill", EventTime: 1400, KillerName: foe.riotId }] } });
  await emit(page, "live-game", game);
  const card = hud.locator(".nl-coach");
  await expect(card.locator(".nl-coach-head b")).toHaveText("Any lane");
  await expect(card.locator(".nl-coach-odds .is-best")).toHaveText(/^Stay safe \d\d%$/);
  await expect(card.locator("li").first()).toHaveText("They have Baron, so stay near your towers");
});

test("coach: calls Baron while enough of them are dead, and gone when they're back", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = riftGame();
  game.gameData.gameTime = 1500;
  const players = game.allPlayers as Array<(typeof game.allPlayers)[number] & { team: string }>;
  const team = players.find((p) => p.riotId === game.activePlayer.riotId)!.team;
  const dead = players.filter((p) => p.team !== team && ["TOP", "JUNGLE", "MIDDLE"].includes(p.position ?? ""));
  dead.forEach((p) => Object.assign(p, { isDead: true, respawnTimer: 40 }));
  await emit(page, "live-game", game);
  const goal = hud.locator(".nl-coach .is-goal");
  await expect(goal.locator(".nl-coach-head b")).toHaveText("Baron");
  await expect(goal.locator(".nl-coach-head")).toContainText(/free ~(1:00|0:5\d)/);
  await expect(goal.locator(".nl-coach-odds .is-best")).toHaveText(/^Go for it [89]\d%$/);
  await expect(goal.locator("li")).toHaveText(["5 of you against 2 of them", "Their jungler can't Smite it in time"]);

  dead.forEach((p) => Object.assign(p, { isDead: false, respawnTimer: 0 }));
  game.gameData.gameTime = 1560;
  await emit(page, "live-game", game);
  await expect(goal).toHaveCount(0);
});

test("gold on the scoreboard: an arrow to the richer player in every lane while Tab is held", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  await emit(page, "live-game", riftGame());
  await expect.poll(() => storeValue(hud, "(s) => !!s.view?.gold")).toBe(true);
  const gold = await storeValue<{ lanes: Array<number | null>; mine: number }>(hud, "(s) => s.view.gold");
  const lanes = gold.lanes.filter((g): g is number => g !== null);
  const spot = { x: 0.1, y: 0.25, w: 0.8, h: 0.6, mine: { right: false, row: gold.mine } };
  const rows = hud.locator(".nl-sbg-row");
  await expect(async () => {
    await emit(hud, "scoreboard", spot);
    await expect(rows).toHaveCount(lanes.length, { timeout: 500 });
  }).toPass();
  for (const [i, g] of lanes.entries()) await expect(rows.nth(i).locator(".nl-sbg-lead")).toHaveClass(Math.abs(g) < 100 ? /is-even/ : g > 0 ? /is-ally/ : /is-enemy/);
  const box = (await hud.locator(".nl-sbg").boundingBox())!;
  const first = (await rows.first().boundingBox())!;
  expect(first.x + first.width / 2).toBeCloseTo(box.x + box.width / 2, 0);

  const arrow = hud.locator(".nl-sbg-total .nl-sbg-arrow");
  const pointsRight = () => arrow.evaluate((el) => (el as unknown as SVGElement).style.transform !== "");
  const before = await pointsRight();
  await emit(hud, "scoreboard", { ...spot, mine: { right: true, row: gold.mine } });
  await expect.poll(pointsRight).toBe(!before);
  await emit(hud, "scoreboard", { ...spot, mine: { right: false, row: (gold.mine + 1) % 5 } });
  await expect(rows).toHaveCount(0);
  await expect(hud.locator(".nl-sbg-total")).toBeVisible();
  await emit(hud, "scoreboard", null);
  await expect(hud.locator(".nl-sbg")).toHaveCount(0);
});
