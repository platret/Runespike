import { describe, expect, it } from "vitest";
import { parseAccount, savedAccount } from "./account";

const queue = (queueType: string, tier: string, division: string, wins = 10, losses = 5) => ({ queueType, tier, division, leaguePoints: 45, wins, losses });
const raw = (queues: unknown[]) => ({ summoner: { gameName: "Test Player", tagLine: "EUW1", summonerLevel: 214, profileIconId: 29, puuid: "secret" }, ranked: { queues } });

describe("the signed-in account", () => {
  it("reads name, level, icon and both ranked queues", () => {
    expect(parseAccount(raw([queue("RANKED_SOLO_5x5", "GOLD", "II", 64, 58), queue("RANKED_FLEX_SR", "MASTER", "I"), queue("RANKED_TFT", "IRON", "IV")]), 5)).toEqual({
      riotId: "Test Player#EUW1",
      level: 214,
      icon: 29,
      at: 5,
      ranks: [
        { queue: "SOLORANKED", tier: "Gold", division: 2, lp: 45, wins: 64, losses: 58, winRate: 52 },
        { queue: "FLEXRANKED", tier: "Master", lp: 45, wins: 10, losses: 5, winRate: 67 },
      ],
    });
  });

  it("leaves out queues without a rank and never keeps the account's ids", () => {
    const account = parseAccount(raw([queue("RANKED_SOLO_5x5", "", "NA"), queue("RANKED_FLEX_SR", "NONE", "NA")]))!;
    expect(account.ranks).toEqual([]);
    expect(JSON.stringify(account)).not.toContain("secret");
  });

  it("gives nothing when nobody is signed in", () => {
    for (const x of [null, {}, { summoner: null }, { summoner: { gameName: "", tagLine: "" } }]) expect(parseAccount(x)).toBeUndefined();
    expect(parseAccount({ summoner: { gameName: "A", tagLine: "B" }, ranked: null })?.ranks).toEqual([]);
  });

  it("reads a saved account back and ignores a broken file", () => {
    const account = parseAccount(raw([queue("RANKED_SOLO_5x5", "GOLD", "II")]), 5)!;
    expect(savedAccount(JSON.parse(JSON.stringify(account)))).toEqual(account);
    for (const x of [null, 3, "x", {}, { riotId: "NoTag" }]) expect(savedAccount(x)).toBeNull();
    expect(savedAccount({ riotId: "A#B", ranks: "x" })).toEqual({ riotId: "A#B", level: 0, ranks: [], at: 0 });
  });
});
