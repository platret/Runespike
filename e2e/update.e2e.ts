import { emit, expect, nav, runCommand, test } from "./support";

const status = (stage: string, version: string | null = null) => ({ stage, version, justUpdated: false });

test("the side menu shows an update only when there is something to do", async ({ start }) => {
  const page = await start();
  const button = page.locator(".side-update");
  await emit(page, "update-status", status("downloading", "9.1.0"));
  await expect(button).toBeDisabled();
  await expect(button).toContainText("Installing…");
  await expect(button).toContainText("Version 9.1.0");
  await emit(page, "update-status", status("ready", "9.1.0"));
  await expect(button).toBeEnabled();
  await expect(button).toContainText("Restart now");
  await page.setViewportSize({ width: 800, height: 600 });
  await expect(button).toBeInViewport({ ratio: 1 });
  await emit(page, "update-status", status("manual", "9.1.0"));
  await expect(button).toContainText("Download");
  await emit(page, "update-status", status("failed"));
  await expect(button).toContainText("That didn't work, try again");
  await button.click();
  for (const stage of ["idle", "checking", "current"]) {
    await emit(page, "update-status", status(stage));
    await expect(button, stage).toHaveCount(0);
  }
});

test("the version and the update check are in Settings, and the search says how it went", async ({ start }) => {
  const page = await start();
  await nav(page, "Settings").click();
  const row = page.locator(".settings-general .sg-row", { hasText: /^Version \d/ });
  await row.getByRole("button", { name: "Check for updates" }).click();
  await expect(row).toContainText("You have the newest version.");
  await nav(page, "Play").click();
  await runCommand(page, "check for updates");
  await expect(page.locator(".toast", { hasText: "You have the newest version." })).toBeVisible();
});
