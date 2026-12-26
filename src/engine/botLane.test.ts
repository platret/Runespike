import { describe, expect, it } from "vitest";
import { riftData } from "../dev/riftData";
import { botLane, duoStyle, type Duo } from "./botLane";
import { championAxes } from "./comp";
import { findChampion } from "./staticData";

const data = riftData();
const duo = (adc: string, support: string): Duo => ({ adc: findChampion(data, adc)!, support: findChampion(data, support)! });
const rate = (winRate: number, games = 5000) => ({ winRate, games }) as never;

describe("bot lane, two against two", () => {
  it("gives no chance until both lane numbers are known", () => {
    const [you, them] = [duo("Vayne", "Lulu"), duo("Jinx", "Nautilus")];
    expect(botLane({ you, them }).chance).toBeUndefined();
    expect(botLane({ you, them, adc: rate(0.52) }).chance).toBeUndefined();
    expect(botLane({ you, them, adc: rate(0.5), support: rate(0.5) }).chance).toBeCloseTo(0.5);
  });

  it("adds both matchups and how well each pair does together, within limits", () => {
    const [you, them] = [duo("Vayne", "Lulu"), duo("Jinx", "Nautilus")];
    const base = botLane({ you, them, adc: rate(0.52), support: rate(0.51) }).chance!;
    expect(base).toBeCloseTo(0.53, 2);
    expect(botLane({ you, them, adc: rate(0.52), support: rate(0.51), together: { you: rate(0.54), them: rate(0.5) } }).chance!).toBeGreaterThan(base);
    expect(botLane({ you, them, adc: rate(0.52), support: rate(0.51), together: { you: rate(0.6, 150), them: rate(0.5) } }).chance).toBeCloseTo(base);
    expect(botLane({ you, them, adc: rate(0.9), support: rate(0.9) }).chance!).toBeLessThan(0.67);
  });

  it("is the same lane from both sides", () => {
    const [a, b] = [duo("Vayne", "Lulu"), duo("Jinx", "Nautilus")];
    const one = botLane({ you: a, them: b });
    const other = botLane({ you: b, them: a });
    const flip = { you: "them", them: "you" } as const;
    expect(other.phases).toEqual(one.phases.map((p) => p && flip[p]));
  });

  it("names the champion who starts the fight", () => {
    expect(championAxes(findChampion(data, "Nautilus")!).engage).toBeGreaterThanOrEqual(2.5);
    expect(duoStyle(duo("Jinx", "Nautilus"))).toEqual({ k: "engage", name: "Nautilus" });
    expect(botLane({ you: duo("Vayne", "Lulu"), them: duo("Jinx", "Nautilus") }).plan).toContainEqual({ k: "engage", side: "them", name: "Nautilus" });
  });
});
