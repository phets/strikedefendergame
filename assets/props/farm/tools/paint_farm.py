"""The strike game's farm kit atlas (a video game: 1985, the farms round Geisa and the Harz): one 1024 set for the
hay bales, the firewood stack, the tractor and the pasture fence of assets/props/farm/farm_kit.glb, each whole and
wrecked. The wood (logs' ends, bark, weathered boards) is taken from the yard kit's own atlas (assets/yard), so the farm
and the gardens read as one village; the straw, the bales' ends, the tractor's paint, tyres and glass, the wire and
everything burnt are drawn here. A fixed seed, so it comes out the same each time.

    python assets/props/farm/tools/paint_farm.py assets/props/farm

Writes farm_albedo.png (sRGB, its alpha the wire's cut-out), farm_normal.png (OpenGL), farm_orm.png (R occlusion,
G roughness, B metalness) and farm_atlas.json (each region's rect in texels and uv from the top-left, as glTF reads
it, and the metres it covers).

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

YARD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "yard")
Y_A = np.asarray(Image.open(os.path.join(YARD, "yard_albedo.png")).convert("RGB"), np.float32) / 255.0
Y_N = np.asarray(Image.open(os.path.join(YARD, "yard_normal.png")).convert("RGB"), np.float32) / 255.0
Y_O = np.asarray(Image.open(os.path.join(YARD, "yard_orm.png")).convert("RGB"), np.float32) / 255.0
Y_R = json.load(open(os.path.join(YARD, "yard_atlas.json"), encoding="utf-8"))["regions"]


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


def from_yard(name, h, w):
    """The yard atlas's region `name` resampled to `h` x `w` px: albedo, normal, ORM."""
    x, y, rw, rh = Y_R[name]["rect"]
    ys = (np.arange(h) + 0.5) / h * rh + y; xs = (np.arange(w) + 0.5) / w * rw + x
    iy, ix = ys.astype(int)[:, None], xs.astype(int)[None, :]
    return Y_A[iy, ix], Y_N[iy, ix], Y_O[iy, ix]


def height_normal(hgt, strength):
    """A normal map's texels from a height field (0..1), OpenGL (+Y up)."""
    dx = np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1); dy = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)
    v = np.dstack([-dx * strength, dy * strength, np.ones_like(hgt)]); v /= np.linalg.norm(v, axis=2, keepdims=True)
    return v * 0.5 + 0.5


def char(a, amount=1.0):
    """Albedo `a` burnt: blackened, a brown edge, ash grey in patches."""
    h, w = a.shape[:2]
    soot = np.clip(0.85 + noise(h, w, 6, 0.4), 0, 1)[..., None] * amount
    out = a[..., :3] * (1 - 0.85 * soot) + rgb((22, 19, 17)) * 0.85 * soot
    ash = np.clip(noise(h, w, 14, 1.0) - 0.25, 0, 1)[..., None] * 1.6 * amount
    return out * (1 - ash) + rgb((96, 92, 86)) * ash


# ---- straw (256 x 256 px, 1 m): the bales' sides, fibres along the bale
a, n, o = region("straw", 0, 0, 256, 256, (1, 1))
fib = noise(256, 256, 1, 0.5) + np.repeat(noise(256, 1, 1, 0.5), 256, 1)
fib = blur(np.repeat(rng.random((256, 1)), 256, 1), 1) * 0.6 + blur(rng.random((256, 256)), 1) * 0.4
a[..., :3] = rgb((198, 172, 98)) * (0.78 + 0.4 * fib)[..., None] * (1 + noise(256, 256, 20, 0.12))[..., None]
n[:] = height_normal(fib, 2.0); o[..., 1] = 0.95

# ---- a round bale's end (256 x 256 px, 1.5 m): the rolled straw's rings, darker at the core
a, n, o = region("bale_end", 256, 0, 256, 256, (1.5, 1.5))
yy, xx = np.mgrid[0:256, 0:256] - 127.5; r = np.hypot(xx, yy) / 127.5
th = np.arctan2(yy, xx)
ring = 0.5 + 0.5 * np.sin((r * 26 + th / (2 * np.pi) * 1.0) * 2 * np.pi)            # the roll's spiral
a[..., :3] = rgb((186, 160, 90)) * (0.7 + 0.3 * ring + noise(256, 256, 2, 0.15))[..., None] * (0.8 + 0.2 * np.clip(r, 0, 1))[..., None]
n[:] = height_normal(ring * 0.6, 1.5); o[..., 1] = 0.95

