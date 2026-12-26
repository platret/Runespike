import { champSelect, emit, expect, expectPage, nav, openSettings, ready, storeValue, test } from "./support";

const intro = "Welcome to Runespike";
const NEW = { settings: { onboarded: false } };

test("the first start shows the introduction once and keeps what you chose", async ({ start }) => {
  const page = await start(NEW);
  const main = page.getByRole("main", { name: intro });
  await expect(main.getByRole("img", { name: "Runespike" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);
  await page.setViewportSize({ width: 720, height: 620 });
  expect((await main.getByRole("img", { name: "Runespike" }).boundingBox())!.width).toBeGreaterThan(200);

  await main.getByRole("button", { name: "Get started" }).click();
  await expect(main.getByRole("heading", { name: "Set it up" })).toBeVisible();
  await expect(main.getByRole("switch", { checked: true })).toHaveCount(7);
  await main.getByRole("switch", { name: /Match window/ }).click();
  await main.getByRole("button", { name: "Back" }).click();
  await main.getByRole("button", { name: "Get started" }).click();
  await expect(main.getByRole("switch", { name: /Match window/ })).not.toBeChecked();
  await main.getByRole("button", { name: "Continue" }).click();
  await expect(main.getByRole("heading", { name: "Your game, step by step" })).toBeVisible();
  await expect(main.getByText("The Collector")).toBeVisible();
  await main.getByRole("button", { name: "Continue" }).click();
  await expect(main.getByRole("heading", { name: "You're ready" })).toBeVisible();
  await main.getByRole("button", { name: "Done" }).click();

  await expectPage(page, "Play");
  expect(await storeValue(page, "(s) => s.settings.leagueImport")).toEqual({ runes: true, itemSets: true, auto: true });
  expect(await storeValue(page, "(s) => s.settings.matchWindow")).toBe(false);
  await page.reload();
  await ready(page);
  await expect(nav(page, "Play")).toBeVisible();
  await expect(main).toHaveCount(0);
});

test("the introduction can be skipped, changes language and opens again from About", async ({ start }) => {
  const page = await start(NEW);
  await page.getByRole("button", { name: /^Language:/ }).click();
  await page.getByRole("option", { name: "Español" }).click();
  await expect(page.getByRole("button", { name: "Empezar" })).toBeVisible();
  await page.getByRole("button", { name: /^Idioma:/ }).click();
  await page.getByRole("option", { name: "English" }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  expect(await storeValue(page, "(s) => s.settings.leagueImport.auto")).toBe(false);
  await openSettings(page, "About");
  await page.getByRole("button", { name: /Show again/ }).click();
  await expect(page.getByRole("main", { name: intro })).toBeVisible();
  await page.getByRole("button", { name: "Get started" }).click();
  await expect(page.getByRole("switch", { name: /Set runes and items for me/ })).not.toBeChecked();
});

test("the introduction makes way for champ select and offers a sample game", async ({ start }) => {
  const page = await start(NEW);
  const main = page.getByRole("main", { name: intro });
  await emit(page, "champ-select", champSelect);
  await expect(main).toHaveCount(0);
  await emit(page, "champ-select", null);
  await expect(main).toBeVisible();
  await main.getByRole("button", { name: "Get started" }).click();
  await main.getByRole("button", { name: "Continue" }).click();
  await main.getByRole("button", { name: "Continue" }).click();
  await main.getByRole("button", { name: "See a sample game" }).click();
  await expect(main).toHaveCount(0);
  await expectPage(page, "Play");
});
