import { describe, expect, it } from "vitest";
import { riftData } from "../dev/riftData";
import { counterOf } from "../views/hudModel";
import { HUD_DEFAULTS, hudPreset } from "../views/hudSettings";
import { sampleModel, type HudModel } from "../views/MiniHud";
import { shownModel } from "./hudFeed";

const poll = (gold: number): HudModel => ({
  ...sampleModel(),
  gold,
  shop: { buyNow: [], saveFor: { name: "Terminus", icon: "", need: 3000 - gold } },
  power: { team: gold },
  farm: { cs: gold, perMin: gold / 100 },
});

describe("what the overlay window is sent", () => {
  it("stays the same while only gold and hidden numbers move", () => {
    expect(shownModel(poll(500), HUD_DEFAULTS)).toEqual(shownModel(poll(640), HUD_DEFAULTS));
  });

  it("sends how to counter the lane opponent, the same on every poll", () => {
    const { championsById } = riftData();
    const sent = (gold: number) => shownModel({ ...poll(gold), counter: counterOf(championsById.get("Garen"), championsById.get("Darius")) }, HUD_DEFAULTS);
    expect(sent(500).counter?.name).toBe("Darius");
    expect(sent(500)).toEqual(sent(640));
  });

  it("keeps everything the chosen widgets draw", () => {
    const m = poll(500);
    const full = shownModel(m, { ...HUD_DEFAULTS, ...hudPreset("full"), showPower: true, showStats: true });
    expect(full).toMatchObject({ picks: m.picks, gold: 500, power: m.power, farm: m.farm, stats: m.stats });
  });

  it("keeps the shop advice in modes without item picks", () => {
    const m = { ...poll(500), picks: undefined };
    expect(shownModel(m, HUD_DEFAULTS)).toMatchObject({ gold: 500, shop: m.shop, next: m.next });
  });
});
