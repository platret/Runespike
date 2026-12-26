import type { Page } from "@playwright/test";
import { act, emit, expect, liveGame, nav, runCommand, storeValue, test } from "./support";

const dialogOf = (page: Page) => page.getByRole("dialog").filter({ has: page.locator("#pg-title") });
const ended = () => ({ ...liveGame(), events: { Events: [{ EventName: "GameEnd", Result: "Win" }] } });

test("popup off: a finished game is recorded without opening; the search and the Overlay page open it", async ({ start }) => {
  const page = await start({ settings: { showPostGame: false } });
  await emit(page, "live-game", ended());
  await expect.poll(() => storeValue<number>(page, "(s) => s.history.length")).toBe(1);
  await page.waitForTimeout(300);
  const dialog = dialogOf(page);
  await expect(dialog).toHaveCount(0);
  await runCommand(page, "last game stats");
  await expect(dialog.locator("#pg-title")).toHaveText("Victory");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toHaveCount(0);
  await nav(page, "Overlay").click();
  await page.locator('.ov-item[data-overlay="postgame"] button[aria-expanded]').click();
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(dialog.locator("#pg-title")).toHaveText("Victory");
});

test("the popup setting lives on the Overlay page, and turning it off sticks", async ({ start }) => {
  const page = await start();
  await act(page, "setTab", "overlays");
  const row = page.locator('.ov-item[data-overlay="postgame"]').getByRole("switch");
  await expect(row).toBeChecked();
  await row.click();
  await expect.poll(() => storeValue<boolean>(page, "(s) => s.settings.showPostGame")).toBe(false);
  await emit(page, "live-game", ended());
  await expect.poll(() => storeValue<number>(page, "(s) => s.history.length")).toBe(1);
  await page.waitForTimeout(300);
  await expect(dialogOf(page)).toHaveCount(0);
});

test("Last game stats shows the newest game", async ({ start }) => {
  const page = await start();
  const day = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const rec = (id: string, date: string, result: "Win" | "Lose") => ({ id, date, champion: "Ahri", result, kills: 1, deaths: 1, assists: 1, durationSec: 900, items: [], augments: [], enemies: [], gameMode: "KIWI" });
  await act(page, "importHistory", [rec("b", day(1), "Lose"), rec("a", day(3), "Win")]);
  await runCommand(page, "last game stats");
  await expect(dialogOf(page).locator("#pg-title")).toHaveText("Defeat");
});
