"""The Martini-Kirche's atlas (the strike video game's Harz landmark, Sankt Andreasberg): one 1024 px albedo with the
church's and the bell tower's surfaces as the photos show them, painted for a view from 300 to 1,500 m: the tiles,
slate, stone and the boards' grain sampled from the village's own trim sheet (assets/houses), so it reads as one of its houses. A fixed seed,
so it comes out the same each time.

    python paint_atlas.py <out dir>

It writes church_albedo.png, church_normal.png and church_orm.png (the tiles', slate's and stone's relief and roughness
sampled from the trim sheet's own maps at the same metres, so they catch the light as the houses' do; the boards' laps
drawn; flat elsewhere) and church_atlas.json: each region's rectangle (u0, v0, u1, v1, v up from the bottom as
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
nrm = np.zeros((N, N, 3), np.float32); nrm[:] = (0.5, 0.5, 1.0)       # flat, in glTF's +Y-up tangent space
orm = np.zeros((N, N, 3), np.float32); orm[:] = (1.0, 0.85, 0.0)       # occlusion, roughness, metal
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


def maps(x0, y0, w, h):
    """The normal and ORM maps' views of the region at (x0, y0), `w` by `h` px."""
    return nrm[y0:y0 + h, x0:x0 + w], orm[y0:y0 + h, x0:x0 + w]


def rgb(c):
    return np.array(c, np.float32) / 255.0


# the village's own trim sheet (assets/houses: CC0 textures, painted for the game's houses), so the church reads as one
# of them: its tiles, slate, stone and the boards' grain are sampled from its strips
HOUSES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "houses")
TRIM = np.asarray(Image.open(os.path.join(HOUSES, "trim_albedo.png")).convert("RGB"), np.float32) / 255.0
TRIM_N = np.asarray(Image.open(os.path.join(HOUSES, "trim_normal.png")).convert("RGB"), np.float32) / 255.0
TRIM_ORM = np.asarray(Image.open(os.path.join(HOUSES, "trim_orm.png")).convert("RGB"), np.float32) / 255.0
STRIPS = {s["name"]: s for s in json.load(open(os.path.join(HOUSES, "trim.json"), encoding="utf-8"))["strips"]}


