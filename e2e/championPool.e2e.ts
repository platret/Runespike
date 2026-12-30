import { expect, fixtureText, nav, storeValue, test } from "./support";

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

test("a champion without numbers is named, can be asked for again and is never swapped out", async ({ start, context }) => {
  const page = await start({ settings: { pools: { adc: ["Vayne", "MissFortune", "Jinx"] } } });
  const counters = (body: string, status: number) => ({ status, contentType: "text/html; charset=utf-8", body, headers: { "access-control-allow-origin": "*" } });
  let down = true;
  await context.route(/op\.gg\/lol\/champions\/[a-z]+\/counters\/adc/, (route) =>
    route.fulfill(down && route.request().url().includes("missfortune") ? counters("busy", 503) : counters(fixtureText("opgg-sr-caitlyn-counters.html"), 200)),
  );
  await nav(page, "Champions").click();
  await page.getByRole("tab", { name: "Your pool" }).click();
  await page.getByRole("radio", { name: "Bot" }).or(page.getByRole("button", { name: "Bot", exact: true })).click();
  const pool = page.getByRole("region", { name: "Your pool" });
  await expect(pool).toContainText("No matchup numbers for Miss Fortune.");
  await expect(page.getByRole("region", { name: "Best change" })).toHaveCount(0);
  down = false;
  await pool.getByRole("button", { name: "Try again" }).click();
  await expect(pool).not.toContainText("No matchup numbers");
});

test("a pool champion opens its build for the role of the pool", async ({ start }) => {
  const page = await start({ settings: { pools: { top: ["Vayne"] } } });
  await nav(page, "Champions").click();
  await page.getByRole("tab", { name: "Your pool" }).click();
  await page.getByRole("radio", { name: "Top" }).or(page.getByRole("button", { name: "Top", exact: true })).click();
  await page.getByRole("button", { name: "Vayne: open build" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Vayne" })).toBeVisible();
  expect(await storeValue(page, "(s) => s.settings.srRole")).toBe("top");
});
