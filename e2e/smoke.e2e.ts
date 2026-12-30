// Smoke tests: one pass through every main surface of the app with network fixtures in place.
// Fast and deterministic — they assert structure (things render, flows connect), not numbers.

import type { Locator, Page } from "@playwright/test";
import { encodeBuild } from "../src/engine/shareCode";
import { PLAYERS_FIRST, act, champSelect, emit, expect, expectPage, liveGame, nav, openHud, openSettings, pickOption, ready, riftGame, runCommand, sampleStage, storeValue, test } from "./support";

const OFFER = ["Back To Basics", "Clown College", "Draw Your Sword"];
const augmentScan = (names: string[]) => ({ ok: true, scan: { millis: 40, lines: names.map((text, i) => ({ text, x: 200 + i * 300, y: 300, w: 180, h: 24 })) } });
const buildOf = (page: Page) => page.getByRole("region", { name: "Build", exact: true });

async function openBuild(page: Page, champion: string) {
  await act(page, "setExploreChampion", champion);
  await act(page, "setTab", "build");
}

const namedMates = (visibility: "VISIBLE" | "HIDDEN") => ({
  ...champSelect,
  myTeam: champSelect.myTeam.map((m, i) => ({ ...m, gameName: ["Me", "Powder", "Dawnbringer", "LadyOfLight", "Noxus Hand"][i], tagLine: "NA1", nameVisibilityType: visibility })),
});

async function champSelectOn(page: Page, session: unknown = champSelect) {
  await emit(page, "client-info", { phase: "ChampSelect", gameMode: "KIWI", queueId: 2400 });
  await emit(page, "champ-select", session);
}

test("boots to Play without errors", async ({ start }) => {
  const page = await start();
  await expectPage(page, "Play");
  await expect(page.getByRole("heading", { name: "Ready when you are" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Search champions and pages" })).toBeVisible();
  await expect(page.getByRole("complementary")).toContainText("Patch 26.23");
});

test("search opens a champion's build with starting items and spells, runes only where they exist", async ({ start }) => {
  const page = await start({ settings: { mode: "mayhem" } });
  await page.getByRole("button", { name: "Search champions and pages" }).click();
  await page.keyboard.type("ahr");
  await page.getByRole("option", { name: /Ahri/ }).click();
  await expectPage(page, "Champions");
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
  const build = buildOf(page);
  await expect(build).toContainText("HexMayhem");
  await expect(build.getByRole("region", { name: "Starting items" })).toBeVisible();
  await expect(page.locator(".shop-card")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Summoner spells" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Runes" })).toHaveCount(0);
  await pickOption(page, "Game mode", "Summoner's Rift");
  await expect(page.getByRole("region", { name: "Runes" })).toBeVisible();
});

test("mode switch changes the stats provider", async ({ start }) => {
  const page = await start();
  await openBuild(page, "Ahri");
  for (const [mode, name, source] of [
    ["mayhem", "ARAM: Mayhem", "HexMayhem"],
    ["aram", "ARAM", "OP.GG"],
    ["sr", "Summoner's Rift", "OP.GG"],
    ["arena", "Arena", "OP.GG"],
  ]) {
    await pickOption(page, "Game mode", name);
    await expect(buildOf(page).locator(".order-source").first()).toContainText(source);
    await expect(buildOf(page).getByRole("listitem").first()).toBeVisible();
    const status = await storeValue<string>(page, `(s) => { const v = Object.entries(s.web.champions).find(([k]) => k.startsWith("${mode}:"))?.[1]; return typeof v === "string" ? v : "ok"; }`);
    expect(status, `${mode} stats`).toBe("ok");
  }
});

/** Champ select before you lock in: your slot hovers `hover` (championPickIntent), or nothing. */
const hovering = (hover = 0) => ({ ...champSelect, myTeam: champSelect.myTeam.map((m, i) => (i === 0 ? { ...m, championId: 0, championPickIntent: hover } : m)) });

test("sidebar: five pages, keyboard reachable, the current one marked", async ({ start }) => {
  const page = await start();
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("button")).toHaveText(["Play", "Champions", "Matches", "Overlay", "Settings"]);
  for (const name of ["Champions", "Matches", "Overlay", "Settings", "Play"] as const) {
    await nav(page, name).click();
    await expectPage(page, name);
    await expect(pages.locator("[aria-current]")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  }
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expectPage(page, "Champions");
});

test("a narrow window shrinks the sidebar to icons and nothing spills sideways", async ({ start, page: p }) => {
  await p.setViewportSize({ width: 820, height: 560 });
  const page = await start({ settings: { language: "pt", theme: { scale: 1.25 } } });
  await champSelectOn(page);
  const side = page.getByRole("complementary");
  const buttons = side.getByRole("navigation").getByRole("button");
  await expect(buttons).toHaveCount(5);
  await expect(side.getByRole("button", { name: /Seleção/ })).toBeInViewport({ ratio: 1 });
  expect((await side.boundingBox())!.width).toBeLessThan(100);
  const spill = () => page.evaluate(() => Math.max(...["html", ".content"].map((s) => document.querySelector(s)!).map((el) => el.scrollWidth - el.clientWidth)));
  for (const name of ["Jogar", "Campeões", "Partidas", "Sobreposição", "Configurações"]) {
    const button = buttons.filter({ hasText: name });
    await expect(button).toHaveAccessibleName(name);
    await expect(button).toBeInViewport({ ratio: 1 });
    await button.click();
    await expect(button).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await spill(), name).toBeLessThanOrEqual(0);
  }
});

test("champ select opens on Play: your team, your build, other picks", async ({ start }) => {
  const page = await start();
  await champSelectOn(page);
  await expectPage(page, "Play");
  await expect(page.getByRole("heading", { level: 1, name: "Champ select" })).toBeVisible();
  await expect(page.getByRole("complementary")).toContainText("Champ select");
  const team = page.getByRole("region", { name: "Your team", exact: true });
  await expect(team.getByRole("listitem")).toHaveCount(5);
  await expect(team.getByRole("listitem").filter({ hasText: "You" })).toContainText("Ahri");
  await expect(team).toContainText(/\d+%/);
  const pick = page.getByRole("region", { name: "Your build" });
  await expect(pick.getByRole("heading", { name: "Ahri" })).toBeVisible();
  await expect(pick).toContainText("Locked in");
  await expect(pick.getByRole("heading", { name: "Items" })).toBeVisible();
  await page.getByRole("tab", { name: "Full build" }).click();
  await expect(buildOf(page)).toBeVisible();
  await page.getByRole("tab", { name: "Other picks" }).click();
  await expect(page.getByRole("region", { name: "Suggested picks" })).toBeVisible();
  await team.getByRole("button", { name: "Team details" }).click();
  await expect(team).toContainText("Frontline");
  await nav(page, "Champions").click();
  await expect(buildOf(page)).toBeVisible();
  await expect(page.getByText("Champ select is on")).toBeVisible();
  await page.getByRole("button", { name: "Go to Play" }).click();
  await expect(team).toBeVisible();
});

test("champ select: suggested picks until you hover, then the hovered champion's build", async ({ start }) => {
  const page = await start();
  await champSelectOn(page, hovering(0));
  await expectPage(page, "Play");
  const me = page.getByRole("region", { name: "Your team", exact: true }).getByRole("listitem").filter({ hasText: "You" });
  const pick = page.getByRole("region", { name: "Your build" });
  await expect(page.getByRole("region", { name: "Suggested picks" })).toBeVisible();
  await expect(pick).toHaveCount(0);
  await expect(me).toContainText("Picking…");
  await emit(page, "champ-select", hovering(103));
  await expect(pick).toContainText("Hovering");
  await expect(pick.getByRole("heading", { name: "Ahri" })).toBeVisible();
  await expect(me).toContainText("Ahri");
  await expect(me.getByRole("img", { name: "Hovering, not locked in yet" })).toBeVisible();
  await emit(page, "champ-select", hovering(238));
  await expect(pick.getByRole("heading", { name: "Zed" })).toBeVisible();
  await emit(page, "champ-select", champSelect);
  await expect(pick).toContainText("Locked in");
  await expect(pick.getByRole("heading", { name: "Ahri" })).toBeVisible();
});

test("Play follows the game: champ select, a dodge, loading, the game, its end", async ({ start }) => {
  const page = await start();
  const home = page.getByRole("region", { name: "Your profile" });
  const title = page.getByRole("heading", { level: 1 });
  await champSelectOn(page);
  await expect(title).toHaveText("Champ select");
  await emit(page, "champ-select", null);
  await expect(home).toBeVisible();
  await emit(page, "champ-select", champSelect);
  await expect(title).toHaveText("Champ select");
  await emit(page, "client-info", { phase: "GameStart", gameMode: "KIWI", queueId: 2400 });
  await emit(page, "champ-select", null);
  await expect(page.getByRole("status").filter({ hasText: "The game is loading" })).toBeVisible();
  const game = liveGame();
  game.gameData.gameTime = 0;
  await emit(page, "live-game", game);
  await expect(title).toHaveText("Ahri");
  await expect(page.getByText("Loading screen ·")).toBeVisible();
  await emit(page, "client-info", { phase: "EndOfGame", gameMode: "KIWI", queueId: 2400 });
  await emit(page, "live-game-ended", null);
  await expect(home).toBeVisible();
  await expectPage(page, "Play");
});

test("pick helper: clicking another option previews its build until you go back", async ({ start }) => {
  const page = await start();
  await champSelectOn(page);
  await page.getByRole("tab", { name: "Other picks" }).click();
  await page.getByRole("region", { name: "Suggested picks" }).getByRole("region", { name: "On the bench" }).getByRole("button").first().click();
  const pick = page.getByRole("region", { name: "Your build" });
  await expect(pick).toContainText("Preview");
  await expect(pick.getByRole("heading", { name: "Ahri" })).toHaveCount(0);
  await emit(page, "champ-select", champSelect);
  await expect(pick).toContainText("Preview");
  await pick.getByRole("button", { name: "Back to Ahri" }).click();
  await expect(pick).toContainText("Locked in");
  await expect(pick.getByRole("heading", { name: "Ahri" })).toBeVisible();
});

test("pick bar rates the champion cards you're offered before you choose", async ({ start }) => {
  const page = await start();
  const cards = { ...hovering(0), benchChampions: [], subsetChampionIds: [238, 99] };
  await champSelectOn(page, cards);
  await emit(page, "mini-mode", true);
  const bar = page.getByRole("region", { name: "Pick bar" });
  const best = bar.getByRole("button", { name: /Take this card/ });
  await expect(best).toHaveCount(1);
  await expect(best).toHaveClass(/is-best/);
  const chips = bar.locator(".csm-chip:not(.csm-chip-skel)");
  await expect(chips.first()).toHaveAccessibleName(/^(Zed|Lux): Take this card$/);
  await expect(chips.nth(1)).toHaveAccessibleName(/^(Zed|Lux): (Weaker card|About even)$/);
  await emit(page, "champ-select", { ...champSelect, subsetChampionIds: [238, 99] });
  await expect(bar.getByRole("button", { name: "Your pick Ahri" })).toBeVisible();
  await expect(best).toHaveCount(0);
});

