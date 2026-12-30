import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../app/store";
import { loadLanguage, setLanguage, t } from "../i18n";
import { hudOf } from "./hudSettings";
import { OVERLAYS, OVERLAY_GROUPS, PICK_DETECTION, SHOP_DETECTION, overlayOn, overlayPatch, overlayWarning, type OverlayId } from "./overlaysModel";

beforeAll(async () => {
  await loadLanguage("es");
  await loadLanguage("pt");
});

const base = (patch: Partial<Settings> = {}): Settings => ({ ...structuredClone(DEFAULT_SETTINGS), ...patch });
const apply = (s: Settings, patch: Partial<Settings>): Settings => ({ ...s, ...patch });

describe("overlays model", () => {
  afterEach(() => setLanguage("en"));

  it("lists every overlay once, grouped by when it shows", () => {
    const ids = (group?: string) => OVERLAYS.filter((o) => o.group === group).map((o) => o.id);
    expect(OVERLAY_GROUPS.map(ids)).toEqual([
      ["timers", "coach", "voice", "scoreboard", "levelup"],
      ["champselect", "loadingtags", "matchwindow", "postgame"],
      ["augments"],
    ]);
    expect(ids()).toEqual(["hud"]);
    expect(new Set(OVERLAYS.map((o) => o.id)).size).toBe(11);
  });

  it("each toggle turns its own setting on and off and reads it back", () => {
    for (const o of OVERLAYS) {
      let s = base();
      s = apply(s, overlayPatch(o.id, false, s));
      expect(overlayOn(o.id, s), `${o.id} off`).toBe(false);
      s = apply(s, overlayPatch(o.id, true, s));
      expect(overlayOn(o.id, s), `${o.id} on`).toBe(true);
    }
  });

  it("is bound to the existing settings (no new ones)", () => {
    const s = base();
    const keys = (id: OverlayId) => Object.keys(overlayPatch(id, true, s));
    expect(keys("hud")).toEqual(["hudEnabled"]);
    expect(keys("augments")).toEqual(["autoDetectAugments"]);
    expect(keys("levelup")).toEqual(["hud"]);
    expect(keys("loadingtags")).toEqual(["loadingTags"]);
    expect(keys("champselect")).toEqual(["autoShowChampSelect"]);
    expect(keys("postgame")).toEqual(["showPostGame"]);
    for (const o of OVERLAYS) for (const k of keys(o.id)) expect(k in DEFAULT_SETTINGS, k).toBe(true);
  });

  it("the level-up arrow keeps the rest of the HUD settings", () => {
    const s = base();
    const hud = { ...hudOf(s), scale: 1.3, barX: 0.41 };
    const withHud = apply(s, { hud });
    const next = apply(withHud, overlayPatch("levelup", false, withHud));
    expect(hudOf(next).levelArrows).toBe(false);
    expect(hudOf(next).scale).toBe(1.3);
    expect(hudOf(next).barX).toBe(0.41);
  });

  it("the pick bar keeps the pick bar / full overlay choice", () => {
    const s = base({ autoShowChampSelect: true, champSelectFull: true });
    const off = apply(s, overlayPatch("champselect", false, s));
    expect(off.champSelectFull).toBe(true);
    const on = apply(off, overlayPatch("champselect", true, off));
    expect(on.autoShowChampSelect).toBe(true);
    expect(on.champSelectFull).toBe(true);
  });

  it("warns when an overlay needs another one that's off", () => {
    const fix = (id: OverlayId, s: Settings) => overlayWarning(id, s)?.fix?.patch;
    expect(overlayWarning("timers", base({ hudEnabled: false }))?.text).toMatch(/item panel/);
    expect(fix("timers", base({ hudEnabled: false }))).toEqual({ hudEnabled: true });
    expect(overlayWarning("timers", base())).toBeNull();
    const hud = { ...DEFAULT_SETTINGS.hud, levelArrows: true };
    expect(overlayWarning("levelup", base({ hud, hudEnabled: false }))).toBeNull();
    expect(fix("levelup", base({ hud, hudEnabled: false, autoDetectAugments: false }))).toEqual({ hudEnabled: true });
    expect(overlayWarning("loadingtags", base())).toBeNull();
    expect(overlayWarning("loadingtags", base({ webStats: false }))?.text).toMatch(/live stats/);
    expect(fix("loadingtags", base({ webStats: false }))).toEqual({ webStats: true });
    expect(fix("loadingtags", base({ hudEnabled: false, autoDetectAugments: false }))).toEqual({ hudEnabled: true });
  });

  it("no warning for an overlay that's off", () => {
    expect(overlayWarning("timers", base({ hudEnabled: false, objectiveTimers: false }))).toBeNull();
    expect(overlayWarning("loadingtags", base({ webStats: false, loadingTags: false }))).toBeNull();
  });

  it("every title, description and warning has Spanish and Portuguese text", () => {
    const warnings = [overlayWarning("timers", base({ hudEnabled: false })), overlayWarning("loadingtags", base({ webStats: false }))];
    const strings = [
      ...OVERLAY_GROUPS,
      ...[...OVERLAYS, SHOP_DETECTION, PICK_DETECTION].flatMap((o) => [o.title, o.desc]),
      ...warnings.flatMap((w) => [w!.text, ...(w!.fix ? [w!.fix.label] : [])]),
    ];
    for (const lang of ["es", "pt"] as const) {
      setLanguage(lang);
      for (const s of strings) expect(t(s), `${lang}: ${s}`).not.toBe(s);
    }
  });
});
