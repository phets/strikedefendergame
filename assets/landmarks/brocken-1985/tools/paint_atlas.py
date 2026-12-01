"""The Brocken summit's atlas (the strike video game's Harz landmark): one 1024 px albedo with the station's surfaces as
the 1983-1995 photos show them, painted for a view from 300 to 1,500 m: readable boards, joints and panel lines, no
close-up detail. A fixed seed, so it comes out the same each time.

    python paint_atlas.py <out dir>

It writes brocken_albedo.png and brocken_atlas.json: each region's rectangle (u0, v0, u1, v1, v up from the bottom as
glTF reads it after Blender's flip) and the metres it covers, which gen_brocken.py maps the faces by.
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 1024
rng = np.random.default_rng(1985)
img = np.zeros((N, N, 3), np.float32)
REG = {}


def blur(a, r):
    """A box blur of radius `r` px, both ways (a soft noise from a white one)."""
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode="wrap"), axis=ax)
        a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a


def noise(h, w, r, amp):
    return (blur(rng.random((h, w)), r) - 0.5) * amp * np.sqrt(2 * r + 1)


def region(name, x0, y0, w, h, metres):
    """Region `name` at pixel (x0, y0) from the image's top left, `w` by `h` px, covering `metres` (width, height)."""
    REG[name] = {"uv": [x0 / N, 1 - (y0 + h) / N, (x0 + w) / N, 1 - y0 / N], "metres": list(metres)}
    return img[y0:y0 + h, x0:x0 + w]


def rgb(c):
    return np.array(c, np.float32) / 255.0


# ---- timber: dark weathered vertical boarding, 0.2 m boards, dark joints, streaks running down (512 x 512 px, 32 m)
t = region("timber", 0, 0, 512, 512, (32, 32))
base = rgb((84, 68, 56))
xs = np.arange(512)
board = (xs // 3.2).astype(int)                                       # 16 px a metre: 0.2 m boards
tone = rng.normal(0, 0.06, board.max() + 2)[board]
t[:] = base * (1 + tone[None, :, None])
t *= (1 + noise(512, 512, 6, 0.10))[..., None]
t *= (1 - 0.12 * (blur(rng.random((512, 512)), 1)[:, :] > 0.62) * np.linspace(0.3, 1, 512)[:, None])[..., None]
t[:, (xs % 3.2 < 0.6)] *= 0.62                                       # the joints
t[np.arange(512) % 48 < 1] *= 0.8                                     # a horizontal batten every 3 m

# ---- concrete (the wall, the Moschee's plinth, the carrier's base): grey with stains; the wall's 1.2 m joints
c = region("concrete", 512, 0, 256, 256, (16, 16))
c[:] = rgb((178, 178, 172)) * (1 + noise(256, 256, 8, 0.10))[..., None]
c *= (1 - 0.10 * np.clip(noise(256, 256, 3, 1.0), 0, 1) * np.linspace(1, 0.2, 256)[:, None])[..., None]
w = region("wall", 768, 0, 256, 256, (4.8, 4.8))                      # 4 elements wide, a plain top
w[:] = rgb((206, 206, 198)) * (1 + noise(256, 256, 5, 0.08))[..., None]
w *= (1 - 0.18 * np.clip(noise(256, 256, 2, 1.0), 0, 1) * np.linspace(0.2, 1, 256)[:, None] ** 2)[..., None]   # rain streaks down
w[:, (np.arange(256) % 64) < 2] *= 0.55                               # the joints every 1.2 m

# ---- galvanised grey (the antenna carrier's legs, decks, core): light blue-grey, rust-brown runs under the decks
g = region("galvanised", 512, 256, 256, 256, (16, 16))
g[:] = rgb((176, 182, 184)) * (1 + noise(256, 256, 6, 0.08))[..., None]
runs = np.clip(noise(256, 256, 2, 1.2), 0, 1) * (np.arange(256)[:, None] % 64 < 30)
g[:] = g * (1 - 0.25 * runs[..., None]) + rgb((120, 92, 70)) * 0.25 * runs[..., None]
g[(np.arange(256) % 32) < 1] *= 0.7                                   # panel seams

# ---- dome: panelled white glass fibre, its seams in a grid of meridians and rings (256 x 256 px: u round, v up)
d = region("dome", 768, 256, 256, 256, (1, 1))
d[:] = rgb((214, 216, 214)) * (1 + noise(256, 256, 10, 0.05))[..., None]
d[:, (np.arange(256) % 16) < 1] *= 0.68                               # 16 meridian seams
d[(np.arange(256) % 32) < 1] *= 0.68                                  # 8 rings
d *= (1 - 0.06 * np.linspace(1, 0, 256))[:, None, None]               # dirtier low down

# ---- granite: blocks in courses
gr = region("granite", 0, 512, 256, 256, (8, 8))
gr[:] = rgb((122, 118, 110))
for row in range(0, 256, 16):
    off = rng.integers(0, 24)
    for col in range(-off, 256, 24 + rng.integers(0, 10)):
        gr[row:row + 16, max(col, 0):col + 30] *= 1 + rng.normal(0, 0.08)
gr[(np.arange(256) % 16) < 2] *= 0.6
gr *= (1 + noise(256, 256, 2, 0.08))[..., None]

# ---- roof: dark felt in strips with lighter laps
r = region("roof", 256, 512, 256, 256, (16, 16))
r[:] = rgb((60, 58, 56)) * (1 + noise(256, 256, 6, 0.10))[..., None]
r[(np.arange(256) % 16) < 2] *= 1.25

# ---- hut: the Soviet huts' green-grey prefabricated panels
h = region("hut", 512, 512, 256, 256, (16, 16))
h[:] = rgb((84, 88, 74)) * (1 + noise(256, 256, 6, 0.08))[..., None]
h[:, (np.arange(256) % 40) < 2] *= 0.65

# ---- flat cells for the rest (red, white, windows, rust, green, copper, steel), 64 px each
flat = {"red": (176, 54, 42), "white": (226, 226, 220), "window": (30, 32, 36), "rust": (92, 58, 44), "green": (52, 68, 50),
        "copper": (96, 128, 108), "steel": (72, 76, 76), "frame": (190, 186, 176)}
for k, (name, col) in enumerate(flat.items()):
    x0, y0 = 768 + (k % 4) * 64, 512 + (k // 4) * 64
    cell = region(name, x0, y0, 64, 64, (1, 1))
    cell[:] = rgb(col) * (1 + noise(64, 64, 3, 0.04))[..., None]

img8 = (np.clip(img, 0, 1) * 255).astype(np.uint8)
Image.fromarray(img8, "RGB").save(os.path.join(OUT, "brocken_albedo.png"))
json.dump({"about": "The Brocken atlas's regions: uv (u0, v0, u1, v1) and the metres each covers (gen_brocken.py maps faces by them).",
           "size": N, "regions": REG}, open(os.path.join(OUT, "brocken_atlas.json"), "w"), indent=1)
print("atlas", len(REG), "regions")
