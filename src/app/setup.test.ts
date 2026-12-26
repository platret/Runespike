import { beforeEach, describe, expect, it, vi } from "vitest";

const bridge = vi.hoisted(() => ({ autostart: false as boolean | null, camps: false as boolean | null, setAutostart: vi.fn(async (on: boolean) => on), setCampTimers: vi.fn(async (_on: boolean) => true) }));
vi.mock("../bridge", async (real) => ({
  ...(await real<typeof import("../bridge")>()),
  getAutostart: async () => bridge.autostart,
  getCampTimers: async () => bridge.camps,
  setAutostart: bridge.setAutostart,
  setCampTimers: bridge.setCampTimers,
}));

import { applyChoices, currentChoices } from "./setup";
import { actions, DEFAULT_SETTINGS, normalizeSettings } from "./store";

const RECOMMENDED = { autostart: true, openWithLeague: true, autoUpdate: true, overlay: true, matchWindow: true, runesAndItems: true, campTimers: true };

const save = vi.spyOn(actions, "updateSettings").mockResolvedValue(undefined);

beforeEach(() => {
  bridge.autostart = false;
  bridge.camps = false;
  vi.clearAllMocks();
});

describe("first setup", () => {
  it("recommends everything to someone new, and nothing is changed by looking", async () => {
    expect(await currentChoices(DEFAULT_SETTINGS)).toEqual(RECOMMENDED);
    expect(bridge.setAutostart).not.toHaveBeenCalled();
    expect(bridge.setCampTimers).not.toHaveBeenCalled();
  });

  it("shows what is really set when the introduction is opened again", async () => {
    const choices = await currentChoices({ ...DEFAULT_SETTINGS, setupDone: true, matchWindow: false, autoUpdate: false });
    expect(choices).toEqual({ ...RECOMMENDED, autostart: false, autoUpdate: false, matchWindow: false, runesAndItems: false, campTimers: false });
  });

  it("counts people from before the setup page as set up", () => {
    expect(normalizeSettings({ onboarded: true }).setupDone).toBe(true);
    expect(normalizeSettings({}).setupDone).toBe(false);
    expect(normalizeSettings({ onboarded: false, setupDone: true }).setupDone).toBe(true);
  });

  it("saves the choices and only touches League's timers when they differ", async () => {
    await applyChoices({ ...RECOMMENDED, matchWindow: false }, DEFAULT_SETTINGS);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ setupDone: true, matchWindow: false, leagueImport: { runes: true, itemSets: true, auto: true } }));
    expect(bridge.setAutostart).toHaveBeenCalledWith(true);
    expect(bridge.setCampTimers).toHaveBeenCalledWith(true);

    bridge.setCampTimers.mockClear();
    bridge.camps = true;
    await applyChoices(RECOMMENDED, DEFAULT_SETTINGS);
    expect(bridge.setCampTimers).not.toHaveBeenCalled();
  });

  it("keeps someone's own mix of runes and items when that switch stays on", async () => {
    const own = { runes: true, itemSets: false, auto: true };
    await applyChoices(RECOMMENDED, { ...DEFAULT_SETTINGS, leagueImport: own });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ leagueImport: own }));
  });
});
