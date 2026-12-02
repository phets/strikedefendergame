"""The strike video game's village look study, treatment A: the ground decals, drawn here (soft-edged, alpha).

    python decals.py <out dir>

- mud_track.png (256 x 512, 3 x 6 m): a drive's two tyre ruts in wet clay, the grass worn between and beside;
- puddle.png (256 x 256, 1.6 x 1.6 m): a shallow brown puddle, its rim dark wet mud;
- verge.png (128 x 512, 1.5 x 6 m): a trampled verge, bare earth and gravel in patches;
- doorstep.png (256 x 256, 2.5 x 2.5 m): the soil trodden dark round a door, a gate or a yard's mouth.
"""
import sys, os
import numpy as np
from PIL import Image, ImageFilter

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def noise(h, w, r):
    n = rng.random((h, w)).astype(np.float32)
    im = Image.fromarray((n * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))
    a = np.asarray(im, np.float32) / 255.0
    return (a - a.min()) / (a.max() - a.min() + 1e-6)


def save(name, rgb, alpha):
    a = np.dstack([np.clip(rgb, 0, 1), np.clip(alpha, 0, 1)])
    Image.fromarray((a * 255).astype(np.uint8), "RGBA").save(os.path.join(OUT, name))


mud = np.array([0.30, 0.23, 0.16]); wetmud = np.array([0.18, 0.14, 0.10]); earth = np.array([0.40, 0.33, 0.24])
# the mud track: two ruts along its length
h, w = 512, 256
x = np.linspace(-1, 1, w)[None, :]; y = np.linspace(0, 1, h)[:, None]
n1, n2 = noise(h, w, 6), noise(h, w, 2)
ruts = np.exp(-((np.abs(x) - 0.42 + 0.06 * (n1 - 0.5)) / 0.18) ** 2) * (0.75 + 0.25 * n2)
col = earth * (0.8 + 0.3 * n2[..., None]) * (1 - ruts[..., None]) + (wetmud * 0.6 + earth * 0.4) * ruts[..., None] * (0.85 + 0.3 * n2[..., None])
alpha = np.clip(ruts * 1.0 + 0.6 * (1 - np.abs(x) ** 3) * n1, 0, 1) * np.clip(np.minimum(y, 1 - y) * 8, 0, 1)
save("mud_track.png", col, alpha)
# the puddle: an irregular wet patch, darker than the road, a dull sheen of sky in its deepest part
h = w = 256
yy, xx = np.mgrid[0:h, 0:w] / (h - 1) * 2 - 1
r = np.hypot(xx * 1.2, yy) + 0.55 * (noise(h, w, 16) - 0.5) + 0.2 * (noise(h, w, 5) - 0.5)
deep = np.clip((0.35 - r) * 6, 0, 1)[..., None]
col = wetmud * 1.3 * (1 - deep) + np.array([0.34, 0.36, 0.38]) * deep
save("puddle.png", col, np.clip((0.75 - r) * 4, 0, 0.8))
# the worn verge
h, w = 128, 512
n1, n2 = noise(h, w, 5), noise(h, w, 1.5)
patch = np.clip((n1 - 0.45) * 4, 0, 1)
gravel = (n2 > 0.72)[..., None] * 0.25
col = earth * (0.85 + 0.3 * n2[..., None]) + gravel
edge = np.clip(np.minimum(np.linspace(0, 1, h), 1 - np.linspace(0, 1, h)) * 5, 0, 1)[:, None]
va = np.clip(patch * 1.6, 0, 1) * edge * np.clip(np.minimum(np.linspace(0, 1, w), 1 - np.linspace(0, 1, w)) * 10, 0, 1)[None, :]
save("verge.png", np.transpose(col, (1, 0, 2)), va.T)                  # (its length along the card's Y, as laid)
# the trodden doorstep
h = w = 256
r = np.hypot(xx, yy) + 0.3 * (noise(h, w, 12) - 0.5)
save("doorstep.png", mud * (0.8 + 0.3 * noise(h, w, 2)[..., None]), np.clip((0.95 - r) * 2.2, 0, 0.85))
print("decals", OUT)
# for the battle camera (a house ~6 px): a garden's vegetable beds and a yard's packed earth, 10-20 m across
h, w = 256, 256
rows = (np.sin(np.linspace(0, 2 * np.pi * 9, h))[:, None] > 0.1)                     # nine beds, paths between
soilc = np.array([0.26, 0.19, 0.12]) * (0.8 + 0.3 * noise(h, w, 2)[..., None])
veg = np.array([0.24, 0.34, 0.15]) * (0.7 + 0.5 * noise(h, w, 3)[..., None])
col = np.where(rows[..., None] & (noise(h, w, 8)[..., None] > 0.45), veg, soilc)
yy, xx = np.mgrid[0:h, 0:w] / (h - 1) * 2 - 1
save("garden.png", col, np.clip((1 - np.maximum(np.abs(xx), np.abs(yy))) * 12, 0, 1) * 0.95)
r = np.hypot(xx, yy) + 0.35 * (noise(h, w, 14) - 0.5)
save("yard.png", np.array([0.62, 0.55, 0.42]) * (0.85 + 0.3 * noise(h, w, 2)[..., None]), np.clip((0.95 - r) * 2.0, 0, 0.5))   # (sandy, as the game's yards)
print("battle decals", OUT)
