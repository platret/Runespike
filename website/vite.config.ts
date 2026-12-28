import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The app's own version, so the site can't name one that doesn't exist.
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

/** Goes into the address of every file in public/scene. Raise it with each new render. */
const SCENE = 4;

export default defineConfig({
  plugins: [react(), { name: "app-version", transformIndexHtml: (html) => html.replace("%APP_VERSION%", version).replaceAll("%SCENE%", String(SCENE)) }],
  define: { __APP_VERSION__: JSON.stringify(version), __SCENE__: String(SCENE) },
  // src/demo runs the app's real advice code from ../src
  server: { fs: { allow: [".."] } },
  build: { target: "es2022", assetsInlineLimit: 0 },
});
