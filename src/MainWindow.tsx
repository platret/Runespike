// The main window's root: the store, the engine (run once, here) and the app UI. Loaded lazily by
// main.tsx so the HUD layer window never downloads or runs any of it.

import { useEffect } from "react";
import App from "./App";
import { demoKit } from "./app/demo";
import { BoardFeed } from "./app/boardFeed";
import { HudFeed } from "./app/hudFeed";
import { actions, devHooks, getState, init, registerDemo, useApp, DerivedProvider } from "./app/store";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { AugmentTip, KeyAbilityTip } from "./ui/GameTips";
import { setHudTips } from "./views/MiniHud";

registerDemo(demoKit);
// Hover cards in the HUD previews (Settings, Overlays).
setHudTips({ augment: AugmentTip, ability: KeyAbilityTip });
void init();

/** Dev only: `window.__nexis`, handy for manual testing, the screenshot script and the e2e tests.
 *  Set once the UI has mounted, so "hooks present" still means the app is listening. */
function ExposeDevHooks() {
  useEffect(() => {
    (window as unknown as { __nexis: unknown }).__nexis = { actions, devHooks, getState };
  }, []);
  return null;
}

const content = (
  <DerivedProvider>
    <HudFeed />
    <BoardFeed />
    <App />
    {import.meta.env.DEV && <ExposeDevHooks />}
  </DerivedProvider>
);

export default function MainWindow() {
  const update = useApp((s) => s.live ?? s.champSelect);
  return (
    <ErrorBoundary label="home" retryOn={update}>
      {content}
    </ErrorBoundary>
  );
}
