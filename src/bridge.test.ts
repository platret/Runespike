import { afterEach, expect, it, vi } from "vitest";

const calls: Array<{ name: string; value: unknown; done: (ok: boolean) => void }> = [];
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (_: string, { name, value }: { name: string; value: unknown }) => new Promise<void>((resolve, reject) => calls.push({ name, value, done: (ok) => (ok ? resolve() : reject(new Error("disk full"))) })),
}));

afterEach(() => vi.unstubAllGlobals());

it("saves of one file wait for each other, other files don't", async () => {
  vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
  vi.resetModules();
  const { saveStore } = await import("./bridge");
  const first = saveStore("history.json", 1);
  const second = saveStore("history.json", 2);
  void saveStore("ui.json", 3);
  await vi.waitFor(() => expect(calls.map((c) => c.value)).toEqual([1, 3]));
  calls[0]!.done(false);
  await expect(first).rejects.toThrow("disk full");
  await vi.waitFor(() => expect(calls.map((c) => c.value)).toEqual([1, 3, 2]));
  calls[2]!.done(true);
  await second;
});
