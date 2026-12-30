import { describe, expect, it } from "vitest";
import { riftData } from "../dev/riftData";
import type { Champion, PlayerState } from "../engine/types";
import { levelSequence } from "../engine/guide";
import { nextSkill, pendingPoints, skillRules } from "../engine/skillRules";
import { counterRows, damageSplit, powerOf, shopOf } from "./hudLogic";
import { counterOf } from "./hudModel";
import { BENCH_DEFAULTS, HUD_DEFAULTS, HUD_WIDGETS, abilitySlotCss, besideItemsCss, handBar, hudFrac, hudPreset, isAutoBar, moveWidget, normalizeHud, normalizeOrder, presetFrac } from "./hudSettings";
import { bigFit, fullFit } from "./layoutMath";


describe("hud settings migration", () => {
  it("fills a v1 object (preset position only) with defaults and keeps its values", () => {
    const h = normalizeHud({ position: "bottom-left", scale: 1.2, opacity: 0.7, showNextItem: false, showThreats: true, showSkillOrder: false, showBuildPath: true, compact: true });
    expect(h.position).toBe("bottom-left");
    expect(h.x).toBeNull();
    expect(h.y).toBeNull();
    expect(h.scale).toBe(1.2);
    expect(h.showNextItem).toBe(false);
    expect(h.showAugments).toBe(false); // slim default
    expect(h.showHint).toBe(false); // lean default
    expect(h.showPower).toBe(false); // opt-in widget
    expect(h.order).toEqual(HUD_WIDGETS);
    expect(h.collapsed).toBe(false);
    // falls back to the preset's free position
    expect(hudFrac(h)).toEqual(presetFrac("bottom-left"));
  });

  it("clamps / rejects invalid values", () => {
    const h = normalizeHud({ x: 3, y: -1, scale: 9, opacity: 0, position: "middle" });
    expect(h.x).toBe(1);
    expect(h.y).toBe(0);
    expect(h.scale).toBe(1.6);
    expect(h.opacity).toBe(0.15);
    expect(h.position).toBe(HUD_DEFAULTS.position);
    expect(normalizeHud({ x: 0.5 }).x).toBeNull(); // both or neither
    expect(normalizeHud(null)).toEqual(HUD_DEFAULTS);
  });

  it("uses a saved free position over the preset", () => {
    expect(hudFrac(normalizeHud({ position: "top-left", x: 0.3, y: 0.8 }))).toEqual({ x: 0.3, y: 0.8 });
  });

  it("normalizes and reorders widgets", () => {
    expect(normalizeOrder(["skill", "bogus", "skill", "shop"])).toEqual(["skill", "shop", "path", "threats", "augments", "power", "farm", "stats"]);
    expect(moveWidget(["shop", "path", "skill"], "path", -1)).toEqual(["path", "shop", "skill"]);
    expect(moveWidget(["shop", "path"], "shop", -1)).toEqual(["shop", "path"]);
    expect(moveWidget(["shop", "path"], "path", 1)).toEqual(["shop", "path"]);
  });
});

const SKILLS = ["Q", "W", "E", "R"] as const;

