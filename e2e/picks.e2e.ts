import type { Page } from "@playwright/test";
import { act, emit, expect, liveGame, nav, openHud, openSettings, riftGame, storeValue, test } from "./support";

const buyNext = (page: Page) => page.getByRole("region", { name: "Buy next" });
const names = (page: Page) => buyNext(page).getByRole("heading", { level: 3 });

test("a Rift game shows three items to buy with score, price and reason, and more options below", async ({ start }) => {
  const page = await start();
  const game = riftGame();
  game.activePlayer.currentGold = 0;
  await emit(page, "live-game", game);
  await expect(names(page)).toHaveCount(3);
  expect(new Set(await names(page).allInnerTexts()).size).toBe(3);
  const picks = buyNext(page).locator(".np-pick");
  await expect(picks.first()).toContainText(/Score \d+|\d\.\d% win rate/);
  await expect(picks.first().getByRole("listitem").first()).not.toBeEmpty();
  for (const pick of await picks.all()) await expect(pick).toContainText(/(Buy|Save) .+\d/);
  await expect(buyNext(page).getByRole("list", { name: "Also good" }).getByRole("listitem").first()).toBeVisible();
  await expect(buyNext(page)).toContainText("You have 0 gold");
  await expect(buyNext(page)).not.toContainText("Buy it now");

  game.activePlayer.currentGold = 5000;
  await emit(page, "live-game", game);
  await expect(buyNext(page)).toContainText("You have 5,000 gold");
  await expect(picks.first()).toContainText("Buy it now");
});

test("the steps go from the starting items to the first part and end with the finished item, and follow your gold", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  const game = riftGame();
  const me = game.allPlayers.find((p) => p.riotId === game.activePlayer.riotId)!;
  const steps = buyNext(page).getByRole("list", { name: "Step by step" }).getByRole("listitem");
  const shop = async (gold: number, time: number, items: typeof me.items) => {
    game.activePlayer.currentGold = gold;
    game.gameData.gameTime = time;
    me.items = items;
    await emit(page, "live-game", game);
    await expect(buyNext(page)).toContainText(`You have ${gold.toLocaleString("en-US")} gold`);
  };
  await shop(500, 5, []);
  await expect(steps.first()).toContainText(/Doran's|Boots|Tear|Potion/);
  await expect(steps.first()).toContainText("Buy now");
  await expect(steps.last().locator("strong")).toHaveText(await names(page).first().innerText());
  await expect(hud.locator(".nl-hud .nl-steps li")).toHaveCount(4);

  await shop(0, 300, []);
  await expect(steps.first()).toContainText("more gold");
  await expect(buyNext(page).getByText("Buy now")).toHaveCount(0);
  const part = await steps.first().locator("strong").innerText();
  await expect(hud.locator(".nl-hud .nl-pick").first()).toContainText(`more for ${part}`);

  await shop(1300, 320, []);
  await expect(steps.first()).toContainText("Buy now");
  await shop(5000, 340, []);
  await expect(steps).toHaveCount(1);
  await expect(steps.locator("strong")).toHaveText(await names(page).first().innerText());
});

test("the overlay shows the same three items, and the full view only while the key is held", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  await hud.setViewportSize({ width: 1920, height: 1080 });
  await emit(page, "live-game", riftGame());
  await expect(names(page)).toHaveCount(3);
  const panel = hud.locator(".nl-hud");
  await expect(panel.locator(".nl-pick-name")).toHaveText(await names(page).allInnerTexts());

  const full = hud.locator(".nl-big");
  await emit(hud, "hud-big", true);
  await expect(full.locator(".nl-pick")).toHaveCount(3);
  await expect(full.locator(".nl-more-item").first()).toBeVisible();
  await expect(full.locator(".nl-foe")).toHaveCount(5);
  await expect(full.locator(".nl-foe").first()).toContainText(/est\. \d+ armor \/ \d+ MR/);
  await expect(panel).toHaveCount(0);
  await emit(hud, "hud-big", false);
  await expect(full).toHaveCount(0);
  await expect(panel).toBeVisible();

  await nav(page, "Overlay").click();
  await page.getByRole("switch", { name: "Full view while held" }).click();
  await expect.poll(() => storeValue<boolean>(hud, "(s) => s.view.settings.hudBig")).toBe(false);
  await emit(hud, "hud-big", true);
  await expect(panel).toBeVisible();
  await expect(full).toHaveCount(0);

  await page.getByRole("switch", { name: "Show in game" }).click();
  await expect(panel).toHaveCount(0);
});

