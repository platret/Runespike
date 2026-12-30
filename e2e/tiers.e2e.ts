import type { Page } from "@playwright/test";
import { act, expect, nav, pickOption, ready, showView, storeValue, test } from "./support";

const mode = (page: Page) => page.getByRole("button", { name: "Game mode" });
const pct = (s: string) => Number(s.replace(/[^\d.]/g, ""));

async function openTiers(page: Page) {
  await act(page, "setExploreChampion", "");
  await nav(page, "Champions").click();
  await showView(page, "Tiers");
  await expect(page.locator(".tl-row .tl-champ").first()).toBeVisible();
}

test("Tier list: modes, roles, class filter, sortable table and opening a champion", async ({ start }) => {
  const page = await start();
  await act(page, "setMode", "mayhem");
  await openTiers(page);
  const appMode = await storeValue<string>(page, "(s) => s.settings.mode");
  await expect(mode(page)).toContainText("ARAM: Mayhem");
  await expect(page.getByRole("radiogroup", { name: "Role" })).toHaveCount(0);

  await pickOption(page, "Game mode", "Summoner's Rift");
  const roles = page.getByRole("radiogroup", { name: "Role" });
  await expect(roles.getByRole("radio", { name: "Bot" })).toHaveAttribute("aria-checked", "true");
  await roles.getByRole("radio", { name: "Jungle" }).click();
  expect(await storeValue<string>(page, "(s) => s.tierPosition")).toBe("jungle");

  await pickOption(page, "Game mode", "ARAM");
  await expect.poll(() => storeValue<string>(page, `(s) => s.tierLists.aram?.status`)).toBe("ok");
  await expect(page.locator(".tl-sub")).toContainText("OP.GG");
  expect(await storeValue<string>(page, "(s) => s.settings.mode")).toBe(appMode);

  const all = await page.locator(".tl-row .tl-champ").count();
  await pickOption(page, "Class", "Marksman");
  await expect.poll(() => page.locator(".tl-row .tl-champ").count()).toBeLessThan(all);
  const shown = await page.locator(".tl-row .tl-champ").evaluateAll((els) => els.map((e) => e.getAttribute("data-champion")));
  const marksmen = await storeValue<string[]>(page, "(s) => s.data.champions.filter((c) => c.tags.includes('Marksman')).map((c) => c.id)");
  expect(shown.length).toBeGreaterThan(0);
  for (const id of shown) expect(marksmen).toContain(id);
  await expect(page.locator(".ch-count")).toContainText(`${shown.length} of`);

  await showView(page, "Table");
  const table = page.getByRole("table", { name: "Champion tiers" });
  const win = table.getByRole("columnheader", { name: "Win rate" });
  const rates = async () => (await table.locator("tbody .tl-wr .tl-num-v").allInnerTexts()).map(pct);
  await win.getByRole("button").click();
  await expect(win).toHaveAttribute("aria-sort", "descending");
  const desc = await rates();
  expect(desc.length).toBe(shown.length);
  expect(desc).toEqual([...desc].sort((a, b) => b - a));
  await win.getByRole("button").click();
  await expect(win).toHaveAttribute("aria-sort", "ascending");
  const asc = await rates();
  expect(asc).toEqual([...asc].sort((a, b) => a - b));

  const first = table.locator("tbody tr").first();
  const id = await first.getAttribute("data-champion");
  await first.click();
  expect(await storeValue<string>(page, "(s) => s.explore.champion")).toBe(id);
  await expect(page.locator(".ch-name")).toHaveText(await storeValue<string>(page, `(s) => s.data.championsById.get("${id}").name`));

  await page.getByRole("button", { name: "All champions" }).click();
  await expect(table).toBeVisible();
  await expect(mode(page)).toContainText("ARAM");
  expect(await storeValue<string>(page, "(s) => s.settings.mode")).toBe(appMode);
});

test("Tier list: a champion opens its build, the star only favorites, hover shows the numbers", async ({ start }) => {
  const page = await start();
  await act(page, "setMode", "mayhem");
  await openTiers(page);
  const tile = page.locator(".tl-row .tl-champ").first();
  const id = await tile.getAttribute("data-champion");
  await tile.hover();
  const card = page.locator(".tl-tt");
  await expect(card).toContainText("Win rate");
  await expect(card).toContainText("Games");
  await expect(card.locator(".tl-badge")).toBeVisible();
  const wrap = page.locator(".tl-chip-wrap").first();
  await wrap.locator(".tl-fav").click();
  await expect.poll(() => storeValue<string[]>(page, "(s) => s.settings.favorites ?? []")).toContain(id);
  await expect(page.locator(".tl-row").first()).toBeVisible();
  await tile.click();
  await expect(page.locator(".ch-hero")).toBeVisible();
  expect(await storeValue<string>(page, "(s) => s.explore.champion")).toBe(id);
});

