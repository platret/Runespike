import { describe, expect, it } from "vitest";
import { discordActivity, validDiscordAppId } from "./discordStatus";

describe("Discord status text", () => {
  it("in game: champion, mode and elapsed time", () => {
    const a = discordActivity({ mode: "live", gameMode: "mayhem", baseChampion: { name: "Ahri" } as never, game: { gameTime: 125, me: { championName: "Ahri" } } as never }, 1_000_000_000);
    expect(a).toEqual({ details: "Playing Ahri", state: "ARAM: Mayhem · with Runespike", start: 1_000_000 - 125 });
  });
  it("champ select, and nothing otherwise", () => {
    expect(discordActivity({ mode: "champselect", gameMode: "sr", game: null } as never)?.details).toBe("In champ select");
    expect(discordActivity({ mode: "explore", gameMode: "sr", game: null } as never)).toBeNull();
    expect(discordActivity({ mode: "demo", gameMode: "sr", game: {} } as never)).toBeNull();
  });

  it("only accepts a real application ID", () => {
    expect(validDiscordAppId(" 123456789012345678 ")).toBe(true);
    for (const id of ["", "abc", "12345"]) expect(validDiscordAppId(id), id).toBe(false);
  });
});
