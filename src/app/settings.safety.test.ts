import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, normalizeSettings, settingsPatch } from "./store";

// "Never wipe or mess with the user's settings": normalizing only fills in missing keys.
describe("settings normalization is additive", () => {
  const user = {
    hotkeyToggle: "Ctrl+Alt+O",
    playstyle: "aggressive",
    opacity: 0.9,
    lastChampion: "Ahri",
    leaguePath: "E:\\Games\\League of Legends",
    theme: { preset: "midnight", scale: 1.1 },
    buildStyles: { Ahri: "ap-burst" },
    leagueImport: { runes: true },
    windowLocked: true,
    someFutureKey: { kept: true },
  };

  it("keeps every user value, including keys it doesn't know", () => {
    const s = normalizeSettings(user) as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(user)) {
      if (k === "theme" || k === "leagueImport") continue;
      expect(s[k], k).toEqual(v);
    }
    expect((s.theme as { scale: number }).scale).toBe(1.1);
    expect(s.leagueImport).toEqual({ runes: true, itemSets: false, auto: false });
  });

  it("adds missing keys with defaults", () => {
    const s = normalizeSettings({ playstyle: "safe" });
    expect(s.playstyle).toBe("safe");
    expect(s.hotkeyScan).toBe(DEFAULT_SETTINGS.hotkeyScan);
    expect(s.windowLocked).toBe(false);
    expect(s.theme.preset).toBe(DEFAULT_SETTINGS.theme.preset);
  });

  it("keeps the player's own hotkeys", () => {
    const s = normalizeSettings({ hotkeyToggle: "Alt+Z", hotkeyScan: "Ctrl+Q", hotkeyBig: "" });
    expect(s).toMatchObject({ hotkeyToggle: "Alt+Z", hotkeyScan: "Ctrl+Q", hotkeyBig: "", hotkeyHud: DEFAULT_SETTINGS.hotkeyHud });
  });

  it("falls back to defaults for broken values", () => {
    const s = normalizeSettings({ hotkeyBig: 5, hudBig: "yes", opacity: 40, lastMode: "moon", scanRegion: "all", hud: { scale: 99, opacity: -1 } } as never);
    expect(s).toMatchObject({ hotkeyBig: "Tab", hudBig: true, opacity: 1, lastMode: DEFAULT_SETTINGS.lastMode, scanRegion: DEFAULT_SETTINGS.scanRegion });
    expect(s.hud.scale).toBeLessThanOrEqual(2);
    expect(s.hud.opacity).toBeGreaterThan(0);
    const junk = normalizeSettings({ theme: { scale: "big", radius: 900, density: 5, accent: null }, leagueImport: { runes: 5, itemSets: true } } as never);
    expect(junk.theme).toEqual({ ...DEFAULT_SETTINGS.theme, radius: 20 });
    expect(junk.leagueImport).toEqual({ runes: false, itemSets: true, auto: false });
  });

  it("moves only the old default corners to the new look", () => {
    expect(normalizeSettings({ hudLook: 5, theme: { preset: "nextitem", radius: 4 } } as never).theme.radius).toBe(DEFAULT_SETTINGS.theme.radius);
    expect(normalizeSettings({ hudLook: 3, theme: { preset: "nextitem", radius: 4 } } as never).theme.radius).toBe(4);
    expect(normalizeSettings({ hudLook: 5, theme: { preset: "nextitem", radius: 14 } } as never).theme.radius).toBe(14);
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, theme: { ...DEFAULT_SETTINGS.theme, radius: 4 } }).theme.radius).toBe(4);
  });

  it("shows the introduction until it was finished once", () => {
    expect(normalizeSettings({}).onboarded).toBe(false);
    expect(normalizeSettings({ onboarded: true }).onboarded).toBe(true);
  });

  it("opens with League unless the window was set to stay in the tray", () => {
    expect(normalizeSettings({}).openWithLeague).toBe(true);
    expect(normalizeSettings({ startHidden: true }).openWithLeague).toBe(false);
    expect(normalizeSettings({ startHidden: true, openWithLeague: true }).openWithLeague).toBe(true);
  });

  it("doesn't mutate the stored object", () => {
    const raw = JSON.parse(JSON.stringify(user));
    normalizeSettings(raw);
    expect(raw).toEqual(user);
  });
});

