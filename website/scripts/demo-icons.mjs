// Copies the item and champion icons the demo can show from Riot's Data Dragon into public/demo (needs cwebp).
//   node scripts/demo-icons.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { version, items, champions } = JSON.parse(readFileSync(join(root, "src/demo/advice-data.json"), "utf8"));
const out = join(root, "public/demo");
mkdirSync(out, { recursive: true });
const cdn = `https://ddragon.leagueoflegends.com/cdn/${version}/img`;

/** cut: the black frame Riot's icons come with. */
async function copy(url, name, size, cut) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const png = join(tmpdir(), `rs-${name}.png`);
  writeFileSync(png, Buffer.from(await res.arrayBuffer()));
  execFileSync("cwebp", ["-quiet", "-q", "86", "-crop", cut, cut, size - cut * 2, size - cut * 2, png, "-o", join(out, `${name}.webp`)]);
  rmSync(png);
}

for (const c of champions) await copy(`${cdn}/champion/${c.id}.png`, c.id, 120, 5);
for (const i of items) await copy(`${cdn}/item/${i.id}.png`, `item-${i.id}`, 64, 2);
console.log(`${champions.length} champions, ${items.length} items from patch ${version}`);
