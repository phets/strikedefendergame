"""The Oker dam's atlas (the strike video game's Harz landmark): one 1024 px albedo with the dam's surfaces as the photos
show them, painted for a view from 300 to 1,500 m: the faces' lift lines and block joints, the stains and streaks, no
close-up detail. A fixed seed, so it comes out the same each time.

    python paint_atlas.py <out dir>

It writes oker_albedo.png and oker_atlas.json: each region's rectangle (u0, v0, u1, v1, v up from the bottom as glTF
reads it after Blender's flip) and the metres it covers, which gen_oker.py maps the faces by.

@module
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 1024
rng = np.random.default_rng(1956)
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


# ---- the downstream face (512 x 512 px, 32 m): the smooth board-formed concrete of 1954-56, pale buff-grey, its 1.5 m
# lifts and fainter board lines, dark streaks running down from the crest's brackets
d = region("downstream", 0, 0, 512, 512, (32, 32))
d[:] = rgb((170, 165, 152)) * (1 + noise(512, 512, 10, 0.12))[..., None]
d *= (1 + noise(512, 512, 2, 0.05))[..., None]
lift = (np.arange(512) % 24) < 1                                       # 16 px a metre: a lift line every 1.5 m
d[lift] *= 0.88
d[(np.arange(512) % 8) < 1] *= 0.96                                   # the boards, 0.5 m
run = streaks(512, 512, 0.35, 0.05)
d[:] = d * (1 - run[..., None]) + rgb((62, 66, 52)) * run[..., None] * 0.9
moss = np.clip(noise(512, 512, 14, 1.0), 0, 1) * 0.35
d[:] = d * (1 - moss[..., None]) + rgb((88, 92, 66)) * moss[..., None]

# ---- the upstream face (512 x 512 px, 32 m): the same concrete, cleaner, its lifts, a few streaks
u = region("upstream", 512, 0, 512, 512, (32, 32))
u[:] = rgb((176, 172, 160)) * (1 + noise(512, 512, 8, 0.08))[..., None]
u[(np.arange(512) % 24) < 1] *= 0.88
u[:] = u * (1 - streaks(512, 512, 0.35, 0.03)[..., None])

# ---- the crest (256 x 256, 8 m): the parapets' tops and sides, worn grey with the coping's joints every 2.5 m
c = region("crest", 0, 512, 256, 256, (8, 8))
c[:] = rgb((176, 174, 166)) * (1 + noise(256, 256, 4, 0.08))[..., None]
c[:, (np.arange(256) % 80) < 2] *= 0.7
c *= (1 - 0.15 * np.clip(noise(256, 256, 2, 1.0), 0, 1))[..., None]
w_ = region("walk", 256, 512, 256, 256, (8, 8))                       # the crest's walk: dark asphalt, a pale edge
w_[:] = rgb((82, 82, 80)) * (1 + noise(256, 256, 3, 0.10))[..., None]

# ---- rack (256 x 256, 4 m): the siphons' intake racks, dark steel bars before the black openings
b = region("rack", 512, 512, 256, 256, (4, 4))
b[:] = rgb((26, 28, 30))
b[:, (np.arange(256) % 8) < 3] = rgb((62, 66, 66))                    # the bars every 0.125 m
b[(np.arange(256) % 64) < 4] = rgb((70, 72, 72))                      # the cross members every 1 m
b *= (1 + noise(256, 256, 3, 0.06))[..., None]

# ---- render (the winch house's pale concrete walls) and roof (dark felt)
r_ = region("render", 768, 512, 256, 256, (8, 8))
r_[:] = rgb((200, 196, 184)) * (1 + noise(256, 256, 6, 0.05))[..., None]
r_ *= (1 - 0.10 * np.linspace(0, 1, 256) ** 3)[:, None, None]
s_ = region("slate", 0, 768, 256, 256, (8, 8))
s_[:] = rgb((58, 58, 62)) * (1 + noise(256, 256, 3, 0.10))[..., None]
s_[(np.arange(256) % 12) < 1] *= 0.7

# ---- flat cells for the rest, 64 px each
flat = {"window": (34, 38, 44), "steel": (70, 74, 74), "dark": (40, 40, 38), "white": (228, 228, 222),
        "red": (176, 40, 36), "gold": (210, 170, 40), "black": (24, 24, 24), "fence": (110, 116, 108),
        "water": (40, 52, 56), "moss": (78, 86, 60), "rock": (112, 110, 104), "recess": (98, 96, 90)}
for k, (name, col) in enumerate(flat.items()):
    x0, y0 = 256 + (k % 12) * 64 if k < 12 else 256, 768 + (k // 12) * 64
    x0 = 256 + (k % 8) * 64; y0 = 768 + (k // 8) * 64
    cell = region(name, x0, y0, 64, 64, (1, 1))
    cell[:] = rgb(col) * (1 + noise(64, 64, 3, 0.04))[..., None]

img8 = (np.clip(img, 0, 1) * 255).astype(np.uint8)
Image.fromarray(img8, "RGB").save(os.path.join(OUT, "oker_albedo.png"))
json.dump({"about": "The Oker dam atlas's regions: uv (u0, v0, u1, v1) and the metres each covers (gen_oker.py maps faces by them).",
           "size": N, "regions": REG}, open(os.path.join(OUT, "oker_atlas.json"), "w"), indent=1)
print("atlas", len(REG), "regions")