describe("settings saves send only what changed (settingsPatch)", () => {
  it("keeps changed and new keys, drops equal ones (deep compare)", () => {
    const prev = { playstyle: "safe", theme: { preset: "void", scale: 1 }, favorites: ["Ahri"], lastChampion: "Ahri" };
    const next = { playstyle: "safe", theme: { preset: "void", scale: 1.1 }, favorites: ["Ahri"], lastChampion: "Jinx", lastMode: "aram" };
    expect(settingsPatch(prev, next)).toEqual({ theme: { preset: "void", scale: 1.1 }, lastChampion: "Jinx", lastMode: "aram" });
    expect(settingsPatch(next, next)).toEqual({});
  });

  it("a patch made from stale settings never carries another window's change back", () => {
    // The HUD window still has the old champion; it only changes one setting.
    const hudView = normalizeSettings({ lastChampion: "Ahri" });
    const patch = settingsPatch(hudView, normalizeSettings({ ...hudView, streamerMode: !hudView.streamerMode }));
    expect(Object.keys(patch)).toEqual(["streamerMode"]);
    // Merged into what the main window saved meanwhile, its change survives.
    const stored = { ...hudView, lastChampion: "Jinx" };
    expect({ ...stored, ...patch }.lastChampion).toBe("Jinx");
  });
});

describe("build option picks (settings.buildChoices)", () => {
  it("adds an empty map for old settings and keeps stored picks untouched", () => {
    expect(normalizeSettings({}).buildChoices).toEqual({});
    expect(DEFAULT_SETTINGS.buildChoices).toEqual({});
    const stored = { "sr:Ahri:mid": { rune: 1, core: 2 }, "aram:Jinx": { boots: 0 }, "sr:Jinx:adc": { core: "3031,3094,3036", spells: "4+7" } };
    expect(normalizeSettings({ buildChoices: stored }).buildChoices).toEqual(stored);
    expect(normalizeSettings({ buildChoices: "junk" } as unknown as Record<string, unknown>).buildChoices).toEqual({});
  });
});

describe("data source picks (settings.dataSources)", () => {
  it("adds an empty map for old settings and keeps stored picks untouched", () => {
    expect(normalizeSettings({}).dataSources).toEqual({});
    expect(DEFAULT_SETTINGS.dataSources).toEqual({});
    const stored = { mayhem: "opgg", sr: "personal" };
    expect(normalizeSettings({ dataSources: stored }).dataSources).toEqual(stored);
    expect(normalizeSettings({ dataSources: "bad" } as never).dataSources).toEqual({});
  });
});

describe("role overrides (settings.roleOverrides)", () => {
  it("adds null for old settings and keeps stored overrides", () => {
    expect(normalizeSettings({}).roleOverrides).toBeNull();
    const stored = { game: "CLASSIC|a|b", roles: { "CHAOS:Vladimir": "MIDDLE" as const } };
    expect(normalizeSettings({ roleOverrides: stored }).roleOverrides).toEqual(stored);
  });
});

describe("badge placement (settings.badgePlacement)", () => {
  it("defaults to above the cards and keeps a stored choice", () => {
    expect(normalizeSettings({}).badgePlacement).toBe("above");
    expect(normalizeSettings({ badgePlacement: "below" }).badgePlacement).toBe("below");
    expect(normalizeSettings({ badgePlacement: "sideways" } as never).badgePlacement).toBe("above");
  });
});

describe("augment offer confirmation (faster detection)", () => {
  it("shows three recognized cards at once, needs two scans for a pair", async () => {
    const { offerConfirmed } = await import("./store");
    expect(offerConfirmed(3, "A|B|C", "")).toBe(true);
    expect(offerConfirmed(2, "A|B", "")).toBe(false);
    expect(offerConfirmed(2, "A|B", "A|B")).toBe(true);
  });
});

