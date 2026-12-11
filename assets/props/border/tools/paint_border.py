"""The strike game's border kit atlas (a video game: 1985, the inner-German border round Geisa and in the Harz): one
1024 set for the watchtower, the border posts, sandbags, wire, the border fence and the road blocks of
assets/props/border/border_kit.glb, each whole and wrecked. The concrete is sampled from the house trim sheet
(assets/houses); the stripes, the hessian, the mesh, the wire and everything burnt or rusting are drawn here. A fixed
seed, so it comes out the same each time.

    python assets/props/border/tools/paint_border.py assets/props/border

Writes border_albedo.png (sRGB, its alpha the mesh's and the wire's cut-out), border_normal.png (OpenGL),
border_orm.png (R occlusion, G roughness, B metalness) and border_atlas.json (each region's rect in texels and uv from
the top-left, and the metres it covers).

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
    out = [M[sy[:, None], sx[None, :]].reshape(h, 2, w, 2, 3).mean((1, 3)) for M in (T_A, T_N, T_O)]
    v = out[1] * 2 - 1; v /= np.linalg.norm(v, axis=2, keepdims=True) + 1e-6; out[1] = v * 0.5 + 0.5
    return out


def height_normal(hgt, strength):
    """A normal map's texels from a height field (0..1), OpenGL (+Y up)."""
    dx = np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1); dy = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)
    v = np.dstack([-dx * strength, dy * strength, np.ones_like(hgt)]); v /= np.linalg.norm(v, axis=2, keepdims=True)
    return v * 0.5 + 0.5


def char(a, amount=1.0):
    """Albedo `a` burnt: greyed, blackened, ash in patches."""
    h, w = a.shape[:2]
    g = np.repeat(a[..., :3].mean(2, keepdims=True), 3, 2) * 0.6
    soot = np.clip(0.8 + noise(h, w, 6, 0.4), 0, 1)[..., None] * amount
    out = g * (1 - 0.85 * soot) + rgb((22, 19, 17)) * 0.85 * soot
    ash = np.clip(noise(h, w, 14, 1.0) - 0.25, 0, 1)[..., None] * 1.6 * amount
    return out * (1 - ash) + rgb((96, 92, 86)) * ash


# ---- concrete: the tower's rings and the blocks (the trim sheet's), and a stained, chipped variant for the wrecks
for nm, x, y, w, h, m, broken in (("concrete", 0, 0, 256, 256, (3, 3), False), ("concrete_broken", 256, 0, 256, 256, (3, 3), True)):
    a, n, o = region(nm, x, y, w, h, m)
    ca, cn, co = from_strip("plinth_render", h, w, *m)
    a[..., :3] = ca * rgb((200, 200, 196)) / ca.reshape(-1, 3).mean(0) * 0.8 * (1 + noise(h, w, 12, 0.08))[..., None]
    n[:], o[:] = cn, co
    if broken:                                                           # cracks and soot
        crack = (np.abs(noise(h, w, 3, 1.0)) < 0.035)
        a[crack, :3] *= 0.35
        a[..., :3] = a[..., :3] * (1 - 0.5 * np.clip(noise(h, w, 10, 1.0), 0, 1))[..., None]

