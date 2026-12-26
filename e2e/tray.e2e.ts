import { act, emit, expect, expectPage, test } from "./support";

test("tray menu labels follow the language; its Overlays entry opens the Overlay page", async ({ start }) => {
  const page = await start();
  const labels = () => page.evaluate(() => (window as unknown as { __NEXIS_TRAY__?: Record<string, string> }).__NEXIS_TRAY__);
  await expect.poll(async () => (await labels())?.quit).toBe("Quit Runespike");
  await act(page, "updateSettings", { language: "pt" });
  await expect.poll(async () => (await labels())?.settings).toBe("Configurações");
  await act(page, "updateSettings", { language: "en" });
  await expect.poll(async () => (await labels())?.settings).toBe("Settings");
  await emit(page, "navigate", "overlays");
  await expectPage(page, "Overlay");
});
