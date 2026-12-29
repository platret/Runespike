import { describe, expect, it } from "vitest";
import { NO_BUFFS, heldBuffs, watchBuffs, type BuffWatch } from "./buffHolders";
import type { TeamBuff } from "./objectives";
import type { PlayerState } from "./types";

const player = (name: string, dead: string[]) => ({ championName: name, riotId: `${name}#EUW`, ...(dead.includes(name) ? { dead: true } : {}) }) as PlayerState;
const teams = (...dead: string[]) => ({ me: player("Jinx", dead), allies: ["Ornn", "Lulu"].map((n) => player(n, dead)), enemies: ["Zed", "Vi"].map((n) => player(n, dead)) });
const baron: TeamBuff = { id: "baron", ends: 1480, ally: true };
const elder: TeamBuff = { id: "elder", ends: 1550, ally: false };

function play(buffs: TeamBuff[], ...polls: string[][]) {
  let watch: BuffWatch = NO_BUFFS;
  let snap = teams();
  for (const dead of polls) {
    snap = teams(...dead);
    watch = watchBuffs(watch, snap, buffs);
  }
  return heldBuffs(watch, snap, buffs).map((b) => ({ id: b.id, mine: b.mine, who: b.holders.map((h) => h.name) }));
}

describe("who still has a team buff", () => {
  it("is everyone on that team who is alive when it's taken", () => {
    expect(play([baron, elder], ["Lulu"])).toEqual([
      { id: "baron", mine: true, who: ["Jinx", "Ornn"] },
      { id: "elder", mine: false, who: ["Zed", "Vi"] },
    ]);
  });

  it("drops whoever dies and doesn't give it back when they respawn", () => {
    expect(play([baron], [], ["Jinx"], [])).toEqual([{ id: "baron", mine: false, who: ["Ornn", "Lulu"] }]);
  });

  it("ends for a team once all of them have died", () => {
    expect(play([baron, elder], ["Zed"], ["Vi"], []).map((b) => b.id)).toEqual(["baron"]);
  });

  it("starts over with the next Baron", () => {
    const watch = watchBuffs(NO_BUFFS, teams("Jinx"), [baron]);
    const next = { ...baron, ends: 1900 };
    expect(heldBuffs(watchBuffs(watch, teams(), [next]), teams(), [next])[0]!.mine).toBe(true);
  });
});
