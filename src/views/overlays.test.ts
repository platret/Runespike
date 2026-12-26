import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings } from "../app/store";
import { loadLanguage, setLanguage, t } from "../i18n";
import { hudOf } from "./hudSettings";
import { OVERLAYS, overlayOn, overlayPatch, overlayWarning, validDiscordAppId, type OverlayId } from "./overlaysModel";

beforeAll(async () => {
  await loadLanguage("es");
  await loadLanguage("pt");
});

const base = (patch: Partial<Settings> = {}): Settings => ({ ...structuredClone(DEFAULT_SETTINGS), ...patch });
const apply = (s: Settings, patch: Partial<Settings>): Settings => ({ ...s, ...patch });

describe("overlays model", () => {
  afterEach(() => setLanguage("en"));

  it("lists every overlay once, in a stable order", () => {
    expect(OVERLAYS.map((o) => o.id)).toEqual(["hud", "timers", "coach", "voice", "scoreboard", "loadingtags", "levelup", "shop", "augments", "picks", "champselect", "matchwindow", "postgame", "discord"]);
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
    expect(keys("picks")).toEqual(["detectPicks"]);
    expect(keys("shop")).toEqual(["shopDetect"]);
    expect(keys("levelup")).toEqual(["hud"]);
    expect(keys("loadingtags")).toEqual(["loadingTags"]);
    expect(keys("champselect")).toEqual(["autoShowChampSelect"]);
    expect(keys("postgame")).toEqual(["showPostGame"]);
    expect(keys("discord")).toEqual(["discord"]);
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

  it("Discord keeps its application ID", () => {
    const s = base({ discord: { enabled: false, appId: "123456789012345678" } });
    const on = apply(s, overlayPatch("discord", true, s));
    expect(on.discord).toEqual({ enabled: true, appId: "123456789012345678" });
  });

  it("warns when an overlay needs another one that's off", () => {
    const fix = (id: OverlayId, s: Settings) => overlayWarning(id, s)?.fix?.patch;
    expect(overlayWarning("shop", base({ hudEnabled: false }))?.text).toMatch(/item panel/);
    expect(fix("shop", base({ hudEnabled: false }))).toEqual({ hudEnabled: true });
    expect(overlayWarning("shop", base())).toBeNull();
    expect(overlayWarning("picks", base({ autoDetectAugments: false }))?.text).toMatch(/augment grades/);
    expect(fix("picks", base({ autoDetectAugments: false }))).toEqual({ autoDetectAugments: true });
    const hud = { ...DEFAULT_SETTINGS.hud, levelArrows: true };
    expect(overlayWarning("levelup", base({ hud, hudEnabled: false }))).toBeNull();
    expect(fix("levelup", base({ hud, hudEnabled: false, autoDetectAugments: false }))).toEqual({ hudEnabled: true });
    expect(overlayWarning("loadingtags", base())).toBeNull();
    expect(overlayWarning("loadingtags", base({ webStats: false }))?.text).toMatch(/live stats/);
    expect(fix("loadingtags", base({ webStats: false }))).toEqual({ webStats: true });
    expect(fix("loadingtags", base({ hudEnabled: false, autoDetectAugments: false }))).toEqual({ hudEnabled: true });
  });

  it("no warning for an overlay that's off", () => {
    expect(overlayWarning("shop", base({ hudEnabled: false, shopDetect: false }))).toBeNull();
    expect(overlayWarning("picks", base({ autoDetectAugments: false, detectPicks: false }))).toBeNull();
    expect(overlayWarning("discord", base({ discord: { enabled: false, appId: "" } }))).toBeNull();
  });

  it("Discord on without a valid application ID asks for one", () => {
    expect(overlayWarning("discord", base({ discord: { enabled: true, appId: "" } }))?.text).toMatch(/application ID/);
    expect(overlayWarning("discord", base({ discord: { enabled: true, appId: "abc" } }))).not.toBeNull();
    expect(overlayWarning("discord", base({ discord: { enabled: true, appId: "123456789012345678" } }))).toBeNull();
    expect(validDiscordAppId(" 123456789012345678 ")).toBe(true);
    expect(validDiscordAppId("12345")).toBe(false);
  });

  it("every title, description and warning has Spanish and Portuguese text", () => {
    const off = base({ hudEnabled: false, autoDetectAugments: false });
    const warnings = [
      overlayWarning("shop", off),
      overlayWarning("picks", off),
      overlayWarning("loadingtags", base({ webStats: false })),
      overlayWarning("discord", base({ discord: { enabled: true, appId: "" } })),
    ];
    const strings = [
      ...OVERLAYS.flatMap((o) => [o.title, o.desc, ...(o.only && o.only !== "Summoner's Rift" ? [o.only] : [])]),
      ...warnings.flatMap((w) => [w!.text, ...(w!.fix ? [w!.fix.label] : [])]),
    ];
    for (const lang of ["es", "pt"] as const) {
      setLanguage(lang);
      for (const s of strings) expect(t(s), `${lang}: ${s}`).not.toBe(s);
    }
  });
});