test("pick bar over the client lists the best options and opens one", async ({ start }) => {
  const page = await start();
  await champSelectOn(page);
  await emit(page, "mini-mode", true);
  const bar = page.getByRole("region", { name: "Pick bar" });
  await expect(bar.getByRole("button", { name: "Your pick Ahri" })).toBeVisible();
  const chips = bar.locator(".csm-chip:not(.csm-chip-skel)");
  await expect(chips.first()).toBeVisible();
  const n = await chips.count();
  expect(n).toBeLessThanOrEqual(5);
  const vw = page.viewportSize()!.width;
  expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(250);
  for (let i = 0; i < n; i++) {
    const box = (await chips.nth(i).boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    await expect(chips.nth(i)).toHaveAccessibleName(/^.+: .+$/);
  }
  const name = (await chips.first().locator("strong").textContent())!;
  await chips.first().click();
  await expect(bar).toHaveCount(0);
  await expectPage(page, "Play");
  const pick = page.getByRole("region", { name: "Your build" });
  await expect(pick).toContainText("Preview");
  await expect(pick.getByRole("heading", { name })).toBeVisible();
  await page.getByRole("button", { name: "Window size and position" }).click();
  await page.getByRole("button", { name: "Shrink to pick bar" }).click();
  await expect(bar).toBeVisible();
  await emit(page, "mini-mode", false);
  await emit(page, "champ-select", null);
  await page.getByRole("button", { name: "Window size and position" }).click();
  await expect(page.getByRole("dialog", { name: "Window size and position" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Shrink to pick bar" })).toHaveCount(0);
});

test("live game: both teams, tabs that are remembered, and the item panel in the overlay window", async ({ start, context }) => {
  const game = liveGame();
  const page = await start({ settings: { ...PLAYERS_FIRST, hud: { showPower: true, showFarm: true, showStats: true, showNextItem: true, compact: false, slim: false } } });
  await emit(page, "live-game", game);
  await expectPage(page, "Play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ahri");
  const tabs = page.getByRole("tablist", { name: "Live game sections" }).getByRole("tab");
  await expect(tabs).toHaveText(["Players", "Game", "Build and runes"]);
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  const panel = page.getByRole("tabpanel");
  for (const name of ["Your team", "Enemy team"]) {
    const team = panel.getByRole("region", { name });
    await expect(team.locator(".tm-list > li")).toHaveCount(5);
    await expect(team).toContainText(/AD \d+%.*AP \d+%/s);
  }
  await expect(panel.getByRole("region", { name: "Your team", exact: true }).getByRole("listitem").filter({ hasText: "You" })).toContainText("Ahri");
  const power = panel.getByRole("region", { name: "Team power" });
  await expect(power).toContainText("Item gold");
  await expect(power).toContainText("Kills");
  await expect(panel.getByRole("region", { name: "Threats" })).toBeVisible();
  await tabs.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(power).toHaveCount(0);
  await tabs.nth(2).click();
  await expect(buildOf(page)).toBeVisible();
  await nav(page, "Matches").click();
  await nav(page, "Play").click();
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");

  const hud = await openHud(context);
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-hud")).toBeVisible();
  await expect(hud.locator(".nl-power")).toBeVisible();
  await expect(hud.locator(".nl-farm")).toContainText("3.6");
  await expect(hud.locator(".nl-farm")).toContainText("44 CS");
  await expect(hud.locator(".nl-farm-goal")).toHaveCount(0);
  await expect(hud.locator(".nl-stats")).toContainText("KDA");
  await expect(hud.locator(".nl-stats")).not.toContainText(/buy/i);
  await emit(page, "shop-open", true);
  await expect(hud.locator(".nl-stats")).toContainText(/buy/i);
  await emit(page, "shop-open", false);
  await expect(hud.locator(".nl-stats")).not.toContainText(/buy/i);
});

test("augment offer (Mayhem) shows ranked augments", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await emit(page, "augment-scan", augmentScan(OFFER));
  await expectPage(page, "Play");
  const offers = page.getByRole("region", { name: "Offered now" }).first();
  const cards = offers.getByRole("article");
  await expect(cards).toHaveCount(3);
  await expect(cards.locator(".grade-big")).toHaveText([/^[SABCD]$/, /^[SABCD]$/, /^[SABCD]$/]);
  await expect(cards.first()).toContainText(/Best pick|Best of these/);
  await expect(cards.filter({ hasText: /Best pick|Best of these/ })).toHaveCount(1);
  const names = await cards.getByRole("heading").allInnerTexts();
  expect([...names].sort()).toEqual([...OFFER].sort());
  const tabs = page.getByRole("tablist", { name: "Live game sections" });
  expect((await cards.last().boundingBox())!.y).toBeLessThan((await tabs.boundingBox())!.y);
});

test("augment offers never switch pages: a badge and a note on other pages say cards are up", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await nav(page, "Matches").click();
  await emit(page, "augment-scan-started", null);
  await emit(page, "augment-scan", augmentScan(OFFER));
  await expect(nav(page, "Play")).toHaveAccessibleName("Play 3 augments offered");
  await expectPage(page, "Matches");
  await expect(page.getByRole("status").filter({ hasText: "Augments offered" })).toBeVisible();
  await page.getByRole("button", { name: "Go to Play" }).click();
  await expectPage(page, "Play");
  await expect(page.getByRole("article")).toHaveCount(3);
  await expect(nav(page, "Play")).toHaveAccessibleName("Play");
  await nav(page, "Champions").click();
  await emit(page, "navigate", "augments");
  await expectPage(page, "Play");
  await expect(page.getByRole("article")).toHaveCount(3);
});

test("the first tab in a live game: Game by default, Players when chosen", async ({ start }) => {
  const page = await start();
  await nav(page, "Settings").click();
  const first = page.getByRole("radiogroup", { name: "First tab in a live game" });
  await expect(first.getByRole("radio", { name: "Game" })).toHaveAttribute("aria-checked", "true");
  await emit(page, "live-game", liveGame());
  await nav(page, "Play").click();
  const tabs = page.getByRole("tablist", { name: "Live game sections" }).getByRole("tab");
  await expect(tabs.first()).toHaveText("Game");
  await expect(tabs.first()).toHaveAttribute("aria-selected", "true");
  await nav(page, "Settings").click();
  await first.getByRole("radio", { name: "Players" }).click();
  expect(await storeValue<string>(page, "(s) => s.settings.liveOrder")).toBe("players");
  await nav(page, "Play").click();
  await expect(tabs.first()).toHaveText("Players");
});

// Arena "Stat Anvil" cards (modelled on a real screenshot): "<Stat> Shard" titles, the grey
// "Stat Anvil" label and value lines whose icon glyph OCR reads as junk. Coordinates are 0..1.
const statAnvilScan = (auto: boolean) => {
  const at = (text: string, cx: number, cy: number, w = 0.2) => ({ text, x: cx - w / 2, y: cy - 0.015, w, h: 0.03 });
  return {
    ok: true,
    ...(auto ? { auto: true } : {}),
    scan: {
      millis: 40,
      lines: [
        at("Attack Damage Shard", 0.18, 0.46),
        at("Stat Anvil", 0.18, 0.5, 0.06),
        at("+@ 35 Attack Damage.", 0.18, 0.56, 0.13),
        at("Ability Power Shard", 0.49, 0.46),
        at("Stat Anvil", 0.49, 0.5, 0.06),
        at("+@ 50 Ability Power.", 0.49, 0.56, 0.13),
        at("Unbreakable Shard", 0.81, 0.46),
        at("Stat Anvil", 0.81, 0.5, 0.06),
        at("+O 30 Armor.", 0.81, 0.56, 0.08),
        at("+© 30 Magic Resist.", 0.81, 0.6, 0.11),
      ],
    },
  };
};

test("stat offer (Stat Anvil) shows the stat pick for your champion", async ({ start, context }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await emit(page, "augment-scan", statAnvilScan(false));
  await expectPage(page, "Play");
  const panel = page.getByRole("region", { name: "Stat pick", exact: true });
  await expect(panel.getByRole("article")).toHaveCount(3);
  await expect(panel.getByRole("article").first()).toContainText("Best pick");
  await expect(panel.getByRole("article").first().getByRole("heading")).toHaveText("Ability Power Shard");
  await runCommand(page, "augments");
  await expect(page.getByRole("heading", { level: 1, name: "Augments" })).toBeVisible();
  await expect(panel.getByRole("article")).toHaveCount(3);
  await expect(panel.getByRole("status")).toHaveText("Take Ability Power Shard for Ahri");
  await expect(page.getByText("Found 3 stat options")).toBeVisible();
  await expect(page.getByRole("region", { name: "Stat picks" }).getByRole("listitem").first()).toContainText("Ability Power");
  expect(await storeValue<string[]>(page, "(s) => s.myAugments")).toEqual([]);
  expect(await storeValue<string[]>(page, "(s) => s.offered")).toEqual([]);

  const hud = await openHud(context);
  await emit(page, "live-game", liveGame());
  await emit(page, "augment-scan", statAnvilScan(true));
  await expect(hud.locator(".nl-stat-badges .nl-badge")).toHaveCount(3);
  await expect(hud.locator(".nl-stat-badges .nl-best .nl-name")).toHaveText("Ability Power Shard");
  await emit(page, "augment-scan", { ok: true, auto: true, scan: { millis: 40, lines: [] } });
  await emit(page, "augment-scan", { ok: true, auto: true, scan: { millis: 40, lines: [] } });
  await expect(hud.locator(".nl-stat-badges")).toHaveCount(0);
});

test("game end shows the post-game summary with timeline", async ({ start }) => {
  const page = await start();
  await emit(page, "client-info", { phase: "InProgress", gameMode: "KIWI", queueId: 2400 });
  // Replay a short game through the Live Client API events: items bought over time, then GameEnd.
  await page.evaluate((base) => {
    const prog: Array<[number, number[]]> = [[0, [1056, 2003]], [240, [1056, 1052]], [540, [6655, 1001]], [690, [6655, 3020]], [930, [6655, 3020, 4645]], [1200, [6655, 3020, 4645, 3089]]];
    const end = 1300;
    const snap = (t: number, ended = false) => {
      const g = structuredClone(base) as unknown as { allPlayers: Array<{ items: unknown[]; level: number; scores: Record<string, number> }>; gameData: { gameTime: number }; events: unknown };
      g.gameData.gameTime = t;
      const me = g.allPlayers[0];
      me.items = prog.filter(([pt]) => pt <= t).at(-1)![1].map((itemID) => ({ itemID, displayName: String(itemID) }));
      me.level = Math.min(18, 1 + Math.floor(t / 95));
      me.scores = { kills: Math.floor(t / 180), deaths: Math.floor(t / 400), assists: Math.floor(t / 150), creepScore: Math.floor(t / 20), wardScore: 0 };
      g.events = { Events: ended ? [{ EventName: "GameEnd", Result: "Win" }] : [] };
      return g;
    };
    const fire = (d: unknown) => window.dispatchEvent(new CustomEvent("nexis:live-game", { detail: d }));
    for (let t = 1.5; t < end; t += 10) fire(snap(t));
    fire(snap(end, true));
  }, liveGame());
  const dialog = page.getByRole("dialog").filter({ has: page.locator("#pg-title") });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("#pg-title")).toBeVisible();
  const samples = await storeValue<number>(page, "(s) => s.history.at(-1)?.timeline?.samples.length ?? 0");
  expect(samples).toBeGreaterThan(5);
  // A lost poll, then the end screen answering again: the game isn't recorded twice.
  const count = await storeValue<number>(page, "(s) => s.history.length");
  await emit(page, "live-game-ended", null);
  await page.evaluate((base) => {
    const g = structuredClone(base) as unknown as { allPlayers: Array<{ items: unknown[]; level: number; scores: Record<string, number> }>; gameData: { gameTime: number }; events: unknown };
    g.gameData.gameTime = 1300;
    const me = g.allPlayers[0];
    me.items = [6655, 3020, 4645, 3089].map((itemID) => ({ itemID, displayName: String(itemID) }));
    me.level = 14;
    me.scores = { kills: Math.floor(1300 / 180), deaths: Math.floor(1300 / 400), assists: Math.floor(1300 / 150), creepScore: 65, wardScore: 0 };
    g.events = { Events: [{ EventName: "GameEnd", Result: "Win" }] };
    window.dispatchEvent(new CustomEvent("nexis:live-game", { detail: g }));
  }, liveGame());
  await page.waitForTimeout(500);
  expect(await storeValue<number>(page, "(s) => s.history.length")).toBe(count);
  // Shareable recap image (PNG).
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Share" }).click();
  await dialog.getByRole("menuitem", { name: /Save image/ }).click();
  const png = await download;
  expect(png.suggestedFilename()).toMatch(/^runespike-[a-z]+-\d{4}-\d\d-\d\d-[a-z0-9]+\.png$/);
  const bytes = await (await import("node:fs")).promises.readFile((await png.path())!);
  expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  if (process.env.SHOT) await (await import("node:fs")).promises.writeFile(process.env.SHOT, bytes);
  // Esc closes the summary (and doesn't hide the overlay).
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // History: CS/min from the recorded timeline (1 CS every 20 s → 3.0).
  await nav(page, "Matches").click();
  await expect(page.locator(".hi-totals")).toContainText("CS / min3.0");
  await expect(page.locator(".hi-kda").first()).toContainText("3.0 CS/m");
  await page.locator(".hi-match").first().click();
  await expect(page.locator(".pf-match .gtl-plot svg[role=img]")).toBeVisible();
});

test("settings sections render, including mocked diagnostics", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  for (const s of ["general", "hotkeys", "appearance", "client", "detection", "data", "about"]) {
    await page.locator(`[data-section="${s}"]`).click();
    await expect(page.locator(`[data-section="${s}"]`)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`.sx-page.settings-${s}`).locator(".sg-group").first()).toBeVisible();
  }
  await page.locator('[data-section="diagnostics"]').click();
  await expect(page.locator(".diag-row").first()).toBeVisible();
  await expect(page.locator(".diag-log")).toContainText("Runespike started (e2e)");
  await expect(page.locator(".diag-row[data-diag=\"lcu\"]")).toContainText("Connected");
  await expect(page.locator(".diag-row", { hasText: "Shortcuts" })).toContainText("1 of 2 work");
  await expect(page.locator('.diag-row[data-diag="hud"]')).toContainText("Hidden");
  await expect(page.locator('.diag-row[data-diag="ocr"]')).toContainText("shop scans paused after 6 failures");
  await expect(page.locator('.diag-row[data-diag="ocr"]')).toContainText("they pause and retry");
});

