import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const config = JSON.parse(read("src-tauri/tauri.conf.json"));

describe("the app's own identity", () => {
  it("never shares its name, data folder or autostart entry with NexisOverlay", () => {
    expect(config.productName).toBe("Runespike");
    expect(config.identifier).toBe("runespike.local");
    expect(read("src-tauri/src/autostart.rs")).toContain('w!("Runespike")');
  });

  it("stops the browser engine from contacting Microsoft in both windows", () => {
    const args: string[] = config.app.windows.map((w: { additionalBrowserArgs: string }) => w.additionalBrowserArgs);
    expect(new Set(args).size).toBe(1);
    expect(args[0]).toContain("--disable-background-networking --disable-component-update --disable-domain-reliability --no-pings");
  });
});

describe("the desktop backend", () => {
  const sources = ["lib", "live", "lcu", "capture", "gamewin", "hud", "window"].map((name) => read(`src-tauri/src/${name}.rs`)).join("\n");

  it("never reads game memory or injects into other programs", () => {
    expect(sources).not.toMatch(/ReadProcessMemory|WriteProcessMemory|CreateRemoteThread|VirtualAllocEx|SetWindowsHook/);
  });

  it("never presses keys or clicks by itself", () => {
    expect(sources).not.toMatch(/SendInput|keybd_event|mouse_event/);
  });
});
