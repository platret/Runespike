// Profile tab: header totals, matches by day with awards, the match page (Back keeps your place),
// champion pool, form, streamer mode and "Open in Matches" from the post-game summary.

import type { Page } from "@playwright/test";
import { act, emit, expect, liveGame, nav, storeValue, test } from "./support";

type Rec = Record<string, unknown> & { id: string };

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/**
 * "Now" for these tests: today at noon local time, with the page's clock pinned to it. Games a few
 * minutes or a day ago then always land on the same days, whatever time the tests run (just after
 * midnight they used to fall into an extra day group).
 */
const NOW = (() => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return d.getTime();
})();
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

/** A recorded game `ago` ms before now. */
function rec(id: string, ago: number, o: Partial<Rec> = {}): Rec {
  return {
    id,
    date: new Date(NOW - ago).toISOString(),
    champion: "Ahri",
    result: "Win",
    kills: 6,
    deaths: 3,
    assists: 12,
    durationSec: 1100,
    items: [6655, 3020, 4645],
    augments: ["Eureka", "Draw Your Sword"],
    enemies: ["Zed", "Lux"],
    gameMode: "KIWI",
    teamKills: 40,
    patch: "16.23",
    ...o,
  };
}

/** Three games today (one perfect), two yesterday, two older imported ones (patch 16.22, Rift). */
const sample = (): Rec[] => [
  rec("g1", 2 * MIN, { kills: 9, deaths: 0, assists: 21, champion: "Ahri" }),
  rec("g2", 3 * MIN, { result: "Lose", kills: 2, deaths: 7, assists: 9, champion: "Lux" }),
  rec("g3", 4 * MIN, { kills: 5, deaths: 2, assists: 8 }),
  rec("g4", DAY + 30 * MIN, { result: "Lose", champion: "Jinx", gameMode: "ARAM", augments: [] }),
  rec("g5", DAY + 60 * MIN, { champion: "Lux" }),
  rec("g6", 9 * DAY, { champion: "Jinx", gameMode: "CLASSIC", augments: [], enemies: [], source: "client", cs: 260, durationSec: 1800, patch: "16.22", teamKills: undefined, stats: { totalDamageDealtToChampions: 28400, goldEarned: 13100, visionScore: 31, largestMultiKill: 3, totalMinionsKilled: 230 } }),
  rec("g7", 10 * DAY, { result: "Lose", champion: "Jinx", gameMode: "CLASSIC", augments: [], enemies: [], source: "client", patch: "16.22", teamKills: undefined }),
];

async function openProfile(page: Page, records: Rec[] = sample()) {
  await act(page, "importHistory", records);
  await act(page, "setTab", "history");
}

async function choose(page: Page, filter: string, option: RegExp) {
  await page.getByRole("button", { name: new RegExp(`^${filter}:`) }).click();
  await page.getByRole("listbox", { name: filter }).getByRole("option", { name: option }).click();
}

const me = { myRiotId: "You#NA1", myRegion: "na" };

test("Profile header: your name, region and totals; streamer mode hides the name", async ({ start }) => {
  const page = await start({ settings: me });
  await openProfile(page);
  const head = page.locator(".page-head");
  await expect(head).toContainText("You#NA1 · NA");
  const totals = page.locator(".hi-totals");
  await expect(totals).toContainText("Games74W 3L");
  await expect(totals).toContainText("57.1%");
  await expect(totals).toContainText("Best champion");
  await expect(head.getByRole("button", { name: "Manage history" })).toBeVisible();
  await act(page, "updateSettings", { streamerMode: true });
  await expect(head).toContainText("Name hidden");
  await expect(head).not.toContainText("You#NA1");
});

