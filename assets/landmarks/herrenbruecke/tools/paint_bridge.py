"""The Herrenbrücke's atlas (the strike video game's Lübeck landmark, BRIDGE): one 512 set for the bascule bridge of
1964 over the Trave and its collapse: the piers' and the viaducts' concrete (the house trim sheet's, assets/houses),
the asphalt with its lane lines, the leaves' painted steel, the railings (a cut-out card), the control kiosk's windows
and the broken concrete of the wreck. A fixed seed, so it comes out the same each time.

    python assets/landmarks/herrenbruecke/tools/paint_bridge.py assets/landmarks/herrenbruecke

Writes bridge_albedo.png (sRGB, its alpha the railing's cut-out), bridge_normal.png (OpenGL), bridge_orm.png
(R occlusion, G roughness, B metalness) and bridge_atlas.json (each region's rect in texels and uv from the top-left,
and the metres it covers).

@module
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 512
rng = np.random.default_rng(1964)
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


# ---- concrete (256 x 256 px, 8 m): the piers and viaducts, pale grey, rain-streaked; broken, for the wreck's edges
for nm, x, y, broken in (("concrete", 0, 0, False), ("concrete_broken", 256, 0, True)):
    a, n, o = region(nm, x, y, 256, 256, (8, 8))
    ca, cn, co = from_strip("plinth_render", 256, 256, 8, 8)
    a[..., :3] = ca / ca.reshape(-1, 3).mean(0) * rgb((176, 174, 166))
    streak = np.clip(blur(np.repeat(rng.random((1, 256)), 256, 0), 2) - 0.55, 0, 1) * 1.5
    a[..., :3] *= (1 - 0.25 * streak)[..., None] * (1 + noise(256, 256, 12, 0.06))[..., None]
    n[:], o[:] = cn, co
    if broken:
        a[..., :3] *= 0.8
        crack = np.abs(noise(256, 256, 3, 1.0)) < 0.04
        a[crack, :3] *= 0.35
        rebar = (rng.random((256, 256)) > 0.996)
        a[rebar, :3] = rgb((96, 54, 34))

# ---- asphalt (256 x 128 px, 8 x 4 m): dark, the lane line dashed along its middle, the edge lines
a, n, o = region("asphalt", 0, 256, 256, 128, (8, 4))
a[..., :3] = rgb((58, 58, 56)) * (1 + noise(128, 256, 2, 0.12))[..., None]
a[60:68, (np.arange(256) % 96) < 48, :3] = rgb((206, 206, 196))
a[2:6, :, :3] = a[-6:-2, :, :3] = rgb((206, 206, 196))
o[..., 1] = 0.9

# ---- the leaves' steel (128 x 128 px, 4 m): painted grey, weathered, rust at the joints
a, n, o = region("steel", 256, 256, 128, 128, (4, 4))
a[..., :3] = rgb((132, 138, 136)) * (1 + noise(128, 128, 8, 0.06))[..., None]
a[(np.arange(128) % 64) < 2, :, :3] = rgb((98, 70, 52))
o[..., 1] = 0.55; o[..., 2] = 0.5

# ---- the railing (128 x 64 px, 4 x 1.1 m, alpha): a top rail, a mid rail and posts every 2 m
a, n, o = region("railing", 384, 256, 128, 64, (4, 1.1))
a[..., 3] = 0.0; a[..., :3] = rgb((150, 156, 154)); o[..., 1] = 0.5; o[..., 2] = 0.6
a[0:5, :, 3] = 1; a[28:31, :, 3] = 1; a[:, (np.arange(128) % 64) < 4, 3] = 1

# ---- the control kiosk's windows (128 x 64 px, 4 x 2 m): a band of dark panes in white frames
a, n, o = region("kiosk", 384, 320, 128, 64, (4, 2))
a[..., :3] = rgb((226, 226, 220))
pane = (np.arange(64)[:, None] > 10) & (np.arange(64)[:, None] < 50) & ((np.arange(128)[None, :] % 32) > 4)
a[pane, :3] = rgb((44, 54, 62)); o[pane, 1] = 0.1

# ---- the lamp posts' and the kiosk roof's dark steel (64 x 64 px)
a, n, o = region("dark", 384, 384, 64, 64, (1, 1))
a[..., :3] = rgb((60, 64, 64)); o[..., 1] = 0.6; o[..., 2] = 0.5

img = np.clip(alb, 0, 1)
Image.fromarray((img * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "bridge_albedo.png"))
Image.fromarray((np.clip(nrm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "bridge_normal.png"))
Image.fromarray((np.clip(orm, 0, 1) * 255).astype(np.uint8), "RGB").save(os.path.join(OUT, "bridge_orm.png"))
json.dump({"about": "The Herrenbrücke's atlas (a video game asset): rect [x, y, width, height] in texels from the top-left; uv [u0, v0, u1, v1] "
                    "as glTF reads it; metres: what the region covers.", "size": N, "regions": REG},
          open(os.path.join(OUT, "bridge_atlas.json"), "w", encoding="utf-8"), indent=1)
print("atlas", len(REG), "regions")
