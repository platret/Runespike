// Main window quality of life: the last page and sections come back after a restart (and a game
// starting still takes over), the app copes offline, "?" lists the shortcuts, and pages that need
// live stats say how to turn them on.

import type { Page } from "@playwright/test";
import { act, champSelect, emit, expect, expectPage, liveGame, nav, openSettings, ready, runCommand, storeValue, test } from "./support";

/** Every external host fails as if the network were down (`keep` = still served from fixtures). */
const goOffline = (page: Page, keep?: RegExp) =>
  page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => (keep?.test(route.request().url()) ? route.fallback() : route.abort("internetdisconnected")));

test("the last page and sections come back after a restart", async ({ start }) => {
  const page = await start({ settings: { lastChampion: "Ahri", mode: "mayhem" } });
  const sections = page.getByRole("tablist", { name: "Champion sections" });
  const tierList = page.getByRole("heading", { level: 1, name: "Tier list" });
  await nav(page, "Champions").click();
  await sections.getByRole("tab", { name: "Augments" }).click();
  await openSettings(page, "Shortcuts");
  await act(page, "setProfileTab", "form");
  await runCommand(page, "tier list");
  await expect(tierList).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexis:ui.json"))).toContain('"tab":"tiers"');

  await page.reload();
  await ready(page);
  await expect(tierList).toBeVisible();
  expect(await storeValue<string>(page, "(s) => s.profileTab")).toBe("form");
  await runCommand(page, "champions");
  await expect(sections.getByRole("tab", { name: "Augments" })).toHaveAttribute("aria-selected", "true");
  await nav(page, "Settings").click();
  await expect(page.getByRole("tab", { name: "Shortcuts" })).toHaveAttribute("aria-selected", "true");
});

test("a restored page gives way to champ select; one picked this session doesn't", async ({ start }) => {
  const page = await start();
  await nav(page, "Settings").click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexis:ui.json"))).toContain('"tab":"settings"');
  await page.reload();
  await ready(page);
  await expectPage(page, "Settings");
  await emit(page, "champ-select", champSelect);
  await expectPage(page, "Play");
  await emit(page, "champ-select", null);
  await nav(page, "Settings").click();
  await emit(page, "champ-select", champSelect);
  await expect(page.getByText("Champ select is on")).toBeVisible();
  await expectPage(page, "Settings");
});

test("offline at the first start: a clear message and a retry, no endless spinner", async ({ start, page }) => {
  await goOffline(page);
  await start({ waitReady: false });
  const card = page.locator("[data-failure]");
  await expect(card).toHaveAttribute("data-failure", "offline");
  await expect(card.getByRole("heading")).toHaveText("You're offline");
  await expect(card).not.toContainText("TypeError");
  await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.locator(".loader")).toHaveCount(0);
});

test("offline with saved game data: the app starts, says it's offline, and recovers", async ({ start, page }) => {
  await goOffline(page, /ddragon\.leagueoflegends\.com/);
  await start({ settings: { lastChampion: "Ahri" } });
  const note = page.locator(".offline-note");
  await expect(note).toContainText("You're offline");
  await act(page, "setTab", "tiers");
  const empty = page.locator(".empty");
  await expect(empty).toContainText("Couldn't load the tier list");
  await expect(empty).toContainText("Check your internet connection");
  await expect(empty).not.toContainText("TypeError");
  await expect(page.getByLabel("Loading tier list")).toHaveCount(0);
  for (const t of ["home", "build", "augments", "guide", "enemies", "history", "overlays", "settings"]) {
    await act(page, "setTab", t);
    await expect(page.getByRole("heading", { level: 1 }).first(), t).toBeVisible();
    await expect(page.locator("main .center-state .error-card"), t).toHaveCount(0);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await note.getByRole("button", { name: "Try again" }).click();
  await expect(note).toHaveCount(0);
  await act(page, "setTab", "tiers");
  await expect(page.getByRole("region", { name: /^[SABCD] tier$/ }).first()).toBeVisible();
});

test("? lists the keyboard shortcuts; the search reaches every page section", async ({ start }) => {
  const page = await start();
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog).toContainText("Search champions, pages and settings");
  await expect(dialog).toContainText("Hold for the full view");
  await expect(dialog).toContainText("Show or hide this window");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await nav(page, "Champions").click();
  const search = page.getByRole("textbox", { name: "Search champions" });
  await search.press("?");
  await expect(search).toHaveValue("?");
  await expect(dialog).toHaveCount(0);

  await runCommand(page, "champions guide");
  await expectPage(page, "Champions");
  expect(await storeValue<string>(page, "(s) => s.champSection")).toBe("guide");
  await runCommand(page, "settings: data");
  await expect(page.getByRole("tab", { name: "Data" })).toHaveAttribute("aria-selected", "true");
  await runCommand(page, "keyboard shortcuts");
  await dialog.getByRole("button", { name: "Change shortcuts" }).click();
  await expect(page.getByRole("tab", { name: "Shortcuts" })).toHaveAttribute("aria-selected", "true");
});

test("Tier list with live stats off: says so, and turns them on in one click", async ({ start }) => {
  const page = await start({ settings: { webStats: false } });
  await nav(page, "Champions").click();
  await page.getByRole("tab", { name: "Tier list" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tier list" })).toBeVisible();
  await expect(page.locator(".empty")).toContainText("Live stats are off");
  await expect(page.getByLabel("Loading tier list")).toHaveCount(0);
  await page.getByRole("button", { name: "Turn on live stats" }).click();
  await expect(page.getByRole("region", { name: /^[SABCD] tier$/ }).first()).toBeVisible();
  await expect(page.getByText(/Updated/).first()).toBeVisible();
});

test("settings switches are named by their row", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "settings");
  await expect(page.getByRole("switch", { name: "Keep this window on top" })).toBeVisible();
});

test("section tabs stay at the top and cover the page while you scroll", async ({ start }) => {
  const page = await start();
  await page.setViewportSize({ width: 820, height: 560 });
  await emit(page, "live-game", liveGame());
  const tabs = page.getByRole("tablist", { name: "Live game sections" });
  const main = page.getByRole("main");
  const below = async () => (await tabs.boundingBox())!.y - (await main.boundingBox())!.y;
  await expect(tabs).toBeVisible();
  expect(await below()).toBeGreaterThan(40);
  await main.evaluate((el) => el.scrollBy(0, 500));
  await expect.poll(below).toBeLessThan(2);
  expect(await tabs.evaluate((el) => getComputedStyle(el).backgroundColor)).toMatch(/^rgb\(/);
  await main.evaluate((el) => el.scrollTo(0, 0));
  await expect.poll(below).toBeGreaterThan(40);
});
