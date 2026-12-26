import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { getSettingsRaw } from "./bridge";
import { loadLanguage, OVERLAY_PARTS, setLanguage, type Lang, type Part } from "./i18n";

// No browser right-click menu (Back / Reload / Inspect…): in an app window it only gets in the way.
// Text fields keep it for copy / paste.
window.addEventListener("contextmenu", (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest("input, textarea, [contenteditable='true']")) return;
  e.preventDefault();
});

async function savedLanguage(parts?: readonly Part[]): Promise<void> {
  const saved = await getSettingsRaw().catch(() => undefined);
  const lang = saved?.language as Lang;
  await loadLanguage(lang, parts);
  setLanguage(lang);
}

const view = new URLSearchParams(window.location.search).get("view");
const root = createRoot(document.getElementById("root")!);

if (view === "hud") {
  // The HUD layer only draws what the main window sends it: no game data, no engine.
  document.documentElement.classList.add("nexis-layer");
  const layer = import("./views/Layer");
  void layer.then((m) => m.initLayer());
  const words = savedLanguage(OVERLAY_PARTS);
  const Layer = lazy(() => words.then(() => layer));
  root.render(
    <StrictMode>
      <Suspense fallback={null}>
        <Layer />
      </Suspense>
    </StrictMode>,
  );
} else if (view === "board") {
  document.documentElement.classList.add("nx-main", "nx-solid", "nx-board");
  document.documentElement.style.background = "#060d14";
  const board = import("./styles").then(() => import("./views/Board"));
  void board.then((m) => m.initBoard());
  const words = savedLanguage();
  const Board = lazy(() => words.then(() => board));
  root.render(
    <StrictMode>
      <Suspense fallback={null}>
        <Board />
      </Suspense>
    </StrictMode>,
  );
} else {
  const html = document.documentElement;
  html.classList.add("nx-main");
  if (!("__TAURI_INTERNALS__" in window)) html.classList.add("nx-browser");
  // Lazy so the HUD window never downloads/parses the main window's UI or the engine (and vice
  // versa). Started right away: importing it starts loading settings and game data.
  html.style.background = "#060d14";
  const mainWindow = import("./styles").then(() => {
    html.style.background = "";
    return import("./MainWindow");
  });
  const words = savedLanguage();
  const MainWindow = lazy(() => words.then(() => mainWindow));
  root.render(
    <StrictMode>
      <Suspense fallback={null}>
        <MainWindow />
      </Suspense>
    </StrictMode>,
  );
}