# ---- the small bales' stack, its long side (512 x 256 px, 3.6 x 1.4 m): four courses of bales 0.9 x 0.35 m, each
# its own loose straw, ragged at the edges and set a little off its neighbours, two strands of twine along it; between
# them only the shadow where straw meets straw (no joints: it read as a brick wall)
a, n, o = region("bales_side", 0, 256, 512, 256, (3.6, 1.4))
ppm = 512 / 3.6
a[..., :3] = rgb((138, 116, 64)); hgt = np.full((256, 512), 0.35, np.float32)   # the shadow where bales meet
ys_, xs_ = np.mgrid[0:256, 0:512]
for c in range(4):
    yb = 256 - (c + 1) * 0.35 * (256 / 1.4)
    off = (c % 2) * 0.45 + rng.uniform(-0.08, 0.08)
    for k in range(-1, 5):
        x0 = (k * 0.9 + off) * ppm + rng.uniform(-3, 3); y0 = yb + rng.uniform(-2, 2)
        w_, h_ = 0.9 * ppm * rng.uniform(0.98, 1.01), 0.35 * (256 / 1.4) * rng.uniform(0.97, 1.01)
        edge = blur(rng.random((256, 512)), 1) * 4                       # a ragged edge, a few px in and out
        inside = (xs_ > x0 + 1 + edge) & (xs_ < x0 + w_ - 1 - edge) & (ys_ > y0 + 1 + edge * 0.6) & (ys_ < y0 + h_ - 1 - edge * 0.6)
        tone = rng.uniform(0.85, 1.08)
        fib = blur(np.repeat(rng.random((256, 1)), 512, 1), 1) * 0.5 + blur(rng.random((256, 512)), 1) * 0.5
        col = rgb((204, 178, 104)) * tone * (0.72 + 0.4 * fib)[..., None]
        a[inside, :3] = col[inside]; hgt[inside] = 0.6 + 0.4 * fib[inside]
        for f in (0.22, 0.78):                                           # the twine along the bale, near its corners
            ty = y0 + h_ * f
            tw = inside & (np.abs(ys_ - ty - 1.5 * np.sin(xs_ / 23.0)) < 1.2)
            a[tw, :3] = rgb((182, 160, 96)) * 0.55 + rgb((60, 110, 150)) * 0.45
stray = (blur(rng.random((256, 512)), 0) > 0.993) & (hgt < 0.5)          # loose straws over the shadows
a[stray, :3] = rgb((214, 190, 116)); hgt[stray] = 0.8
n[:] = height_normal(hgt, 3.0); o[..., 1] = 0.95

# ---- the small bales' cut ends (256 x 256 px, 0.9 x 1.4 m): four courses of bale ends
a, n, o = region("bales_end", 512, 256, 256, 256, (0.9, 1.4))
ys_, xs_ = np.mgrid[0:256, 0:256]
course = ys_ / 256 * 4; part = xs_ / 256 * 2
hgt = np.clip(np.minimum(np.abs(course - np.round(course)), np.abs(part - np.round(part))) * 8, 0, 1)
a[..., :3] = rgb((176, 150, 84)) * (0.6 + 0.45 * blur(rng.random((256, 256)), 1))[..., None] * (0.55 + 0.45 * hgt)[..., None]
n[:] = height_normal(hgt, 3.0); o[..., 1] = 0.95

# ---- the stack's log ends (384 x 256 px, 1.5 x 1.0 m): pale cream-tan sawn wood, a darker bark rim, sizes and tones
# varied, some split halves and quarters, some greyed with age; dark gaps between
a, n, o = region("logs_face", 512, 0, 384, 256, (1.5, 1.0))
ppm = 256.0
a[..., :3] = rgb((44, 34, 24)); hgt = np.zeros((256, 384), np.float32)
ys_, xs_ = np.mgrid[0:256, 0:384]
placed = []                                                            # stacked in rows, each log against the last
y = 0.0
while y < 256 + 30:
    x = rng.uniform(-20, 0); rows = []
    while x < 384 + 30:
        r = rng.uniform(0.04, 0.085) * ppm
        x += r; rows.append((x, y + rng.uniform(-4, 4), r)); x += r * rng.uniform(0.98, 1.06)
    placed += rows
    y += 2 * 0.062 * ppm * 0.9
