import { describe, expect, it } from "vitest";
import {
  MAX_PATCHES,
  comparePatch,
  compactRows,
  emptyHistory,
  normalizeHistory,
  previousSnapshot,
  recordSnapshot,
} from "./movers";
import type { ChampionTierRow, Tier, TierPosition } from "./sources/tierlists";

const row = (championKey: string, tier: Tier, winRate: number, position?: TierPosition, pickRate = 0.05): ChampionTierRow => ({
  championKey,
  tier,
  winRate,
  pickRate,
  ...(position ? { position } : {}),
});

describe("patches", () => {
  it("compares numerically", () => {
    expect(comparePatch("16.9", "16.10")).toBeLessThan(0);
    expect(comparePatch("17.1", "16.24")).toBeGreaterThan(0);
    expect(comparePatch("16.23.1", "16.23")).toBe(0);
  });
});

describe("compactRows", () => {
  it("keeps id / tier / rounded rates / role, one row per champion and role", () => {
    const c = compactRows([row("Ahri", "S", 0.523456, "mid", 0.081234), row("Ahri", "A", 0.5, "mid"), row("Ahri", "B", 0.49, "support")]);
    expect(c).toEqual([
      { id: "Ahri", tier: "S", wr: 0.5235, pr: 0.0812, pos: "mid" },
      { id: "Ahri", tier: "B", wr: 0.49, pr: 0.05, pos: "support" },
    ]);
  });
});

describe("recordSnapshot", () => {
  it("adds, replaces the same patch and keeps the last 3 patches", () => {
    let h = emptyHistory();
    h = recordSnapshot(h, "aram", "16.20.1", [row("Ahri", "S", 0.52)], 1);
    h = recordSnapshot(h, "aram", "16.21", [row("Ahri", "A", 0.51)], 2);
    h = recordSnapshot(h, "aram", "16.21", [row("Ahri", "B", 0.5)], 3);
    expect(h.modes.aram.map((s) => s.patch)).toEqual(["16.20", "16.21"]);
    expect(h.modes.aram[1].rows[0].tier).toBe("B");
    h = recordSnapshot(h, "aram", "16.23", [row("Ahri", "S", 0.53)], 4);
    h = recordSnapshot(h, "aram", "16.22", [row("Ahri", "S", 0.53)], 5);
    expect(h.modes.aram.map((s) => s.patch)).toEqual(["16.21", "16.22", "16.23"]);
    expect(h.modes.aram).toHaveLength(MAX_PATCHES);
  });

  it("returns the same object when nothing changed or there's no patch / rows", () => {
    const h = recordSnapshot(emptyHistory(), "sr", "16.23", [row("Ahri", "S", 0.52, "mid")]);
    expect(recordSnapshot(h, "sr", "16.23", [row("Ahri", "S", 0.52, "mid")], 99)).toBe(h);
    expect(recordSnapshot(h, "sr", undefined, [row("Ahri", "S", 0.52)])).toBe(h);
    expect(recordSnapshot(h, "sr", "16.24", [])).toBe(h);
  });
});

describe("previousSnapshot / normalizeHistory", () => {
  it("finds the newest older patch for the mode", () => {
    let h = emptyHistory();
    for (const p of ["16.21", "16.22", "16.23"]) h = recordSnapshot(h, "aram", p, [row("Ahri", "S", 0.52)]);
    expect(previousSnapshot(h, "aram", "16.23")?.patch).toBe("16.22");
    expect(previousSnapshot(h, "aram", "16.24.2")?.patch).toBe("16.23");
    expect(previousSnapshot(h, "aram", "16.21")).toBeUndefined();
    expect(previousSnapshot(h, "sr", "16.23")).toBeUndefined();
  });

  it("drops junk from a loaded file", () => {
    expect(normalizeHistory(null)).toEqual(emptyHistory());
    expect(normalizeHistory({ v: 2, modes: {} })).toEqual(emptyHistory());
    const h = normalizeHistory({ v: 1, modes: { aram: [{ patch: "x", rows: [] }, { patch: "16.2", at: 0, rows: [] }, 5], sr: "nope" } });
    expect(h.modes).toEqual({ aram: [{ patch: "16.2", at: 0, rows: [] }] });
  });
});

