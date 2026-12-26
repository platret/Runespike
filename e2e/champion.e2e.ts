import type { Page } from "@playwright/test";
import { act, emit, expect, nav, pickOption, riftGame, storeValue, test } from "./support";

const sections = (page: Page) => page.getByRole("tablist", { name: "Champion sections" });
const mode = (page: Page) => page.getByRole("button", { name: "Game mode" });
const counterPanel = (page: Page) => page.getByRole("region", { name: "How to counter" });

async function openChampion(page: Page, id: string) {
  await act(page, "setExploreChampion", id);
  await act(page, "setTab", "build");
  await expect(page.locator(".ch-name")).toContainText(id);
}

test("Champions page: header, one tab row and a mode of its own", async ({ start }) => {
  const page = await start();
  await act(page, "setMode", "mayhem");
  await openChampion(page, "Ahri");
  const appMode = await storeValue<string>(page, "(s) => s.settings.mode");
  const hero = page.locator(".ch-hero");
  await expect(hero).toContainText("tier");
  await expect(hero).toContainText("win rate");
  await expect(hero).toContainText("Patch");
  await expect(hero).toContainText("Updated");
  await expect(page.getByRole("tablist")).toHaveCount(1);
  await expect(sections(page).getByRole("tab")).toHaveText(["Build", "How to play", "Augments"]);
  await expect(sections(page).getByRole("tab", { name: "Build" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".order-card .slot").first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Ability level order" })).toBeVisible();

  await sections(page).getByRole("tab", { name: "Augments" }).click();
  const prismatic = page.getByRole("region", { name: "Prismatic" });
  const few = await prismatic.locator(".ch-aug").count();
  await prismatic.getByRole("button", { name: /Show all/ }).click();
  expect(await prismatic.locator(".ch-aug").count()).toBeGreaterThan(few);
  await prismatic.locator(".ch-aug").first().hover();
  await expect(page.locator(".tip .tt-desc")).not.toBeEmpty();

  await nav(page, "Play").click();
  await nav(page, "Champions").click();
  await expect(sections(page).getByRole("tab", { name: "Augments" })).toHaveAttribute("aria-selected", "true");

  await pickOption(page, "Game mode", "ARAM");
  await expect(sections(page).getByRole("tab")).toHaveText(["Build", "How to play"]);
  await expect(page.locator(".order-source").first()).toContainText("OP.GG");
  expect(await storeValue<string>(page, "(s) => s.settings.mode")).toBe(appMode);

  await sections(page).getByRole("tab", { name: "How to play" }).click();
  await expect(page.locator(".view-guide-embedded")).toBeVisible();
  const against = page.getByRole("region", { name: "Playing against Ahri" });
  await expect(against.getByRole("heading", { name: "Avoid" })).toBeVisible();
  await expect(against).toContainText("Charm makes you walk to them");
  await expect(against.getByRole("heading", { name: "Wait until they use this" })).toBeVisible();
  await expect(against.getByRole("heading", { name: "More tips" })).toBeVisible();
  await expect(page.locator(".ch-hero")).toHaveCount(1);
});

test("Champions page: the grid finds, filters and opens champions", async ({ start }) => {
  const page = await start();
  await act(page, "setExploreChampion", "");
  await nav(page, "Champions").click();
  await pickOption(page, "Game mode", "Summoner's Rift");
  const roles = page.getByRole("radiogroup", { name: "Role" });
  await expect(roles.getByRole("radio", { name: "Bot" })).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".ch-tile").first()).toBeVisible();
  const favorites = await storeValue<string[]>(page, "(s) => s.settings.favorites");
  expect(favorites).toContain(await page.locator(".ch-tile .portrait").first().getAttribute("data-champion"));

  await roles.getByRole("radio", { name: "Support" }).click();
  await page.locator('.ch-tile [data-champion="Thresh"]').click();
  await expect(page.locator(".ch-name")).toContainText("Thresh");
  await expect(page.getByRole("button", { name: "Role" })).toContainText("Support");

  await page.keyboard.press("/");
  await expect(page.getByRole("textbox", { name: "Search champions" })).toBeFocused();
  await page.keyboard.type("jinx");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ch-name")).toContainText("Jinx");
  await page.getByRole("button", { name: "All champions" }).click();
  await expect(page.locator(".ch-grid")).toBeVisible();
});