test("tier list renders for each mode", async ({ start }) => {
  const page = await start();
  await nav(page, "Champions").click();
  await page.getByRole("tab", { name: "Tier list" }).click();
  for (const [mode, name] of [["mayhem", "ARAM: Mayhem"], ["aram", "ARAM"], ["sr", "Summoner's Rift"], ["arena", "Arena"]]) {
    await pickOption(page, "Game mode", name);
    await expect(page.getByRole("region", { name: /^[SABCD] tier$/ }).first().getByRole("button").first(), mode).toBeVisible();
    const status = await storeValue<string>(page, `(s) => s.tierLists["${mode}"]?.status`);
    expect(status, mode).toBe("ok");
  }
});

test("search (Ctrl+K) jumps to a champion build", async ({ start }) => {
  const page = await start();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search" });
  await expect(search).toBeVisible();
  await page.keyboard.type("ahri");
  await expect(search.getByRole("option").first()).toContainText("Ahri");
  await page.keyboard.press("Enter");
  await expect(search).toBeHidden();
  await expectPage(page, "Champions");
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
});

test("Esc closes the search, then clears a typed filter, then hides the window", async ({ start }) => {
  const page = await start();
  const hides = await countHides(page);

  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Search" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await hides()).toBe(0);

  await nav(page, "Champions").click();
  const search = page.getByRole("textbox", { name: "Search champions" });
  await search.fill("lux");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  expect(await hides()).toBe(0);

  await search.blur();
  await page.locator("body").press("Escape");
  await expect.poll(hides).toBe(1);
});

test("data source picker switches the recommendation and falls back", async ({ start }) => {
  const page = await start({ settings: { mode: "mayhem" } });
  await openBuild(page, "Ahri");
  const build = buildOf(page);
  const menu = page.getByRole("dialog", { name: "More build options" });
  const source = menu.getByRole("radiogroup", { name: "Data source" });
  const items = build.locator(".order .slot-icon");
  await expect(build).toContainText("HexMayhem");
  await build.getByRole("button", { name: "More" }).click();
  await expect(source.getByRole("radio", { name: "Auto" })).toHaveAttribute("aria-checked", "true");
  await source.getByRole("radio", { name: "Baseline" }).click();
  await expect(source.getByRole("radio", { name: "Baseline" })).toHaveAttribute("aria-checked", "true");
  await expect(build.locator(".order-source").first()).not.toContainText("HexMayhem");
  await expect(items.first()).toBeVisible();
  await source.getByRole("radio", { name: "My games" }).click();
  await expect(page.getByText("My games has no data for Ahri, using Auto")).toBeVisible();
  await expect(items.first()).toBeVisible();
  await source.getByRole("radio", { name: "Auto" }).click();
  await expect(build.locator(".order-source").first()).toContainText("HexMayhem");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await act(page, "setMode", "aram");
  await build.getByRole("button", { name: "More" }).click();
  await expect(source.getByRole("radio", { name: "OP.GG" })).toBeVisible();
  await expect(source.getByRole("radio", { name: "HexMayhem" })).toHaveCount(0);
});

test("wrong lanes: click two teammates to swap, Team power follows, Reset restores", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", riftGame());
  await page.getByRole("tab", { name: "Players" }).click();
  await page.getByRole("button", { name: "Wrong lanes?" }).click();
  const roles = page.getByRole("region", { name: "Fix the lanes" });
  const row = (lane: string) => roles.locator(".rb-row", { has: page.getByText(lane, { exact: true }) });
  const chip = (name: string) => roles.getByRole("button", { name: new RegExp(`^${name}`) });
  const power = (lane: string) => page.getByRole("region", { name: "Team power" }).getByRole("row", { name: new RegExp(`^${lane}`) });
  await expect(row("Jungle")).toContainText("Vladimir");
  await chip("Vladimir").click();
  await expect(chip("Ahri")).toBeDisabled();
  await chip("Zed").click();
  await expect(row("Mid")).toContainText("Vladimir");
  await expect(row("Jungle")).toContainText("Zed");
  await expect(power("Mid")).toContainText("Vladimir");
  await expect(power("Jungle")).toContainText("Zed");
  expect(await storeValue<string>(page, "(s) => s.settings.roleOverrides.roles['CHAOS:Vladimir']")).toBe("MIDDLE");
  await chip("Darius").click();
  await chip("Ahri").click();
  await expect(row("Top")).toContainText("Ahri");
  await roles.getByRole("button", { name: "Reset" }).click();
  await expect(row("Jungle")).toContainText("Vladimir");
  await expect(row("Mid")).toContainText("Ahri");
  expect(await storeValue<unknown>(page, "(s) => s.settings.roleOverrides")).toBeNull();
});

test("lanes can't be changed outside Summoner's Rift", async ({ start }) => {
  const page = await start({ settings: PLAYERS_FIRST });
  await emit(page, "live-game", liveGame());
  await expect(page.getByRole("region", { name: "Enemy team" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wrong lanes?" })).toHaveCount(0);
  await emit(page, "live-game", riftGame());
  await expect(page.getByRole("button", { name: "Wrong lanes?" })).toBeVisible();
});

test("keys typed right after Ctrl+K land in the search, even on a slow machine", async ({ start }) => {
  const page = await start();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 20 });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("ahri");
  const dialog = page.getByRole("dialog", { name: "Search" });
  await expect(dialog.getByRole("textbox", { name: "Search commands" })).toHaveValue("ahri");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});

test("HUD shows a pick reminder for ~8 s when augment cards are detected", async ({ start, context }) => {
  const page = await start({ settings: { hud: { pickReminder: true } } });
  const hud = await context.newPage();
  await hud.clock.install();
  await hud.goto("/?view=hud");
  await ready(hud);
  await emit(page, "live-game", liveGame());
  const offer = ["Back To Basics", "Clown College", "Draw Your Sword"];
  const scan = { ok: true, auto: true, scan: { millis: 40, lines: offer.map((text, i) => ({ text, x: 200 + i * 300, y: 300, w: 180, h: 24 })) } };
  // Background detection needs the same cards twice in a row.
  await emit(page, "augment-scan", scan);
  await emit(page, "augment-scan", scan);
  const reminder = hud.locator(".nl-pick-reminder");
  await expect(reminder).toContainText("Mark your augment pick");
  await expect(reminder).toContainText("Ctrl+Alt+N");
  await hud.clock.fastForward(5000);
  await expect(reminder).toHaveClass(/nl-in/);
  await hud.clock.fastForward(4000);
  await expect(reminder).toHaveCount(0);
});

test("the item panel starts from Items, Stats or Everything", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "overlays");
  await page.getByRole("radio", { name: "Contents" }).click();
  const preset = page.getByRole("radiogroup", { name: "Start from" });
  await expect(preset.getByRole("radio", { name: "Items" })).toHaveAttribute("aria-checked", "true");
  await preset.getByRole("radio", { name: "Stats" }).click();
  await expect(preset.getByRole("radio", { name: "Stats" })).toHaveAttribute("aria-checked", "true");
  expect(await storeValue<Record<string, boolean>>(page, "(s) => s.settings.hud")).toMatchObject({ compact: true, showStats: true, showBuildPath: false, showThreats: false, showNextItem: false, showSkillOrder: false });
  await preset.getByRole("radio", { name: "Items" }).click();
  expect(await storeValue<Record<string, boolean>>(page, "(s) => s.settings.hud")).toMatchObject({ slim: true, showNextItem: true, showStats: false, compact: false });
  await preset.getByRole("radio", { name: "Everything" }).click();
  expect(await storeValue<boolean>(page, "(s) => s.settings.hud.showBuildPath")).toBe(true);
  expect(await storeValue<boolean>(page, "(s) => s.settings.hud.showTips")).toBe(true);
});

