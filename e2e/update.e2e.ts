import { act, emit, expect, nav, test } from "./support";

const status = (stage: string, version: string | null = null) => ({ stage, version, justUpdated: false });

test("the side menu always offers the update check and says how it went", async ({ start }) => {
  const page = await start();
  const button = page.locator(".side-update");
  await expect(button).toContainText("Check for updates");
  await button.click();
  await expect(button).toContainText("Up to date");

  await emit(page, "update-status", status("checking"));
  await expect(button).toBeDisabled();
  await emit(page, "update-status", status("downloading", "9.1.0"));
  await expect(button).toContainText("Installing…");
  await expect(button).toContainText("Version 9.1.0");
  await emit(page, "update-status", status("ready", "9.1.0"));
  await expect(button).toBeEnabled();
  await expect(button).toContainText("Restart now");
  await emit(page, "update-status", status("failed"));
  await expect(button).toContainText("That didn't work, try again");
  await expect(button).toBeEnabled();

  await nav(page, "Settings").click();
  await expect(page.getByRole("main").getByRole("button", { name: "Check for updates" })).toBeVisible();
});

test("the update check is in the search and in a narrow window too", async ({ start }) => {
  const page = await start();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("check for updates");
  await page.keyboard.press("Enter");
  await expect(page.locator(".side-update")).toContainText("Up to date");
  await page.setViewportSize({ width: 800, height: 600 });
  await expect(page.locator(".side-update")).toBeVisible();
  await act(page, "setTab", "settings");
  await expect(page.locator(".side-update")).toBeInViewport();
});
