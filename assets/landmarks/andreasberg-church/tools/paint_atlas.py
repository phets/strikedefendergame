"""The Martini-Kirche's atlas (the strike video game's Harz landmark, Sankt Andreasberg): one 1024 px albedo with the
church's and the bell tower's surfaces as the photos show them, painted for a view from 300 to 1,500 m. A fixed seed,
so it comes out the same each time.

    python paint_atlas.py <out dir>

It writes church_albedo.png and church_atlas.json: each region's rectangle (u0, v0, u1, v1, v up from the bottom as
glTF reads it after Blender's flip) and the metres it covers, which gen_church.py maps the faces by.

@module
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 1024
rng = np.random.default_rng(1811)
img = np.zeros((N, N, 3), np.float32)
REG = {}


def blur(a, r):
    """A box blur of radius `r` px, both ways."""
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode="wrap"), axis=ax)
        a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a


def noise(h, w, r, amp):
    return (blur(rng.random((h, w)), r) - 0.5) * amp * np.sqrt(2 * r + 1)


def region(name, x0, y0, w, h, metres):
    """Region `name` at pixel (x0, y0) from the top left, `w` by `h` px, covering `metres` (width, height)."""
    REG[name] = {"uv": [x0 / N, 1 - (y0 + h) / N, (x0 + w) / N, 1 - y0 / N], "metres": list(metres)}
    return img[y0:y0 + h, x0:x0 + w]


def rgb(c):
    return np.array(c, np.float32) / 255.0


# ---- the weatherboarding (512 x 512 px, 16 m): pale yellow boards 0.2 m, each lap's shadow, weathering low down
b = region("boards", 0, 0, 512, 512, (16, 16))
b[:] = rgb((222, 204, 140)) * (1 + noise(512, 512, 10, 0.05))[..., None]
rows = np.arange(512)
b[(rows % 6.4) < 1.2] *= 0.72                                         # the laps' shadows, 0.2 m
b *= (1 - 0.10 * np.clip(noise(512, 512, 3, 1.0), 0, 1))[..., None]
b[:, (np.arange(512) % 160) < 2] *= 0.85                              # the boards' butt joints
b *= np.linspace(1.0, 0.9, 512)[:, None, None]

# ---- the roof's clay tiles (512 x 256 px, 16 x 8 m): orange-red pantiles in courses, mossy and darker in places
t = region("tiles", 512, 0, 512, 256, (16, 8))
t[:] = rgb((196, 92, 52)) * (1 + noise(256, 512, 8, 0.10))[..., None]
t[(np.arange(256) % 10) < 2] *= 0.72                                  # the courses, 0.3 m
t[:, (np.arange(512) % 7) < 1] *= 0.9
t *= (1 - 0.18 * np.clip(noise(256, 512, 14, 1.4), 0, 1))[..., None]

# ---- slate (256 x 256 px, 8 m): the turret's and the bell tower's helm, the hung end walls: blue-grey scales
s_ = region("slate", 512, 256, 256, 256, (8, 8))
s_[:] = rgb((92, 100, 110)) * (1 + noise(256, 256, 4, 0.10))[..., None]
s_[(np.arange(256) % 8) < 1] *= 0.7
for row in range(0, 256, 8):
    s_[row:row + 8, ((np.arange(256) + (row // 8 % 2) * 4) % 8) < 1] *= 0.8

# ---- the stone plinth (256 x 256 px, 8 m): grey-brown quarry stone in courses
p = region("plinth", 768, 256, 256, 256, (8, 8))
p[:] = rgb((128, 116, 98))
for row in range(0, 256, 14):
    off = rng.integers(0, 20)
    for col in range(-off, 256, 22 + rng.integers(0, 10)):
        p[row:row + 14, max(col, 0):col + 26] *= 1 + rng.normal(0, 0.1)
p[(np.arange(256) % 14) < 2] *= 0.6
p *= (1 + noise(256, 256, 2, 0.08))[..., None]

# ---- a sash window (128 x 256 px, 1.3 x 2.6 m): a white frame, two sashes of 3 x 4 panes, dark glass
w = region("window", 0, 512, 128, 256, (1.3, 2.6))
w[:] = rgb((40, 46, 54)) * (1 + noise(256, 128, 6, 0.06))[..., None]
w[:, :10] = w[:, -10:] = w[:10] = w[-10:] = rgb((236, 236, 230))
w[124:132] = rgb((236, 236, 230))                                     # the meeting rail
for x in (44, 84):
    w[:, x - 2:x + 2] = rgb((236, 236, 230))                          # the glazing bars
for y in (41, 82, 165, 206):
    w[y - 2:y + 2] = rgb((236, 236, 230))

# ---- the doors (128 x 256 px, 1.8 x 2.8 m): white double doors with panels
d = region("door", 128, 512, 128, 256, (1.8, 2.8))
d[:] = rgb((232, 232, 228))
d[:, 62:66] = rgb((150, 150, 146))
for x0 in (12, 76):
    for y0 in (20, 140):
        d[y0:y0 + 100, x0:x0 + 40] *= 0.9

# ---- the clock face (128 x 128 px, 1.6 m): white with a dark ring and hands
c = region("clock", 256, 512, 128, 128, (1.6, 1.6))
yy, xx = np.mgrid[0:128, 0:128] - 63.5
r = np.hypot(xx, yy)
c[:] = rgb((60, 66, 70))
c[r < 60] = rgb((238, 236, 226))
c[(r > 52) & (r < 58)] = rgb((40, 40, 40))
c[(np.abs(xx) < 3) & (yy < 0) & (yy > -40)] = rgb((30, 30, 30))
c[(np.abs(yy) < 3) & (xx > 0) & (xx < 30)] = rgb((30, 30, 30))

# ---- flat cells, 64 px each
flat = {"white": (236, 236, 230), "dark": (36, 38, 40), "gold": (200, 160, 60), "lead": (96, 100, 104),
        "brown": (110, 74, 52), "green": (70, 96, 70)}
for k, (name, col) in enumerate(flat.items()):
    x0 = 384 + (k % 4) * 64; y0 = 512 + (k // 4) * 64
    cell = region(name, x0, y0, 64, 64, (1, 1))
    cell[:] = rgb(col) * (1 + noise(64, 64, 3, 0.03))[..., None]

img8 = (np.clip(img, 0, 1) * 255).astype(np.uint8)
Image.fromarray(img8, "RGB").save(os.path.join(OUT, "church_albedo.png"))
json.dump({"about": "The Martini-Kirche's atlas regions: uv (u0, v0, u1, v1) and the metres each covers (gen_church.py maps faces by them).",
           "size": N, "regions": REG}, open(os.path.join(OUT, "church_atlas.json"), "w"), indent=1)
print("atlas", len(REG), "regions")