test("detects the augment pick from the screen and shows it on the HUD", async ({ start, context }) => {
  const scanOf = (names: string[]) => ({ ok: true, auto: true, scan: { millis: 40, lines: names.map((text, i) => ({ text, x: 200 + i * 300, y: 300, w: 180, h: 24 })) } });
  const offer = ["Back To Basics", "Clown College", "Draw Your Sword"];
  // Main window: records the pick. The HUD window is open (the first seconds after it opens are
  // its initial sync, not a pick).
  const page = await start();
  const hud = await openHud(context);
  await emit(page, "live-game", liveGame());
  await hud.waitForTimeout(3200);
  await emit(page, "augment-scan", scanOf(offer));
  // Mayhem: the picked card is read alone, then the screen closes and stays closed (~1 s).
  await emit(page, "augment-scan", scanOf(["Clown College"]));
  await emit(page, "augment-scan", scanOf([]));
  await page.waitForTimeout(1100);
  await emit(page, "augment-scan", scanOf([]));
  await expect.poll(() => storeValue<string[]>(page, "(s) => s.myAugments")).toContain("Clown College");
  // HUD window: the main window's view carries the list, and it shows "✓ Picked".
  await expect(hud.locator(".nl-picked")).toContainText("Picked Clown College");
});

test("share a build code and import one", async ({ start, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await start();
  await openBuild(page, "Ahri");
  const more = buildOf(page).getByRole("button", { name: "More" });
  await more.click();
  await page.getByRole("button", { name: "Copy build code" }).click();
  await expect(page.getByText("Ahri build code copied")).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^NX1-/);
  const friend = encodeBuild({ champion: "Jinx", mode: "aram", choice: { core: "3031,3094,3036" } });
  await more.click();
  await page.getByRole("button", { name: "Paste build code" }).click();
  await page.getByRole("textbox", { name: "Build code" }).fill(friend);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect.poll(() => storeValue<unknown>(page, "(s) => s.settings.buildChoices['aram:Jinx']")).toEqual({ core: "3031,3094,3036" });
  expect(await storeValue<string>(page, "(s) => s.explore.champion")).toBe("Jinx");
});

test("streamer mode hides player names in a live game", async ({ start }) => {
  const page = await start({ settings: PLAYERS_FIRST });
  await emit(page, "client-info", { phase: "InProgress", gameMode: "KIWI", platformId: "NA1" });
  await emit(page, "live-game", liveGame());
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("Powder");
  await act(page, "updateSettings", { streamerMode: true });
  await expect(panel).not.toContainText("Powder");
  await expect(panel).not.toContainText("#NA1");
  await expect(panel).toContainText("Jinx player");
  await page.getByRole("tab", { name: "Game", exact: true }).click();
  await expect(panel).not.toContainText("Powder");
});

test("history exports as CSV and copies for a spreadsheet", async ({ start, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await start();
  const rec = { id: "e2e-1", date: "2026-11-20T21:05:00Z", champion: "Ahri", result: "Win", kills: 9, deaths: 2, assists: 11, durationSec: 1230, items: [], augments: ["Eureka"], enemies: ["Zed"], gameMode: "KIWI" };
  await act(page, "importHistory", [rec]);
  await nav(page, "Matches").click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Manage history" }).click();
  await page.getByRole("menuitem", { name: /Export CSV/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^runespike-history-\d{4}-\d\d-\d\d\.csv$/);
  const csv = await (await import("node:fs")).promises.readFile((await file.path())!, "utf8");
  expect(csv).toContain("Date,Mode,Champion,Result");
  expect(csv).toContain("ARAM: Mayhem,Ahri,Win,9,2,11");
  await page.getByRole("button", { name: "Manage history" }).click();
  await page.getByRole("menuitem", { name: /Copy for spreadsheet/ }).click();
  const tsv = await page.evaluate(() => navigator.clipboard.readText());
  expect(tsv.split("\n")[1].split("\t").slice(1, 4)).toEqual(["ARAM: Mayhem", "Ahri", "Win"]);
});

test("clearing history asks first and needs the checkbox", async ({ start }) => {
  const page = await start();
  const rec = { id: "e2e-c", date: "2026-11-20T21:05:00Z", champion: "Ahri", result: "Win", kills: 1, deaths: 1, assists: 1, durationSec: 900, items: [], augments: [], enemies: [], gameMode: "KIWI" };
  await act(page, "importHistory", [rec]);
  await nav(page, "Matches").click();
  await page.getByRole("button", { name: "Manage history" }).click();
  await page.getByRole("menuitem", { name: /Clear history/ }).click();
  const dialog = page.getByRole("alertdialog", { name: "Clear match history" });
  await expect(dialog).toContainText("can't be undone");
  const del = dialog.getByRole("button", { name: "Delete history" });
  await expect(del).toBeDisabled();
  await dialog.getByRole("checkbox").check();
  await del.click();
  await expect(dialog).toBeHidden();
  expect(await storeValue<number>(page, "(s) => s.history.length")).toBe(0);
});

test("history imports past games from the League client, and can hide them", async ({ start, context }) => {
  await context.addInitScript(() => {
    const g = (id: number, win: boolean, champ: number, mode: string) => ({ gameId: id, gameCreation: Date.parse("2026-11-20T20:00:00Z") + id * 3600_000, gameDuration: 1100, gameMode: mode, participants: [{ championId: champ, stats: { win, kills: 4, deaths: 3, assists: 9, item0: 3020, totalMinionsKilled: 30 } }] });
    (window as unknown as { __NEXIS_LCU__: unknown }).__NEXIS_LCU__ = {
      status: () => ({ connected: true }),
      matchHistory: ({ beg }: { beg: number }) => ({ games: { games: beg === 0 ? [g(1, true, 103, "KIWI"), g(2, false, 222, "ARAM")] : [] } }),
    };
  });
  const page = await start();
  await nav(page, "Matches").click();
  await page.getByRole("button", { name: "Import past games" }).click();
  await expect(page.locator(".hi-match")).toHaveCount(2);
  // Importing again adds nothing.
  await page.getByRole("button", { name: "Manage history" }).click();
  await page.getByRole("menuitem", { name: /Import past games/ }).click();
  await expect(page.getByText("No new games to import")).toBeVisible();
  expect(await storeValue<number>(page, "(s) => s.history.length")).toBe(2);
  // Champion filter.
  await page.getByRole("button", { name: /^Champion:/ }).click();
  await page.getByRole("listbox", { name: "Champion" }).getByRole("option", { name: /^Ahri/ }).click();
  await expect(page.locator(".hi-match")).toHaveCount(1);
  // Hide imported games.
  await page.getByRole("checkbox", { name: /Imported games/ }).uncheck();
  await expect(page.getByText("Your imported games are hidden")).toBeVisible();
  // Only imported games and they're hidden: one click brings them back.
  await page.getByRole("button", { name: "Show imported games" }).click();
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.locator(".hi-match")).toHaveCount(2);
});

test("augments marked in one game don't carry into the next", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await act(page, "takeAugment", "Eureka");
  expect(await storeValue<string[]>(page, "(s) => s.myAugments")).toEqual(["Eureka"]);
  await emit(page, "live-game-ended", null);
  expect(await storeValue<string[]>(page, "(s) => s.myAugments")).toEqual([]);
  // Champ select for the next game starts clean too.
  await act(page, "takeAugment", "Draw Your Sword");
  await emit(page, "client-info", { phase: "ChampSelect", gameMode: "KIWI", queueId: 2400 });
  await emit(page, "champ-select", champSelect);
  expect(await storeValue<string[]>(page, "(s) => s.myAugments")).toEqual([]);
});

test("a game closed before the end screen (Alt+F4) is recovered from the client's match history", async ({ start, context }) => {
  await context.addInitScript(() => {
    (window as unknown as { __NEXIS_LCU__: unknown }).__NEXIS_LCU__ = {
      status: () => ({ connected: true }),
      matchHistory: () => ({
        games: { games: [{ gameId: 77, gameCreation: Date.now() - 16 * 60_000, gameDuration: 905, gameMode: "KIWI", participants: [{ championId: 103, stats: { win: true, kills: 7, deaths: 2, assists: 12, item0: 3020 } }] }] },
      }),
    };
  });
  const page = await start();
  const game = liveGame();
  game.gameData.gameTime = 900;
  await emit(page, "live-game", game);
  await act(page, "takeAugment", "Eureka");
  // No GameEnd event: the game just disappears.
  await emit(page, "live-game-ended", null);
  await expect.poll(() => storeValue<number>(page, "(s) => s.history.length"), { timeout: 12_000 }).toBe(1);
  const rec = await storeValue<{ result: string; kills: number; augments: string[]; source?: string }>(page, "(s) => s.history[0]");
  expect(rec).toMatchObject({ result: "Win", kills: 7, augments: ["Eureka"] });
  expect(rec.source).toBeUndefined();
  expect(await storeValue<boolean>(page, "(s) => !!s.postGame")).toBe(true);
});

test("HUD layout per mode follows the mode switch", async ({ start }) => {
  const page = await start({ settings: { mode: "mayhem", hudPerMode: true } });
  const compact = () => storeValue<boolean>(page, "(s) => s.settings.hud.compact");
  await act(page, "updateSettings", { hud: { ...(await storeValue<Record<string, unknown>>(page, "(s) => s.settings.hud")), compact: true } });
  await act(page, "setMode", "aram");
  await expect.poll(() => storeValue<boolean>(page, "(s) => !!s.settings.hudByMode.mayhem")).toBe(true);
  await act(page, "updateSettings", { hud: { ...(await storeValue<Record<string, unknown>>(page, "(s) => s.settings.hud")), compact: false } });
  await act(page, "setMode", "mayhem");
  await expect.poll(compact).toBe(true);
  await act(page, "setMode", "aram");
  await expect.poll(compact).toBe(false);
});

test("Summoner's Rift role picker loads that role's build", async ({ start }) => {
  const page = await start();
  await openBuild(page, "Ahri");
  const role = page.getByRole("button", { name: /^Role:/ });
  await pickOption(page, "Role", "Top");
  await expect.poll(() => storeValue<string>(page, "(s) => s.settings.srRole")).toBe("top");
  await expect.poll(() => storeValue<boolean>(page, "(s) => typeof s.web.champions['sr:Ahri:top'] === 'object'")).toBe(true);
  await expect(buildOf(page).locator(".order .slot-icon").first()).toBeVisible();
  await pickOption(page, "Game mode", "ARAM");
  await expect(role).toHaveCount(0);
});

test("Guide: search opens a champion's guide, All champions goes back", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "guide");
  const search = page.getByRole("combobox", { name: "Search champions for a guide" });
  await search.fill("jinx");
  await page.keyboard.press("Enter");
  const name = page.getByRole("heading", { level: 1 });
  await expect(name).toHaveText("Jinx");
  await expect(page.getByRole("tab", { name: "How to play" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "All champions" }).click();
  await expect(name).toHaveText("Champion guides");
  await search.fill("ahri");
  await page.keyboard.press("Enter");
  await expect(name).toHaveText("Ahri");
});

