import type { BrowserContext, Locator, Page } from "@playwright/test";
import { act, arenaGame, champSelect, emit, expect, liveGame, riftGame, sampleStage, storeValue, test } from "./support";

async function openBoard(context: BrowserContext): Promise<Page> {
  const board = await context.newPage();
  await board.setViewportSize({ width: 1240, height: 860 });
  await board.goto("/?view=board");
  await expect(board.locator(".board")).toBeVisible();
  return board;
}

const team = (board: Page, name: "Your team" | "Enemy team") => board.getByRole("region", { name, exact: true });
const noSideScroll = (board: Page) => board.evaluate(() => document.querySelector(".bd-body")!.scrollWidth <= document.querySelector(".bd-body")!.clientWidth);

test("Match window waits, then shows both teams and the best picks in champ select", async ({ start, context }) => {
  const page = await start({ settings: { favorites: ["Vayne", "Nilah"] } });
  const board = await openBoard(context);
  await expect(board.locator(".bd-note")).toHaveText("Both teams show here when champ select starts.");

  await sampleStage(page, "Champ select");
  await expect(board.getByRole("heading", { name: "Champ select" })).toBeVisible();
  await expect(board.getByText("You: ADC")).toBeVisible();
  await expect(team(board, "Your team").locator(".pc")).toHaveCount(5);
  await expect(team(board, "Enemy team").locator(".pc")).toHaveCount(5);
  await expect(team(board, "Enemy team")).toContainText("Nautilus");
  await expect(team(board, "Enemy team")).toContainText("Not picked yet");
  await expect(team(board, "Enemy team").locator(".bd-ban")).toHaveCount(5);
  await expect(team(board, "Your team").locator(".pc-form")).toHaveCount(5);
  await expect(team(board, "Your team").locator(".pc-ring")).toHaveCount(5);
  await expect(team(board, "Your team").locator(".pc").first()).toContainText("Last 12 h: 1W 4L");
  await expect(team(board, "Your team").locator(".pc").first()).toContainText("Main role Top");
  await expect(team(board, "Enemy team").locator(".pc.is-lane")).toContainText("Your best counters");
  await expect(team(board, "Enemy team").locator(".pc.is-lane li")).toHaveCount(3);
  await expect(team(board, "Enemy team").locator(".pc.is-lane li").first()).toContainText("Kog'Maw");
  await expect(team(board, "Enemy team").locator(".pc").nth(1)).toContainText("Best against Vi");

  const picks = board.getByRole("region", { name: "Best ADC picks" });
  await expect(picks).toContainText("Against Jinx and the rest of their team");
  await expect(picks.locator(".bd-pick").first()).toContainText("%");
  await expect(picks).toContainText("vs Jinx");
  await expect(picks.locator(".bd-pick").filter({ hasText: "games" }).first()).toBeVisible();
  await expect(picks.getByText("Kai'Sa", { exact: true })).toHaveCount(0);
  await expect(picks.getByText("Jinx", { exact: true })).toHaveCount(0);

  await act(page, "demoHover", "Vayne");
  await act(page, "demoLockIn");
  await expect(board.locator(".bl-rates li").first()).toHaveText(/Vayne against Jinx49\.7%/);
  await expect(board.locator(".bd-lane")).toHaveCount(0);
  await expect(board.locator(".bd-kit")).toContainText("Runes");
  await expect(picks).toHaveCount(0);
  const top = async (region: Locator) => (await region.boundingBox())!.y;
  const build = board.getByRole("region", { name: "Vayne builds" });
  expect(await top(team(board, "Enemy team"))).toBeGreaterThan(await top(team(board, "Your team")));
  expect(await top(build)).toBeGreaterThan(await top(team(board, "Enemy team")));
  const draft = board.getByRole("region", { name: "Your team against theirs" });
  await expect(draft.locator(".dr-phases li")).toHaveText([/Early game/, /Mid game/, /Late game/]);
  await expect(draft.getByRole("img", { name: /^Frontline: you \d+%, them \d+%$/ })).toBeVisible();
  expect(await top(draft)).toBeGreaterThan(await top(build));
  expect(await noSideScroll(board)).toBe(true);
});

