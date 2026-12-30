import { describe, expect, it } from "vitest";
import { makeFixtureStaticData } from "../dev/fixture";
import { playedRole } from "./playedRole";
import type { MatchRecord } from "./types";

const data = makeFixtureStaticData();
const role = (champion: string, more: Partial<MatchRecord>, told?: Parameters<typeof playedRole>[2]) => playedRole({ champion, durationSec: 1800, gameMode: "CLASSIC", augments: [], ...more } as MatchRecord, data.championsById.get(champion), told);

describe("the role you played", () => {
  it("knows a support by the farm, whatever the champion", () => {
    expect(role("Leona", { cs: 30 })).toBe("support");
    expect(role("Leona", { cs: 75, stats: { visionScore: 60 } })).toBe("support");
    expect(role("Lulu", { stats: { totalMinionsKilled: 30, neutralMinionsKilled: 0, visionScore: 60 } })).toBe("support");
  });

  it("doesn't turn a laner with a bad game into a support", () => {
    expect(role("Jinx", { cs: 80, stats: { visionScore: 15 } })).toBe("bot");
  });

  it("knows a jungler by the monsters, but not by a few of them", () => {
    expect(role("LeeSin", { cs: 170, stats: { neutralMinionsKilled: 140, totalMinionsKilled: 30 } })).toBe("jungle");
    expect(role("Lulu", { cs: 9, stats: { neutralMinionsKilled: 5, totalMinionsKilled: 4 } })).toBe("support");
  });

  it("goes by the champion when the farm is unknown", () => {
    expect(role("Lulu", {})).toBe("support");
    expect(role("Jinx", {})).toBe("bot");
  });

  it("believes the client unless the farm says otherwise", () => {
    expect(role("Leona", {}, "support")).toBe("support");
    expect(role("Leona", { cs: 30 }, "mid")).toBe("support");
    expect(role("Lulu", { cs: 200 }, "top")).toBe("top");
    expect(role("Jinx", { cs: 200 }, "support")).toBe("bot");
    expect(role("Lulu", { cs: 200 }, "support")).toBe("mid");
  });
});