for cx, cy, r in placed:
    x0, x1, y0, y1 = int(max(0, cx - r - 1)), int(min(384, cx + r + 2)), int(max(0, cy - r - 1)), int(min(256, cy + r + 2))
    if x1 <= x0 or y1 <= y0:
        continue
    yy, xx = ys_[y0:y1, x0:x1] - cy, xs_[y0:y1, x0:x1] - cx
    d = np.hypot(xx, yy) / r
    kind = rng.random()
    disc = d < 1.0
    split = None
    if kind < 0.3:                                                       # split: the round's halves apart a little, a
        th = rng.uniform(0, 2 * np.pi)                                   # crack between, one half's face lighter
        split = xx * np.cos(th) + yy * np.sin(th)
    wood = rgb((214, 186, 140)) * rng.uniform(0.82, 1.08) + rgb((8, 4, -6)) * rng.normal()
    if rng.random() < 0.3:                                               # greyed with age
        wood = wood * 0.55 + rgb((150, 146, 136)) * 0.45
    rings = 0.92 + 0.08 * np.sin(d * r * 0.9)
    col = wood * rings[..., None] * (1 - 0.18 * d[..., None] ** 2)
    col = np.where((d > 0.86)[..., None] & (True), rgb((84, 62, 44)) * rng.uniform(0.8, 1.1), col)   # bark rim
    if split is not None:
        col = np.where((split > 0)[..., None], col * 1.12, col)
        disc &= np.abs(split) > 1.2
    blk = a[y0:y1, x0:x1, :3]; blk[disc] = col[disc]
    h = hgt[y0:y1, x0:x1]; h[disc] = 0.7 + 0.3 * (1 - d[disc] ** 2)
a[..., :3] *= (1 + noise(256, 384, 3, 0.05))[..., None]
n[:] = height_normal(hgt, 4.0); o[..., 1] = 0.85

# ---- the bark and the boards, from the yard kit (the village's wood)
for nm, src, x, y, w, h, m in (("bark", "bark", 768, 256, 256, 256, (1.0, 1.0)),
                               ("boards", "cart_boards", 896, 0, 128, 256, (0.6, 1.2))):
    a, n, o = region(nm, x, y, w, h, m)
    ya, yn, yo = from_yard(src, h, w)
    a[..., :3], n[:], o[:] = ya, yn, yo

# ---- the tractor: the Fortschritt ZT 300's red, its cab roof's pale grey, black chassis, tyres, rims, glass
a, n, o = region("red", 0, 512, 256, 256, (1, 1))
a[..., :3] = rgb((168, 38, 28)) * (1 + noise(256, 256, 12, 0.08))[..., None]
dirt = np.clip(noise(256, 256, 10, 1.0) + np.linspace(-0.6, 0.5, 256)[:, None], 0, 1)[..., None] * 0.55
a[..., :3] = a[..., :3] * (1 - dirt) + rgb((92, 78, 58)) * dirt               # field mud, low down
o[..., 1] = 0.55
for nm, x, y, col, rough, metal in (("pale", 256, 512, (196, 196, 188), 0.6, 0), ("black", 384, 512, (30, 30, 30), 0.7, 0),
                                    ("glass", 256, 640, (34, 46, 56), 0.15, 0), ("steel", 384, 640, (96, 96, 92), 0.45, 0.6)):
    a, n, o = region(nm, x, y, 128, 128, (0.5, 0.5))
    a[..., :3] = rgb(col) * (1 + noise(128, 128, 6, 0.06))[..., None]; o[..., 1] = rough; o[..., 2] = metal
