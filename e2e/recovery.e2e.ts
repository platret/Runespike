import type { Page, Route } from "@playwright/test";
import { act, champSelect, emit, expect, fixtureText, ready, riftGame, storeValue, test } from "./support";

const VERSIONS = /ddragon\.leagueoflegends\.com\/api\/versions\.json/;
const CHAMPION_PAGES = /op\.gg\/lol\/champions\/[a-z]+\/(build|items|runes)/;
const down = (route: Route) => route.fulfill({ status: 503, contentType: "text/plain", body: "busy", headers: { "access-control-allow-origin": "*" } });
const rift = { settings: { mode: "sr", lastChampion: "Ahri" } };

async function openCounters(page: Page) {
  await act(page, "setExploreChampion", "Ahri");
  await act(page, "setTab", "build");
  await act(page, "setChampSection", "counters");
}

const savedPatch = () => ({
  "versions.json": fixtureText("ddragon/versions.json"),
  ...Object.fromEntries(
    (["champion", "item", "runes", "summoner"] as const).map((name) => [`${name}-${JSON.parse(fixtureText("ddragon/versions.json"))[0]}.json`, fixtureText(`ddragon/${name === "runes" ? "runesReforged" : name}.json`)]),
  ),
});

const savePatch = (page: Page, files: Record<string, string>) =>
  page.addInitScript((saved) => {
    sessionStorage.setItem("nexis-e2e", "1");
    localStorage.setItem("nexis:settings.json", JSON.stringify({ onboarded: true }));
    for (const [name, text] of Object.entries(saved)) localStorage.setItem(`nexis:cache_${name}`, text);
  }, files);

test("Try again asks for the champion again after OP.GG failed", async ({ start, page }) => {
  await page.route(CHAMPION_PAGES, down);
  await start(rift);
  await openCounters(page);
  const failed = page.getByText("Couldn't load the matchups");
  await expect(failed).toBeVisible();
  await page.unroute(CHAMPION_PAGES);
  const asked = page.waitForRequest(CHAMPION_PAGES);
  await page.getByRole("button", { name: "Try again" }).click();
  await asked;
  await expect(failed).toHaveCount(0);
  await expect(page.getByText(/No matchups for/)).toHaveCount(0);
  await expect.poll(() => storeValue(page, `(s) => typeof s.web.champions["sr:Ahri:main"]`)).toBe("object");
});

test("a failed champion is asked for again by itself after two minutes", async ({ start, page }) => {
  await page.clock.install();
  await page.route(CHAMPION_PAGES, down);
  await start(rift);
  await openCounters(page);
  await expect(page.getByText("Couldn't load the matchups")).toBeVisible();
  await page.unroute(CHAMPION_PAGES);
  await page.clock.runFor(130_000);
  await expect.poll(() => storeValue(page, `(s) => typeof s.web.champions["sr:Ahri:main"]`)).toBe("object");
});

test("a champion page that failed alone is asked for again, the rest shows meanwhile", async ({ start, page }) => {
  const runes = /op\.gg\/lol\/champions\/ahri\/runes/;
  const stats = `(s) => s.web.champions["sr:Ahri:main"]`;
  await page.clock.install();
  await page.route(runes, down);
  await start(rift);
  await expect.poll(() => storeValue(page, stats)).toMatchObject({ source: "opgg", partial: true });
  await page.unroute(runes);
  await page.clock.runFor(130_000);
  await expect.poll(() => storeValue<{ partial?: boolean }>(page, stats).then((s) => !!s.partial)).toBe(false);
});

test("starts from the saved patch while Riot's site doesn't answer", async ({ start, page }) => {
  await savePatch(page, savedPatch());
  await page.route(VERSIONS, () => {});
  await start({ waitReady: false });
  await ready(page);
  expect(await storeValue(page, "(s) => s.data.version")).toBe("16.23.1");
  await emit(page, "champ-select", champSelect);
  await expect(page.getByRole("heading", { level: 1, name: "Champ select" })).toBeVisible();
});

