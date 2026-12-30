// Main window quality of life: the last page and sections come back after a restart (and a game
// starting still takes over), the app copes offline, "?" lists the shortcuts, and pages that need
// live stats say how to turn them on.

import type { Page } from "@playwright/test";
import { act, champSelect, emit, expect, expectPage, liveGame, nav, openSettings, ready, runCommand, showView, storeValue, test } from "./support";

/** Every external host fails as if the network were down (`keep` = still served from fixtures). */
const goOffline = (page: Page, keep?: RegExp) =>
  page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => (keep?.test(route.request().url()) ? route.fallback() : route.abort("internetdisconnected")));

test("the last page and sections come back after a restart", async ({ start }) => {
  const page = await start({ settings: { lastChampion: "Ahri", mode: "mayhem" } });
  const sections = page.getByRole("tablist", { name: "Champion sections" });
  const tierList = page.getByRole("region", { name: /^[SABCD] tier$/ }).first();
  await nav(page, "Champions").click();
  await sections.getByRole("tab", { name: "Augments" }).click();
  await openSettings(page, "Shortcuts");
  await act(page, "setProfileTab", "form");
  await runCommand(page, "tier list");
  await expect(tierList).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexis:ui.json"))).toContain('"tab":"champions"');

  await page.reload();
  await ready(page);
  await expect(tierList).toBeVisible();
  expect(await storeValue<string>(page, "(s) => s.profileTab")).toBe("form");
  await runCommand(page, "champions");
  await expect(sections.getByRole("tab", { name: "Augments" })).toHaveAttribute("aria-selected", "true");
  await nav(page, "Settings").click();
  await expect(page.getByRole("tab", { name: "Shortcuts" })).toHaveAttribute("aria-selected", "true");
});

test("pages saved by an older version open the page that replaced them", async ({ start }) => {
  const page = await start({ settings: { lastChampion: "Ahri", mode: "sr" } });
  const reopen = async (tab: string) => {
    await page.evaluate((saved) => localStorage.setItem("nexis:ui.json", JSON.stringify({ tab: saved })), tab);
    await page.reload();
    await ready(page);
  };
  await reopen("tiers");
  await expect(page.getByRole("region", { name: /^[SABCD] tier$/ }).first()).toBeVisible();
  await reopen("guide");
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "How to play" })).toHaveAttribute("aria-selected", "true");
  await reopen("enemies");
  await expectPage(page, "Play");
  await reopen("augments");
  await expect(page.getByRole("heading", { level: 1, name: "Augments" })).toBeVisible();
  await expect(page.locator(".tier-chips .aug-chip").first()).toBeVisible();
  await page.getByRole("tab", { name: "Champions", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Game mode/ })).toContainText("Summoner's Rift");
  await expect(page.getByRole("tab", { name: "Augments" })).toHaveCount(0);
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
  await act(page, "setTab", "champions");
  await showView(page, "Tiers");
  const empty = page.locator(".empty");
  await expect(empty).toContainText("Couldn't load the tier list");
  await expect(empty).toContainText("Check your internet connection");
  await expect(empty).not.toContainText("TypeError");
  await expect(page.getByLabel("Loading tier list")).toHaveCount(0);
  for (const t of ["home", "champions", "build", "augments", "pool", "history", "overlays", "settings"]) {
    await act(page, "setTab", t);
    await expect(page.getByRole("heading", { level: 1 }).first(), t).toBeVisible();
    await expect(page.locator("main .center-state .error-card"), t).toHaveCount(0);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await note.getByRole("button", { name: "Try again" }).click();
  await expect(note).toHaveCount(0);
  await act(page, "setTab", "champions");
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
  await showView(page, "Tiers");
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

test("the search opens what was typed, wherever the mouse rests", async ({ start }) => {
  const page = await start({ settings: { lastChampion: "Ahri" } });
  await page.keyboard.press("Control+k");
  const options = page.getByRole("dialog", { name: "Search" }).getByRole("option");
  const spot = (await options.nth(2).boundingBox())!;
  await page.keyboard.press("Escape");
  await page.mouse.move(spot.x + 40, spot.y + 10);
  await runCommand(page, "champion pool");
  await expect(page.getByRole("heading", { level: 1, name: "Champion pool" })).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("textbox", { name: "Search commands" }).fill("champion");
  await page.waitForTimeout(300);
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  await page.mouse.move(spot.x + 60, spot.y + 12);
  await expect(options.first()).toHaveAttribute("aria-selected", "false");
});
