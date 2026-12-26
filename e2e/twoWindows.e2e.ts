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

test("the main window goes back to Home when champ select turns into a game", async ({ start, context }) => {
  await secondScreen(context);
  const page = await start();
  await emit(page, "champ-select", champSelect);
  await expect.poll(() => storeValue<string>(page, "(s) => s.tab")).toBe("live");
  await emit(page, "live-game", riftGame());
  await expect.poll(() => storeValue<string>(page, "(s) => s.tab")).toBe("home");
});

test("another champion can be looked up during a game without touching the game", async ({ start, context }) => {
  await secondScreen(context);
  const page = await start();
  await emit(page, "live-game", riftGame());
  await nav(page, "Champions").click();
  await expect(heading(page)).toHaveText("Ahri");
  await page.getByRole("button", { name: "All champions" }).click();
  await expect(page.getByRole("tab", { name: "Tier list" })).toBeVisible();

  await act(page, "setExploreChampion", "Jinx");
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
