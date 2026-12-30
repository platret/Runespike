import type { BrowserContext, Page } from "@playwright/test";
import { CLIENT_CHAMPIONS, act, expect, nav, signIn, storeValue, test } from "./support";

const signedIn = async (start: () => Promise<Page>, context: BrowserContext) => {
  await signIn(context);
  const page = await start();
  await expect.poll(() => storeValue<number>(page, "(s) => s.history.length")).toBe(CLIENT_CHAMPIONS.length);
  return page;
};

test("the home page shows who is signed in, their rank and their matches without any clicks", async ({ start, context }) => {
  const page = await signedIn(start, context);
  const profile = page.getByRole("region", { name: "Your profile" });
  await expect(profile.getByRole("heading", { level: 1 })).toHaveText("Test Player#EUW1");
  await expect(profile.getByRole("group", { name: "Ranked Solo/Duo" })).toContainText("Gold II · 45 LP");
  await expect(profile.getByRole("group", { name: "Ranked Solo/Duo" })).toContainText("64W 58L · 52%");
  await expect(profile.getByRole("group", { name: "Ranked Flex" })).toContainText("Unranked");
  await expect(profile.getByRole("group", { name: "Last 20 games" })).toContainText("12W 8L");
  const matches = page.getByRole("region", { name: "Match history" }).getByRole("listitem");
  await expect(matches).toHaveCount(12);
  await expect(matches.first()).toContainText("Vayne");
  await expect(matches.first()).toContainText("Ranked Solo/Duo");
  await expect(matches.first()).toContainText("9 / 3 / 6");
  await expect(page.getByRole("region", { name: "What stands out" }).getByRole("listitem").first()).toBeVisible();

  await nav(page, "Settings").click();
  const side = page.getByRole("complementary");
  await expect(side).toContainText("Test Player");
  await expect(side).toContainText("Gold II · 45 LP");
  await expect(side).toContainText("League open");
  await side.getByRole("button", { name: /Test Player/ }).click();
  await expect(profile).toBeVisible();
});

test("the home page keeps the shape of your profile while it loads", async ({ start, context }) => {
  await signIn(context);
  await context.addInitScript(() => void ((window as unknown as { __NEXIS_LCU__: { mock: { wait: number } } }).__NEXIS_LCU__.mock.wait = 1500));
  const page = await start();
  const matches = page.getByRole("region", { name: "Match history" });
  await expect(matches.getByRole("status", { name: "Loading" })).toBeVisible();
  await expect(matches.getByRole("listitem").first()).toContainText("Vayne");
  await expect(matches.getByRole("status")).toHaveCount(0);
});

test("looking up a champion from the home page opens how to play it", async ({ start, context }) => {
  const page = await signedIn(start, context);
  const mine = page.getByRole("region", { name: "Your champions" });
  await mine.getByRole("combobox", { name: "Look up any champion" }).fill("jinx");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Jinx" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "How to play" })).toHaveAttribute("aria-selected", "true");
  await nav(page, "Play").click();
  await expect(mine.getByRole("button", { name: "Vayne: open build" })).toContainText("10 games");
  await mine.getByRole("button", { name: "Vayne: how to play" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Vayne" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "How to play" })).toHaveAttribute("aria-selected", "true");
});

const mock = (page: Page, patch: { name?: string; wait?: number }) =>
  page.evaluate((p) => void Object.assign((window as unknown as { __NEXIS_LCU__: { mock: object } }).__NEXIS_LCU__.mock, p), patch);

const sync = (page: Page) => page.evaluate(() => (window as unknown as { __nexis: { actions: { syncAccount(): Promise<boolean> } } }).__nexis.actions.syncAccount());

test("cleared matches stay cleared, also when a sync was already running", async ({ start, context }) => {
  const page = await signedIn(start, context);
  await mock(page, { wait: 400 });
  const running = sync(page);
  await page.waitForTimeout(100);
  await act(page, "clearHistory");
  await running;
  await sync(page);
  expect(await storeValue<number>(page, "(s) => s.history.length")).toBe(0);
  await expect(page.getByText("Open the League client and your recent games load by themselves.")).toBeVisible();
});

test("another account's games stay out of your home page", async ({ start, context }) => {
  const page = await signedIn(start, context);
  await mock(page, { name: "Second Player" });
  await sync(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Second Player#EUW1");
  const matches = page.getByRole("region", { name: "Match history" }).getByRole("listitem");
  await expect(matches).toHaveCount(3);
  await mock(page, { name: "Test Player" });
  await sync(page);
  await expect(matches).toHaveCount(12);
  await expect(page.getByRole("group", { name: "Last 20 games" })).toContainText("12W 8L");
});

test("preferences on the home page change the settings, and streamer mode hides the name", async ({ start, context }) => {
  const page = await signedIn(start, context);
  const card = page.getByRole("region", { name: "Preferences" });
  await card.getByRole("switch", { name: /Overlay in game/ }).click();
  expect(await storeValue<boolean>(page, "(s) => s.settings.hudEnabled")).toBe(false);
  await card.getByRole("switch", { name: /Set runes and items for me/ }).click();
  expect(await storeValue<unknown>(page, "(s) => s.settings.leagueImport")).toEqual({ runes: true, itemSets: true, auto: true });
  await act(page, "updateSettings", { streamerMode: true });
  await expect(page.getByText("Test Player")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Name hidden");
});

test("the window has minimize, maximize and close buttons", async ({ start }) => {
  const page = await start();
  await expect(page.getByRole("group", { name: "Window", exact: true }).getByRole("button")).toHaveCount(3);
  for (const name of ["Minimize", "Maximize", "Close"]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
});

test("how to play is written for the champion, and melee carries get no ranged tips", async ({ start }) => {
  const page = await start();
  const show = async (id: string) => {
    await act(page, "setExploreChampion", id);
    await act(page, "setChampSection", "guide");
    await act(page, "setTab", "build");
  };
  const text = page.locator(".gd-play");
  await show("Nilah");
  await expect(text).toContainText("Melee carry");
  for (const id of ["Nilah", "Tryndamere", "MasterYi"]) {
    await show(id);
    await expect(page.locator(".view-guide-embedded")).toBeVisible();
    await expect(text).not.toContainText(/max range|Kite back/);
  }
  await show("Vayne");
  await expect(text).toContainText("Every third hit");
  await page.getByRole("radio", { name: "Teamfight" }).or(page.getByRole("tab", { name: "Teamfight" })).or(page.getByRole("button", { name: "Teamfight" })).first().click();
  await expect(text).toContainText("your true damage works on tanks too");
});