describe("next skill", () => {
  // Q max, then W, R at 6/11/16
  const order = ["Q", "W", "E", "Q", "Q", "R", "Q", "W", "Q", "W", "R", "W", "W", "E", "E", "R", "E", "E"] as const;
  it("follows the plan from the points actually spent", () => {
    expect(nextSkill([...order], { Q: 1, W: 1, E: 0, R: 0 }, 3)).toBe("E");
    expect(nextSkill([...order], { Q: 3, W: 1, E: 1, R: 0 }, 6)).toBe("R");
  });
  it("adapts when the player deviated", () => {
    // Took E early instead of Q: next planned Q point still due.
    expect(nextSkill([...order], { Q: 1, W: 1, E: 2, R: 0 }, 5)).toBe("Q");
  });
  it("respects rank caps", () => {
    // Level 2 can't put a second point in Q yet (cap ceil(2/2) = 1).
    expect(nextSkill(["Q", "Q", "W"], { Q: 1, W: 0, E: 0, R: 0 }, 2)).toBe("W");
  });
  it("returns nothing when no point is available", () => {
    expect(nextSkill([...order], { Q: 1, W: 1, E: 1, R: 0 }, 3)).toBeUndefined();
    expect(pendingPoints({ Q: 1, W: 1, E: 0, R: 0 }, 3)).toBe(1);
    expect(pendingPoints(undefined, 3)).toBe(0);
    expect(pendingPoints({ Q: 5, W: 5, E: 5, R: 3 }, 20)).toBe(0);
  });
  it("says what the next point goes into after a detour", () => {
    expect(nextSkill(levelSequence({ max: ["Q", "W", "E"], start: ["Q", "W", "E"] }), { Q: 2, W: 3, E: 1, R: 1 }, 8)).toBe("Q");
  });
  it("doesn't count a free ultimate as a spent point", () => {
    const karma = skillRules("Karma");
    expect(pendingPoints({ Q: 0, W: 0, E: 0, R: 1 }, 1, karma)).toBe(1);
    expect(nextSkill([...order], { Q: 3, W: 1, E: 1, R: 1 }, 6, karma)).toBe("R");
    expect(pendingPoints({ Q: 3, W: 1, E: 1, R: 2 }, 6, karma)).toBe(0);
  });
  it("never advises an ultimate that can't be levelled", () => {
    for (const id of ["Jayce", "Aphelios"]) {
      const rules = skillRules(id);
      const seq = levelSequence({ max: ["Q", "W", "E"], start: ["Q", "W", "E"] }, rules);
      expect(seq).toHaveLength(18);
      expect(seq).not.toContain("R");
      expect(nextSkill(seq, { Q: 3, W: 1, E: 1, R: 1 }, 6, rules)).toBe(id === "Jayce" ? "W" : "Q");
    }
    expect(levelSequence({ max: ["Q", "W", "E"], start: ["Q", "Q", "Q"] }, skillRules("Aphelios")).slice(0, 6)).toEqual(Array(6).fill("Q"));
  });
  it("treats Udyr's four stances alike", () => {
    const seq = levelSequence({ max: ["Q", "E", "W", "R"], start: ["Q", "W", "E"] }, skillRules("Udyr"));
    expect(seq.slice(0, 7)).toEqual(["Q", "W", "E", "Q", "Q", "E", "Q"]);
    expect(seq.filter((k) => k === "Q")).toHaveLength(6);
  });
});

describe("damage split", () => {
  const champ = (id: string, damage: Champion["damage"], archetype = "mage_burst"): PlayerState => ({
    championName: id,
    champion: { id, key: 1, name: id, tags: [], archetype: archetype as Champion["archetype"], damage, ranged: true, traits: { heal: 0, shield: 0, cc: 0 }, icon: "" },
    riotId: id,
    team: "CHAOS",
    level: 1,
    items: [],
    kills: 0,
    deaths: 0,
    assists: 0,
    isMe: false,
  });
  it("is undefined with no known enemies", () => {
    expect(damageSplit([])).toBeUndefined();
  });
  it("sums to 1 and counts true damage", () => {
    const s = damageSplit([champ("Lux", "ap"), champ("Vayne", "ad", "adc_onhit"), champ("Garen", "ad", "bruiser")])!;
    expect(s.ad + s.ap + s.tru).toBeCloseTo(1);
    expect(s.tru).toBeGreaterThan(0.1);
    expect(s.ad).toBeGreaterThan(s.ap);
  });
});

describe("shop contract", () => {
  it("reads derived.shop defensively", () => {
    expect(shopOf(undefined)).toBeUndefined();
    expect(shopOf({})).toBeUndefined();
    expect(shopOf({ shop: { buyNow: "nope" } })).toBeUndefined();
    expect(shopOf({ shop: { phase: "mid", phaseLabel: "Mid game", buyNow: [], tips: [] } })?.phaseLabel).toBe("Mid game");
  });
});

describe("hud power line", () => {
  it("reads team and lane diffs from derived.power and hides when empty", () => {
    expect(powerOf({})).toBeUndefined();
    expect(powerOf({ power: { teamsComparable: false, ally: {}, enemy: {}, diff: { itemGold: 900 } } })).toBeUndefined();
    const p = powerOf({
      power: { teamsComparable: true, ally: {}, enemy: {}, diff: { itemGold: -2100 }, myLane: { lane: "MIDDLE", itemGold: 450, enemy: { championName: "Zed" } } },
    });
    expect(p).toEqual({ team: -2100, lane: { label: "Mid", diff: 450, vs: "Zed" } });
  });
  it("adds the spike line: your next item and enemies close to finishing one", () => {
    const p = powerOf({
      shop: { phase: "mid", phaseLabel: "Mid", buyNow: [], tips: [], saveFor: { itemId: "3089", name: "Rabadon's Deathcap", need: 900 } },
      power: {
        teamsComparable: true,
        ally: { itemGold: 5000 },
        enemy: { itemGold: 5200 },
        diff: { itemGold: -200 },
        builds: [
          { championName: "Zed", toward: { missing: 400 } },
          { championName: "Lux", toward: { missing: 1600 } },
          { championName: "Sona" },
        ],
      },
    });
    expect(p?.spike).toEqual({ next: { name: "Rabadon's Deathcap", need: 900 }, enemyClose: ["Zed"] });
  });
});