describe("HUD layout per mode (hudSwap)", () => {
  it("parks the active layout and brings in the new mode's", async () => {
    const { hudSwap } = await import("./store");
    const { normalizeHud } = await import("../views/hudSettings");
    const mayhemHud = normalizeHud({ x: 0.9, y: 0.1, compact: true });
    const s = { hudPerMode: true, hud: mayhemHud, hudByMode: {} };
    // First visit to Arena: keeps the current layout as its start, parks Mayhem's.
    const toArena = hudSwap(s, "mayhem", "arena")!;
    expect(toArena.hud).toEqual(mayhemHud);
    expect(toArena.hudByMode.mayhem).toEqual(mayhemHud);
    // Edit Arena's layout, then go back: Mayhem's comes back, Arena's is parked.
    const arenaHud = normalizeHud({ x: 0.1, y: 0.5 });
    const back = hudSwap({ hudPerMode: true, hud: arenaHud, hudByMode: toArena.hudByMode }, "arena", "mayhem")!;
    expect(back.hud).toEqual(mayhemHud);
    expect(back.hudByMode).toEqual({ arena: arenaHud });
    // Off, or same mode: nothing.
    expect(hudSwap({ ...s, hudPerMode: false }, "mayhem", "arena")).toBeUndefined();
    expect(hudSwap(s, "sr", "sr")).toBeUndefined();
  });
  it("old settings get the new keys, off", () => {
    expect(normalizeSettings({}).hudPerMode).toBe(false);
    expect(normalizeSettings({}).hudByMode).toEqual({});
  });
});

describe("SR role pick (settings.srRole)", () => {
  it("defaults to auto and is kept", () => {
    expect(normalizeSettings({}).srRole).toBe("");
    expect(normalizeSettings({ srRole: "jungle" }).srRole).toBe("jungle");
  });
});

describe("keep on top (settings.alwaysOnTop)", () => {
  it("is off by default and kept when on", () => {
    expect(normalizeSettings({}).alwaysOnTop).toBe(false);
    expect(normalizeSettings({ alwaysOnTop: true }).alwaysOnTop).toBe(true);
  });
});

describe("language (settings.language)", () => {
  it("defaults to English and keeps a supported choice", () => {
    expect(normalizeSettings({}).language).toBe("en");
    expect(normalizeSettings({ language: "pt" } as never).language).toBe("pt");
    expect(normalizeSettings({ language: "xx" } as never).language).toBe("en");
  });
});

describe("Discord status (settings.discord)", () => {
  it("is off with no app ID by default and keeps a stored one", () => {
    expect(normalizeSettings({}).discord).toEqual({ enabled: false, appId: "" });
    expect(normalizeSettings({ discord: { enabled: true, appId: "123" } } as never).discord).toEqual({ enabled: true, appId: "123" });
  });
});

describe("Rift role keys (mid / middle)", () => {
  it("adds the normalized key next to an old client-spelled one", () => {
    const s = normalizeSettings({ buildChoices: { "sr:Ahri:middle": { core: "a" }, "sr:Jinx:adc": { core: "b" } } } as never);
    expect(s.buildChoices["sr:Ahri:mid"]).toEqual({ core: "a" });
    expect(s.buildChoices["sr:Ahri:middle"]).toEqual({ core: "a" });
    expect(s.buildChoices["sr:Jinx:adc"]).toEqual({ core: "b" });
  });
});

