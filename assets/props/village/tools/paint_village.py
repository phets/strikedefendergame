"""The strike game's village kit atlas (a video game: 1985, the villages round Geisa and in the Harz): one 1024 set for
the parked cars, the telephone box, the bus shelter, the road signs and the corrugated shed of
assets/props/village/village_kit.glb, each whole and wrecked. The concrete and corrugated iron are sampled from the
house trim sheet (assets/houses), so the props read as the village's; the cars' paint, glass and tyres, the telephone
box's yellow, the signs and everything burnt are drawn here. A fixed seed, so it comes out the same each time.

    python assets/props/village/tools/paint_village.py assets/props/village

Writes village_albedo.png (sRGB), village_normal.png (OpenGL), village_orm.png (R occlusion, G roughness,
B metalness) and village_atlas.json (each region's rect in texels and uv from the top-left, and the metres it covers).

@module
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 1024
rng = np.random.default_rng(1985)
alb = np.zeros((N, N, 4), np.float32); alb[..., 3] = 1.0
nrm = np.zeros((N, N, 3), np.float32); nrm[:] = (0.5, 0.5, 1.0)
orm = np.zeros((N, N, 3), np.float32); orm[:] = (1.0, 0.85, 0.0)
REG = {}

HOUSES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "houses")
T_A = np.asarray(Image.open(os.path.join(HOUSES, "trim_albedo.png")).convert("RGB"), np.float32) / 255.0
T_N = np.asarray(Image.open(os.path.join(HOUSES, "trim_normal.png")).convert("RGB"), np.float32) / 255.0
T_O = np.asarray(Image.open(os.path.join(HOUSES, "trim_orm.png")).convert("RGB"), np.float32) / 255.0
STRIPS = {s["name"]: s for s in json.load(open(os.path.join(HOUSES, "trim.json"), encoding="utf-8"))["strips"]}


def blur(a, r):
    """A box blur of radius `r` px, both ways, wrapping."""
    for ax in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(2)], mode="wrap"), axis=ax)
        a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a


def noise(h, w, r, amp=1.0):
    """Smooth noise about 0, `r` px across."""
    n = blur(rng.random((h, w)), r) - 0.5
    return n / (np.abs(n).max() + 1e-6) * amp


def rgb(c):
    return np.array(c, np.float32) / 255.0


def region(name, x, y, w, h, metres):
    """Region `name` at (x, y) from the top-left, `w` by `h` px, covering `metres`: its albedo, normal, ORM views."""
    REG[name] = {"rect": [x, y, w, h], "uv": [x / N, y / N, (x + w) / N, (y + h) / N], "metres": list(metres)}
    return alb[y:y + h, x:x + w], nrm[y:y + h, x:x + w], orm[y:y + h, x:x + w]


def from_strip(name, h, w, mw, mh):
    """The trim sheet's strip `name` over `mw` x `mh` metres at `h` x `w` px (2 x 2 samples a texel): albedo, normal, ORM."""
    st = STRIPS[name]; H, W = T_A.shape[:2]
    y0, y1, x0, x1 = int(st["v0"] * H), int(st["v1"] * H), int(st["u0"] * W), int(st["u1"] * W)
    ys = (np.arange(h * 2) + 0.5) / (h * 2) * mh; xs = (np.arange(w * 2) + 0.5) / (w * 2) * mw
    sy = ((ys % st["heightMetres"]) / st["heightMetres"] * (y1 - y0)).astype(int) + y0
    sx = ((xs % st["tileWidthMetres"]) / st["tileWidthMetres"] * (x1 - x0)).astype(int) + x0
    out = []
    for M in (T_A, T_N, T_O):
        m = M[sy[:, None], sx[None, :]].reshape(h, 2, w, 2, 3).mean((1, 3)); out.append(m)
    v = out[1] * 2 - 1; v /= np.linalg.norm(v, axis=2, keepdims=True) + 1e-6; out[1] = v * 0.5 + 0.5
    return out


