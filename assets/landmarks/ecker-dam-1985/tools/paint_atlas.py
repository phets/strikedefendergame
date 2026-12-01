"""The Ecker dam's atlas (the strike video game's Harz landmark): one 1024 px albedo with the dam's surfaces as the photos
show them, painted for a view from 300 to 1,500 m: the faces' lift lines and block joints, the stains and streaks, no
close-up detail. A fixed seed, so it comes out the same each time.

    python paint_atlas.py <out dir>

It writes ecker_albedo.png and ecker_atlas.json: each region's rectangle (u0, v0, u1, v1, v up from the bottom as glTF
reads it after Blender's flip) and the metres it covers, which gen_ecker.py maps the faces by.

@module
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 1024
rng = np.random.default_rng(1943)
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


def streaks(h, w, amount, density=0.05):
    """Dark rain streaks running down: sparse runs 1 to 3 px wide through the tile's whole height, their strength
    wandering slowly, so the tile repeats down a face without a seam."""
    out = np.zeros((h, w), np.float32)
    for x in np.nonzero(rng.random(w) < density)[0]:
        wd = int(rng.integers(1, 4)); k = rng.uniform(0.4, 1.0)
        ph = rng.uniform(0, 2 * np.pi)
        out[:, x:x + wd] = np.maximum(out[:, x:x + wd], (k * (0.55 + 0.45 * np.sin(np.arange(h) * 2 * np.pi / h + ph)))[:, None])
    return blur(out, 1) * amount


# ---- the downstream face, two 32 m tiles one above the other (512 x 512 px each, 16 px a metre): "downstream" from
# the crest down, "downstream_low" below 32 m, painted as one 64 m strip so streaks and bands run on through. The
# photos: dark weathered concrete, its 16 m blocks in vertical bands of their own tone, the 1.5 m lifts, water streaks
# running down from the crest's grime, wetter, darker and mossier toward the foot, a few pale lime runs
H_, W_ = 1024, 512
f = np.ones((H_, W_, 3), np.float32) * rgb((168, 167, 158))           # light grey weathered concrete
f *= (1 + noise(H_, W_, 12, 0.08))[..., None] * (1 + noise(H_, W_, 2, 0.05))[..., None]
f *= (1 + noise(H_, W_, 40, 0.5))[..., None].clip(0.75, 1.2)          # big weathering blotches
blocks = (np.arange(W_) // 256) % 2
f *= np.where(blocks == 0, 1.03, 0.96)[None, :, None]                 # the 16 m blocks' own tones
f[:, (np.arange(W_) % 256) < 2] *= 0.75                               # their joints
f[(np.arange(H_) % 9) < 1] *= 0.86                                    # the fine coursing, every 0.56 m
f[(np.arange(H_) % 27) < 2] *= 0.88                                   # every third course stronger
run = np.zeros((H_, W_), np.float32)                                  # irregular water streaks, from the crest
for x in np.nonzero(rng.random(W_) < 0.10)[0]:
    wd = int(rng.integers(1, 6)); k = rng.uniform(0.25, 1.0); ln = int(H_ * rng.uniform(0.15, 0.85))
    run[:ln, x:x + wd] = np.maximum(run[:ln, x:x + wd], (k * np.linspace(1.0, 0.25, ln))[:, None])
for x in np.nonzero(rng.random(W_) < 0.06)[0]:                        # and seepage from the courses lower down
    wd = int(rng.integers(1, 4)); k = rng.uniform(0.3, 0.8)
    y0 = int(rng.integers(150, H_ - 100)) // 27 * 27; ln = int(rng.integers(60, 360))
    seg = run[y0:y0 + ln, x:x + wd]
    run[y0:y0 + ln, x:x + wd] = np.maximum(seg, (k * np.linspace(1.0, 0.2, seg.shape[0]))[:, None])
run = blur(run, 2)
f = f * (1 - 0.55 * run[..., None]) + rgb((70, 72, 64)) * 0.55 * run[..., None]
m_ = noise(H_, W_, 24, 1.0)                                           # pale lime patches
lime = blur(np.clip((m_ - np.percentile(m_, 86)) * 6, 0, 1), 3) * 0.32
f = f * (1 - lime[..., None]) + rgb((214, 212, 200)) * lime[..., None]
dark = np.clip((np.arange(H_) - 560) / 340.0, 0, 1)                    # darker in the lower third, wet near the foot
f *= (1 - 0.32 * dark)[:, None, None]
m_ = noise(H_, W_, 22, 1.0)
moss = np.clip((m_ - np.percentile(m_, 85)) * 8, 0, 1) * dark[:, None] * 0.4
f = f * (1 - moss[..., None]) + rgb((84, 92, 62)) * moss[..., None]
f[:10] *= 0.72                                                        # the cornice's shadow just under it,
ph = (np.arange(W_) % (W_ / 13)) / (W_ / 13)                          # scalloped between its corbels (13 a tile)
reach = (10 + 16 * np.sin(np.pi * ph)).astype(int)
for x in range(W_):
    f[10:reach[x], x] *= 0.62
region("downstream", 0, 0, 512, 512, (32, 32))[:] = f[:512]
region("downstream_low", 512, 0, 512, 512, (32, 32))[:] = f[512:]

# ---- the overflow's chute (256 x 256 px, 8 m): its steps a metre apart, lit treads over dark risers, wet and dark
c = region("chute", 768, 768, 256, 256, (8, 8))
c[:] = rgb((98, 98, 90)) * (1 + noise(256, 256, 6, 0.10))[..., None]
ph = np.arange(256) % 32
c[ph < 7] *= 1.45                                                     # the treads catching the light
c[(ph >= 7) & (ph < 15)] *= 0.45                                      # the risers' shadow
c *= (1 - 0.4 * streaks(256, 256, 1.0, 0.08))[..., None]

# ---- the upstream face (512 x 128 px, 32 x 8 m): mostly under the lake; lighter, its lifts, the waterline's stain
u = region("upstream", 256, 896, 512, 128, (32, 8))
u[:] = rgb((146, 144, 134)) * (1 + noise(128, 512, 8, 0.08))[..., None]
u[(np.arange(128) % 24) < 2] *= 0.85
u[40:60] *= 0.7

# ---- the crest (256 x 256, 8 m): the parapets' grey weathered dark, grime and moss in blotches, joints every 2.5 m
c = region("crest", 0, 512, 256, 256, (8, 8))
c[:] = rgb((160, 158, 148)) * (1 + noise(256, 256, 4, 0.10))[..., None]
c[:, (np.arange(256) % 80) < 2] *= 0.6
g_ = np.clip(noise(256, 256, 5, 1.6), 0, 1) * 0.6
c[:] = c * (1 - g_[..., None]) + rgb((58, 62, 46)) * g_[..., None]
c *= np.linspace(1.0, 0.75, 256)[:, None, None]
w_ = region("walk", 256, 512, 256, 256, (8, 8))                       # the crest's walk: worn concrete, dark
w_[:] = rgb((96, 96, 90)) * (1 + noise(256, 256, 3, 0.12))[..., None]

# ---- the GDR's brick wall on the crest (256 x 256, 4 m): red-brown bricks in courses, grey mortar
b = region("brick", 512, 512, 256, 256, (4, 4))
b[:] = rgb((150, 78, 58))
for row in range(0, 256, 10):
    off = 0 if (row // 10) % 2 else 15
    for col in range(-off, 256, 30):
        b[row:row + 10, max(col, 0):col + 30] *= 1 + rng.normal(0, 0.08)
b[(np.arange(256) % 10) < 2] = rgb((150, 146, 136))
for row in range(0, 256, 10):
    off = 0 if (row // 10) % 2 else 15
    b[row:row + 10, (np.arange(256) + off) % 30 < 2] = rgb((150, 146, 136))
b *= (1 + noise(256, 256, 3, 0.06))[..., None]

# ---- render (the houses' white walls, a little grey low down) and roof (dark-brown tiles in courses)
r_ = region("render", 768, 512, 256, 256, (8, 8))
r_[:] = rgb((226, 226, 218)) * (1 + noise(256, 256, 6, 0.04))[..., None]
r_ *= (1 - 0.10 * np.linspace(0, 1, 256) ** 3)[:, None, None]
s_ = region("slate", 0, 768, 256, 256, (8, 8))
s_[:] = rgb((82, 56, 44)) * (1 + noise(256, 256, 3, 0.12))[..., None]   # dark-brown clay tiles in courses
s_[(np.arange(256) % 10) < 2] *= 0.68

# ---- flat cells for the rest, 64 px each
flat = {"window": (34, 38, 44), "steel": (70, 74, 74), "dark": (40, 40, 38), "white": (228, 228, 222),
        "red": (176, 40, 36), "gold": (210, 170, 40), "black": (24, 24, 24), "fence": (110, 116, 108),
        "water": (40, 52, 56), "moss": (78, 86, 60), "rock": (112, 110, 104), "rust": (110, 76, 52)}
for k, (name, col) in enumerate(flat.items()):
    x0 = 256 + (k % 8) * 64; y0 = 768 + (k // 8) * 64
    cell = region(name, x0, y0, 64, 64, (1, 1))
    cell[:] = rgb(col) * (1 + noise(64, 64, 3, 0.04))[..., None]

img8 = (np.clip(img, 0, 1) * 255).astype(np.uint8)
Image.fromarray(img8, "RGB").save(os.path.join(OUT, "ecker_albedo.png"))
json.dump({"about": "The Ecker dam atlas's regions: uv (u0, v0, u1, v1) and the metres each covers (gen_ecker.py maps faces by them).",
           "size": N, "regions": REG}, open(os.path.join(OUT, "ecker_atlas.json"), "w"), indent=1)
print("atlas", len(REG), "regions")