describe("HUD presets", () => {
  it("Standard is the item panel alone, Minimal the small stats table, Full every widget", async () => {
    const { HUD_DEFAULTS, activeHudPreset, hudPreset, normalizeHud } = await import("./hudSettings");
    const custom = normalizeHud({ x: 0.3, y: 0.7, scale: 1.2, showPower: true });
    const min = normalizeHud({ ...custom, ...hudPreset("minimal") });
    expect(min).toMatchObject({ showStats: true, showNextItem: false, showSkillOrder: false, showBuildPath: false, showThreats: false, showAugments: false, showPower: false, showHint: false, compact: true });
    // Position and size are kept.
    expect(min).toMatchObject({ x: 0.3, y: 0.7, scale: 1.2 });
    expect(activeHudPreset(min)).toBe("minimal");
    const full = normalizeHud({ ...min, ...hudPreset("full") });
    expect(activeHudPreset(full)).toBe("full");
    expect(full.showBuildPath).toBe(true); // Full: every widget
    expect(full.showTips).toBe(true);
    expect(full.scale).toBe(1.2);
    expect(activeHudPreset(custom)).toBeUndefined();
    expect(activeHudPreset(HUD_DEFAULTS)).toBe("standard");
  });
});

describe("death shop view", () => {
  it("expands the HUD with the shop first and on", async () => {
    const { deathView, normalizeHud } = await import("./hudSettings");
    const minimal = normalizeHud({ collapsed: true, compact: true, showNextItem: false, order: ["path", "skill", "shop", "threats", "augments", "power"] });
    const d = deathView(minimal);
    expect(d).toMatchObject({ collapsed: false, compact: false, showNextItem: true });
    expect(d.order[0]).toBe("shop");
    expect(d.order).toHaveLength(8);
    expect(normalizeHud({}).deathShop).toBe(true);
  });
});

describe("HUD fade during play", () => {
  it("wakes for death, augments, gold for the next item and the opening (not a skill point)", async () => {
    const { hudWakeReason } = await import("./hudLogic");
    const mid = { gameTime: 600 };
    expect(hudWakeReason(mid)).toBeUndefined();
    expect(hudWakeReason({ ...mid, dead: true })).toBe("dead");
    expect(hudWakeReason({ ...mid, augmentCards: true })).toBe("augments");
    expect(hudWakeReason({ ...mid, pendingSkill: 1 } as Parameters<typeof hudWakeReason>[0])).toBeUndefined();
    expect(hudWakeReason({ ...mid, canBuy: true })).toBe("buy");
    expect(hudWakeReason({ gameTime: 30 })).toBe("start");
  });
  it("is off by default and its opacity is clamped", async () => {
    const { normalizeHud } = await import("./hudSettings");
    expect(normalizeHud({})).toMatchObject({ idleDim: false, idleOpacity: 0.2 });
    expect(normalizeHud({ idleDim: true, idleOpacity: 9 })).toMatchObject({ idleDim: true, idleOpacity: 0.6 });
  });
});