def char(a, amount=1.0):
    """Albedo `a` burnt: greyed, blackened, ash in patches."""
    h, w = a.shape[:2]
    g = np.repeat(a[..., :3].mean(2, keepdims=True), 3, 2) * 0.6
    soot = np.clip(0.85 + noise(h, w, 6, 0.4), 0, 1)[..., None] * amount
    out = g * (1 - 0.85 * soot) + rgb((22, 19, 17)) * 0.85 * soot
    ash = np.clip(noise(h, w, 14, 1.0) - 0.25, 0, 1)[..., None] * 1.6 * amount
    out = out * (1 - ash) + rgb((96, 92, 86)) * ash
    rust = np.clip(noise(h, w, 5, 1.0) - 0.3, 0, 1)[..., None] * 0.8
    return out * (1 - rust) + rgb((78, 44, 30)) * rust


def paint(a, o, col, rough=0.45):
    """A car's paint: `col`, a slight mottle, road grime low down."""
    h, w = a.shape[:2]
    a[..., :3] = rgb(col) * (1 + noise(h, w, 10, 0.05))[..., None]
    grime = np.clip(np.linspace(-0.8, 0.6, h)[:, None] + noise(h, w, 8, 0.5), 0, 1)[..., None] * 0.5
    a[..., :3] = a[..., :3] * (1 - grime) + rgb((90, 84, 70)) * grime
    o[..., 1] = rough


# ---- the cars' paint (256 x 128 px each, 1 x 0.5 m): the Trabant's pastel blue, the Wartburg's beige, a Lada's red
for k, (nm, col) in enumerate((("trabant", (150, 178, 186)), ("wartburg", (206, 192, 156)), ("lada", (150, 40, 34)))):
    a, n, o = region(nm, 0, k * 128, 256, 128, (1, 0.5)); paint(a, o, col)
for nm, x, y, col, rough, metal in (("glass", 256, 0, (40, 50, 60), 0.1, 0), ("tyre", 384, 0, (26, 26, 25), 0.9, 0),
                                    ("chrome", 256, 128, (150, 150, 146), 0.3, 0.9), ("black", 384, 128, (24, 24, 24), 0.7, 0),
                                    ("lamp", 256, 256, (226, 220, 196), 0.2, 0), ("steel", 384, 256, (110, 112, 110), 0.5, 0.7)):
    a, n, o = region(nm, x, y, 128, 128, (0.5, 0.5))
    a[..., :3] = rgb(col) * (1 + noise(128, 128, 6, 0.05))[..., None]; o[..., 1] = rough; o[..., 2] = metal
a, n, o = region("wheel", 512, 0, 128, 128, (0.6, 0.6))                    # a wheel's side: tyre, steel disc, hub
yy, xx = np.mgrid[0:128, 0:128] - 63.5; r = np.hypot(xx, yy) / 63.5
a[..., :3] = rgb((26, 26, 25)); a[r < 0.62, :3] = rgb((140, 140, 134)); a[r < 0.22, :3] = rgb((70, 70, 66))
o[..., 1] = 0.6

# ---- the telephone box (256 x 512 px, 1 x 2.3 m): yellow frame, small panes, a roof sign band
a, n, o = region("phone", 640, 0, 256, 512, (1.0, 2.3))
ys_, xs_ = np.mgrid[0:512, 0:256]
a[..., :3] = rgb((232, 180, 30)) * (1 + noise(512, 256, 10, 0.05))[..., None]; o[..., 1] = 0.5
pane = (xs_ > 26) & (xs_ < 230) & (ys_ > 70) & (ys_ < 430)
bars = ((xs_ - 26) % 68 < 6) | ((ys_ - 70) % 72 < 6)
a[pane & ~bars, :3] = rgb((48, 58, 66)); o[pane & ~bars, 1] = 0.1
a[18:52, 20:236, :3] = rgb((250, 250, 244))                              # the sign band
for x0 in range(36, 220, 22):
    a[28:42, x0:x0 + 12, :3] = rgb((30, 30, 30))                          # its lettering, as dashes at this size

# ---- concrete and corrugated iron from the trim sheet; the shelter's bench boards
for nm, strip, x, y, w, h, m in (("concrete", "plinth_render", 0, 384, 256, 256, (3, 3)),
                                 ("corrugated", "wall_corrugated", 256, 384, 256, 256, (3, 3)),
                                 ("felt", "roof_felt", 896, 0, 128, 128, (2, 2))):
    a, n, o = region(nm, x, y, w, h, m); a[..., :3], n[:], o[:] = from_strip(strip, h, w, *m)
    if nm == "concrete":                                                 # precast slabs: smooth grey concrete, stained (the
        a[..., :3] = a[..., :3] / a[..., :3].reshape(-1, 3).mean(0) * rgb((168, 168, 162))   # render's colour taken out)
        a[..., :3] *= (1 - 0.18 * np.clip(noise(h, w, 16, 1.0) + np.linspace(-0.4, 0.4, h)[:, None], 0, 1))[..., None]
        a[(np.arange(h) % 85) < 2, :, :3] *= 0.7                         # the slabs' joints, 1 m apart
