import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "@fontsource/grenze/latin-600.css";
import "@fontsource/grenze/latin-700.css";
import "@fontsource-variable/hanken-grotesk";
import "./styles/base.css";
import "./styles/hero.css";
import "./styles/sections.css";
import App from "./App";

const root = document.getElementById("root")!;
// The 404 page is plain HTML: nothing to wake up.
if (!root.querySelector("[data-not-found]")) {
  const app = (
    <StrictMode>
      <App />
    </StrictMode>
  );
  if (root.firstElementChild) hydrateRoot(root, app);
  else createRoot(root).render(app);
}
