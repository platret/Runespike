import { describe, expect, it } from "vitest";
import { loadPages } from "./pages";

describe("a champion spread over several pages", () => {
  const down = () => Promise.reject(new Error("HTTP 503 for x"));
  const gone = () => Promise.reject("HTTP 404 Not Found for x");

  it("keeps the pages that arrived and says why one failed", async () => {
    const { pages, failed } = await loadPages([Promise.resolve("build"), gone(), down()]);
    expect(pages).toEqual(["build", undefined, undefined]);
    expect(String(failed)).toContain("503");
  });

  it("a page that doesn't exist is not a failure", async () => {
    expect(await loadPages([Promise.resolve("build"), gone()])).toEqual({ pages: ["build", undefined], failed: undefined });
  });
});