a, n, o = region("tyre", 512, 512, 256, 128, (1.5, 0.4))                   # the tread: chevron lugs across
ys_, xs_ = np.mgrid[0:128, 0:256]
lug = ((xs_ / 256 * 1.5 * 9 + np.abs(ys_ - 64) / 64 * 1.2) % 1) < 0.45
a[..., :3] = rgb((28, 28, 27)) * np.where(lug, 1.15, 0.7)[..., None]
n[:] = height_normal(lug.astype(np.float32), 2.5); o[..., 1] = 0.9
a, n, o = region("rim", 512, 640, 128, 128, (1.0, 1.0))                    # a wheel's side: rubber, the red disc, the hub
yy, xx = np.mgrid[0:128, 0:128] - 63.5; r = np.hypot(xx, yy) / 63.5
a[..., :3] = rgb((30, 30, 29)); a[r < 0.66, :3] = rgb((160, 36, 26)); a[r < 0.2, :3] = rgb((70, 66, 60))
o[..., 1] = 0.7

# ---- burnt: the paint, the wood and the straw blackened, ash grey in patches; bare rusting steel
for nm, src, x, y in (("red_char", "red", 768, 512), ("wood_char", "logs_face", 896, 512), ("straw_char", "straw", 768, 640)):
    a, n, o = region(nm, x, y, 128, 128, (1, 1))
    sx, sy, sw, sh = REG[src]["rect"]
    base = alb[sy:sy + sh:max(1, sh // 128), sx:sx + sw:max(1, sw // 128)][:128, :128]
    if nm == "red_char":                                              # burnt paint goes grey-black, not red
        base = np.repeat(base[..., :3].mean(2, keepdims=True), 3, 2) * 0.6
    a[..., :3] = char(base, 1.0)
    if nm == "red_char":
        rust = np.clip(noise(128, 128, 5, 1.0) - 0.3, 0, 1)[..., None] * 0.8
        a[..., :3] = a[..., :3] * (1 - rust) + rgb((78, 44, 30)) * rust
    o[..., 1] = 0.95
a, n, o = region("ash", 896, 640, 128, 128, (2, 2))                       # the ground burnt under a wreck
a[..., :3] = char(np.dstack([np.full((128, 128), 0.25)] * 3), 1.0)
yy, xx = np.mgrid[0:128, 0:128] - 63.5; r = np.hypot(xx, yy) / 63.5
a[..., 3] = np.clip((1 - r) * 3 + noise(128, 128, 5, 0.8), 0, 1)       # a soft, broken edge (alpha-tested)
o[..., 1] = 1.0

# ---- the pasture fence: a weathered post, three strands of barbed wire on a card (alpha), slack when broken
a, n, o = region("post", 640, 640, 64, 128, (0.12, 1.6))
ya, yn, yo = from_yard("cart_boards", 128, 64)
a[..., :3] = ya * 0.55 + rgb((120, 116, 106)) * 0.45; n[:] = yn; o[:] = yo
for nm, x, y, sag in (("wire", 0, 768, 0.0), ("wire_slack", 0, 896, 1.0)):
    a, n, o = region(nm, x, y, 512, 128, (3.0, 1.0))
    a[..., 3] = 0.0; a[..., :3] = rgb((70, 68, 64)); o[..., 1] = 0.5; o[..., 2] = 0.8
    xs_ = np.arange(512) / 511
    for k, hgt in enumerate((0.35, 0.65, 0.95)):                         # the strands' heights, m, as the card's top is 1 m
        drop = sag * (hgt * 0.9) * (1 - (2 * xs_ - 1) ** 2) * (0.7 + 0.3 * k / 2) # slack: sagging toward the ground
        ys = ((1 - (hgt - drop)) * 127).astype(int)
        for dy in (-1, 0, 1):
            a[np.clip(ys + dy, 0, 127), np.arange(512), 3] = 1.0
        for bx in range(6, 512, 24):                                     # the barbs
            a[np.clip(ys[bx] + np.arange(-3, 4), 0, 127), bx, 3] = 1.0

img = np.clip(alb, 0, 1)
Image.fromarray((img * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "farm_albedo.png"))
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "farm_normal.png"))
Image.fromarray((np.clip(orm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "farm_orm.png"))
json.dump({"about": "The farm kit's atlas (a video game asset): rect [x, y, width, height] in texels from the top-left; uv [u0, v0, u1, v1] "
                    "as glTF reads it; metres: what the region covers.", "size": N, "regions": REG},
          open(os.path.join(OUT, "farm_atlas.json"), "w", encoding="utf-8"), indent=1)
print("atlas", len(REG), "regions")
