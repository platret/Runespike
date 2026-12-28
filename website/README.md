# runespike.alexplatret.com

The website of [Runespike](../README.md). One prerendered page, React and Vite, served as static files by a Cloudflare Worker.

```sh
npm install
npm run dev       # http://localhost:4180
npm run build     # types, bundle and prerender into dist/
npm run preview   # the finished page on http://localhost:4181
npm run deploy    # build and publish
```

The recommendation on the page is not a mock-up: `src/demo/advice.ts` imports the app's own code from `../src/engine`. A change to the engine shows on the website after the next build.

## Where the files come from

| File | Made by |
| --- | --- |
| `public/shots/` | `npx tsx website/scripts/capture.ts` (from the repository root) photographs the real app with a made-up game, then `SHOTS_DIR=… node scripts/pictures.mjs` |
| `public/scene/` | `scene/mark.py` and `scene/night.py` in Blender, then `python scene/pictures.py <renders>`. Raise `SCENE` in `vite.config.ts` after a new render |
| `public/demo/`, `src/demo/advice-data.json` | `node scripts/demo-icons.mjs` and `npx tsx scripts/build-demo-data.ts` |
| `public/og.jpg` | `node scripts/og.mjs` |

The capture and share card scripts need the app's packages (`npm ci` in the repository root) and Google Chrome, the scene needs Blender, and the picture scripts need `ffmpeg`, `cwebp` and Python with numpy, OpenCV and Pillow.

The version shown on the page comes from `../package.json`.