describe("overlay defaults", () => {
  it("only the item panel shows, top right, small and see-through, and Tab opens the full view", () => {
    const s = normalizeSettings({});
    expect(s).toMatchObject({ hudEnabled: true, hudBig: true, hotkeyBig: "Tab", hotkeyToggle: "Ctrl+Alt+N", hotkeyHud: "Alt+Shift+X", hotkeyHudEdit: "Alt+Shift+M", hotkeyBuildPrev: "Alt+Shift+Left", hotkeyBuildNext: "Alt+Shift+Right", hotkeyScan: "Ctrl+Alt+S", hotkeyBoard: "Alt+X", hotkeyPlayers: "Ctrl+X" });
    expect(s).toMatchObject({ autoDetectAugments: true, detectPicks: true, loadingTags: true, shopDetect: true });
    expect(s.hud).toMatchObject({ position: "items", showNextItem: true, showStats: false, levelArrows: false, pickReminder: false, showSkillOrder: false, showBuildPath: false, showThreats: false, idleDim: false, hoverMode: "fade", scale: 0.85, opacity: 0.45 });
  });

  it("moves settings that were never touched to the lighter look, once", () => {
    const old = { hud: { scale: 1, opacity: 0.86, hoverMode: "off", x: 0.3, y: 0.4 }, hotkeyHud: "Ctrl+Alt+O", hotkeyHudEdit: "Ctrl+Alt+M" };
    const s = normalizeSettings(old);
    expect(s.hud).toMatchObject({ scale: 0.85, opacity: 0.45, hoverMode: "fade", x: 0.3, y: 0.4 });
    expect(s).toMatchObject({ hotkeyHud: "Alt+Shift+X", hotkeyHudEdit: "Alt+Shift+M" });
    const again = normalizeSettings({ ...s, hotkeyHud: "Ctrl+Alt+O", hud: { ...s.hud, scale: 1, opacity: 0.86, hoverMode: "off" } });
    expect(again.hud).toMatchObject({ scale: 1, opacity: 0.86, hoverMode: "off" });
    expect(again.hotkeyHud).toBe("Ctrl+Alt+O");
  });

  it("moves the objective timers clear of League's own once, and keeps a spot you chose", () => {
    const at = (hudLook: number, x: number) => normalizeSettings({ hudLook, hud: { layout: { timers: { x, y: 0.005 } } } } as never).hud.layout.timers.x;
    expect(at(4, 0.39)).toBe(DEFAULT_SETTINGS.hud.layout.timers.x);
    expect(at(4, 0.2)).toBeCloseTo(0.238);
    expect(at(DEFAULT_SETTINGS.hudLook, 0.39)).toBe(0.39);
    const perMode = normalizeSettings({ hudLook: 4, hudByMode: { sr: { layout: { timers: { x: 0.39, y: 0.005 } } } } } as never).hudByMode.sr;
    expect(perMode?.layout?.timers.x).toBe(DEFAULT_SETTINGS.hud.layout.timers.x);
  });

  it("moves an overlay that was never moved next to the items, once, and leaves the rest of its look alone", () => {
    const old = { hudLook: 2, hotkeyBoard: "Ctrl+Alt+B", hud: { position: "top-right", x: null, y: null, scale: 1, opacity: 0.86 } };
    const s = normalizeSettings(old);
    expect(s.hud).toMatchObject({ position: "items", scale: 1, opacity: 0.86 });
    expect(s.hotkeyBoard).toBe("Alt+X");
    expect(normalizeSettings({ ...s, hud: { ...s.hud, position: "top-right" } }).hud.position).toBe("top-right");
    expect(normalizeSettings({ ...old, hud: { ...old.hud, x: 0.3, y: 0.4 } }).hud).toMatchObject({ position: "top-right", x: 0.3, y: 0.4 });
    expect(normalizeSettings({ ...old, hud: { ...old.hud, position: "bottom-left" } }).hud.position).toBe("bottom-left");
  });

  it("keeps a look and shortcuts the user chose", () => {
    const s = normalizeSettings({ hud: { scale: 1.2, opacity: 0.6, hoverMode: "hide" }, hotkeyHud: "F9" });
    expect(s.hud).toMatchObject({ scale: 1.2, opacity: 0.6, hoverMode: "hide" });
    expect(s).toMatchObject({ hotkeyHud: "F9", hotkeyHudEdit: "Alt+Shift+M" });
  });
});
