"""The strike video game's village look study, treatment B (weathered): the houses' trim sheet made grimier, texture only.

    python b_weather.py <assets/houses dir> <out dir>

From trim_albedo.png and trim_weather.png, writes trim_albedo.png and trim_weather.png for B:
- weather R (grime): rain streaks running down every strip (noise stretched upright), stronger and more contrasted;
- weather G (patches) and B (moss) up by a third; A (tone) unchanged;
- albedo: the walls a little darker in broad upright streaks (no band at a strip's foot or top: strips stack by
  storey, so it would repeat); the roofs darker, streaked down the slope; plinths grimed.
The shader's own formulas (trim.json `weathering`) then draw them as before: no code change.
"""
import sys, os, json
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
T = json.load(open(os.path.join(SRC, "trim.json"), encoding="utf-8"))
rng = np.random.default_rng(85)
alb = np.asarray(Image.open(os.path.join(SRC, "trim_albedo.png")).convert("RGBA"), np.float32) / 255.0
wea = np.asarray(Image.open(os.path.join(SRC, "trim_weather.png")).convert("RGBA"), np.float32) / 255.0
H, W = alb.shape[:2]


def blur(a, r):
    from PIL import ImageFilter
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255.0


def streaks(h, w, sx, sy):
    """Upright rain streaks: columns of noise, periodic across the width (the strips tile sideways) and the same all
    the way up (so a strip's repeat upward shows no seam); `sx` texels a streak, two octaves. (`sy` unused.)"""
    out = np.zeros(w, np.float32)
    for k, amp in ((sx, 1.0), (max(2, sx // 3), 0.5)):
        n = rng.random(max(2, w // k)).astype(np.float32)
        xs = np.arange(w) / w * len(n)
        i0 = np.floor(xs).astype(int) % len(n); t = xs - np.floor(xs); t = t * t * (3 - 2 * t)
        out += amp * (n[i0] * (1 - t) + n[(i0 + 1) % len(n)] * t)
    out = (out - out.mean()) / (out.std() + 1e-6)
    return np.repeat(np.clip(0.5 + 0.3 * out, 0, 1)[None, :], h, 0)


# the weather masks (half resolution, the same layout)
hw, ww = wea.shape[:2]
s = streaks(hw, ww, 10, 30)
wea[..., 0] = np.clip(wea[..., 0] * (0.8 + 0.9 * s) + 0.06, 0, 1)
wea[..., 1] = np.clip(wea[..., 1] * 1.33, 0, 1)
wea[..., 2] = np.clip(wea[..., 2] * 1.33, 0, 1)
Image.fromarray((wea * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "trim_weather.png"))

# the albedo: dirt at the foot and soot at the top of every wall strip; roofs darker and streaked; plinths grimed
dirt = np.array([0.24, 0.20, 0.15], np.float32); soot = np.array([0.16, 0.15, 0.14], np.float32)
S = streaks(H, W, 18, 50)
for st in T["strips"]:
    y0, y1 = int(round(st["v0"] * H)), int(round(st["v1"] * H))        # top and bottom rows of the strip
    x0, x1 = int(round(st["u0"] * W)), int(round(st["u1"] * W))
    rows = y1 - y0
    if rows <= 2:
        continue
    m_per_row = st["heightMetres"] / rows
    z = (y1 - np.arange(y0, y1)) * m_per_row                             # metres up from the strip's foot
    blk = alb[y0:y1, x0:x1, :3]; sk = S[y0:y1, x0:x1][..., None]
    name = st["name"]
    if name.startswith("wall_"):                                         # (no band at the foot or the top: strips
        blk[:] *= (0.95 + 0.1 * (sk - 0.5))                              # stack by storey, so it would repeat; the
                                                                         # shader's own gradients do those by height)
    elif name.startswith("roof_"):
        blk[:] *= 0.92 * (0.94 + 0.12 * sk)
    elif name.startswith("plinth_"):
        blk[:] = blk * 0.72 + dirt * 0.28
    alb[y0:y1, x0:x1, :3] = np.clip(blk, 0, 1)
Image.fromarray((np.clip(alb, 0, 1) * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, "trim_albedo.png"))
print("B textures", OUT)
