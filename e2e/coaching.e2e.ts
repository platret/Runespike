import type { BrowserContext, Page } from "@playwright/test";
import { act, champSelect, emit, expect, nav, riftGame, sampleStage, storeValue, test } from "./support";

const DAY = 24 * 3600_000;
const FIGHTS = { deaths: [{ t: 412, by: "Zed" }, { t: 900 }], takedowns: [300] };
const COACH = [{ t: 400, push: 25, why: ["missing"] }];

const rift = (i: number, more: object = {}) => ({
  id: `r${i}`,
  gameId: 7000 + i,
  date: new Date(Date.now() - i * DAY).toISOString(),
  champion: "Ahri",
  result: i % 2 ? "Win" : "Lose",
  kills: 5,
  deaths: 4,
  assists: 6,
  durationSec: 1800,
  items: [],
  augments: [],
  enemies: ["Zed", "Lux"],
  gameMode: "CLASSIC",
  cs: 150,
  teamKills: 20,
  patch: "16.24",
  ...more,
});
const timeline = { samples: [{ t: 0, level: 1, cs: 0, kills: 0, deaths: 0, assists: 0, itemGold: 0, teamItemGold: 0, enemyItemGold: 0 }], items: [], levels: [], fights: FIGHTS, coach: COACH };

type Calls = { __watched: Array<{ gameId: number; from?: number }>; __played: string[] };

const league = (context: BrowserContext, status: string, controls = true) =>
  context.addInitScript(
    (info) => {
      const w = window as unknown as Calls & { __NEXIS_LCU__: object };
      w.__watched = [];
      w.__NEXIS_LCU__ = { replayState: () => info, watchReplay: (args: { gameId: number; from?: number }) => void w.__watched.push(args) };
    },
    { status, controls },
  );

async function openMatch(page: Page, id: string) {
  await act(page, "setTab", "history");
  await page.locator(`[data-match="${id}"]`).click();
}

test("one goal for the next game, from your own games, and whether you made it", async ({ start }) => {
  const page = await start();
  await act(page, "importHistory", [1, 2, 3, 4].map((i) => rift(i)));
  await act(page, "setTab", "home");
  const card = page.getByRole("region", { name: "Goal for your next game" });
  await expect(card).toHaveCount(0);

  await act(page, "importHistory", [rift(5, { cs: 180, goal: { kind: "cs", target: 5.4 } }), rift(6, { goal: { kind: "cs", target: 5.4 } })]);
  await expect(card).toContainText("5.6 CS a minute");
  await expect(card).toContainText("You average 5.2 over your last 6 games");
  await expect(card).toContainText("Reached in 1 of 2");

  await card.getByRole("combobox").or(card.getByRole("button")).first().click();
  await page.getByRole("option", { name: "Fewer deaths" }).click();
  await expect(card).toContainText("At most 3 deaths");
  expect(await storeValue<string>(page, "(s) => s.settings.goal")).toBe("deaths");

  await openMatch(page, "r5");
  await expect(page.locator(".ng-check")).toHaveAttribute("data-met", "true");
  await expect(page.locator(".ng-check")).toContainText("Goal reached5.4 CS a minuteThis game: 6.0");
});

test("a death opens the replay just before it", async ({ start, context }) => {
  await league(context, "download", false);
  const page = await start();
  await act(page, "importHistory", [rift(1, { timeline })]);
  await openMatch(page, "r1");
  const deaths = page.getByRole("region", { name: "Your deaths" });
  await expect(deaths.getByRole("listitem")).toHaveCount(2);
  await expect(deaths.getByRole("listitem").first()).toContainText("6:52");
  await expect(deaths.getByRole("listitem").first()).toContainText("Killed by Zed");
  await expect(deaths.getByRole("listitem").first()).toContainText("The coach said freeze, 75%");
  await expect(deaths.getByRole("listitem").nth(1)).toContainText("Tower, minions or monsters");
  await expect(deaths).toContainText("this turns on League's own replay controls");
  await deaths.getByRole("button", { name: "Watch your death at 6:52" }).click();
  await expect(page.getByText("Opening the replay. It jumps to 6:37")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as Calls).__watched)).toEqual([{ gameId: 7001, from: 397 }]);
  await expect(deaths).not.toContainText("this turns on League's own replay controls");
});

