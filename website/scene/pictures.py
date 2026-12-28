"""Turns the renders into the files in public/scene. Needs numpy, opencv-python-headless and Pillow.

  python scene/pictures.py <folder>

The folder holds turn/000.png to 059.png and hero.png (mark.py turn and still), shadow/000.png to 059.png with empty.png
(mark.py shadow), slab-panel.png, slab-why.png and so on (mark.py slab, sizes below), sheet.png with
sheet-empty.png (mark.py sheet) and night.png, night-tall.png (night.py).
"""
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SOURCE = Path(sys.argv[1])
OUT = Path(__file__).parent.parent / "public" / "scene"
# width and height in metres of each capture that stands on the paper
SLABS = {"panel": (2.6, 1.54), "why": (2.6, 2.14), "counters": (.92, .83), "against": (1.45, .57), "deaths": (1.23, .6)}


def linear(path):
    return cv2.imread(str(path), cv2.IMREAD_UNCHANGED)[:, :, ::-1].astype(np.float32) / 65535


def shadow(path, empty):
    """What the object takes away from the empty paper, as colour with transparency."""
    left = np.clip(linear(path) / np.maximum(empty, 1e-4), 0, 1) ** (1 / 2.2)
    alpha = 1 - left.min(2)
    colour = np.where(alpha[..., None] > 1e-3, (left - (1 - alpha[..., None])) / np.maximum(alpha[..., None], 1e-3), 0)
    return Image.fromarray((np.dstack([np.clip(colour, 0, 1), alpha]) * 255 + .5).astype("uint8"), "RGBA")


def gold(path):
    """The gold's brightest mirror clips to lemon yellow on a pale page: hold it at a warm gold instead."""
    image = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32) / 255
    r, g, b = image[..., 0], image[..., 1], image[..., 2]
    metal = np.clip((r - b - .18) / .15, 0, 1) * np.clip((r - g + .06) / .06, 0, 1)
    knee = lambda v, start, top: np.where(v > start, start + (top - start) * (1 - np.exp(-(v - start) / (top - start))), v)
    out = image.copy()
    out[..., 1] = g * (1 - metal) + knee(g, .70, .84) * metal
    out[..., 2] = b * (1 - metal) + knee(b, .36, .56) * metal
    return Image.fromarray((out * 255 + .5).astype("uint8"), "RGBA")


def night(path, out):
    """Lifts black to the page's own ground and adds a trace of noise, so the dark gradients don't band."""
    image = cv2.imread(str(path), cv2.IMREAD_UNCHANGED).astype(np.float32)[:, :, :3] / 65535
    ground = np.array([9, 10, 5], np.float32) / 255  # blue, green, red
    image = 1 - (1 - image ** 1.1) * (1 - ground)
    noise = np.random.default_rng(3).normal(0, .55 / 255, image.shape[:2]).astype(np.float32)[..., None]
    cv2.imwrite(str(out), np.clip((image + noise) * 255 + .5, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 96])


for folder in ("turn", "shadow"):
    (OUT / folder).mkdir(parents=True, exist_ok=True)
empty = linear(SOURCE / "shadow/empty.png")
for k in range(60):
    gold(SOURCE / f"turn/{k:03d}.png").save(OUT / f"turn/{k:02d}.webp", quality=86, method=4)
    shadow(SOURCE / f"shadow/{k:03d}.png", empty).save(OUT / f"shadow/{k:02d}.webp", quality=80, method=6)
gold(SOURCE / "hero.png").save(OUT / "hero.webp", quality=90, method=4)

METRE, CENTRE, FLOOR = 1500 / 9.80, 750, .5289 * 540  # where the camera of mark.py sees them
for name, (width, height) in SLABS.items():
    left = max(int(CENTRE - (width / 2 + height * 1.55) * METRE), 0)
    right = int(CENTRE + (width / 2 + .35) * METRE)
    top, bottom = int(FLOOR - .30 * METRE), int(min(540, FLOOR + (.35 + height * .45) * METRE))
    cut = shadow(SOURCE / f"slab-{name}.png", empty).crop((left, top, right, bottom))
    if width < 2:
        cut = cut.resize((cut.width * 2, cut.height * 2), Image.LANCZOS)
    cut.save(OUT / f"shadow-{name}.webp", quality=85, method=6)

# the sheet seen from above: also quiet the renderer's colour noise at the faint edges
sheet = np.asarray(shadow(SOURCE / "sheet.png", linear(SOURCE / "sheet-empty.png"))).astype(np.float32) / 255
alpha = np.clip((sheet[..., 3] - .012) / .988, 0, 1)
soft = np.maximum(cv2.GaussianBlur(alpha, (0, 0), 9), 1e-3)[..., None]
colour = np.clip(cv2.GaussianBlur(sheet[..., :3] * alpha[..., None], (0, 0), 9) / soft, 0, 1)
Image.fromarray((np.dstack([colour, alpha]) * 255 + .5).astype("uint8"), "RGBA").save(OUT / "sheet.webp", quality=86, method=4)

night(SOURCE / "night.png", OUT / "night.webp")
night(SOURCE / "night-tall.png", OUT / "night-tall.webp")