test("Match window follows the game: ranks on the loading screen, then live numbers", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  await sampleStage(page, "Loading screen");
  await expect(team(board, "Enemy team")).toContainText("Level 277");
  await expect(team(board, "Enemy team")).toContainText("Platinum II");
  await expect(board.getByRole("tab", { name: /Players/ })).toHaveAttribute("aria-selected", "true");
  await expect(board.locator(".bd-status")).toHaveCount(0);

  await sampleStage(page, "In game");
  await expect(board.locator(".bd-clock")).toHaveText("19:44");
  await expect(board.locator(".bd-timers")).toContainText("Baron");
  await expect(board.locator(".bd-timers")).toContainText("0:16");
  await expect(board.locator(".bd-lanes tbody tr")).toHaveCount(5);
  await expect(board.locator(".bd-lanes .is-mine")).toContainText("ADC");
  const gold = board.getByRole("region", { name: "Lanes and gold" });
  await expect(gold.locator(".bd-lanes")).toBeVisible();
  await expect(gold.locator(".bd-graph")).toBeVisible();
  await expect(board.locator(".bd-kit dt")).toHaveText(["Boots", "After the core", "Max first"]);
  const top = async (region: Locator) => (await region.boundingBox())!.y;
  const [doing, counter] = [board.locator(".bv-card"), board.locator(".bd-counter")];
  expect(await top(counter)).toBeGreaterThan(await top(doing));
  expect(await top(gold)).toBeGreaterThan(await top(counter));
  await board.locator(".bd-plot").hover({ position: { x: 20, y: 40 } });
  await expect(board.locator(".bd-cross")).toHaveCount(1);
  expect(await noSideScroll(board)).toBe(true);
});

test("Match window has a page for your match and one for the players", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  const tab = (name: RegExp) => board.getByRole("tab", { name });
  await sampleStage(page, "In game");
  await expect(tab(/Your match/)).toHaveAttribute("aria-selected", "true");

  const doing = board.getByRole("region", { name: "How you're doing" });
  await expect(doing).toContainText("3,200 gold ahead of Jinx");
  await expect(doing.locator("tbody tr")).toHaveCount(5);
  await expect(doing).not.toContainText("–");
  await expect(doing.locator('[data-stat="kp"]')).toContainText("60%");
  await expect(doing.locator('[data-stat="csm"] td')).toHaveCount(4);

  await tab(/Players/).click();
  await expect(doing).toHaveCount(0);
  const enemies = team(board, "Enemy team");
  await expect(enemies.locator(".pc")).toHaveCount(5);
  await expect(enemies.locator(".pc-mastery").nth(3)).toHaveText("28590k");
  await expect(enemies.locator(".pc-live")).toHaveCount(5);
  await expect(enemies.locator(".pc > header .bd-dim").first()).toHaveText("Level 198");
  await expect(enemies.locator(".pc-face > i")).toHaveText(["13", "12", "14", "11", "10"]);
  await expect(enemies.locator(".pc-mains")).toHaveCount(5);
  await expect(enemies.locator(".pf-party")).toHaveText([/Duo · Nautilus/, /Duo · Jinx/]);
  await expect(enemies.locator(".pc").first().locator(".pc-tag").first()).toHaveText("Dies a lot");
  await expect(enemies.locator(".pc-ring").first()).toContainText("20%");
  await expect(enemies.locator(".pc").first().locator(".pc-tag")).toHaveCount(4);
  await enemies.locator(".pc").first().getByLabel("2 more").focus();
  await expect(board.getByRole("tooltip").locator("strong")).toHaveCount(2);
  expect(await noSideScroll(board)).toBe(true);

  await emit(board, "board-page", { page: "match", pressed: true });
  await expect(tab(/Your match/)).toHaveAttribute("aria-selected", "true");
  await board.setViewportSize({ width: 820, height: 560 });
  expect(await noSideScroll(board)).toBe(true);
  await tab(/Players/).click();
  expect(await noSideScroll(board)).toBe(true);
});