test("the overlay sits between the quest box and the minimap until it is moved", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  await emit(page, "live-game", riftGame());
  const panel = hud.locator(".nl-hud");
  for (const size of [
    { width: 2560, height: 1440 },
    { width: 1920, height: 1080 },
  ]) {
    await hud.setViewportSize(size);
    await expect(panel.locator(".nl-pick")).toHaveCount(3);
    const box = (await panel.boundingBox())!;
    const k = size.height / 1440;
    expect(box.x).toBeGreaterThan(1700 * k);
    expect(box.x + box.width).toBeLessThan(2150 * k);
    expect(box.y).toBeGreaterThan(size.height * 0.8);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  }
  await nav(page, "Overlay").click();
  await expect(page.getByRole("button", { name: "Next to your items" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Top right" }).click();
  await expect.poll(async () => (await panel.boundingBox())!.y).toBeLessThan(200);
});

test("Overlay page: background, corner and size reach the panel, and the key opens its shortcut", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  await emit(page, "live-game", riftGame());
  await expect(hud.locator(".nl-hud")).toBeVisible();
  await nav(page, "Overlay").click();
  const slider = page.getByRole("slider", { name: "Background" });
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveValue("1");
  await page.getByRole("radiogroup", { name: "Size" }).getByRole("radio", { name: "L" }).click();
  await page.getByRole("button", { name: "Bottom left" }).click();
  await expect.poll(() => storeValue<unknown>(hud, "(s) => [s.view.settings.hud.opacity, s.view.settings.hud.scale, s.view.settings.hud.position]")).toEqual([1, 1.2, "bottom-left"]);
  const box = (await hud.locator(".nl-hud").boundingBox())!;
  const screen = hud.viewportSize()!;
  expect(box.x).toBeLessThan(screen.width / 2);
  expect(box.y + box.height).toBeGreaterThan(screen.height / 2);

  await page.getByRole("button", { name: "Change the key in Settings: Tab" }).click();
  await expect(page.getByRole("tab", { name: "Shortcuts" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Hold for the full view", { exact: true })).toBeVisible();
});

test("a new install starts with Tab as the key, games not recorded, and Bot as the role", async ({ start }) => {
  const page = await start();
  expect(await storeValue<unknown>(page, "(s) => [s.settings.hotkeyBig, s.settings.hudBig, s.settings.recordGames]")).toEqual(["Tab", true, false]);
  await openSettings(page, "Diagnostics");
  await expect(page.getByRole("switch", { name: "Record games for testing" })).toHaveAttribute("aria-checked", "false");
  await nav(page, "Champions").click();
  const bot = page.getByRole("radiogroup", { name: "Role" }).getByRole("radio", { name: "Bot" });
  await expect(bot).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("button", { name: /^Jinx,/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Thresh,/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Tier list" }).click();
  await expect(bot).toHaveAttribute("aria-checked", "true");
});

test("ARAM: Mayhem has no Rift picks: the shop card says what to buy", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", liveGame());
  await expect(page.getByRole("heading", { level: 1, name: "Ahri" })).toBeVisible();
  await expect(page.locator(".shop-card")).toBeVisible();
  await expect(names(page)).toHaveCount(0);
  await act(page, "takeAugment", "Eureka");
  await expect(page.locator(".shop-card")).toBeVisible();
});

test("the overlay shows its close and move keys for the first 90 seconds only", async ({ start, context }) => {
  const page = await start();
  const hud = await openHud(context);
  await hud.setViewportSize({ width: 1920, height: 1080 });
  const game = riftGame();
  game.gameData.gameTime = 30;
  await emit(page, "live-game", game);
  const keys = hud.locator(".nl-hud .nl-keys");
  await expect(keys).toContainText("Alt+Shift+X close");
  await expect(keys).toContainText("Alt+Shift+M move");

  game.gameData.gameTime = 120;
  await emit(page, "live-game", game);
  await expect(hud.locator(".nl-hud .nl-pick-name")).toHaveCount(3);
  await expect(keys).toHaveCount(0);
});