test("Guide start page: full champion grid with class filter, typed filter and tiers", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "guide");
  const grid = page.getByRole("list", { name: "Champions" });
  const tiles = grid.getByRole("button");
  const total = await storeValue<number>(page, "(s) => s.data.champions.length");
  await expect(tiles).toHaveCount(total);
  await expect(tiles.filter({ hasText: /[SABCD] \d+\.\d%/ }).first()).toBeVisible();
  await pickOption(page, "Class", "Marksman");
  const marksmen = await storeValue<number>(page, "(s) => s.data.champions.filter((c) => c.tags.includes('Marksman')).length");
  await expect(tiles).toHaveCount(marksmen);
  await expect(grid.getByRole("button", { name: "Jinx guide" })).toBeVisible();
  await expect(grid.getByRole("button", { name: "Malphite guide" })).toHaveCount(0);
  await pickOption(page, "Class", "All classes");
  const search = page.getByRole("combobox", { name: "Search champions for a guide" });
  await search.fill("jinx");
  await expect(tiles.first()).toHaveAccessibleName("Jinx guide");
  await expect.poll(() => tiles.count()).toBeLessThan(total);
  await search.fill("");
  await page.getByRole("radiogroup", { name: "Sort champions" }).getByRole("radio", { name: "Name" }).click();
  await expect(tiles.first()).toHaveAccessibleName("Aatrox guide");
  const names = await tiles.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.replace(/ guide$/, "")));
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  await grid.getByRole("button", { name: "Ahri guide" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
});

test("Guide champion page: strengths, abilities, tips, best augments and the way to the build", async ({ start }) => {
  const page = await start({ settings: { mode: "mayhem" } });
  await act(page, "setExploreChampion", "Ahri");
  await act(page, "setTab", "guide");
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
  await expect(page.getByText("the Nine-Tailed Fox")).toBeVisible();
  await expect(page.locator(".ch-facts")).toContainText(/[SABCD] tier/);
  const abilities = page.getByRole("region", { name: "Abilities and skill order" });
  await expect(abilities.locator(".gd-abil")).toHaveCount(5);
  await expect(abilities).toContainText("Orb of Deception");
  await expect(abilities).toContainText("cooldown");
  await expect(page.getByText("Playing against Ahri")).toBeVisible();
  await expect(page.getByText("Strengths")).toBeVisible();
  await page.getByText("More about Ahri").click();
  await expect(page.getByText("Magic damage", { exact: true })).toBeVisible();
  await expect(page.getByText("Best augments")).toBeVisible();
  await expect(page.locator(".gd-aug").first()).toBeVisible();
  await page.getByRole("button", { name: "Full build" }).click();
  await expect(buildOf(page)).toBeVisible();
});