test("Champions page: counters on the Rift", async ({ start }) => {
  const page = await start();
  await openChampion(page, "Ahri");
  await pickOption(page, "Game mode", "Summoner's Rift");
  await sections(page).getByRole("tab", { name: "Counters" }).click();
  await expect(page.getByRole("region", { name: "Hard matchups" }).getByRole("table")).toBeVisible();
  await expect(page.getByRole("region", { name: "Good matchups" }).getByRole("table")).toBeVisible();
});

test("Champions page: how to counter an enemy, hardest matchup first", async ({ start }) => {
  const page = await start();
  await openChampion(page, "Ahri");
  await pickOption(page, "Game mode", "Summoner's Rift");
  await sections(page).getByRole("tab", { name: "Counters" }).click();
  const panel = counterPanel(page);
  const foe = panel.locator(".ch-foe");
  await expect(foe).toContainText("Ziggs");
  await expect(foe).toContainText("Ahri's win rate 41.7%");
  await expect(panel.getByRole("heading", { name: "Avoid" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Wait until they use this" })).toBeVisible();

  await panel.getByRole("button", { name: "Katarina" }).click();
  await expect(foe).toContainText("Katarina");
  await expect(panel.getByRole("button", { name: "Katarina" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("region", { name: "Good matchups" }).getByRole("button", { name: /Galio/ }).click();
  await expect(foe).toContainText("Galio");
  await expect(foe).toBeInViewport();

  await panel.getByRole("combobox", { name: "Choose an enemy" }).fill("blitzcrank");
  await page.keyboard.press("Enter");
  await expect(foe).toContainText("Blitzcrank");
  await expect(foe).not.toContainText("win rate");
  await expect(panel).toContainText("The hook grabs the first enemy");
});

test("Champions page: in a game, how to counter starts on your lane opponent", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", riftGame());
  await act(page, "setTab", "build");
  await sections(page).getByRole("tab", { name: "Counters" }).click();
  const panel = counterPanel(page);
  await expect(panel.locator(".ch-foe")).toContainText("Zed");
  await expect(panel.locator(".ch-foe")).toContainText("Lane opponent");
  await expect(panel.locator(".ch-face")).toHaveCount(5);
  await panel.getByRole("button", { name: "Aatrox" }).click();
  await expect(panel.locator(".ch-foe")).toContainText("Aatrox");
  await expect(panel.locator(".ch-foe")).not.toContainText("Lane opponent");
});

test("Champions page: the More menu picks the data source and shares the build", async ({ start }) => {
  const page = await start();
  await openChampion(page, "Ahri");
  await page.getByRole("button", { name: "More", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "More build options" });
  await menu.getByRole("radio", { name: "Baseline" }).click();
  await expect(page.locator(".order-source").first()).toContainText(/baseline/i);
  await menu.getByRole("button", { name: "Paste build code" }).click();
  await expect(menu.getByRole("textbox", { name: "Build code" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("Champions page: a tier list click lands on Build in the tier list's mode", async ({ start }) => {
  const page = await start();
  await openChampion(page, "Ahri");
  await sections(page).getByRole("tab", { name: "How to play" }).click();
  await act(page, "setTab", "tiers");
  await pickOption(page, "Game mode", "Arena");
  const chip = page.locator(".tl-row .tl-champ").first();
  const id = await chip.getAttribute("data-champion");
  await chip.click();
  await expect(page.locator(".ch-hero")).toBeVisible();
  expect(await storeValue<string>(page, "(s) => s.explore.champion")).toBe(id);
  await expect(sections(page).getByRole("tab", { name: "Build" })).toHaveAttribute("aria-selected", "true");
  await expect(sections(page).getByRole("tab", { name: "Augments" })).toBeVisible();
  await expect(mode(page)).toContainText("Arena");
});
