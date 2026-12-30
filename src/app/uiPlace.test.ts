import { describe, expect, it } from "vitest";
import { cleanUiPlace } from "./store";

describe("saved place (ui.json)", () => {
  it("keeps known pages and sections", () => {
    expect(cleanUiPlace({ tab: "champions", champSection: "guide", champList: "table", profileTab: "form", settingsSection: "hotkeys" })).toEqual({
      tab: "champions",
      champSection: "guide",
      champList: "table",
      profileTab: "form",
      settingsSection: "hotkeys",
    });
  });
  it("opens the page that replaced an old one", () => {
    expect(cleanUiPlace({ tab: "tiers", champSection: "counters" })).toEqual({ tab: "champions", champList: "tiers", champSection: "counters" });
    expect(cleanUiPlace({ tab: "guide", champSection: "build" })).toEqual({ tab: "build", champSection: "guide" });
    expect(cleanUiPlace({ tab: "enemies" })).toEqual({ tab: "home" });
  });
  it("never reopens the Live game page or unknown values", () => {
    expect(cleanUiPlace({ tab: "live" })).toEqual({});
    expect(cleanUiPlace({ tab: "champselect", champSection: "nope", champList: "grid", profileTab: 3 })).toEqual({});
    expect(cleanUiPlace(null)).toEqual({});
    expect(cleanUiPlace("tiers")).toEqual({});
  });
});
