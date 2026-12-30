import type { BrowserContext, Page } from "@playwright/test";
import { act, champSelect, emit, expect, nav, riftGame, storeValue, test } from "./support";

const secondScreen = (context: BrowserContext) => context.addInitScript(() => void Object.assign(window, { __NEXIS_SECOND_SCREEN__: true }));
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const status = (page: Page) => page.getByRole("button", { name: /In game/ });

test("with two monitors a game leaves the main window alone", async ({ start, context }) => {
  await secondScreen(context);
  const page = await start();
  await emit(page, "live-game", riftGame());
  await expect(status(page)).toBeVisible();
  expect(await storeValue<string>(page, "(s) => s.tab")).toBe("home");
  await expect(page.locator(".live-game")).toHaveCount(0);
  await expect(page.locator(".live-banner")).toHaveCount(0);

  await nav(page, "Champions").click();
  await nav(page, "Play").click();
  await expect(page.locator(".live-game")).toHaveCount(0);

  await status(page).click();
  await expect(page.locator(".live-game")).toBeVisible();
  await emit(page, "live-game", riftGame());
  await expect(page.locator(".live-game")).toBeVisible();
  await nav(page, "Play").click();
  await expect(page.locator(".live-game")).toHaveCount(0);
});

test("champ select leaves the main window alone too, and is one click away", async ({ start, context }) => {
  await secondScreen(context);
  const page = await start();
  const tab = () => storeValue<string>(page, "(s) => s.tab");
  await emit(page, "champ-select", champSelect);
  const picking = page.getByRole("button", { name: /Champ select/ });
  await expect(picking).toBeVisible();
  expect(await tab()).toBe("home");
  await act(page, "setExploreChampion", "Jinx");
  await nav(page, "Champions").click();
  await expect(heading(page)).toHaveText("Jinx");
  await picking.click();
  await expect(page.getByRole("heading", { name: "Champ select" })).toBeVisible();
  await emit(page, "live-game", riftGame());
  await nav(page, "Play").click();
  await expect.poll(tab).toBe("home");
});

test("after locking in, the game window shows what to buy right under both teams", async ({ start, context }) => {
  await secondScreen(context);
  const page = await start({ settings: { leagueImport: { runes: true, itemSets: true, auto: false } } });
  const board = await context.newPage();
  await board.goto("/?view=board");
  await emit(page, "champ-select", champSelect);
  const build = board.locator(".bd-builds");
  await expect(build).toContainText("Boots");
  await expect(build.getByRole("button", { name: "Import runes and items" })).toBeVisible();
  const order = await board.locator(".bd-teams > *").evaluateAll((all) => all.map((el) => el.className));
  expect(order.findIndex((c) => c.includes("bd-builds"))).toBe(2);
  await expect(board.getByRole("heading", { name: /^Best .* picks$/ })).toHaveCount(0);
  await build.getByRole("button", { name: "Import runes and items" }).click();
  await expect(build.getByRole("button", { name: "Couldn't import to League" })).toBeVisible();
  await expect(build.getByRole("button", { name: "Import runes and items" })).toBeVisible();
});

test("another champion can be looked up during a game without touching the game", async ({ start, context }) => {
  await secondScreen(context);
  const page = await start();
  await emit(page, "live-game", riftGame());
  await nav(page, "Champions").click();
  await expect(heading(page)).toHaveText("Ahri");
  await page.getByRole("button", { name: "All champions" }).click();
  await expect(page.getByRole("radiogroup", { name: "View" })).toBeVisible();

  await page.getByRole("button", { name: /^Jinx,/ }).click();
  await expect(heading(page)).toHaveText("Jinx");
  await page.getByRole("button", { name: "Role" }).or(page.getByRole("combobox", { name: "Role" })).first().click();
  await page.getByRole("option", { name: "Support" }).click();

  const later = riftGame();
  later.gameData.gameTime += 30;
  await emit(page, "live-game", later);
  await expect(heading(page)).toHaveText("Jinx");
  expect(await storeValue<string[]>(page, "(s) => [s.live.me.champion.id, s.explore.champion, s.settings.srRole, s.lookup.role]")).toEqual(["Ahri", "Ahri", "", "support"]);
});

test("with one monitor the Play page still turns into the game, and lookups work there too", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", riftGame());
  await expect(page.locator(".live-game")).toBeVisible();
  await act(page, "setExploreChampion", "Jinx");
  await nav(page, "Champions").click();
  await expect(heading(page)).toHaveText("Jinx");
  await act(page, "setExploreChampion", "Ahri");
  await expect(heading(page)).toHaveText("Ahri");
});