a, n, o = region("bench", 896, 128, 128, 128, (1, 1))
a[..., :3] = rgb((120, 86, 56)) * (0.85 + 0.3 * blur(rng.random((128, 128)), 1))[..., None]
a[(np.arange(128) % 32) < 3, :, :3] *= 0.5; o[..., 1] = 0.8

# ---- the signs (each a picture on one face): the yellow place-name sign, white direction arrows, the bus stop's H
a, n, o = region("sign_town", 512, 128, 128, 64, (1.0, 0.5))
a[..., :3] = rgb((240, 196, 30)); a[:5], a[-5:], a[:, :5], a[:, -5:] = (rgb((20, 20, 20)).tolist() + [1],) * 4
a[22:42, 16:112, :3] = rgb((24, 24, 24))                                 # the place's name, a black bar at this size
o[..., 1] = 0.4
a, n, o = region("sign_arrow", 512, 192, 128, 64, (1.2, 0.3))
a[..., :3] = rgb((236, 236, 230)); a[:4], a[-4:] = (rgb((20, 20, 20)).tolist() + [1],) * 2
a[24:40, 12:100, :3] = rgb((30, 30, 30)); o[..., 1] = 0.4
a, n, o = region("sign_bus", 512, 256, 64, 64, (0.45, 0.45))
yy, xx = np.mgrid[0:64, 0:64] - 31.5
a[..., :3] = rgb((240, 196, 30)); a[np.hypot(xx, yy) > 30, :3] = rgb((30, 120, 60))
a[14:50, 20:26, :3] = a[14:50, 38:44, :3] = rgb((30, 120, 60)); a[29:35, 20:44, :3] = rgb((30, 120, 60))
o[..., 1] = 0.4
a, n, o = region("pole", 576, 256, 64, 64, (0.1, 0.5))
a[..., :3] = rgb((150, 152, 150)) * (1 + noise(64, 64, 4, 0.08))[..., None]; o[..., 1] = 0.5; o[..., 2] = 0.6

# ---- burnt and broken: a car's paint burnt, steel burnt, the ground scorched
for nm, src, x, y in (("car_char", "trabant", 0, 640), ("steel_char", "steel", 256, 640)):
    a, n, o = region(nm, x, y, 128, 128, (1, 1))
    sx, sy, sw, sh = REG[src]["rect"]
    a[..., :3] = char(alb[sy:sy + 128, sx:sx + 128][:128, :128]); o[..., 1] = 0.95
a, n, o = region("ash", 128, 640, 128, 128, (2, 2))
a[..., :3] = char(np.full((128, 128, 3), 0.25, np.float32))
yy, xx = np.mgrid[0:128, 0:128] - 63.5; r = np.hypot(xx, yy) / 63.5
a[..., 3] = np.clip((1 - r) * 3 + noise(128, 128, 5, 0.8), 0, 1); o[..., 1] = 1.0
a, n, o = region("concrete_broken", 384, 640, 128, 128, (1.5, 1.5))
ca, cn, co = from_strip("plinth_render", 128, 128, 1.5, 1.5)
crack = np.clip(np.abs(noise(128, 128, 3, 1.0)) < 0.04, 0, 1).astype(np.float32)
a[..., :3] = ca * (1 - 0.6 * crack[..., None]) * 0.85; n[:] = cn; o[:] = co

img = np.clip(alb, 0, 1)
Image.fromarray((img * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "village_albedo.png"))
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "village_normal.png"))
Image.fromarray((np.clip(orm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "village_orm.png"))
json.dump({"about": "The village kit's atlas (a video game asset): rect [x, y, width, height] in texels from the top-left; uv [u0, v0, u1, v1] "
                    "as glTF reads it; metres: what the region covers.", "size": N, "regions": REG},
          open(os.path.join(OUT, "village_atlas.json"), "w", encoding="utf-8"), indent=1)
print("atlas", len(REG), "regions")