test("Players are looked up when the app starts in the middle of a game, even without a known region", async ({ start, context }) => {
  await context.addInitScript(() => {
    const game = (i: number) => ({
      gameId: 100 + i,
      gameCreation: Date.now() - (i + 1) * 3_600_000,
      gameDuration: 1500,
      gameMode: "CLASSIC",
      queueId: 420,
      participants: [{ participantId: 1, championId: 222, stats: { win: i % 2 === 0, kills: 6, deaths: 5, assists: 9 }, timeline: { lane: "BOTTOM", role: "CARRY" } }],
    });
    (window as unknown as { __NEXIS_LCU__: unknown }).__NEXIS_LCU__ = {
      state: () => ({ client: { phase: "InProgress", gameMode: "CLASSIC", queueId: 420, region: null, platformId: null }, champSelect: null }),
      puuid: () => "00000000-0000-0000-0000-000000000001",
      playerHistory: () => ({ games: { games: Array.from({ length: 10 }, (_, i) => game(i)) } }),
      player: () => ({ level: 321, icon: 29, queues: [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", division: "II", leaguePoints: 40 }], mastery: [{ championId: 222, championLevel: 12, championPoints: 150_000 }, { championId: 99, championLevel: 5, championPoints: 30_000 }] }),
    };
  });
  const page = await start();
  const board = await openBoard(context);
  await emit(page, "live-game", riftGame());
  await board.getByRole("tab", { name: /Players/ }).click();
  const enemies = team(board, "Enemy team");
  await expect(enemies.locator(".pc > header .bd-dim")).toHaveText(Array(5).fill("Level 321"));
  await expect(enemies.locator(".pc-mains .pf-main")).toHaveCount(10);
  await expect(enemies.locator(".pc-rank b").first()).toHaveText("Gold II");
});

test("Match window goes back to waiting when the match ends, and hides names for streamers", async ({ start, context }) => {
  const page = await start({ settings: { streamerMode: true } });
  const board = await openBoard(context);
  await emit(page, "live-game", liveGame());
  await board.getByRole("tab", { name: /Players/ }).click();
  await expect(board.locator(".pc")).not.toHaveCount(0);
  await expect(board.locator(".bd-name .bd-dim")).toHaveCount(0);
  await emit(page, "live-game-ended", null);
  await expect(board.locator(".bd-note.is-idle")).toBeVisible();
});

test("Match window opened late gets the whole picture, and fits a narrow window", async ({ start, context }) => {
  const page = await start();
  await sampleStage(page, "Champ select");
  const board = await openBoard(context);
  await expect(board.locator(".pc")).toHaveCount(10);
  await board.setViewportSize({ width: 820, height: 560 });
  expect(await noSideScroll(board)).toBe(true);
});

test("Match window tells how to counter each enemy, starting with the lane opponent", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  const counter = (name: string) => board.getByRole("region", { name: `How to counter ${name}` });
  const face = (name: string) => board.locator(".bd-counter").getByRole("button", { name, exact: true });
  const fits = async () => {
    for (const size of [
      { width: 820, height: 560 },
      { width: 1240, height: 860 },
    ]) {
      await board.setViewportSize(size);
      await expect.poll(() => noSideScroll(board)).toBe(true);
    }
  };

  await sampleStage(page, "Champ select");
  await expect(counter("Jinx")).toContainText("Lane opponent");
  await expect(face("Jinx")).toHaveAttribute("aria-pressed", "true");
  await expect(board.locator(".bd-rest li")).toHaveCount(3);
  await fits();

  await face("Nautilus").click();
  await expect(counter("Nautilus")).not.toContainText("Lane opponent");
  await expect(face("Nautilus")).toHaveAttribute("aria-pressed", "true");
  await act(page, "demoHover", "Vayne");
  await expect(counter("Nautilus")).toContainText("Your Q:");
  await board.locator(".bd-rest button").filter({ hasText: "Jinx" }).click();
  await expect(counter("Jinx")).toBeVisible();

  await sampleStage(page, "In game");
  await expect(board.locator(".bd-counter")).toHaveAttribute("aria-label", "How to counter Jinx");
  await expect(board.locator(".bd-rest li")).toHaveCount(4);
  await fits();
});

test("Match window says what to buy next, how often it wins and what else works, only during a game", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  const buy = board.getByRole("region", { name: "Buy next" });
  await sampleStage(page, "Champ select");
  await expect(board.locator(".bd-counter")).toBeVisible();
  await expect(buy).toHaveCount(0);

  await sampleStage(page, "In game");
  await expect(buy.locator(".bn-top li")).toHaveCount(3);
  await expect(buy.locator(".bn-rate b").first()).toHaveText(/^\d+\.\d%$/);
  await expect(buy.locator(".bn-more li")).toHaveCount(3);
  await expect(buy.locator(".bs strong")).toHaveText(["Lost Chapter", "Malignance"]);
  const names = await buy.locator(".bn-name strong").allInnerTexts();
  await expect(page.getByRole("region", { name: "Buy next" }).getByRole("heading", { level: 3 })).toHaveText(names);
});

test("Builds can be switched in the match window, in champ select and with the shortcut", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  await sampleStage(page, "Champ select");
  await act(page, "demoHover", "MissFortune");
  await act(page, "demoLockIn");
  const cards = board.getByRole("radiogroup", { name: "Miss Fortune builds" }).getByRole("radio");
  await expect(cards.first()).toContainText("Most played");
  await expect(cards.first()).toHaveAttribute("aria-checked", "true");
  await expect(cards.filter({ hasText: "vs Jinx" })).toHaveCount(2);

  await cards.filter({ hasText: "vs Jinx" }).first().click();
  await expect(cards.nth(1)).toHaveAttribute("aria-checked", "true");
  await expect(board.locator(".bc-note").first()).toHaveText("OP.GG · Patch 26.24");
  await expect(board.locator(".bd-kit")).toContainText("After the core");
  const inApp = page.getByRole("radiogroup", { name: "Miss Fortune builds" }).getByRole("radio");
  await expect(inApp.nth(1)).toHaveAttribute("aria-checked", "true");

  await emit(page, "cycle-build", 1);
  await expect(cards.nth(2)).toHaveAttribute("aria-checked", "true");
  await emit(page, "cycle-build", -1);
  await emit(page, "cycle-build", -1);
  await expect(cards.first()).toHaveAttribute("aria-checked", "true");
  expect(await noSideScroll(board)).toBe(true);
});

