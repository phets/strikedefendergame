"""The strike video game's houses: the lime plaster strip (`wall_plaster`) made to read at the closest zoom (150 m, about
11 px a metre at 1080p; round 2 of the village look). The sheet's plaster was one 1.5 m photo tile repeated across its
31.5 m, a fine grain and upright banding that the eye reads at 150 m as stripes. Here, over the whole strip and
seamless both ways (31.5 m across, 3 m up), on the sheet as it is:

- the tile's upright banding flattened (each texel column's mean taken back to the strip's);
- mottling 1-3 m across, the lime wash's uneven coats (luma 1 +- 0.08);
- repaired patches 0.4-1.5 m, fresh render a little lighter or darker than the old with a raised, sharp rim in the
  normal map (the old wall worn back round them);
- a few hairline settling cracks, faint and grooved, running up and down from the patches' edges.

The strip's mean colour is kept (trim.json `tints.wall_plaster.baseMean`: the per-house tints are ratios to it), its
alpha (the tint mask) untouched, and the gutter round it extended from its new edge texels. Run from the repo:

    python assets/houses/tools/plaster.py assets/houses     (rewrites trim_albedo.png and trim_normal.png in place)
"""
import json, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
DIR = sys.argv[1]
spec = json.load(open(os.path.join(DIR, "trim.json")))
G, PX = spec["gutter"], spec["pxPerMetre"]
S = next(s for s in spec["strips"] if s["name"] == "wall_plaster")
x0, y0, w, h = S["rect"]
rng = np.random.default_rng(2026_12_02)


def periodic(h_, w_, across_m, up_m):
    """Smooth noise repeating every w_ texels across and h_ up; blobs about across_m by up_m metres; 0 to 1."""
    ky = np.fft.fftfreq(h_)[:, None] * PX * up_m
    kx = np.fft.rfftfreq(w_)[None, :] * PX * across_m
    amp = np.exp(-(kx * kx + ky * ky) * 4)
    n = np.fft.irfft2(amp * np.exp(2j * np.pi * rng.random(amp.shape)), s=(h_, w_))
    return (n - n.min()) / (n.max() - n.min() + 1e-9)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, r):
    """A periodic box blur, r texels, both ways (three passes: near Gaussian)."""
    for _ in range(3):
        a = sum(np.roll(a, k, 0) for k in range(-r, r + 1)) / (2 * r + 1)
        a = sum(np.roll(a, k, 1) for k in range(-r, r + 1)) / (2 * r + 1)
    return a


alb_img = Image.open(os.path.join(DIR, "trim_albedo.png")).convert("RGBA")
nrm_img = Image.open(os.path.join(DIR, "trim_normal.png")).convert("RGB")
alb = np.asarray(alb_img, np.float32).copy()
nrm = np.asarray(nrm_img, np.float32).copy()
c = alb[y0:y0 + h, x0:x0 + w, :3] / 255
mean0 = c.reshape(-1, 3).mean(0)

# the banding: each column back to the strip's mean (luma), keeping its grain
luma = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
col = luma.mean(0, keepdims=True)
c *= (luma.mean() / np.maximum(col, 1e-3))[..., None]

# the lime wash's coats
mottle = periodic(h, w, 1.8, 1.2)
c *= (1 + 0.16 * (mottle - 0.5))[..., None]

# repaired patches: blobs of fresh render, each lighter or darker as a whole
blob = periodic(h, w, 0.45, 0.45)
patch = smooth(blob, 0.72, 0.74)                                      # sharp-edged
side = periodic(h, w, 2.5, 2.5) > 0.5
c *= (1 + patch * np.where(side, 0.075, -0.065))[..., None]
rim = np.clip(blur(patch, 1) - blur(patch, 3), 0, None)              # the raised rim round each patch
rim /= rim.max() + 1e-9

# hairline cracks: short random walks from patch edges, periodic in both axes
crack = np.zeros((h, w), np.float32)
edge = np.argwhere(rim > 0.6)
for k in rng.choice(len(edge), size=min(28, len(edge)), replace=False):
    # (mostly up and down the wall, as settling cracks run, wandering a little)
    y, x = edge[k]; ang = np.pi / 2 + rng.normal(0, 0.5) + (np.pi if rng.random() < 0.5 else 0)
    for _ in range(int(rng.uniform(20, 60))):
        ang += rng.normal(0, 0.12); y = (y + np.sin(ang)) % h; x = (x + np.cos(ang)) % w
        crack[int(y), int(x)] = 1
crack = np.clip(blur(crack, 0) * 1.0, 0, 1)
c *= (1 - 0.18 * crack)[..., None]

# keep the mean (the tints' baseMean), then into the sheet
c *= (mean0 / c.reshape(-1, 3).mean(0))[None, None, :]
alb[y0:y0 + h, x0:x0 + w, :3] = np.clip(c * 255, 0, 255)

# the normal map: the rims raised, the cracks grooved, on the strip's own (OpenGL: +Y up the texture)
height = 1.6 * rim - 2.2 * crack + 0.35 * blur(patch, 2)
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
gy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / 2
n = nrm[y0:y0 + h, x0:x0 + w] / 127.5 - 1
n[..., 0] -= gx * 0.9; n[..., 1] -= gy * 0.9
n /= np.linalg.norm(n, axis=-1, keepdims=True)
nrm[y0:y0 + h, x0:x0 + w] = (n + 1) * 127.5

# the gutter: the strip's edge texels extended
for a in (alb, nrm):
    a[y0 - G:y0, x0:x0 + w] = a[y0:y0 + 1, x0:x0 + w]; a[y0 + h:y0 + h + G, x0:x0 + w] = a[y0 + h - 1:y0 + h, x0:x0 + w]
    a[y0 - G:y0 + h + G, x0 - G:x0] = a[y0 - G:y0 + h + G, x0:x0 + 1]; a[y0 - G:y0 + h + G, x0 + w:x0 + w + G] = a[y0 - G:y0 + h + G, x0 + w - 1:x0 + w]
Image.fromarray(np.uint8(np.clip(alb, 0, 255)), "RGBA").save(os.path.join(DIR, "trim_albedo.png"), optimize=True)
Image.fromarray(np.uint8(np.clip(nrm, 0, 255)), "RGB").save(os.path.join(DIR, "trim_normal.png"), optimize=True)
print("plaster: mean", np.round(mean0 * 255, 1), "patches", round(float(patch.mean()), 3), "cracks", int((crack > 0).sum()))