test("Copy OP.GG link: the toast leaves the link out in streamer mode", async ({ start, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const page = await start({ settings: { ...me, streamerMode: true } });
  await openProfile(page);
  await page.getByRole("button", { name: "Manage history" }).click();
  await page.getByRole("menuitem", { name: /Copy OP\.GG link/ }).click();
  const toast = page.locator(".toast").filter({ hasText: "OP.GG link copied" });
  await expect(toast).toBeVisible();
  await expect(toast).not.toContainText("op.gg/");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("op.gg/lol/summoners/na/You-NA1");
});

test("Overview: matches grouped by day with the day's record, awards and augment icons", async ({ start }) => {
  const page = await start({ settings: me });
  await openProfile(page);
  const days = page.locator(".hi-day");
  await expect(days).toHaveCount(4);
  // Today: 2W 1L, KDA (16 + 38) / 9 = 6.0.
  await expect(days.first().locator(".hi-day-head")).toHaveText("Today 2W 1L, 6.0 KDA");
  await expect(days.nth(1).locator(".hi-day-head")).toHaveText(/^Yesterday 1W 1L/);
  await expect(days.first().locator(".hi-match")).toHaveCount(3);
  const first = days.first().locator(".hi-match").first();
  await expect(first.locator(".hi-result")).toContainText("Win");
  await expect(first.locator(".pf-award-perfect")).toHaveText("Perfect game");
  await expect(first.locator(".pf-award-teamPlayer")).toBeVisible();
  await expect(first.locator(".pf-aug-icon")).toHaveCount(2);
  await expect(first.locator(".hi-kda")).toContainText("Perfect KDA");
  await expect(days.first().locator(".hi-match").nth(1).locator(".hi-result")).toContainText("Loss");
  // The imported Rift game: CS/min and its multi-kill.
  const rift = days.nth(2).locator(".hi-match").first();
  await expect(rift.locator(".hi-kda")).toContainText("8.7 CS/min");
  await expect(rift.locator(".pf-award-triple")).toHaveText("Triple kill");
  await expect(rift.locator(".pf-award-farmer")).toHaveText("Farmer");
});

test("Overview filters: mode, result, champion and imported games", async ({ start }) => {
  const page = await start({ settings: me });
  await openProfile(page);
  const cards = page.locator(".hi-match");
  await expect(cards).toHaveCount(7);
  await choose(page, "Game mode", /^Summoner's Rift/);
  await expect(cards).toHaveCount(2);
  await choose(page, "Result", /^Wins/);
  await expect(cards).toHaveCount(1);
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(cards).toHaveCount(7);
  await choose(page, "Champion", /^Lux/);
  await expect(cards).toHaveCount(2);
  await page.getByRole("button", { name: "Reset filters" }).click();
  await page.getByRole("checkbox", { name: /Imported games/ }).uncheck();
  await expect(cards).toHaveCount(5);
});

test("Overview shows 30 games, then Show more", async ({ start }) => {
  const page = await start();
  await openProfile(page, Array.from({ length: 34 }, (_, i) => rec(`m${i}`, i * 3 * 60 * MIN, { result: i % 2 ? "Lose" : "Win" })));
  await expect(page.locator(".hi-match")).toHaveCount(30);
  await page.getByRole("button", { name: "Show more · 4 older games" }).click();
  await expect(page.locator(".hi-match")).toHaveCount(34);
});

test("Match page: overview and stats; Back returns to the same place with focus on the match", async ({ start, page: p }) => {
  await p.setViewportSize({ width: 1180, height: 600 });
  const page = await start({ settings: me });
  await openProfile(page, [...sample(), ...Array.from({ length: 12 }, (_, i) => rec(`old${i}`, (20 + i) * DAY))]);
  const scroller = page.locator("main.content");
  const target = page.locator('[data-match="g6"]');
  await target.scrollIntoViewIfNeeded();
  await scroller.evaluate((el) => el.scrollBy(0, 40));
  const before = await scroller.evaluate((el) => el.scrollTop);
  expect(before).toBeGreaterThan(100);
  await target.click();
  const match = page.locator(".pf-match");
  await expect(match.getByRole("heading", { level: 1 })).toHaveText("Jinx Victory");
  await expect(match).toContainText("Patch 26.22");
  await expect(match.locator(".pf-award-triple")).toBeVisible();
  await expect(match.getByRole("heading", { name: "Final build" })).toBeVisible();
  await expect(match.getByRole("region", { name: "Compared with your usual" })).toBeVisible();
  // Stats: only what the client recorded, grouped.
  await match.getByRole("tab", { name: "Stats" }).click();
  await expect(match.locator(".pf-stat-group .section-title")).toHaveText(["Combat", "Damage", "Income", "Vision", "Game"]);
  await expect(match.locator(".pf-stat-damage")).toContainText("Damage to champions28,400");
  await expect(match.locator(".pf-stat-vision")).toContainText("Vision score31");
  await expect(match).not.toContainText("Wards placed");
  await match.getByRole("button", { name: "Back to matches" }).click();
  await expect(target).toBeFocused();
  expect(Math.abs((await scroller.evaluate((el) => el.scrollTop)) - before)).toBeLessThan(4);
});

test("Match page opens the post-game summary", async ({ start }) => {
  const page = await start();
  await openProfile(page);
  await page.locator('[data-match="g1"]').click();
  await page.getByRole("button", { name: "Open game summary" }).click();
  const dialog = page.getByRole("dialog").filter({ has: page.locator("#pg-title") });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".pf-award-perfect")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".pf-match")).toBeVisible();
});

