import { act, champSelect, emit, expect, nav, storeValue, test } from "./support";
import type { Page } from "@playwright/test";

const row = (page: Page, id: string) => page.locator(`.ov-item[data-overlay="${id}"]`);
const setting = <T>(page: Page, fn: string) => storeValue<T>(page, `(s) => ${fn}`);

test("Overlay page: the real panel over a game scene, with its main options beside it", async ({ start }) => {
  const page = await start();
  await nav(page, "Overlay").click();
  await expect(nav(page, "Overlay")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Overlay", level: 1 })).toBeVisible();
  const stage = page.locator(".ov-stage");
  await expect(stage.locator(".nl-hud .nl-pick")).toHaveCount(3);
  await expect(stage.locator(".ov-slot")).toHaveAttribute("inert", "");

  await page.getByRole("radio", { name: "Holding Tab" }).click();
  await expect(stage.locator(".nl-big .nl-foe")).toHaveCount(5);
  await page.getByRole("radio", { name: "All game" }).click();
  await expect(stage.locator(".nl-big")).toHaveCount(0);

  await page.getByRole("radiogroup", { name: "Size" }).getByRole("radio", { name: "L" }).click();
  expect(await setting<number>(page, "s.settings.hud.scale")).toBe(1.2);
  await page.getByRole("button", { name: "Bottom left" }).click();
  expect(await setting<unknown[]>(page, "[s.settings.hud.position, s.settings.hud.x]")).toEqual(["bottom-left", null]);

  const on = page.getByRole("switch", { name: "Show in game" });
  await expect(on).toHaveAttribute("aria-checked", "true");
  await on.click();
  expect(await setting<boolean>(page, "s.settings.hudEnabled")).toBe(false);
  await expect(stage.locator(".ov-slot")).toBeHidden();
  await page.getByRole("button", { name: "Turn it on", exact: true }).click();
  expect(await setting<boolean>(page, "s.settings.hudEnabled")).toBe(true);
  await expect(stage.locator(".ov-slot")).toBeVisible();
});

test("Contents and Behavior change what the panel shows and how it acts", async ({ start }) => {
  const page = await start();
  await nav(page, "Overlay").click();
  const stage = page.locator(".ov-stage");
  await page.getByRole("radio", { name: "Contents" }).click();
  await page.getByRole("switch", { name: "Core build" }).click();
  await expect(stage.locator(".nl-path")).toBeVisible();
  await page.getByRole("button", { name: "Move Core build up" }).click();
  await expect(stage.locator(".nl-sec").first()).toHaveClass(/nl-sec-path/);
  await page.getByRole("radio", { name: "Everything" }).click();
  await expect(stage.locator(".nl-threats")).toBeVisible();
  await page.getByRole("switch", { name: "Stats table" }).click();
  await page.getByRole("radiogroup", { name: "Detail" }).getByRole("radio", { name: "Difference" }).click();
  await expect(stage.locator(".nl-stats-diff").first()).toBeVisible();

  await page.getByRole("radio", { name: "Behavior" }).click();
  await page.getByRole("switch", { name: /Fade during play/ }).click();
  expect(await setting<boolean>(page, "s.settings.hud.idleDim")).toBe(true);
  await page.getByRole("switch", { name: /Separate setup per mode/ }).click();
  expect(await setting<boolean>(page, "s.settings.hudPerMode")).toBe(true);
  await page.getByRole("button", { name: "Reset" }).click();
  expect(await setting<boolean[]>(page, "[s.settings.hud.idleDim, s.settings.hud.showBuildPath]")).toEqual([false, false]);
});

test("More overlays: one switch each, bound to its setting, with warnings that fix themselves", async ({ start }) => {
  const page = await start();
  await nav(page, "Overlay").click();
  await expect(page.locator(".ov-item")).toHaveCount(12);
  const sw = (id: string) => row(page, id).locator(".row").first().getByRole("switch");

  await act(page, "updateSettings", { hudEnabled: false });
  const warn = row(page, "shop").locator(".ov-warn");
  await expect(warn).toContainText("Only shows while the item panel is on");
  await warn.getByRole("button", { name: "Turn on the item panel" }).click();
  await expect(warn).toHaveCount(0);
  expect(await setting<boolean>(page, "s.settings.hudEnabled")).toBe(true);

  await sw("augments").click();
  expect(await setting<boolean>(page, "s.settings.autoDetectAugments")).toBe(false);
  await expect(row(page, "picks").locator(".ov-warn")).toContainText("Only works together with augment grades");
  await row(page, "picks").getByRole("button", { name: "Turn on augment grades" }).click();
  await expect(sw("augments")).toHaveAttribute("aria-checked", "true");

  const arrows = await setting<boolean>(page, "s.settings.hud.levelArrows");
  await sw("levelup").click();
  expect(await setting<boolean>(page, "s.settings.hud.levelArrows")).toBe(!arrows);
  await sw("shop").click();
  expect(await setting<boolean>(page, "s.settings.shopDetect")).toBe(false);
  await sw("picks").click();
  expect(await setting<boolean>(page, "s.settings.detectPicks")).toBe(false);
  await sw("postgame").click();
  expect(await setting<boolean>(page, "s.settings.showPostGame")).toBe(false);

  await act(page, "updateSettings", { autoShowChampSelect: true, champSelectFull: true });
  await sw("champselect").click();
  expect(await setting<boolean>(page, "s.settings.autoShowChampSelect")).toBe(false);
  await sw("champselect").click();
  expect(await setting<boolean[]>(page, "[s.settings.autoShowChampSelect, s.settings.champSelectFull]")).toEqual([true, true]);
});

test("Options open in place, one at a time", async ({ start }) => {
  const page = await start();
  await nav(page, "Overlay").click();
  const options = (id: string) => row(page, id).locator("button[aria-expanded]");
  await options("augments").click();
  await expect(options("augments")).toHaveAttribute("aria-expanded", "true");
  await expect(row(page, "augments").locator(".ov-prev .nl-badge")).toBeVisible();
  await row(page, "augments").getByRole("radio", { name: "Below cards" }).click();
  expect(await setting<string>(page, "s.settings.badgePlacement")).toBe("below");

  await options("levelup").click();
  await expect(options("augments")).toHaveAttribute("aria-expanded", "false");
  await expect(row(page, "levelup").locator(".ov-prev .nl-lvl-arrow")).toHaveCount(1);
  await expect(row(page, "levelup").getByText("Spacing")).toBeVisible();

  await row(page, "discord").locator(".row").first().getByRole("switch").click();
  await expect(row(page, "discord").locator(".ov-warn")).toContainText("application ID");
  await options("discord").click();
  const id = page.getByLabel("Discord application ID");
  await id.fill("123456789012345678");
  await id.blur();
  expect(await setting<string>(page, "s.settings.discord.appId")).toBe("123456789012345678");
  await expect(row(page, "discord").locator(".ov-warn")).toHaveCount(0);

  await options("champselect").click();
  await expect(row(page, "champselect").locator(".ov-prev .csm")).toHaveCount(1);

  await options("augments").click();
  await row(page, "augments").getByRole("button", { name: "Open Settings" }).click();
  await expect(nav(page, "Settings")).toHaveAttribute("aria-current", "page");
});

test("Overlay page isn't left when champ select starts; Ctrl+K finds it", async ({ start }) => {
  const page = await start();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("overlay");
  await page.keyboard.press("Enter");
  await expect(nav(page, "Overlay")).toHaveAttribute("aria-current", "page");
  await emit(page, "client-info", { phase: "ChampSelect", gameMode: "KIWI", queueId: 2400 });
  await emit(page, "champ-select", champSelect);
  await page.waitForTimeout(300);
  await expect(nav(page, "Overlay")).toHaveAttribute("aria-current", "page");
});

test("Overlay page in Portuguese at the minimum window size: translated, nothing spills sideways", async ({ start, page: p }) => {
  await p.setViewportSize({ width: 820, height: 560 });
  const page = await start({ settings: { language: "pt" } });
  await act(page, "setTab", "overlays");
  await expect(page.getByRole("heading", { name: "Mais elementos" })).toBeVisible();
  const spill = () => page.locator(".content").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(await spill()).toBeLessThanOrEqual(0);
  for (const id of ["loadingtags", "levelup", "augments", "champselect", "discord"]) {
    await row(page, id).locator("button[aria-expanded]").click();
    expect(await spill(), id).toBeLessThanOrEqual(0);
  }
});
