"""The strike game's forest and roads kit atlas (a video game: 1985, the forests and roads round Geisa and in the
Harz): one 1024 set for the timber piles, the hunting stand, the kilometre posts and the guard rails of
assets/props/forest/forest_kit.glb, each whole and wrecked. The bark and the weathered boards are taken from the yard
kit's own atlas (assets/yard), so the forest and the villages read as one; the logs' ends (as the farm kit's firewood),
the posts' paint, the rail's galvanised steel and everything burnt are drawn here. A fixed seed, so it comes out the
same each time.

    python assets/props/forest/tools/paint_forest.py assets/props/forest

Writes forest_albedo.png (sRGB), forest_normal.png (OpenGL), forest_orm.png (R occlusion, G roughness,
B metalness) and forest_atlas.json (each region's rect in texels and uv from the top-left, and the metres it covers).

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


# ---- the stack's log ends (384 x 256 px, 1.5 x 1.0 m): pale cream-tan sawn wood, a darker bark rim, sizes and tones
# varied, some split halves and quarters, some greyed with age; dark gaps between
a, n, o = region("logs_face", 0, 0, 384, 256, (1.5, 1.0))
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

# ---- one log's sawn end (128 x 128 px, a disc filling it): pale cream-tan wood, its growth rings, a darker heart, a
# thin bark rim; each log of the pile shows one at either end
a, n, o = region("log_end", 896, 0, 128, 128, (0.4, 0.4))
yy, xx = np.mgrid[0:128, 0:128] - 63.5; d = np.hypot(xx, yy) / 63.5
wood = rgb((214, 186, 140)) * (0.92 + 0.08 * np.sin(d * 46.0))[..., None] * (1 - 0.15 * d[..., None] ** 2)
wood = np.where((d < 0.12)[..., None], wood * 0.82, wood)
a[..., :3] = np.where((d > 0.88)[..., None], rgb((84, 62, 44)), wood) * (1 + noise(128, 128, 3, 0.05))[..., None]
n[:] = height_normal(np.clip(1 - d ** 2, 0, 1).astype(np.float32) * 0.3, 4.0); o[..., 1] = 0.85


# ---- bark and boards from the yard kit (the village's wood); the boards weathered silver-grey for the stand
for nm, src, x, y, w, h, m in (("bark", "bark", 384, 0, 256, 256, (1.0, 1.0)), ("boards", "cart_boards", 640, 0, 128, 256, (0.6, 1.2))):
    a, n, o = region(nm, x, y, w, h, m)
    ya, yn, yo = from_yard(src, h, w)
    a[..., :3], n[:], o[:] = ya, yn, yo
a, n, o = region("boards_grey", 768, 0, 128, 256, (0.6, 1.2))
ya, yn, yo = from_yard("cart_boards", 256, 128)
a[..., :3] = np.repeat(ya.mean(2, keepdims=True), 3, 2) * 0.6 + rgb((120, 116, 104)) * 0.45; n[:], o[:] = yn, yo

# ---- the logs' long sides, freshly felled spruce: bark with a lighter strip where it rubbed off (256 x 128 px, 4 x 0.4 m)
a, n, o = region("log_side", 0, 256, 256, 128, (4.0, 0.4))
ya, yn, yo = from_yard("bark", 128, 256)
a[..., :3], n[:], o[:] = ya, yn, yo
rub = np.clip(noise(128, 256, 8, 1.0) - 0.35, 0, 1)[..., None] * 1.4
a[..., :3] = a[..., :3] * (1 - rub) + rgb((200, 168, 120)) * rub

# ---- the pile's long sides: logs lying one on another, each a rounded band of bark, dark between, their lengths
# staggered (256 x 256 px, 5 x 1.5 m)
a, n, o = region("pile_side", 384, 384, 256, 256, (5.0, 1.5))
ya, yn, yo = from_yard("bark", 256, 256)
hgt = np.zeros((256, 256), np.float32); out = np.zeros((256, 256, 3), np.float32) + rgb((40, 32, 24))
y = 0.0
while y < 256:
    d = rng.uniform(0.18, 0.32) / 1.5 * 256                              # a log 18-32 cm across
    rows = np.arange(int(y), min(256, int(y + d)))
    t = (rows - y) / d; shade = np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1))
    x0 = int(rng.uniform(-30, 30))
    for k, r_ in enumerate(rows):
        cols = np.arange(256); seg = ((cols - x0) % 256) < 248            # a log's end short of the next
        out[r_, seg] = ya[r_, seg] * (0.45 + 0.6 * shade[k]) * rng.uniform(0.95, 1.05)
        hgt[r_, seg] = shade[k]
    y += d * rng.uniform(0.92, 1.0)
a[..., :3] = out; n[:] = height_normal(hgt, 4.0); o[..., 1] = 0.9

# ---- the kilometre post: white, a black band at the top, its number as a dark bar (64 x 128 px, 0.25 x 1.0 m)
a, n, o = region("km_post", 256, 256, 64, 128, (0.25, 1.0))
a[..., :3] = rgb((232, 232, 226)) * (1 + noise(128, 64, 4, 0.04))[..., None]
a[:22, :, :3] = rgb((26, 26, 26)); a[40:56, 12:52, :3] = rgb((30, 30, 30))
a[96:, :, :3] *= np.linspace(1, 0.75, 32)[:, None, None]                 # road dirt low down
o[..., 1] = 0.6

# ---- the guard rail: galvanised steel, dull, a little rust (256 x 64 px, 4 x 0.3 m); its posts
a, n, o = region("rail", 320, 256, 256, 64, (4.0, 0.3))
prof = np.abs(np.sin(np.arange(64) / 64 * 2 * np.pi))                      # the W profile's two ridges, lit and shaded
a[..., :3] = rgb((170, 174, 172)) * (0.75 + 0.3 * prof)[:, None, None] * (1 + noise(64, 256, 6, 0.05))[..., None]
n[:] = height_normal(np.repeat(prof[:, None], 256, 1).astype(np.float32), 3.0); o[..., 1] = 0.45; o[..., 2] = 0.8
a, n, o = region("steel", 320, 320, 64, 64, (0.3, 0.3))
a[..., :3] = rgb((120, 122, 118)) * (1 + noise(64, 64, 4, 0.08))[..., None]; o[..., 1] = 0.5; o[..., 2] = 0.7

# ---- burnt: wood and steel blackened; the scorched ground
for nm, src, x, y in (("wood_char", "logs_face", 640, 256), ("steel_char", "rail", 768, 256)):
    a, n, o = region(nm, x, y, 128, 128, (1, 1))
    sx, sy, sw, sh = REG[src]["rect"]
    base = alb[sy:sy + sh, sx:sx + sw][:128:max(1, sh // 128), :128 * max(1, sw // 128):max(1, sw // 128)][:128, :128]
    base = np.pad(base, ((0, 128 - base.shape[0]), (0, 128 - base.shape[1]), (0, 0)), mode="wrap")
    a[..., :3] = char(base); o[..., 1] = 0.95
a, n, o = region("ash", 896, 256, 128, 128, (2, 2))
a[..., :3] = char(np.full((128, 128, 4), 0.25, np.float32))
yy, xx = np.mgrid[0:128, 0:128] - 63.5; r = np.hypot(xx, yy) / 63.5
a[..., 3] = np.clip((1 - r) * 3 + noise(128, 128, 5, 0.8), 0, 1); o[..., 1] = 1.0

img = np.clip(alb, 0, 1)
Image.fromarray((img * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "forest_albedo.png"))
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "forest_normal.png"))
Image.fromarray((np.clip(orm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "forest_orm.png"))
json.dump({"about": "The forest and roads kit's atlas (a video game asset): rect [x, y, width, height] in texels from the top-left; uv [u0, v0, u1, v1] "
                    "as glTF reads it; metres: what the region covers.", "size": N, "regions": REG},
          open(os.path.join(OUT, "forest_atlas.json"), "w", encoding="utf-8"), indent=1)
print("atlas", len(REG), "regions")