test("no replay buttons when the replay is gone, a hint when League is closed", async ({ start, context }) => {
  await league(context, "gone");
  const page = await start();
  await act(page, "importHistory", [rift(1, { timeline }), rift(2)]);
  await openMatch(page, "r1");
  const deaths = page.getByRole("region", { name: "Your deaths" });
  await expect(deaths.getByRole("listitem")).toHaveCount(2);
  await expect(deaths.getByRole("button")).toHaveCount(0);
  await page.evaluate(() => Object.assign((window as unknown as { __NEXIS_LCU__: object }).__NEXIS_LCU__, { replayState: () => ({ status: "offline", controls: true }) }));
  await page.getByRole("button", { name: "Back to matches" }).click();
  await openMatch(page, "r2");
  await expect(page.locator(".pf-match")).toBeVisible();
  await expect(deaths).toHaveCount(0);
  await page.getByRole("button", { name: "Back to matches" }).click();
  await openMatch(page, "r1");
  await expect(deaths).toContainText("Open League to watch these moments in the replay.");
});

test("voice is silent until you turn it on, then says an objective once", async ({ start, context }) => {
  await context.addInitScript(() => {
    const w = window as unknown as Calls & { __NEXIS_CLIP__: (clip: string) => boolean };
    w.__played = [];
    w.__NEXIS_CLIP__ = (clip) => w.__played.push(clip) > 0;
  });
  const page = await start();
  const said = () => page.evaluate(() => (window as unknown as Calls).__played);
  const at = async (time: number) => {
    const game = riftGame();
    game.gameData.gameTime = time;
    game.activePlayer.currentGold = 0;
    await emit(page, "live-game", game);
    await page.waitForTimeout(150);
  };
  await at(242);
  await at(245);
  expect(await said()).toEqual([]);

  await act(page, "setTab", "overlays");
  const row = page.locator('.ov-item[data-overlay="voice"]');
  await row.getByRole("switch").first().click();
  expect(await storeValue<boolean>(page, "(s) => s.settings.voice.on")).toBe(true);
  await at(247);
  await at(257);
  await at(262);
  expect(await said()).toEqual(["en/dragon-60"]);

  if ((await row.locator("button[aria-expanded]").getAttribute("aria-expanded")) !== "true") await row.locator("button[aria-expanded]").click();
  await row.getByRole("button", { name: "Play" }).click();
  await expect.poll(said).toEqual(["en/dragon-60", "en/dragon-60"]);
});

test("the match window compares the two bot lanes once all four are known", async ({ start, context }) => {
  const page = await start({ settings: { favorites: ["Vayne"] } });
  const board = await context.newPage();
  await board.setViewportSize({ width: 1240, height: 860 });
  await board.goto("/?view=board");
  await expect(board.locator(".board")).toBeVisible();
  await sampleStage(page, "Champ select");
  await expect(board.getByRole("heading", { name: "Champ select" })).toBeVisible();
  const lane = board.getByRole("region", { name: "Bot lane, two against two" });
  await act(page, "demoHover", "Vayne");
  await act(page, "demoLockIn");
  await expect(lane).toBeVisible();
  await expect(lane.locator(".bl-plan")).toContainText("Nautilus starts their fights");
  await expect(lane.locator(".bl-rates li").first()).toContainText("Vayne against Jinx");
  await emit(page, "champ-select", { ...champSelect, benchEnabled: false, benchChampions: [] });
});

test("the coach's learning can be switched off", async ({ start }) => {
  const page = await start();
  await nav(page, "Overlay").click();
  const row = page.locator('.ov-item[data-overlay="coach"]');
  await row.locator("button[aria-expanded]").click();
  await expect(row).toContainText("Starts after 5 Rift games with the coach on, 0 so far");
  await row.getByRole("switch", { name: "Learn from my games" }).click();
  expect(await storeValue<boolean>(page, "(s) => s.settings.coachLearns")).toBe(false);
});