test("roles and ranks carry League's icons, and drawn ones when those can't load", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  await sampleStage(page, "Loading screen");
  const mine = team(board, "Your team");
  await expect(mine.locator("header img.role-icon")).toHaveCount(5);
  await expect(mine.locator('header img.role-icon[src$="/position-utility.svg"]')).toHaveCount(1);
  await expect(mine.locator("img.rank-crest")).toHaveCount(5);
  await expect(mine.locator('img.rank-crest[src*="/gold.png"]').first()).toBeVisible();

  await context.route(/position-|shared-components/, (route) => route.abort());
  await board.reload();
  await expect(mine.locator("header svg.role-icon")).toHaveCount(5);
  await expect(mine.locator("svg.rank-crest")).toHaveCount(5);
  await expect(board.locator("img.role-icon, img.rank-crest")).toHaveCount(0);
});

const client = (gameMode: string, mapId: number) => ({ phase: "ChampSelect", gameMode, queueId: 1, mapId, region: "EUW", platformId: "EUW1" });

test("Match window compares the bench and trades with your pick in ARAM and Mayhem", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  for (const mode of ["KIWI", "ARAM"]) {
    await emit(page, "client-info", client(mode, 12));
    await emit(page, "champ-select", champSelect);
    const swaps = board.getByRole("region", { name: "Keep or swap" });
    await expect(swaps.locator(".bd-swap")).toHaveCount(8);
    await expect(swaps.locator(".bd-swap.is-mine")).toContainText("Ahri");
    await expect(swaps.locator(".bd-swap.is-mine")).toContainText("Your pick");
    await expect(swaps.locator(".bd-cols")).toContainText("vs Ahri");
    await expect(swaps).toContainText("On the bench");
    await expect(swaps).toContainText("On your team");
    await expect(swaps.locator(".draft-advice")).toBeVisible();
    expect(await noSideScroll(board)).toBe(true);
    await emit(page, "champ-select", null);
  }
});