test("Augments: Look for next lists the best picks left per rarity", async ({ start }) => {
  const page = await start();
  await act(page, "setExploreChampion", "Ahri");
  await act(page, "setMode", "mayhem");
  await act(page, "setTab", "augments");
  const card = page.locator(".lfn-card");
  await expect(card).toBeVisible();
  await expect(card.locator(".lfn-item").first()).toBeVisible();
  const first = (await card.locator(".lfn-name").first().innerText()).trim();
  // Taking it removes it from the list.
  await act(page, "takeAugment", first);
  await expect(card.locator(".lfn-name", { hasText: new RegExp(`^${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })).toHaveCount(0);
  if (process.env.SHOT) await card.screenshot({ path: process.env.SHOT });
});

test("HUD opens a shop view while you're dead", async ({ start, context }) => {
  const page = await start({ settings: { hud: { collapsed: true } } });
  const hud = await openHud(context);
  const game = liveGame() as ReturnType<typeof liveGame> & { allPlayers: Array<Record<string, unknown>> };
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-collapsed")).toBeVisible();
  game.allPlayers[0].isDead = true;
  game.allPlayers[0].respawnTimer = 12.4;
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-dead")).toHaveText("Dead · 13s · shop now");
  // The timer counts down on its own between the game's updates (which come every ~1.5 s).
  await expect(hud.locator(".nl-dead")).toHaveText("Dead · 11s · shop now", { timeout: 3500 });
  await expect(hud.locator(".nl-collapsed")).toHaveCount(0);
  await expect(hud.locator(".nl-sec").first()).toHaveClass(/nl-sec-shop/);
  game.allPlayers[0].isDead = false;
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-dead")).toHaveCount(0);
  await expect(hud.locator(".nl-collapsed")).toBeVisible();
});

test("hover text uses the styled tip, not the plain browser tooltip", async ({ start }) => {
  const page = await start();
  await openBuild(page, "Ahri");
  await buildOf(page).getByRole("button", { name: "More" }).click();
  const share = page.getByRole("button", { name: "Copy build code" });
  await share.scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await share.hover();
  const tip = page.locator(".nx-tip");
  await expect(tip).toHaveText("Copy a code with this build's picks to share");
  await expect(share).not.toHaveAttribute("title", /.+/);
  await page.mouse.move(5, 700);
  await expect(tip).toHaveCount(0);
  await expect(share).toHaveAttribute("title", "Copy a code with this build's picks to share");
});

test("loading screen shows a game plan", async ({ start }) => {
  const page = await start();
  const game = liveGame();
  game.gameData.gameTime = 0;
  await emit(page, "live-game", game);
  const plan = page.getByRole("region", { name: "Game plan" });
  await expect(plan).toContainText("Win condition");
  await expect(page.getByRole("list", { name: "Shop tips" })).toContainText("your first power spike");
  game.gameData.gameTime = 600;
  await emit(page, "live-game", game);
  await expect(plan).toHaveCount(0);
  await emit(page, "live-game-ended", null);
  const rift = riftGame();
  rift.gameData.gameTime = 60;
  await emit(page, "live-game", rift);
  await expect(plan).toContainText("First power spike");
});

test("champ select scouts teammates when their names are visible", async ({ start }) => {
  const page = await start();
  await emit(page, "client-info", { phase: "ChampSelect", gameMode: "ARAM", queueId: 450, platformId: "NA1" });
  await emit(page, "champ-select", namedMates("VISIBLE"));
  const scouting = page.getByRole("region", { name: "Your teammates" });
  await expect(scouting.getByRole("listitem")).toHaveCount(5);
  await expect(scouting).toContainText("Powder");
  await emit(page, "champ-select", namedMates("HIDDEN"));
  await expect(scouting).toHaveCount(0);
  await expect(page.getByText("League hides teammate names in this champ select")).toBeVisible();
});

test("scouting fills recent games from the League client's match history when OP.GG has none", async ({ start, context }) => {
  await context.addInitScript(() => {
    const ids: Record<string, string> = { "Powder#NA1": "00000000-0000-0000-0000-000000000001", "Dawnbringer#NA1": "00000000-0000-0000-0000-000000000002" };
    const game = (i: number) => ({
      gameId: 100 + i,
      gameCreation: Date.now() - (i + 1) * 3_600_000,
      gameDuration: 1100,
      gameMode: "ARAM",
      queueId: 450,
      participants: [{ championId: 222, stats: { win: i % 2 === 1, kills: 6, deaths: 5, assists: 9, firstBloodKill: i < 6 } }],
    });
    const calls: string[] = [];
    (window as unknown as { __lcuCalls: string[] }).__lcuCalls = calls;
    (window as unknown as { __NEXIS_LCU__: unknown }).__NEXIS_LCU__ = {
      puuid: ({ riotId }: { riotId: string }) => {
        calls.push(`puuid ${riotId}`);
        if (!ids[riotId]) throw new Error("player not found");
        return ids[riotId];
      },
      playerHistory: ({ puuid, count }: { puuid: string; count: number }) => {
        calls.push(`history ${puuid} ${count}`);
        if (puuid.endsWith("2")) throw new Error("The League client refused the request (not authorised).");
        return { puuid, games: { games: Array.from({ length: 10 }, (_, i) => game(i)) } };
      },
    };
  });
  const page = await start();
  await emit(page, "client-info", { phase: "ChampSelect", gameMode: "ARAM", queueId: 450, platformId: "NA1" });
  await emit(page, "champ-select", namedMates("VISIBLE"));
  type P = { recent: Array<{ firstBlood?: boolean }>; recentSource?: string; source: string } | string;
  await expect.poll(() => storeValue<P>(page, '(s) => s.scout.profiles["Powder#NA1"]')).toMatchObject({ source: "lcu", recentSource: "lcu" });
  const powder = await storeValue<{ recent: Array<{ firstBlood?: boolean }> }>(page, '(s) => s.scout.profiles["Powder#NA1"]');
  expect(powder.recent).toHaveLength(10);
  await expect.poll(() => storeValue<P>(page, '(s) => s.scout.profiles["Dawnbringer#NA1"]')).toBe("error");
  await expect.poll(() => storeValue<P>(page, '(s) => s.scout.profiles["LadyOfLight#NA1"]')).toBe("error");
  await expect(page.locator(".toast, [role=alert]").filter({ hasText: /League client|not found/ })).toHaveCount(0);
  const row = page.getByRole("region", { name: "Your teammates" }).getByRole("listitem").filter({ hasText: "Powder" });
  await expect(row).toContainText("Usually gets first blood");
  await expect(row).toContainText("Rank not known");
  await expect(row).not.toContainText("Unranked");
  const calls = await page.evaluate(() => (window as unknown as { __lcuCalls: string[] }).__lcuCalls);
  expect(calls).toContain("history 00000000-0000-0000-0000-000000000001 20");
});

test("champ select shows your own record on the champions you can take", async ({ start }) => {
  const page = await start();
  const rec = (champion: string, result: string, i: number) => ({ ...oneGame(`yp-${champion}-${i}`), champion, result, gameMode: "ARAM" });
  await act(page, "importHistory", [rec("Jinx", "Win", 1), rec("Jinx", "Win", 2), rec("Jinx", "Lose", 3), rec("Lux", "Win", 4)]);
  await emit(page, "client-info", { phase: "ChampSelect", gameMode: "ARAM", queueId: 450, platformId: "NA1" });
  await emit(page, "champ-select", { ...champSelect, myTeam: champSelect.myTeam.filter((m) => m.championId !== 222), benchChampions: [{ championId: 222 }] });
  await page.getByRole("tab", { name: "Other picks" }).click();
  const jinx = page.getByRole("region", { name: "On the bench" }).getByRole("listitem").filter({ hasText: "Jinx" });
  await expect(jinx).toContainText("2W 1L for you");
});

test("Duo partners on the Rift, good teammates in Arena, from OP.GG synergies", async ({ start }) => {
  const page = await start({ settings: { mode: "arena" } });
  await openBuild(page, "Jinx");
  const mates = page.getByRole("region", { name: "Good teammates" });
  await expect(mates).toContainText("OP.GG Arena");
  await expect(mates.getByRole("listitem")).toHaveCount(6);
  const card = page.getByRole("region", { name: "Duo partners" });
  await pickOption(page, "Game mode", "Summoner's Rift");
  await pickOption(page, "Role", "Bot");
  await expect(card).toContainText("bot lane");
  await pickOption(page, "Role", "Mid");
  await expect(card).toHaveCount(0);
});

test("champion search guesses short names and typos", async ({ start }) => {
  const page = await start();
  await nav(page, "Champions").click();
  const search = page.getByRole("textbox", { name: "Search champions" });
  const first = page.getByRole("region", { name: "All champions" }).getByRole("listitem").first();
  for (const [q, name] of [["mf", "Miss Fortune"], ["tahm", "Tahm Kench"], ["yasou", "Yasuo"], ["shyv", "Shyvana"]] as const) {
    await search.fill(q);
    await expect(first).toContainText(name);
  }
});

test("Champions: type and press Enter to open one, All champions goes back to the list", async ({ start }) => {
  const page = await start();
  await nav(page, "Champions").click();
  await page.getByRole("textbox", { name: "Search champions" }).fill("tahm");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Tahm Kench" })).toBeVisible();
  await page.getByRole("button", { name: "All champions" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Champions" })).toBeVisible();
  await page.getByRole("button", { name: /^Jinx,/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Jinx" })).toBeVisible();
});

/** Pick a stage from the menu bar's Demo menu ("Off" turns the demo off). */
test("sample game: each stage through the real paths, and Off leaves nothing behind", async ({ start }) => {
  const page = await start({ settings: PLAYERS_FIRST });
  const side = page.getByRole("complementary");
  const lastChampion = await storeValue<string>(page, "(s) => s.settings.lastChampion");
  const me = page.getByRole("region", { name: "Your team", exact: true }).getByRole("listitem").filter({ hasText: "You" });

  await sampleStage(page, "Champ select");
  await expectPage(page, "Play");
  await expect(side).toContainText("Sample game");
  await expect(page.getByText("Sample, nothing reaches League")).toBeVisible();
  await expect(me).toContainText("Picking…");
  const picks = page.getByRole("region", { name: "Suggested picks" });
  await expect(picks).toBeVisible();
  const build = page.getByRole("region", { name: "Your build" });
  await expect(build).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Your teammates" }).getByRole("listitem")).toHaveCount(5);
  expect(await storeValue<string>(page, "(s) => s.demoStage")).toBe("champselect");

  const controls = (status: string) => page.getByRole("group", { name: `Demo controls. ${status}` });
  await expect(controls("Picking: nothing hovered")).toBeVisible();
  const lockIn = page.getByRole("button", { name: "Lock in" });
  const reset = page.getByRole("button", { name: "Start over" });
  await expect(lockIn).toBeDisabled();
  await expect(reset).toHaveCount(0);
  const search = page.getByRole("combobox", { name: "Hover a champion (demo)" });
  await search.fill("ornn");
  await expect(page.getByRole("option", { name: /Ornn/ })).toHaveCount(0);
  await search.fill("jinx");
  await page.keyboard.press("Enter");

  await expect(controls("Hovering Jinx")).toBeVisible();
  await expect(build).toContainText("Hovering");
  await expect(build.getByRole("heading", { name: "Jinx", exact: true })).toBeVisible();
  await expect(me.getByRole("img", { name: "Hovering, not locked in yet" })).toBeVisible();
  expect(await storeValue<unknown>(page, "(s) => ({ hover: s.champSelect.hover?.id, me: s.champSelect.me ?? null })")).toEqual({ hover: "Jinx", me: null });

  const teamBefore = await storeValue<number>(page, "(s) => s.champSelect.team.length");
  await lockIn.click();
  await expect(controls("Locked in: Jinx")).toBeVisible();
  await expect(build).toContainText("Locked in");
  await expect(me).toContainText("Jinx");
  expect(await storeValue<string>(page, "(s) => s.champSelect.me.id")).toBe("Jinx");
  expect(await storeValue<number>(page, "(s) => s.champSelect.team.length")).toBe(teamBefore + 1);
  await expect(lockIn).toHaveCount(0);
  await expect(search).toHaveCount(0);

  await reset.click();
  await expect(controls("Picking: nothing hovered")).toBeVisible();
  await expect(me).toContainText("Picking…");
  await expect(build).toHaveCount(0);
  expect(await storeValue<unknown>(page, "(s) => ({ hover: s.champSelect.hover ?? null, me: s.champSelect.me ?? null })")).toEqual({ hover: null, me: null });

  const option = picks.getByRole("listitem").first();
  const name = await storeValue<string>(page, `(s) => s.data.championsById.get("${await option.locator("[data-champion]").getAttribute("data-champion")}").name`);
  await option.getByRole("button").click();
  await expect(controls(`Hovering ${name}`)).toBeVisible();
  await lockIn.click();
  await expect(controls(`Locked in: ${name}`)).toBeVisible();

  await sampleStage(page, "Off");
  await expect(side).toContainText("League closed");
  expect(await storeValue<unknown>(page, "(s) => ({ stage: s.demoStage, cs: s.champSelect, history: s.history.length, last: s.settings.lastChampion, me: s.settings.myRiotId ?? null })")).toEqual({
    stage: null,
    cs: null,
    history: 0,
    last: lastChampion,
    me: null,
  });

  await sampleStage(page, "Loading screen");
  expect(await storeValue<unknown>(page, "(s) => s.champSelect")).toBeNull();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByRole("region", { name: "Your team", exact: true }).locator(".tm-list > li")).toHaveCount(5);
  await expect(panel.getByRole("region", { name: "Enemy team" }).locator(".tm-list > li")).toHaveCount(5);
  await expect(panel.locator(".tm-list .sc-tag").first()).toBeVisible();
  await page.getByRole("tab", { name: "Game", exact: true }).click();
  const plan = page.getByRole("region", { name: "Game plan" });
  await expect(plan).toBeVisible();

  await sampleStage(page, "In game");
  await expect(page.getByRole("button", { name: "Close sample game" })).toBeVisible();
  await expect(plan).toHaveCount(0);
  await expect(page.getByRole("article")).toHaveCount(0);

  await sampleStage(page, "Augment offer");
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(3);
  await expect(cards.filter({ hasText: /Best pick|Best of these/ })).toHaveCount(1);
  expect(await storeValue<string[]>(page, "(s) => s.offered")).toHaveLength(3);

  await sampleStage(page, "Stat Anvil offer");
  await expect(page.getByRole("region", { name: "Stat pick", exact: true }).getByRole("article")).toHaveCount(3);
  await expect(cards).toHaveCount(3);
  await expect(cards.first().getByRole("heading")).toHaveText("Attack Damage Shard");
  expect(await storeValue<string[]>(page, "(s) => s.offered")).toEqual([]);

  await sampleStage(page, "Dead / shopping");
  await expect(page.getByText(/Dead for \d+ s\. You can shop now\./)).toBeVisible();
  expect(await storeValue<Record<string, unknown>>(page, "(s) => ({ demo: s.demo, stage: s.demoStage, stats: s.statCards.length, offered: s.offered.length })")).toEqual({ demo: true, stage: "dead", stats: 0, offered: 0 });

  await sampleStage(page, "Post-game");
  const summary = page.getByRole("dialog");
  await expect(summary).toContainText("Vayne");
  await expect(summary).toContainText("Sample game. It isn't saved to your matches.");
  expect(await storeValue<number>(page, "(s) => s.history.length")).toBe(0);
  await summary.getByRole("button", { name: "Close summary" }).click();
  await expect(summary).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stage: Off" })).toBeVisible();

  await sampleStage(page, "Augment offer");
  await expect(cards).toHaveCount(3);
  await page.getByRole("button", { name: "Close sample game" }).click();
  await expect(page.getByRole("heading", { name: "Ready when you are" })).toBeVisible();
  const left = await storeValue<Record<string, unknown>>(
    page,
    "(s) => ({ demo: s.demo, stage: s.demoStage, cs: s.champSelect, offered: s.offered, stats: s.statCards, post: s.postGame, mine: s.myAugments, scout: Object.keys(s.scout.profiles).length, history: s.history.length, me: s.settings.myRiotId ?? null })",
  );
  expect(left).toEqual({ demo: false, stage: null, cs: null, offered: [], stats: [], post: null, mine: [], scout: 0, history: 0, me: null });
});

test("sample game stages work from the keyboard", async ({ start }) => {
  const page = await start();
  await openSettings(page, "Diagnostics");
  const trigger = page.getByRole("button", { name: /^Stage:/ });
  const list = page.getByRole("listbox", { name: "Stage" });
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  await expect(list.getByRole("option", { name: "Off", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(list.getByRole("option", { name: "Post-game" })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expectPage(page, "Play");
  expect(await storeValue<string>(page, "(s) => s.demoStage")).toBe("dead");
  await openSettings(page, "Diagnostics");
  await expect(trigger).toHaveAccessibleName("Stage: Dead / shopping");
});

test("a real champ select or game ends the sample game", async ({ start }) => {
  const page = await start();
  const stage = () => storeValue<string | null>(page, "(s) => s.demoStage");
  const controls = page.getByRole("group", { name: /^Demo controls/ });
  await sampleStage(page, "In game");
  await expect(page.getByRole("button", { name: "Close sample game" })).toBeVisible();
  await emit(page, "champ-select", champSelect);
  await expect.poll(stage).toBeNull();
  expect(await storeValue<boolean>(page, "(s) => s.demo")).toBe(false);
  await openSettings(page, "Diagnostics");
  await expect(page.getByRole("button", { name: /^Stage:/ })).toHaveCount(0);
  await emit(page, "champ-select", null);
  await expect(page.getByRole("button", { name: "Stage: Off" })).toBeVisible();

  await sampleStage(page, "Champ select");
  await page.getByRole("combobox", { name: "Hover a champion (demo)" }).fill("jinx");
  await page.keyboard.press("Enter");
  await expect(controls).toHaveAccessibleName("Demo controls. Hovering Jinx");
  await emit(page, "champ-select", { ...champSelect, myTeam: champSelect.myTeam.map((m) => (m.cellId === 0 ? { ...m, championId: 238 } : m)) });
  await expect.poll(stage).toBeNull();
  expect(await storeValue<string>(page, "(s) => s.champSelect.me.id")).toBe("Zed");
  await expect(page.getByRole("region", { name: "Your build" }).getByRole("heading", { name: "Zed", exact: true })).toBeVisible();
  await expect(controls).toHaveCount(0);
  await emit(page, "champ-select", null);

  await sampleStage(page, "Augment offer");
  await expect(page.getByRole("article")).toHaveCount(3);
  await emit(page, "live-game", liveGame());
  await expect.poll(stage).toBeNull();
  await expect(page.getByRole("article")).toHaveCount(0);
  await expect(page.getByRole("complementary")).toContainText("In game");
});

test("Demo: the HUD shows the dead / shopping stage", async ({ start, context }) => {
  const page = await start({ settings: { hud: { collapsed: true } } });
  const hud = await openHud(context);
  await expect(hud.locator(".nl-hud")).toHaveCount(0);
  // The main window's demo stage reaches the HUD window through its view.
  await act(page, "setDemoStage", "dead");
  await expect(hud.locator(".nl-pick")).toHaveCount(3);
  await expect(hud.locator(".nl-sec").first()).toHaveClass(/nl-sec-shop/);
  if (process.env.SHOT) await hud.screenshot({ path: process.env.SHOT });
  await act(page, "setDemoStage", null);
  await expect(hud.locator(".nl-hud")).toHaveCount(0);
  expect(await storeValue<boolean>(hud, "(s) => s.view.demo")).toBe(false);
});

test("language: Spanish translates the menus and settings", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  await page.getByRole("button", { name: "Language" }).click();
  await page.getByRole("option", { name: "Español" }).click();
  await expect(page.locator(".side-nav")).toContainText("Ajustes");
    await expect(page.locator(".view-settings")).toContainText("Mantener esta ventana encima");
  await expect(page.locator(".view-settings")).toContainText("Modo streamer");
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.getByRole("button", { name: "Idioma" }).click();
  await page.getByRole("option", { name: "English" }).click();
  await expect(page.locator(".side-nav")).toContainText("Settings");
});

test("Discord status settings: off by default, app ID validated", async ({ start }) => {
  const page = await start();
  await openSettings(page, "General");
  const general = page.locator(".sx-page.settings-general");
  const id = general.getByRole("textbox", { name: "Discord application ID" });
  await expect(id).toHaveCount(0);
  expect(await storeValue<boolean>(page, "(s) => s.settings.discord.enabled")).toBe(false);
  const status = general.getByRole("switch", { name: "Discord status" });
  await status.click();
  await expect(status).toHaveAccessibleDescription("Needs your Discord application ID below.");
  await expect(id).toHaveValue("");
  await id.fill("abc");
  await expect(general).toContainText("doesn't look like an application ID");
  await id.fill("123456789012345678");
  await id.blur();
  await expect.poll(() => storeValue<unknown>(page, "(s) => s.settings.discord")).toEqual({ enabled: true, appId: "123456789012345678" });
  await expect(status).toHaveAccessibleDescription("Shows your champion and mode on your Discord profile.");
});

test("the game mode can be fixed in Settings, and set back to Automatic", async ({ start }) => {
  const page = await start();
  await openSettings(page, "General");
  const row = page.locator(".settings-general .sg-row", { hasText: "Game mode" });
  await expect(row).toContainText("Follows the queue you're in.");
  await pickOption(page, "Game mode", "ARAM");
  expect(await storeValue<string>(page, "(s) => s.settings.mode")).toBe("aram");
  await expect(row).toContainText("Pick Automatic to follow your queue.");
  await row.getByRole("button", { name: /^Game mode:/ }).click();
  await page.getByRole("option", { name: "Automatic" }).click();
  await expect.poll(() => storeValue<string>(page, "(s) => s.settings.mode")).toBe("auto");
});

test("About: version, where it comes from and the legal notice", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  await page.locator('[data-section="about"]').click();
  const about = page.locator(".sx-page.settings-about");
  await expect(about).toContainText("Based on NexisOverlay");
  await expect(about).toContainText("Runespike isn't endorsed by Riot Games");
  await about.getByRole("button", { name: "License (MIT)" }).click();
  await expect(about).toContainText("Permission is hereby granted, free of charge");
});

test("in-game HUD follows the language", async ({ start, context }) => {
  const page = await start({ settings: { language: "es", hud: { showStats: false, showNextItem: true, showSkillOrder: true, compact: false } } });
  const hud = await openHud(context);
  await emit(page, "live-game", liveGame());
  await expect(hud.locator(".nl-hud")).toContainText(/Comprar ya|Siguiente objeto/);
});

test("Champions: '/' focuses the search, also from a champion's page", async ({ start }) => {
  const page = await start();
  await nav(page, "Champions").click();
  const search = page.getByRole("textbox", { name: "Search champions" });
  await expect(page.getByRole("button", { name: /^Jinx,/ })).toBeVisible();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  await search.fill("ahri");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
});

test("a role picked by hand doesn't leak into the next champ select (same assigned role)", async ({ start }) => {
  const page = await start({ settings: { mode: "sr" } });
  const mid = { ...champSelect, myTeam: champSelect.myTeam.map((m, i) => (i === 0 ? { ...m, assignedPosition: "middle" } : m)) };
  await emit(page, "champ-select", mid);
  await emit(page, "champ-select", null);
  await act(page, "setSrRole", "support");
  await expect.poll(() => storeValue<string>(page, "(s) => s.settings.srRole")).toBe("support");
  await emit(page, "champ-select", mid);
  await expect.poll(() => storeValue<string>(page, "(s) => s.settings.srRole")).toBe("");
});

test("Build tab: type to add enemies", async ({ start }) => {
  const page = await start();
  await act(page, "setExploreChampion", "Ahri");
  await act(page, "setTab", "build");
  const add = page.getByRole("combobox", { name: "Add an enemy champion" });
  await add.fill("zed");
  await page.keyboard.press("Enter");
  await add.fill("mf");
  await page.keyboard.press("Enter");
  await expect.poll(() => storeValue<string[]>(page, "(s) => s.explore.enemies")).toEqual(["Zed", "MissFortune"]);
});

test("Settings search finds settings across sections", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  const search = page.getByRole("textbox", { name: "Search settings" });
  await search.fill("streamer");
  await expect(page.getByText("Streamer mode", { exact: true })).toBeVisible();
  await expect(page.getByText("Start hidden in the tray", { exact: true })).toBeHidden();
  await search.fill("zzzzqq");
  await expect(page.locator(".view-settings")).toContainText("Nothing matches");
  await page.getByRole("button", { name: "Clear search" }).last().click();
  await expect(search).toHaveValue("");
  await expect(page.locator('[data-section="general"]')).toHaveAttribute("aria-selected", "true");
});

test("Screen reading: what it reads, a test and the area; the switches are on the Overlay page", async ({ start }) => {
  const page = await start({ path: "/?settings=detection" });
  await act(page, "setTab", "settings");
  await expect(page.locator('[data-section="detection"]')).toHaveAttribute("aria-selected", "true");
  const body = page.locator(".sx-page.settings-detection");
  await expect(body.getByRole("button", { name: "Run test" })).toBeVisible();
  await expect(body.getByRole("switch", { name: "Show the area in game" })).toBeVisible();
  await expect(body.getByText("Left edge", { exact: true })).toHaveCount(0);
  const adjust = body.getByRole("button", { name: "Adjust the area it reads" });
  await expect(adjust).toHaveAttribute("aria-expanded", "false");
  await adjust.click();
  await expect(body.getByText("Left edge", { exact: true })).toBeVisible();
  await expect(body.getByText("Move the grades up or down", { exact: true })).toBeVisible();
  await expect(body.getByRole("switch")).toHaveCount(1);
  await body.getByRole("button", { name: "Open Overlay" }).click();
  await expect.poll(() => storeValue<string>(page, "(s) => s.tab")).toBe("overlays");
});

test("Settings search opens folded rows, jumps to their section and points at the Overlay page", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  const search = page.getByRole("textbox", { name: "Search settings" });
  const results = page.locator(".sx-results");
  await search.fill("left edge");
  await expect(results.getByText("Left edge", { exact: true })).toBeVisible();
  await expect(results.getByText("Augment cards and the shop", { exact: true })).toBeHidden();
  await results.getByRole("button", { name: "Screen reading", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(page.locator('[data-section="detection"]')).toHaveAttribute("aria-selected", "true");
  await search.fill("discord");
  await expect(results.getByRole("switch", { name: "Discord status" })).toBeVisible();
  await search.fill("game mode");
  await expect(results.getByRole("button", { name: /^Game mode:/ })).toBeVisible();
  await search.fill("pick detection");
  await expect(results.locator(".sg-row:visible")).toHaveCount(1);
  await search.fill("shop detection");
  await results.getByRole("button", { name: "Open Overlay" }).click();
  await expect.poll(() => storeValue<string>(page, "(s) => s.tab")).toBe("overlays");
});

test("the key held for the full view takes a single key; the others need a modifier", async ({ start }) => {
  const page = await start();
  await openSettings(page, "Shortcuts");
  const row = (label: string) => page.locator(".sg-row", { hasText: label });
  await row("Hold for the full view").getByRole("button").first().click();
  await page.keyboard.press("F9");
  await expect.poll(() => storeValue<string>(page, "(s) => s.settings.hotkeyBig")).toBe("F9");
  await row("Show or hide this window").getByRole("button").first().click();
  await page.keyboard.press("j");
  await expect(page.locator(".sg-warn")).toContainText("Add Ctrl, Alt or Shift");
  await page.keyboard.press("Escape");
  expect(await storeValue<string>(page, "(s) => s.settings.hotkeyToggle")).toBe("Ctrl+Alt+N");
});

test("recording games is off until it is turned on in Diagnostics", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  await page.locator('[data-section="diagnostics"]').click();
  const record = page.getByRole("switch", { name: "Record games for testing" });
  await expect(record).toHaveAttribute("aria-checked", "false");
  await record.click();
  expect(await storeValue<boolean>(page, "(s) => s.settings.recordGames")).toBe(true);
});

test("HUD fades during play (option) and wakes when there's a reason to look", async ({ start, context }) => {
  const page = await start({ settings: { hud: { idleDim: true } } });
  const hud = await openHud(context);
  const game = liveGame() as ReturnType<typeof liveGame> & { activePlayer: Record<string, unknown> };
  game.gameData.gameTime = 600;
  game.activePlayer.currentGold = 0;
  delete game.activePlayer.abilities; // no live ability ranks: no "skill point waiting"
  await emit(page, "live-game", game);
  const wrap = hud.locator(".nl-hover");
  await expect(wrap).toHaveClass(/nl-idle/);
  // Enough gold for the next item: fully visible.
  game.activePlayer.currentGold = 5000;
  await emit(page, "live-game", game);
  await expect(wrap).not.toHaveClass(/nl-idle/);
});

test("HUD highlights the ability to level up next", async ({ start, context }) => {
  const page = await start({ settings: { hud: { showStats: false, showNextItem: true, showSkillOrder: true, compact: false } } });
  const hud = await openHud(context);
  const game = liveGame() as ReturnType<typeof liveGame> & { activePlayer: Record<string, unknown> };
  // Level 11 with 10 points spent: one point waiting.
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 1 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  // Slim (default): just the key to level.
  const skill = hud.locator(".nl-skill");
  await expect(skill).toContainText("Level up");
  await expect(skill.locator(".nl-ab-hot")).toHaveCount(1);
  await expect(skill.locator(".nl-ab")).toHaveCount(1);
  // Point spent: the skill line goes away in the slim look.
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 2 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-skill")).toHaveCount(0);
});

test("HUD Full look shows Q W E R with the next one highlighted", async ({ start, context }) => {
  const page = await start({ settings: { hud: { slim: false, showStats: false, showNextItem: true, showSkillOrder: true, compact: false } } });
  const hud = await openHud(context);
  const game = liveGame() as ReturnType<typeof liveGame> & { activePlayer: Record<string, unknown> };
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 1 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  const skill = hud.locator(".nl-skill");
  await expect(skill.locator(".nl-ab-hot")).toHaveCount(1);
  await expect(skill.locator(".nl-ab")).toHaveCount(4);
});

test("level-up arrow over League's ability bar when a point is waiting", async ({ start, context }) => {
  const page = await start({ settings: { hud: { levelArrows: true } } });
  const hud = await openHud(context);
  const game = liveGame() as ReturnType<typeof liveGame> & { activePlayer: Record<string, unknown> };
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 1 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-lvl-arrow")).toHaveCount(1);
  if (process.env.SHOT) await hud.screenshot({ path: process.env.SHOT });
  // The window can be small when the arrow first appears (the layer is still being sized): it must
  // follow the final size and sit on the ability bar, not float where the small window put it.
  for (const [w, h] of [[400, 240], [1600, 900]]) {
    await hud.setViewportSize({ width: w, height: h });
    const b = (await hud.locator(".nl-lvl-arrow").boundingBox())!;
    expect(b.y + b.height / 2).toBeGreaterThan(h * 0.9);
    expect(Math.abs(b.x + b.width / 2 - w * 0.463)).toBeLessThan(h * 0.06);
  }
  // Point spent: no arrow.
  game.activePlayer.abilities = { Q: { abilityLevel: 5 }, W: { abilityLevel: 2 }, E: { abilityLevel: 2 }, R: { abilityLevel: 2 } };
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-lvl-arrow")).toHaveCount(0);
});

// ------------------------------------------------------------------ keyboard only

/** Count `hide()` calls (Esc on the page hides the overlay; it must not when Esc closes a popup). */
async function countHides(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __hides: number; __nexis: { actions: { hide: () => void } } };
    w.__hides = 0;
    w.__nexis.actions.hide = () => void w.__hides++;
  });
  return () => page.evaluate(() => (window as unknown as { __hides: number }).__hides);
}

const oneGame = (id: string) => ({ id, date: "2026-11-20T21:05:00Z", champion: "Ahri", result: "Win", kills: 1, deaths: 1, assists: 1, durationSec: 900, items: [], augments: [], enemies: [], gameMode: "KIWI" });

test("keyboard: a dropdown opens with ↓, moves with arrows, Enter picks, Esc closes back to its button", async ({ start }) => {
  const page = await start();
  await runCommand(page, "augments");
  const hides = await countHides(page);
  const trigger = page.getByRole("button", { name: /^Game mode:/ });
  const list = page.getByRole("listbox", { name: "Game mode" });
  const option = (name: string) => list.getByRole("option").filter({ has: page.getByText(name, { exact: true }) });

  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  await expect(list).toBeVisible();
  await expect(option("Automatic")).toBeFocused();
  expect(await list.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration))).toBeLessThan(0.01);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(option("ARAM: Mayhem")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(list).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await storeValue<string>(page, "(s) => s.settings.mode")).toBe("mayhem");

  await page.keyboard.press("Enter");
  await expect(option("ARAM: Mayhem")).toBeFocused();
  await page.keyboard.press("End");
  await expect(option("Arena")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(option("Automatic")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await storeValue<string>(page, "(s) => s.settings.mode")).toBe("mayhem");
  expect(await hides()).toBe(0);
});

test("keyboard: Manage history menu moves focus in, arrows between items, Esc back to the button", async ({ start }) => {
  const page = await start();
  await act(page, "importHistory", [oneGame("e2e-k")]);
  await nav(page, "Matches").click();
  const hides = await countHides(page);
  const trigger = page.getByRole("button", { name: "Manage history" });
  const menu = page.getByRole("menu", { name: "Manage history" });
  const item = (name: RegExp) => menu.getByRole("menuitem", { name });

  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(item(/Export CSV/)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(item(/Copy for spreadsheet/)).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(item(/Clear history/)).toBeFocused(); // wraps around
  await page.keyboard.press("Home");
  await expect(item(/Export CSV/)).toBeFocused();
  await page.keyboard.press("End");
  await expect(item(/Clear history/)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");

  // ↑ on the button opens it on the last item.
  await page.keyboard.press("ArrowUp");
  await expect(item(/Clear history/)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  expect(await hides()).toBe(0);
});

test("keyboard: Clear history dialog takes focus, keeps it inside, gives it back on Esc", async ({ start }) => {
  const page = await start();
  await act(page, "importHistory", [oneGame("e2e-t")]);
  await nav(page, "Matches").click();
  const hides = await countHides(page);
  const trigger = page.getByRole("button", { name: "Manage history" });
  await trigger.focus();
  await page.keyboard.press("ArrowUp"); // opens on "Clear history"
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("alertdialog", { name: "Clear match history" });
  await expect(dialog).toBeVisible();
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const check = dialog.getByRole("checkbox");
  const del = dialog.getByRole("button", { name: "Delete history" });
  await expect(cancel).toBeFocused();
  // Delete is disabled: Tab cycles checkbox ↔ Cancel without leaving the dialog.
  await page.keyboard.press("Tab");
  await expect(check).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(check).toBeFocused();
  await page.keyboard.press("Space");
  await expect(del).toBeEnabled();
  await page.keyboard.press("Tab");
  await expect(cancel).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(del).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(check).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(await storeValue<number>(page, "(s) => s.history.length")).toBe(1);
  expect(await hides()).toBe(0);
});

test("keyboard: the champion picker takes focus, Esc closes only it", async ({ start }) => {
  const page = await start();
  const hides = await countHides(page);
  const add = page.getByRole("button", { name: "Add champion" });
  await add.focus();
  await page.keyboard.press("Enter");
  const picker = page.getByRole("dialog", { name: "Add a champion" });
  await expect(picker.getByRole("textbox", { name: "Search champion or role…" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(picker.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(picker.locator(".picker-cell").last()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await expect(add).toBeFocused();
  expect(await hides()).toBe(0);
});

test("a note on the other pages leads back to the game and stays closed once hidden", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await expectPage(page, "Play");
  const note = page.getByRole("status").filter({ hasText: "You're in a game" });
  await expect(note).toHaveCount(0);
  await nav(page, "Matches").click();
  await expect(note).toBeVisible();
  await page.getByRole("button", { name: "Go to Play" }).click();
  await expectPage(page, "Play");
  await expect(note).toHaveCount(0);
  await nav(page, "Champions").click();
  await note.getByRole("button", { name: "Hide" }).click();
  await expect(note).toHaveCount(0);
  await nav(page, "Matches").click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(note).toHaveCount(0);
});

test("History offers a link to your OP.GG profile once your Riot ID and region are known", async ({ start }) => {
  const page = await start();
  const rec = { id: "e2e-op", date: "2026-11-20T21:05:00Z", champion: "Ahri", result: "Win", kills: 9, deaths: 2, assists: 11, durationSec: 1230, items: [], augments: [], enemies: [], gameMode: "KIWI" };
  await act(page, "importHistory", [rec]);
  await nav(page, "Matches").click();
  await page.getByRole("button", { name: "Manage history" }).click();
  await expect(page.getByRole("menuitem", { name: /Copy OP\.GG link/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await emit(page, "client-info", { platformId: "NA1", phase: "InProgress" });
  await emit(page, "live-game", liveGame());
  await expect.poll(() => storeValue<string>(page, "(s) => s.settings.myRiotId")).toBe("You#NA1");
  await nav(page, "Matches").click();
  await page.getByRole("button", { name: "Manage history" }).click();
  await expect(page.getByRole("menuitem", { name: /Copy OP\.GG link/ })).toHaveCount(1);
});

test("live game: scouting tags show under players", async ({ start }) => {
  const page = await start({ settings: PLAYERS_FIRST });
  await emit(page, "live-game", liveGame());
  const recent = Array.from({ length: 10 }, (_, i) => ({ result: i < 8 ? "LOSE" : "WIN", champion: "Lux", championKey: "Lux", kills: 2, deaths: 11, assists: 4, queue: "ARAM_MAYHEM" }));
  await page.evaluate((recentGames) => {
    const w = window as unknown as { __nexis: { devHooks: { set: (p: unknown) => void } } };
    const profile = { riotId: "Powder#EUW", ranks: [], recent: recentGames, topChampions: [], source: "json" };
    w.__nexis.devHooks.set({ scout: { region: "na", profiles: { "Powder#EUW": profile } } });
  }, recent);
  const tagged = page.locator(".tm-list > li", { has: page.locator(".sc-tag") });
  await expect(tagged).toHaveCount(1);
  await expect(tagged).toContainText("Jinx");
});

test("right-click shows no browser menu, except in text fields", async ({ start }) => {
  const page = await start();
  const prevented = (target: Locator) =>
    target.evaluate((el) => {
      const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    });
  expect(await prevented(page.getByRole("navigation", { name: "Pages" }))).toBe(true);
  await nav(page, "Champions").click();
  expect(await prevented(page.getByRole("textbox", { name: "Search champions" }))).toBe(false);
});

test("augments survive a gap in the game's data (same game comes back)", async ({ start }) => {
  const page = await start();
  const game = liveGame() as ReturnType<typeof liveGame> & { allPlayers: Array<Record<string, unknown>> };
  await emit(page, "live-game", game);
  await act(page, "takeAugment", "Eureka");
  // The data drops out for a while (looks like the game ended), then the same game is back,
  // this time with the players listed in another order.
  await emit(page, "live-game-ended", null);
  expect(await storeValue<string[]>(page, "(s) => s.myAugments")).toEqual([]);
  await emit(page, "live-game", { ...game, allPlayers: [...game.allPlayers].reverse() });
  await expect.poll(() => storeValue<string[]>(page, "(s) => s.myAugments")).toEqual(["Eureka"]);
  // A poll with no enemies listed doesn't count as a new game either.
  await emit(page, "live-game", { ...game, allPlayers: game.allPlayers.filter((p) => p.team === game.allPlayers[0].team) });
  expect(await storeValue<string[]>(page, "(s) => s.myAugments")).toEqual(["Eureka"]);
});

test("tier list: clicking an augment offers 'I picked this' right next to it", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await runCommand(page, "augments");
  const chip = page.locator(".tier-chips .aug-chip").first();
  await chip.click();
  const pick = page.getByRole("menuitem", { name: "I picked this" });
  await pick.click();
  await expect(pick).toHaveCount(0);
  await expect.poll(() => storeValue<string[]>(page, "(s) => s.myAugments")).toHaveLength(1);
  await expect(page.locator(".my-aug")).toHaveCount(1);
  await expect(page.locator(".my-aug img.aug-icon, .my-aug .rar-dot")).toHaveCount(1);
  await chip.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("back-to-top button appears after scrolling down and scrolls the page up", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "guide");
  const btn = page.getByRole("button", { name: "Back to top" });
  await expect(page.getByRole("list", { name: "Champions" }).getByRole("button", { name: "Zed guide" })).toBeVisible();
  await expect(btn).toHaveCount(0);
  const content = page.getByRole("main");
  await content.evaluate((el) => el.scrollTo({ top: 1200 }));
  await expect(btn).toBeVisible();
  await btn.click();
  await expect.poll(() => content.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(btn).toHaveCount(0);
});

test("augments survive a poll that gets your team wrong (same players)", async ({ start }) => {
  const page = await start();
  const game = liveGame() as ReturnType<typeof liveGame> & { allPlayers: Array<Record<string, unknown>> };
  await emit(page, "live-game", game);
  await act(page, "takeAugment", "Eureka");
  // Every player on the other team for one poll (allies and enemies swap), then back to normal.
  const flipped = { ...game, allPlayers: game.allPlayers.map((p) => ({ ...p, team: p.team === "ORDER" ? "CHAOS" : "ORDER" })) };
  await emit(page, "live-game", flipped);
  await emit(page, "live-game", game);
  await expect.poll(() => storeValue<string[]>(page, "(s) => s.myAugments")).toEqual(["Eureka"]);
});

test("shortcuts show the Windows key as Win, not Super", async ({ start }) => {
  const page = await start({ settings: { hotkeyHud: "Super+Shift+H" } });
  await act(page, "setTab", "settings");
  await page.locator('[data-section="hotkeys"]').click();
  await expect(page.locator("kbd.kbd", { hasText: /^Win$/ }).first()).toBeVisible();
  expect(await page.locator("kbd.kbd").allTextContents()).not.toContain("Super");
});