def from_strip(name, h, w, mw, mh, rotate=False, sheet=None):
    """`h` x `w` px covering `mw` x `mh` metres, sampled from the trim sheet's strip `name` by metres (wrapping at its
    tile width and height); `rotate`: its along-direction run up instead; `sheet`: another of its maps (normal, ORM)."""
    TRIM_ = TRIM if sheet is None else sheet
    st = STRIPS[name]; H, W = TRIM.shape[:2]
    y0, y1, x0, x1 = int(st["v0"] * H), int(st["v1"] * H), int(st["u0"] * W), int(st["u1"] * W)
    K = 4                                                              # K x K samples a texel, averaged (one nearest
    h, w = h * K, w * K                                                # sample a texel aliased the tiles into diagonal blocks)
    ys = (np.arange(h) + 0.5) / h * mh; xs = (np.arange(w) + 0.5) / w * mw
    if rotate:
        ys, xs = xs, ys
    sy = ((ys % st["heightMetres"]) / st["heightMetres"] * (y1 - y0)).astype(int) + y0
    sx = ((xs % st["tileWidthMetres"]) / st["tileWidthMetres"] * (x1 - x0)).astype(int) + x0
    out = TRIM_[sy[:, None], sx[None, :]] if not rotate else TRIM_[sy[None, :], sx[:, None]]
    out = out.reshape(out.shape[0] // K, K, out.shape[1] // K, K, 3).mean((1, 3))
    if sheet is TRIM_N:                                                # a normal stays unit length
        v = out * 2 - 1; v /= np.linalg.norm(v, axis=2, keepdims=True) + 1e-6; out = v * 0.5 + 0.5
    return out


# ---- the weatherboarding (512 x 512 px, 16 m): pale yellow boards 0.2 m, each lap's shadow, weathering low down
b = region("boards", 0, 0, 512, 512, (16, 16))
grain = from_strip("wall_planks_rough", 512, 512, 16, 16).mean(2)          # the planks' grain, its tone taken out
b[:] = rgb((216, 196, 128)) * (0.82 + 0.36 * (grain / grain.mean()) ** 0.8)[..., None].clip(0.6, 1.3)
b *= (1 + noise(512, 512, 10, 0.05))[..., None]
rows = np.arange(512)
b[(rows % 6.4) < 1.2] *= 0.72                                         # the laps' shadows, 0.2 m
b *= (1 - 0.10 * np.clip(noise(512, 512, 3, 1.0), 0, 1))[..., None]
row = (np.arange(512) / 6.4).astype(int)                              # the boards' butt joints, each board's own (one
jo = rng.integers(0, 160, row.max() + 1)[row]                          # place for every row read as a seam down the wall)
b[((np.arange(512)[None, :] + jo[:, None]) % 160) < 2] *= 0.85
b *= np.linspace(1.0, 0.9, 512)[:, None, None]
bn, bo = maps(0, 0, 512, 512)
lap = (rows % 6.4) / 6.4                                              # each board's face sloping out to its lower edge
bn[:, :, 1] = 0.5 + 0.18 * np.where(lap < 0.19, -1.0, 0.25)[:, None]   # (+Y up: the lap's shadow line faces down)
bn[:, :, 2] = 0.95; bo[:, :, 1] = 0.8

# ---- the roof's clay tiles (512 x 256 px, 16 x 8 m): orange-red pantiles in courses, mossy and darker in places
t = region("tiles", 512, 0, 512, 256, (16, 8))
clay = from_strip("roof_clay", 256, 512, 16, 8)                        # the village's clay tiles, aged: darker, browner,
lum = clay.mean(2, keepdims=True)                                          # less saturated (the photos' old red-brown)
t[:] = clay * 0.92 + lum * 0.08 * 0.92                                # the houses' own clay, a touch older (the photos' red)
t *= (1 - 0.12 * np.clip(noise(256, 512, 14, 1.4), 0, 1))[..., None]
tn, to = maps(512, 0, 512, 256)
tn[:] = from_strip("roof_clay", 256, 512, 16, 8, sheet=TRIM_N); to[:] = from_strip("roof_clay", 256, 512, 16, 8, sheet=TRIM_ORM)

# ---- slate (256 x 256 px, 8 m): the turret's and the bell tower's helm, the hung end walls: blue-grey scales
s_ = region("slate", 512, 256, 256, 256, (8, 8))
s_[:] = from_strip("roof_slate", 256, 256, 8, 8)
sn, so = maps(512, 256, 256, 256)
sn[:] = from_strip("roof_slate", 256, 256, 8, 8, sheet=TRIM_N); so[:] = from_strip("roof_slate", 256, 256, 8, 8, sheet=TRIM_ORM)

# ---- the stone plinth (256 x 256 px, 8 m): grey-brown quarry stone in courses
p = region("plinth", 768, 256, 256, 256, (8, 8))
p[:] = from_strip("plinth_stone", 256, 256, 8, 8)
pn, po = maps(768, 256, 256, 256)
pn[:] = from_strip("plinth_stone", 256, 256, 8, 8, sheet=TRIM_N); po[:] = from_strip("plinth_stone", 256, 256, 8, 8, sheet=TRIM_ORM)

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
for nm, a in (("church_normal.png", nrm), ("church_orm.png", orm)):
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, nm))
json.dump({"about": "The Martini-Kirche's atlas regions: uv (u0, v0, u1, v1) and the metres each covers (gen_church.py maps faces by them).",
           "size": N, "regions": REG}, open(os.path.join(OUT, "church_atlas.json"), "w"), indent=1)
print("atlas", len(REG), "regions")