test("Match window says what to buy next in Mayhem", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  await emit(page, "live-game", liveGame());
  const buy = board.getByRole("region", { name: "Buy next" });
  await expect(buy.locator(".bn-top li")).toHaveCount(3);
  await expect(buy.locator(".bs li").first()).toBeVisible();
  await expect(board.locator(".bv-card")).toHaveCount(0);
});

test("Arena: your two teammates, no empty bar, items to buy without win rates", async ({ start, context }) => {
  const page = await start();
  const board = await openBoard(context);
  await emit(page, "client-info", client("CHERRY", 30));
  const picking = (mine: number) => emit(page, "champ-select", { ...champSelect, myTeam: [{ cellId: 0, championId: mine }, { cellId: 1, championId: 222 }, { cellId: 2, championId: 89 }], benchChampions: [], benchEnabled: false });
  await picking(0);
  const best = board.getByRole("region", { name: "Best picks" });
  await expect(best).toContainText("The strongest champions in Arena this patch.");
  await expect(best.locator("ol").first().locator(".bd-pick")).toHaveCount(8);
  await picking(103);
  await expect(best).toHaveCount(0);
  await emit(page, "champ-select", null);

  await emit(page, "live-game", arenaGame());
  await expect(board.locator(".bd-status")).toHaveCount(0);
  const buy = board.getByRole("region", { name: "Buy next" });
  await expect(buy.locator(".bn-top li").first()).toBeVisible();
  await expect(buy.locator(".bn-rate")).toHaveCount(0);
  await expect(board.getByText("What to avoid from the other teams")).toBeVisible();
  await board.getByRole("tab", { name: /Players/ }).click();
  await expect(team(board, "Your team").locator(".pc")).toHaveCount(3);
  await expect(board.getByRole("region", { name: "Enemies" }).locator(".pc")).toHaveCount(14);
  expect(await noSideScroll(board)).toBe(true);

  await page.getByRole("tab", { name: "Build and runes" }).click();
  await expect(page.getByRole("region", { name: "Good teammates" }).getByText("On your team")).toHaveCount(2);
});

test("Special modes use the map's builds, not those of the last mode played", async ({ start }) => {
  const page = await start({ settings: { lastMode: "mayhem" } });
  const mode = () => page.locator(".page-head, header").filter({ hasText: "Champ select" }).first();
  await emit(page, "client-info", client("URF", 11));
  await emit(page, "champ-select", { ...champSelect, benchChampions: [], benchEnabled: false });
  await expect(mode()).toContainText("Summoner's Rift");
  await emit(page, "client-info", client("BRAWL", 35));
  await expect(mode()).toContainText("ARAM");
  expect(await storeValue(page, "(s) => s.settings.lastMode")).toBe("mayhem");
});

test("Match window compares you with your usual pace on the champion", async ({ start, context }) => {
  const page = await start();
  const samples = Array.from({ length: 60 }, (_, i) => ({ t: (i + 1) * 30, level: 1, cs: (i + 1) * 3, kills: 0, deaths: 0, assists: 0, itemGold: (i + 1) * 200, teamItemGold: 0, enemyItemGold: 0 }));
  const games = [1, 2, 3].map((i) => ({ id: `p${i}`, date: `2026-01-0${i}T12:00:00Z`, champion: "Vayne", result: "Win", kills: 5, deaths: 3, assists: 5, durationSec: 1800, items: [], augments: [], enemies: [], gameMode: "CLASSIC", timeline: { samples, items: [], levels: [] } }));
  const board = await openBoard(context);
  await sampleStage(page, "In game");
  await expect(board.locator(".bd-graph")).toContainText("Item gold lead");
  await expect(board.getByRole("radiogroup", { name: "Graph" })).toHaveCount(0);

  await act(page, "importHistory", games);
  await board.getByRole("radio", { name: "Your CS" }).click();
  await expect(board.locator(".bd-graph")).toContainText("Usually 117");
  await expect(board.locator(".bd-graph")).toContainText("your last 3 games on this champion");
  await board.getByRole("radio", { name: "Your item gold" }).click();
  await expect(board.locator(".bd-graph")).toContainText("Usually 7,800");
});