test("Champions page: the three views share the role, the search and the class, and the view survives a restart", async ({ start }) => {
  const page = await start();
  await act(page, "setMode", "sr");
  await openTiers(page);
  const roles = page.getByRole("radiogroup", { name: "Role" });
  await roles.getByRole("radio", { name: "Jungle" }).click();
  await pickOption(page, "Class", "Tank");
  const inTiers = await page.locator(".tl-champ").evaluateAll((els) => els.map((e) => e.getAttribute("data-champion")!).sort());
  expect(inTiers.length).toBeGreaterThan(0);
  await showView(page, "Table");
  await expect(page.locator(".tl-table tbody tr")).toHaveCount(inTiers.length);
  await showView(page, "Cards");
  await expect(page.locator(".ch-tile")).toHaveCount(inTiers.length);
  expect(await page.locator(".ch-tile .portrait").evaluateAll((els) => els.map((e) => e.getAttribute("data-champion")!).sort())).toEqual(inTiers);

  await pickOption(page, "Class", "All classes");
  await showView(page, "Tiers");
  await page.getByRole("textbox", { name: "Search champions" }).fill("jinx");
  await expect(page.locator(".tl-champ")).toHaveCount(1);
  await expect(page.locator(".ch-count")).toContainText("found in all roles");
  await page.getByRole("textbox", { name: "Search champions" }).fill("");
  await roles.getByRole("radio", { name: "All" }).click();
  const ids = await page.locator(".tl-champ").evaluateAll((els) => els.map((e) => e.getAttribute("data-champion")!));
  expect(new Set(ids).size).toBe(ids.length);

  await nav(page, "Play").click();
  await nav(page, "Champions").click();
  await expect(page.locator(".tl-champ").first()).toBeVisible();
  await expect(roles.getByRole("radio", { name: "All" })).toHaveAttribute("aria-checked", "true");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("nexis:ui.json"))).toContain('"champList":"tiers"');
  await page.reload();
  await ready(page);
  await act(page, "setExploreChampion", "");
  await nav(page, "Champions").click();
  await expect(page.locator(".tl-champ").first()).toBeVisible();
});

test("Tier list: the mode follows a change of the app's mode", async ({ start }) => {
  const page = await start();
  await act(page, "setMode", "mayhem");
  await openTiers(page);
  await pickOption(page, "Game mode", "Arena");
  await act(page, "setMode", "sr");
  await expect(mode(page)).toContainText("Summoner's Rift");
});

/**
 * Store a fake previous-patch snapshot of a mode's tier list (win rates nudged up / down), then
 * reload so the app reads it like a tierHistory.json kept from an earlier patch.
 */
async function seedPreviousPatch(page: Page, mode: string) {
  await act(page, "loadTierList", mode);
  await expect.poll(() => storeValue<string>(page, `(s) => s.tierLists.${mode}?.status`)).toBe("ok");
  await page.evaluate((m) => {
    type Row = { championKey: string; tier: string; winRate: number; position?: string };
    const s = (window as unknown as { __nexis: { getState: () => { tierLists: Record<string, { rows: Row[]; patch?: string }> } } }).__nexis.getState();
    const tl = s.tierLists[m];
    const [maj, min] = (tl.patch ?? "16.23").split(".").map(Number);
    const nudge = (i: number) => (i % 3 === 0 ? -0.021 : i % 3 === 1 ? 0.013 : 0);
    const rows = tl.rows.map((r, i) => ({ id: r.championKey, tier: r.tier, wr: Math.round((r.winRate + nudge(i)) * 1e4) / 1e4, ...(r.position ? { pos: r.position } : {}) }));
    localStorage.setItem("nexis:tierHistory.json", JSON.stringify({ v: 1, modes: { [m]: [{ patch: `${maj}.${min - 1}`, at: Date.now() - 864e5 * 14, rows }] } }));
  }, mode);
  await page.reload();
  await ready(page);
}

test("Tier list: the table shows the win-rate change since the previous patch", async ({ start }) => {
  const page = await start();
  await act(page, "setMode", "mayhem");
  await seedPreviousPatch(page, "mayhem");
  await openTiers(page);
  await showView(page, "Table");
  const table = page.getByRole("table", { name: "Champion tiers" });
  const change = table.getByRole("columnheader", { name: "Change" });
  await expect(table.locator("tbody .tl-delta-up").first()).toBeVisible();
  await expect(table.locator("tbody .tl-delta-down").first()).toBeVisible();
  await change.getByRole("button").click();
  await expect(change).toHaveAttribute("aria-sort", "descending");
  await expect(table.locator("tbody tr").first().locator(".tl-delta-up")).toBeVisible();
});
