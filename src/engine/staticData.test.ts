import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSavedData, loadStaticData } from "./staticData";

const answer = (files: Record<string, unknown>) =>
  vi.stubGlobal("fetch", async (url: string) => {
    const hit = Object.entries(files).find(([part]) => String(url).includes(part));
    return hit ? new Response(JSON.stringify(hit[1])) : new Response("", { status: 403 });
  });

const files = (version: string) => ({ [`${version}/data/en_US/champion.json`]: { data: {} }, [`${version}/data/en_US/item.json`]: { data: {} } });

describe("game data of a new patch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the newest patch", async () => {
    answer({ "versions.json": ["2.1.1", "1.9.1"], ...files("2.1.1"), ...files("1.9.1") });
    expect((await loadStaticData()).version).toBe("2.1.1");
  });

  it("uses the patch before while the newest has no files yet", async () => {
    answer({ "versions.json": ["2.1.1", "1.9.1"], ...files("1.9.1") });
    expect((await loadStaticData()).version).toBe("1.9.1");
  });

  it("fails when no patch can be loaded", async () => {
    answer({ "versions.json": ["2.1.1", "1.9.1"] });
    await expect(loadStaticData()).rejects.toThrow();
    answer({ "versions.json": [] });
    await expect(loadStaticData()).rejects.toThrow();
  });
});

describe("game data saved by an earlier start", () => {
  afterEach(() => vi.unstubAllGlobals());

  const save = (files: Record<string, unknown>) => vi.stubGlobal("localStorage", { getItem: (key: string) => (key in files ? JSON.stringify(files[key]) : null) });
  const patch = (version: string) => ({
    [`nexis:cache_champion-${version}.json`]: { data: {} },
    [`nexis:cache_item-${version}.json`]: { data: {} },
    [`nexis:cache_runes-${version}.json`]: [{ id: 8000, name: "Precision", icon: "x", slots: [] }],
    [`nexis:cache_summoner-${version}.json`]: { data: {} },
  });

  it("is the newest complete patch, without the network", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network")));
    const { "nexis:cache_item-2.1.1.json": _, ...halfSaved } = patch("2.1.1");
    save({ "nexis:cache_versions.json": ["2.1.1", "1.9.1"], ...halfSaved, ...patch("1.9.1") });
    expect((await loadSavedData())?.version).toBe("1.9.1");
    save({ "nexis:cache_versions.json": ["2.1.1", "1.9.1"], ...patch("2.1.1"), ...patch("1.9.1") });
    expect((await loadSavedData())?.version).toBe("2.1.1");
  });

  it("is nothing at the first start or when a file is missing", async () => {
    save({});
    expect(await loadSavedData()).toBeUndefined();
    save({ "nexis:cache_versions.json": ["2.1.1"] });
    expect(await loadSavedData()).toBeUndefined();
  });
});
