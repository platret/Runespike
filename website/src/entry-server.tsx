import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import App from "./App";
import NotFound from "./NotFound";

/** Used at build time only, by scripts/prerender.mjs: both pages as HTML, so they show without JavaScript. */
export const home = () =>
  renderToString(
    <StrictMode>
      <App />
    </StrictMode>,
  );
export const notFound = () => renderToString(<NotFound />);
