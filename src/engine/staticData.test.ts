import { afterEach, describe, expect, it, vi } from "vitest";
import { loadStaticData } from "./staticData";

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