test("starts from the saved patch, then moves to the new one", async ({ start, page }) => {
  await savePatch(page, savedPatch());
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route(VERSIONS, async (route) => {
    await held;
    await route.fulfill({ json: ["16.24.1", "16.23.1"], headers: { "access-control-allow-origin": "*" } });
  });
  await start();
  expect(await storeValue(page, "(s) => s.data.version")).toBe("16.23.1");
  await act(page, "loadTierList", "sr");
  const loadedAt = () => storeValue<number>(page, "(s) => (s.tierLists.sr?.status === 'ok' ? s.tierLists.sr.fetchedAt : 0)");
  await expect.poll(loadedAt).toBeGreaterThan(0);
  const before = await loadedAt();
  answer();
  await expect.poll(() => storeValue(page, "(s) => s.data.version")).toBe("16.24.1");
  await expect.poll(loadedAt).toBeGreaterThan(before);
});

test("a champion looked up during a game loads without a role too", async ({ start }) => {
  const page = await start({ settings: { mode: "sr" } });
  await emit(page, "live-game", riftGame());
  await page.evaluate(() => (window as unknown as { __nexis: { devHooks: { set: (x: object) => void } } }).__nexis.devHooks.set({ lastPosition: "jungle" }));
  await act(page, "setExploreChampion", "Caitlyn");
  await act(page, "setTab", "build");
  await expect(page.getByRole("heading", { level: 1, name: "Caitlyn" })).toBeVisible();
  await expect.poll(() => storeValue(page, `(s) => typeof s.web.champions["sr:Caitlyn:main"]`)).toBe("object");
});

test("a game that comes up during a slow first start shows once the data is there", async ({ start, page }) => {
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route(VERSIONS, async (route) => {
    await held;
    await route.fallback();
  });
  await start({ waitReady: false });
  await page.waitForFunction(() => "__nexis" in window);
  await page.waitForRequest(VERSIONS, { timeout: 1000 }).catch(() => {});
  await emit(page, "client-info", { phase: "InProgress", gameMode: "CLASSIC" });
  await emit(page, "live-game", riftGame());
  answer();
  await ready(page);
  await expect.poll(() => storeValue(page, "(s) => s.live?.me.champion?.id")).toBe("Ahri");
  expect(await storeValue(page, "(s) => s.clientInfo?.phase")).toBe("InProgress");
});

test("a failed first start tries again by itself", async ({ start, page }) => {
  await page.clock.install();
  await page.route(VERSIONS, down);
  await start({ waitReady: false });
  await expect(page.locator("[data-failure]")).toBeVisible();
  await page.unroute(VERSIONS);
  await page.clock.runFor(6_000);
  await ready(page);
  await expect(page.locator("[data-failure]")).toHaveCount(0);
});

test("a settings save doesn't come back as a new settings object, nor undo a newer change", async ({ start }) => {
  const page = await start();
  const same = await page.evaluate(async () => {
    const { getState } = (window as unknown as { __nexis: { getState: () => { settings: unknown } } }).__nexis;
    const before = getState().settings;
    window.dispatchEvent(new CustomEvent("nexis:settings-changed"));
    await new Promise((r) => setTimeout(r, 100));
    return getState().settings === before;
  });
  expect(same).toBe(true);
  await page.evaluate(() => {
    const { actions } = (window as unknown as { __nexis: { actions: { updateSettings: (p: object) => void } } }).__nexis;
    actions.updateSettings({ playstyle: "safe" });
    window.dispatchEvent(new CustomEvent("nexis:settings-changed"));
  });
  await page.waitForTimeout(100);
  expect(await storeValue(page, "(s) => s.settings.playstyle")).toBe("safe");
});

test("a change made by another window arrives, also during a save", async ({ start }) => {
  const page = await start();
  await page.evaluate(() => {
    const { actions } = (window as unknown as { __nexis: { actions: { updateSettings: (p: object) => void } } }).__nexis;
    const saved = JSON.parse(localStorage.getItem("nexis:settings.json")!) as object;
    localStorage.setItem("nexis:settings.json", JSON.stringify({ ...saved, hudEnabled: false }));
    actions.updateSettings({ playstyle: "safe" });
    window.dispatchEvent(new CustomEvent("nexis:settings-changed"));
  });
  await expect.poll(() => storeValue(page, "(s) => [s.settings.playstyle, s.settings.hudEnabled]")).toEqual(["safe", false]);
});
