import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { draftOf } from "./draft";
import { findChampion } from "./staticData";

const data = makeFixtureStaticData();
const team = (...ids: string[]) => ids.map((id) => findChampion(data, id)!);
const ours = team("Malphite", "Jinx", "Ahri", "Garen", "Lux");

describe("draft comparison", () => {
  it("waits for three of your champions", () => {
    expect(draftOf(ours.slice(0, 2), [], "sr")).toBeUndefined();
    expect(draftOf(ours.slice(0, 3), [], "sr")).toMatchObject({ phases: [] });
  });

  it("compares the phases once three enemies are known", () => {
    const early = draftOf(ours, ours.slice(0, 2), "sr")!;
    expect(early.phases).toEqual([]);
    expect(early.axes.every((a) => a.enemy === undefined)).toBe(true);
    const even = draftOf(ours, ours, "sr")!;
    expect(even.phases.map((p) => [p.phase, p.lead])).toEqual([["early", "even"], ["mid", "even"], ["late", "even"]]);
    expect(even.axes.every((a) => a.ally === a.enemy)).toBe(true);
  });

  it("says who is stronger and keeps the notes short", () => {
    const vs = draftOf(ours, team("Garen", "Garen", "Garen", "Garen", "Garen"), "sr")!;
    for (const { diff, lead } of vs.phases) expect(lead).toBe(Math.abs(diff) < 0.05 ? "even" : diff > 0 ? "you" : "them");
    expect(vs.phases.at(-1)!.lead).toBe("you");
    expect(vs.notes.length).toBeLessThanOrEqual(4);
    expect(new Set(vs.notes.map((n) => n.key)).size).toBe(vs.notes.length);
  });

  it("has nothing to compare in Arena", () => {
    expect(draftOf(ours, ours, "arena")).toBeUndefined();
  });
});
