import { expect, fixtureText, nav, test } from "./support";

test("champion pool shows the holes and fixes one with a click", async ({ start, context }) => {
  const page = await start();
  await context.route(/op\.gg\/lol\/champions\/[a-z]+\/counters\/adc/, (route) => {
    const rate = { ezreal: 0, missfortune: 1, kogmaw: 5 }[/champions\/([a-z]+)/.exec(route.request().url())![1]!] ?? -3;
    const body = fixtureText("opgg-sr-caitlyn-counters.html").replace(/(\d\d\.\d+)(?=\D{0,40}%)/g, (n) => (Number(n) + rate).toFixed(2));
    return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body, headers: { "access-control-allow-origin": "*" } });
  });
  await nav(page, "Champions").click();
  await page.getByRole("tab", { name: "Your pool" }).click();
  await expect(page.getByRole("heading", { name: "Champion pool" })).toBeVisible();
  const pool = page.getByRole("region", { name: "Your pool" });
  await expect(pool.getByRole("button", { name: /open build/ })).toHaveCount(3);
  await expect(pool).toContainText("of bot laners lose to someone in your pool");

  const change = page.getByRole("region", { name: "Best change" });
  await expect(change).toContainText("Kog'Maw instead of");
  await change.getByRole("button", { name: "Swap" }).click();
  await expect(pool.getByRole("button", { name: "Kog'Maw: open build" })).toBeVisible();

  await page.getByRole("radio", { name: "No good answer" }).or(page.getByRole("button", { name: "No good answer" })).click();
  await expect(page.getByText("Your pool has a good answer to everyone here.").or(page.locator(".cp-table tbody tr").first())).toBeVisible();

  await pool.getByRole("button", { name: "Remove Kog'Maw" }).click();
  await pool.getByRole("button", { name: "Add champion" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Jinx");
  await page.keyboard.press("Enter");
  await expect(pool.getByRole("button", { name: "Jinx: open build" })).toBeVisible();
  await page.reload();
  await expect(pool.getByRole("button", { name: "Jinx: open build" })).toBeVisible();
});