test("Champion pool: grouped by mode, sorted by games; a tile filters the overview", async ({ start }) => {
  const page = await start();
  await openProfile(page);
  await page.getByRole("tab", { name: "Your stats" }).click();
  const cards = page.locator(".pf-pool");
  await expect(cards.locator(".pf-pool-mode")).toHaveText([/^ARAM: Mayhem/, /^Summoner's Rift/, /^ARAM/]);
  await expect(cards.first().locator(".pf-tile .row-name")).toHaveText(["Ahri", "Lux"]);
  await expect(page.getByRole("heading", { name: "Your best augments" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your best items" })).toBeVisible();
  await choose(page, "Game mode", /^Summoner's Rift/);
  await expect(cards).toHaveCount(1);
  await cards.locator(".pf-tile").first().click();
  await expect(page.getByRole("tab", { name: "Games" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".hi-champ-filter button")).toHaveText("Jinx");
  await expect(page.locator(".hi-match")).toHaveCount(2);
});

test("Form: win rate or KDA chart with patch marks, and a by-patch table", async ({ start }) => {
  const page = await start();
  await openProfile(page);
  await page.getByRole("tab", { name: "Your stats" }).click();
  const chart = page.locator(".pf-form svg[role=img]");
  await expect(chart).toHaveAttribute("aria-label", /Rolling win rate/);
  await expect(page.locator(".pf-patch-mark")).toHaveCount(1);
  await chart.hover();
  const tip = page.locator(".gtl-tip");
  await expect(tip).toBeVisible();
  // The tooltip stays inside the chart, below the title line, at both ends of the chart.
  const head = await page.getByRole("heading", { name: "Form" }).boundingBox();
  const box = (await chart.boundingBox())!;
  for (const fx of [0.05, 0.95]) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height / 2);
    const t = (await tip.boundingBox())!;
    expect(t.y).toBeGreaterThanOrEqual(head!.y + head!.height);
    expect(t.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(t.x + t.width).toBeLessThanOrEqual(box.x + box.width + 1);
    if (process.env.PROFILE_SHOTS) await page.screenshot({ path: `${process.env.PROFILE_SHOTS}/form-tip-${fx}.png` });
  }
  await page.locator(".pf-form .dd-trigger").click();
  await page.getByRole("option", { name: "KDA" }).click();
  await expect(chart).toHaveAttribute("aria-label", /KDA per game/);
  await expect(page.locator(".pf-patch-table tbody tr")).toHaveCount(2);
  await expect(page.locator(".pf-patch-table tbody tr").first()).toContainText("26.23");
});

test("post-game summary shows awards, and Open in Matches opens that match", async ({ start }) => {
  const page = await start();
  await act(page, "importHistory", sample());
  const g1 = await storeValue<Rec>(page, "(s) => s.history.find((m) => m.id === 'g1')");
  await page.evaluate((r) => (window as unknown as { __nexis: { devHooks: { set: (p: unknown) => void } } }).__nexis.devHooks.set({ postGame: r }), g1);
  const dialog = page.getByRole("dialog").filter({ has: page.locator("#pg-title") });
  await expect(dialog.locator(".pf-award-perfect")).toHaveText("Perfect game");
  await dialog.getByRole("button", { name: "Open in Matches" }).click();
  await expect(dialog).toBeHidden();
  await expect(nav(page, "Matches")).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".pf-match h1")).toHaveText("Ahri Victory");
  await page.getByRole("button", { name: "Back to matches" }).click();
  await expect(page.locator('[data-match="g1"]')).toBeFocused();
});

test("a live game is recorded with your team's kills and the patch", async ({ start }) => {
  const page = await start();
  await emit(page, "live-game", { ...liveGame(), events: { Events: [{ EventName: "GameEnd", Result: "Win" }] } });
  await expect.poll(() => storeValue<number>(page, "(s) => s.history.length")).toBe(1);
  const r = await storeValue<{ teamKills?: number; patch?: string }>(page, "(s) => s.history[0]");
  expect(r.teamKills).toBeGreaterThan(0);
  expect(r.patch).toMatch(/^\d+\.\d+$/);
});

test("Profile in Spanish and Portuguese", async ({ start }) => {
  const page = await start({ settings: { ...me, language: "es" } });
  await openProfile(page);
  await expect(page.getByRole("tab", { name: "Tus estadísticas" })).toBeVisible();
  await expect(page.locator(".hi-day-head").first()).toHaveText(/^Hoy 2V 1D/);
  await expect(page.locator(".pf-award-perfect").first()).toHaveText("Partida perfecta");
  await act(page, "updateSettings", { language: "pt" });
  await expect(page.locator(".hi-day-head").first()).toHaveText(/^Hoje /);
  await expect(page.getByRole("tab", { name: "Suas estatísticas" })).toBeVisible();
});

test("empty Profile offers importing past games or a backup", async ({ start }) => {
  const page = await start();
  await nav(page, "Matches").click();
  await expect(page.getByText("No games recorded yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Import past games" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Import a backup" })).toBeVisible();
});

test("Rift games get a report card, and your stats name the weak spot and make it your goal", async ({ start }) => {
  const page = await start();
  const samples = Array.from({ length: 60 }, (_, i) => ({ t: (i + 1) * 30, level: 1, cs: Math.round((i + 1) * 4.2), kills: 0, deaths: i > 35 ? 7 : 0, assists: 0, itemGold: 0, teamItemGold: 0, enemyItemGold: 0 }));
  const games = Array.from({ length: 8 }, (_, i) => rec(`r${i}`, (i + 1) * MIN, { champion: "Jinx", role: "bot", gameMode: "CLASSIC", augments: [], durationSec: 1800, kills: 6, deaths: 7, assists: 9, teamKills: 25, timeline: { samples, items: [], levels: [] } }));
  await openProfile(page, games);
  await expect(page.locator(".hi-match .rc-grade")).toHaveCount(8);
  await page.locator(".hi-match").first().click();
  const card = page.getByRole("region", { name: "Report card" });
  await expect(card).toContainText("Graded as ADC");
  await expect(card.locator(".rc-tile")).toHaveText([/Farming\s*A/, /Team fights\s*A/, /Staying alive\s*C/]);

  await page.getByRole("button", { name: "Back to matches" }).click();
  await page.getByRole("tab", { name: "Your stats" }).click();
  const weak = page.getByRole("region", { name: "Strengths and weak spots" }).locator(".rc-tile", { hasText: "Work on this one" });
  await expect(weak).toContainText("Staying alive");
  await weak.getByRole("button", { name: "Make it your goal" }).press("Enter");
  await expect(weak.getByRole("button", { name: "This is your goal" })).toBeFocused();
  expect(await storeValue(page, "(s) => s.settings.goal")).toBe("deaths");
  await expect(page.getByRole("region", { name: "Phases of the game" }).locator("tbody tr")).toHaveCount(3);
  await nav(page, "Play").click();
  await expect(page.getByText("Most deaths: Mid game")).toBeVisible();
});