describe("level-up arrow position", () => {
  const at = (css: string, w: number, h: number) => {
    const [, vw, vh] = /^calc\(([-\d.]+)vw \+ ([-\d.]+)vh\)$/.exec(css) ?? [undefined, "0", parseFloat(css)];
    return (Number(vw) * w + Number(vh) * h) / 100;
  };
  const slot = (key: "Q" | "W" | "E" | "R", scale: number | null, w: number, h: number, hud = HUD_DEFAULTS) => {
    const css = abilitySlotCss(hud, key, scale);
    return { x: at(css.left, w, h), y: at(css.top, w, h), size: at(css.size, w, h) };
  };
  it("sits on League's own ability bar at every HUD size", () => {
    const rows: Array<[number, number[], number]> = [
      [0, [827.5, 871.5, 915.4, 959.4], 1012.3],
      [0.5, [793.4, 848.7, 904, 959.3], 994.8],
      [1, [759.3, 825.9, 892.5, 959.1], 977.4],
    ];
    for (const [scale, xs, y] of rows) {
      const slots = SKILLS.map((k) => slot(k, scale, 1920, 1080));
      slots.forEach((s, i) => expect(Math.abs(s.x - xs[i]!)).toBeLessThan(0.2));
      expect(Math.abs(slots[0]!.y - y)).toBeLessThan(0.1);
    }
    expect(slot("Q", 1, 2560, 1440).size).toBeCloseTo(76.8, 1);
  });
  it("keeps the same distance from the middle on an ultrawide", () => {
    for (const scale of [0, 0.5, 1]) expect(slot("Q", scale, 3440, 1440).x - 1720).toBeCloseTo(slot("Q", scale, 2560, 1440).x - 1280, 1);
  });
  it("keeps today's size when League's HUD size isn't known", () => {
    expect(Math.abs(slot("Q", null, 1920, 1080).x - 818.7)).toBeLessThan(0.3);
  });
  it("a bar lined up by hand wins over League's HUD size", () => {
    const mine = { ...HUD_DEFAULTS, barX: 0.5, barY: 0.9, barGap: 0.05 };
    for (const scale of [null, 0, 1]) {
      expect(slot("Q", scale, 1920, 1080, mine)).toMatchObject({ x: 879, y: 972 });
      expect(slot("W", scale, 1920, 1080, mine).x).toBe(933);
    }
  });
  it("turns into hand-set numbers without moving", () => {
    const hand = handBar(HUD_DEFAULTS, 1, { width: 1920, height: 1080 });
    for (const k of SKILLS) expect(Math.abs(slot(k, null, 1920, 1080, hand).x - slot(k, 1, 1920, 1080).x)).toBeLessThan(0.5);
    expect(Math.abs(slot("Q", null, 1920, 1080, hand).y - slot("Q", 1, 1920, 1080).y)).toBeLessThan(0.5);
    expect(isAutoBar(hand)).toBe(false);
  });
  it("puts the item panel right of League's items at every HUD size", () => {
    for (const [scale, questEdge] of [[0.13, 1269], [0.5, 1325], [1, 1399]] as const) expect(at(besideItemsCss(HUD_DEFAULTS, scale), 1920, 1080)).toBeGreaterThan(questEdge);
  });
});

describe("farming widget", () => {
  it("is off by default, on in Full, and old settings get it appended", () => {
    expect(HUD_DEFAULTS.showFarm).toBe(false);
    expect(hudPreset("full").showFarm).toBe(true);
    expect(normalizeHud({ order: ["shop", "skill"] }).order.at(-1)).toBe("stats");
    expect(normalizeHud({ showFarm: true }).showFarm).toBe(true);
  });
});

describe("ability bar default", () => {
  it("is League's measured bar and a calibrated one is kept", () => {
    expect(normalizeHud({})).toMatchObject({ barX: 0.463, barY: 0.932, barGap: 0.0435 });
    expect(normalizeHud({ barX: 0.48, barY: 0.94, barGap: 0.05 })).toMatchObject({ barX: 0.48, barY: 0.94, barGap: 0.05 });
  });
});

describe("slim Standard", () => {
  it("is the default and Full turns it off", async () => {
    const { HUD_DEFAULTS: H, hudPreset } = await import("./hudSettings");
    expect(H.slim).toBe(true);
    expect(hudPreset("standard")).toMatchObject({ slim: true, showAugments: false });
    expect(hudPreset("full").slim).toBe(false);
  });
});

describe("saved HUDs", () => {
  it("keep what the player switched on", async () => {
    const { normalizeSettings } = await import("../app/store");
    const s = normalizeSettings({ hud: { showStats: true, showBuildPath: true, slim: false, x: 0.9, y: 0.1 } });
    expect(s.hud).toMatchObject({ showStats: true, showBuildPath: true, slim: false, x: 0.9, y: 0.1, showNextItem: true });
  });
});

describe("stats box options", () => {
  it("keep the original look for stored HUDs without them, and are read defensively", () => {
    const old = normalizeHud({ showStats: true, compact: true });
    expect(old.bench).toEqual(BENCH_DEFAULTS);
    expect(old.bench).toMatchObject({ csm: true, gpm: true, kp: true, kda: true, vis: false, mode: "standard", compare: "game" });
    const set = normalizeHud({ bench: { gpm: false, vis: true, mode: "detailed", compare: "champion" } });
    expect(set.bench).toEqual({ ...BENCH_DEFAULTS, gpm: false, vis: true, mode: "detailed", compare: "champion" });
    const junk = normalizeHud({ bench: { csm: "no", mode: "huge", compare: 3 } });
    expect(junk.bench).toEqual(BENCH_DEFAULTS);
    expect(normalizeHud({ bench: null }).bench).toEqual(BENCH_DEFAULTS);
  });
});

