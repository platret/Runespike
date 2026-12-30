// Puts the finished page into dist/index.html and dist/404.html, so both read without JavaScript.
import { readFile, rm, writeFile } from "node:fs/promises";

const dist = new URL("../dist/", import.meta.url);
const ssr = await import(new URL("../dist-ssr/entry-server.js", import.meta.url).href);
const template = await readFile(new URL("index.html", dist), "utf8");
if (!template.includes("<!--app-->")) throw new Error("dist/index.html has no <!--app--> marker");

await writeFile(new URL("index.html", dist), template.replace("<!--app-->", () => ssr.home()));

const lost = template
  .replace(/<title>[^<]*<\/title>/, "<title>Page not found · Runespike</title>")
  .replace(/<!--home-only-->[\s\S]*?<!--\/home-only-->/g, "")
  .replace("</head>", '  <meta name="robots" content="noindex" />\n  </head>')
  .replace("<!--app-->", () => ssr.notFound());
await writeFile(new URL("404.html", dist), lost);

await rm(new URL("../dist-ssr/", import.meta.url), { recursive: true, force: true });
console.log("prerendered index.html and 404.html");