# ---- the GDR's border pillar: black-red-gold bands round it, the state's emblem plate (128 x 512 px, 0.6 x 1.8 m)
a, n, o = region("pillar", 512, 0, 128, 512, (0.6, 1.8))
band = (np.arange(512) // 32) % 3
cols = np.array([rgb((24, 24, 24)), rgb((190, 30, 30)), rgb((226, 186, 40))])
a[..., :3] = cols[band][:, None, :] * (1 + noise(512, 128, 6, 0.06))[..., None]
a[24:104, 34:94, :3] = rgb((226, 186, 40)); a[34:94, 44:84, :3] = rgb((40, 40, 40))   # the emblem plate, near the top
o[..., 1] = 0.5

# ---- the barrier's boom and warning stripes: red and white, 0.5 m bands (256 x 64 px, 4 x 0.12 m)
a, n, o = region("stripes", 640, 0, 256, 64, (4.0, 0.12))
a[..., :3] = np.where(((np.arange(256) // 32) % 2 == 0)[None, :, None], rgb((200, 30, 30)), rgb((236, 236, 230)))
o[..., 1] = 0.45

# ---- steel: grey paint over rust (the tank traps, the posts, the tower's rail); its burnt, rusted wreck
for nm, x, y, col, rust in (("steel", 640, 64, (96, 100, 96), 0.25), ("steel_rust", 768, 64, (96, 100, 96), 0.75)):
    a, n, o = region(nm, x, y, 128, 128, (1, 1))
    r_ = np.clip(noise(128, 128, 5, 1.0) + rust - 0.4, 0, 1)[..., None]
    a[..., :3] = rgb(col) * (1 - r_) + rgb((112, 58, 32)) * r_; o[..., 1] = 0.55; o[..., 2] = 0.6 * (1 - r_[..., 0])

# ---- the tower's cabin: its band of windows (256 x 128 px, 2.4 x 1.1 m), dark glass in concrete frames
a, n, o = region("cabin", 640, 192, 256, 128, (2.4, 1.1))
ca, cn, co = from_strip("plinth_render", 128, 256, 2.4, 1.1)
a[..., :3] = ca * 0.95; n[:], o[:] = cn, co
pane = (np.arange(128)[:, None] > 20) & (np.arange(128)[:, None] < 96) & ((np.arange(256)[None, :] % 64) > 8)
a[pane, :3] = rgb((40, 50, 58)); o[pane, 1] = 0.1
a, n, o = region("lamp", 896, 0, 64, 64, (0.5, 0.5))                       # the searchlight's lens
yy, xx = np.mgrid[0:64, 0:64] - 31.5; r = np.hypot(xx, yy) / 31.5
a[..., :3] = rgb((60, 64, 60)); a[r < 0.8, :3] = rgb((220, 226, 220)); o[..., 1] = 0.2

# ---- sandbags: hessian, khaki, the bags' rounded faces in courses (256 x 128 px, 2 x 1 m)
a, n, o = region("sandbags", 0, 256, 256, 128, (2.0, 1.0))
ys_, xs_ = np.mgrid[0:128, 0:256]
course = ys_ / 128 * 1.0 / 0.2; bag = (xs_ / 256 * 2.0 + (np.floor(course) % 2) * 0.3) / 0.6
u, v = bag % 1, course % 1
dome = np.clip(1 - ((u - 0.5) / 0.52) ** 2, 0, 1) * np.clip(1 - ((v - 0.5) / 0.55) ** 2, 0, 1)
weave = ((xs_ % 3 == 0) | (ys_ % 3 == 0)).astype(np.float32) * 0.08
a[..., :3] = rgb((150, 132, 92)) * (0.55 + 0.5 * dome - weave)[..., None] * (1 + noise(128, 256, 6, 0.1))[..., None]
n[:] = height_normal(dome, 6.0); o[..., 1] = 0.95
a, n, o = region("hessian", 256, 256, 128, 128, (0.9, 0.6))                 # one bag's cloth, wrapped round it: the weave,
ys_, xs_ = np.mgrid[0:128, 0:128]                                          # creases, the seam, dirt low down
weave = (((xs_ // 2) + (ys_ // 2)) % 2).astype(np.float32)
crease = np.clip(1 - np.abs(noise(128, 128, 6, 1.0)) * 12, 0, 1) * 0.5
hgt = weave * 0.3 - crease
a[..., :3] = rgb((156, 136, 94)) * (0.82 + 0.12 * weave - 0.35 * crease)[..., None] * (1 + noise(128, 128, 10, 0.1))[..., None]
a[60:64, :, :3] *= 0.7                                                    # the seam along the bag
a[..., :3] *= np.linspace(0.85, 1.05, 128)[:, None, None]                 # (the cloth's lower side darker, earth on it)
n[:] = height_normal(hgt, 3.0); o[..., 1] = 0.95

# ---- the border fence: expanded-metal mesh panels (alpha), 3.2 m high (256 x 256 px, 3 x 3.2 m); torn
for nm, x, torn in (("mesh", 0, False), ("mesh_torn", 256, True)):
    a, n, o = region(nm, x, 640, 256, 256, (3.0, 3.2))
    ys_, xs_ = np.mgrid[0:256, 0:256]
    # (The strands 3 of every 8 texels: expanded metal's narrow openings, about 60 % metal, so the panel's coverage stays
    # over the 0.5 cut-off down its mip levels and the fence reads as the grey veil it was from afar, not as bare posts.)
    d1 = ((xs_ + ys_ * 0.5) % 8) < 3.0; d2 = ((xs_ - ys_ * 0.5) % 8) < 3.0
    a[..., 3] = (d1 | d2).astype(np.float32); a[..., :3] = rgb((168, 172, 168)); o[..., 1] = 0.55; o[..., 2] = 0.2   # galvanised (a cut-out mesh: lit mostly diffuse)
    if torn:                                                             # a hole blown through, the edges rusting
        hole = np.hypot(xs_ - 130, (ys_ - 170) * 0.8) < 70 + noise(256, 256, 4, 20)
        a[hole, 3] = 0.0; a[..., :3] = a[..., :3] * 0.8 + rgb((112, 58, 32)) * 0.2

# ---- concertina wire (alpha): coils seen side on (256 x 128 px, 5 x 0.9 m); flattened
for nm, y, squash in (("concertina", 384, 1.0), ("concertina_flat", 512, 0.35)):
    a, n, o = region(nm, 0, y, 256, 128, (5.0, 0.9))
    a[..., 3] = 0.0; a[..., :3] = rgb((150, 152, 146)); o[..., 1] = 0.4; o[..., 2] = 0.8
    t = np.linspace(0, 1, 6000)
    for k in range(2):                                                   # two strands, a loop every 0.4 m
        xs = t * 256 + 9 * np.sin(t * 2 * np.pi * 12 + k * 2.1)
        ys = 64 + (58 * squash) * np.cos(t * 2 * np.pi * 12 + k * 2.1) + (1 - squash) * 52
        ix, iy = np.clip(xs.astype(int), 0, 255), np.clip(ys.astype(int), 0, 127)
        a[iy, ix, 3] = 1.0; a[np.clip(iy + 1, 0, 127), ix, 3] = 1.0
    barbs = rng.random((128, 256)) > 0.996
    a[barbs & (blur(a[..., 3], 1) > 0.1), 3] = 1.0

# ---- burnt: the cabin's and the steel's wrecks, the scorched ground
a, n, o = region("concrete_char", 896, 64, 128, 128, (1, 1))
a[..., :3] = char(alb[0:128, 0:128, :3], 0.7); o[..., 1] = 0.95
a, n, o = region("ash", 896, 192, 128, 128, (2, 2))
a[..., :3] = char(np.full((128, 128, 3), 0.25, np.float32))
yy, xx = np.mgrid[0:128, 0:128] - 63.5; r = np.hypot(xx, yy) / 63.5
a[..., 3] = np.clip((1 - r) * 3 + noise(128, 128, 5, 0.8), 0, 1); o[..., 1] = 1.0

img = np.clip(alb, 0, 1)
Image.fromarray((img * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "border_albedo.png"))
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "border_normal.png"))
Image.fromarray((np.clip(orm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "border_orm.png"))
json.dump({"about": "The border kit's atlas (a video game asset): rect [x, y, width, height] in texels from the top-left; uv [u0, v0, u1, v1] "
                    "as glTF reads it; metres: what the region covers.", "size": N, "regions": REG},
          open(os.path.join(OUT, "border_atlas.json"), "w", encoding="utf-8"), indent=1)
print("atlas", len(REG), "regions")