describe("how to counter the lane opponent", () => {
  const { championsById } = riftData();
  const against = (me: string, enemy: string) => counterOf(championsById.get(me), championsById.get(enemy));

  it("says what to dodge, one own answer and what to wait for", () => {
    const c = against("Garen", "Darius")!;
    expect(c).toMatchObject({ name: "Darius", wait: { key: "E" } });
    expect(c.dodge.map((d) => [d.key, d.answer?.key])).toEqual([["Q", "Q"], ["E", undefined]]);
    for (const text of [...c.dodge.map((d) => d.text), c.dodge[0]!.answer!.text, c.wait.text]) expect(text).toBeTruthy();
  });

  it("is empty without a known lane opponent", () => {
    expect(counterOf(championsById.get("Garen"), undefined)).toBeUndefined();
    expect(counterOf(championsById.get("Garen"), { ...championsById.get("Darius")!, id: "BrandNew" })).toBeUndefined();
  });

  it("is on by default, also for saved HUDs, and stays off once switched off", () => {
    expect(normalizeHud({ showStats: true }).showCounter).toBe(true);
    expect(normalizeHud({ showCounter: false }).showCounter).toBe(false);
  });

  it("keeps all five enemy lines at the default size on a 1080p screen", () => {
    const panel = { ...hudFrac(HUD_DEFAULTS), scale: HUD_DEFAULTS.scale };
    for (const enemy of championsById.values()) {
      const c = counterOf(championsById.get("Garen"), enemy);
      if (!c) continue;
      const rows = counterRows(c);
      expect(bigFit({ width: 1920, height: 1080 }, panel, 5 + rows)!.enemies - rows, enemy.id).toBe(5);
    }
  });

  it("never pays for the tips with enemy lines, whatever the size", () => {
    for (const screen of [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }, { width: 1366, height: 768 }])
      for (const scale of [0.85, 1, 1.2])
        for (const rows of [3, 4, 5]) {
          const panel = { ...hudFrac(HUD_DEFAULTS), scale };
          const full = fullFit(screen, panel, 5, rows)!;
          expect(full.fit.enemies).toBe(bigFit(screen, panel, 5)!.enemies);
          if (screen.width > 1366) expect(full.tips).toBe(true);
        }
  });
});

describe("item panel", () => {
  const source = {
    item: (name: string) => ({ id: name.length, name, icon: `${name}.png`, cost: 1000 }),
    champion: (name: string) => ({ id: name, name, icon: `${name}.png` }),
  };
  const sample = async () => {
    const { sampleModel } = await import("./MiniHud");
    return sampleModel(source as never).picks!;
  };

  it("the sample shows several options, each with a reason", async () => {
    const picks = await sample();
    expect(picks.top).toHaveLength(3);
    expect(picks.more).toHaveLength(3);
    for (const p of picks.top) {
      expect(p.icon).toMatch(/\.png$/);
      expect(p.reason).toBeTruthy();
      expect(p.affordable || !!p.buyNow).toBe(true);
    }
    expect(picks.team.enemies).toHaveLength(5);
  });

  it("stays hidden until the player is known and says so when the build is full", async () => {
    const { picksShown } = await import("./PicksPanel");
    const picks = await sample();
    expect(picksShown(picks)).toBe(true);
    expect(picksShown({ ...picks, status: "no-enemies" })).toBe(true);
    expect(picksShown({ ...picks, status: "unknown-me" })).toBe(false);
    expect(picksShown({ ...picks, top: [] })).toBe(false);
    expect(picksShown({ ...picks, status: "full", top: [] })).toBe(true);
  });

  it("keeps the most fed enemies, in scoreboard order, when lines are dropped", async () => {
    const { mostFed } = await import("./PicksPanel");
    const { enemies } = (await sample()).team;
    expect(mostFed(enemies, 5)).toEqual(enemies);
    const two = mostFed(enemies, 2);
    expect(two).toHaveLength(2);
    expect(two.map((e) => e.name)).toContain("Syndra");
    expect(enemies.filter((e) => two.includes(e))).toEqual(two);
    expect(mostFed(enemies, 0)).toEqual([]);
  });
});
