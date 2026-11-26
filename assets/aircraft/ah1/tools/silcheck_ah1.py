"""The Cobra's silhouette check (a video game asset): IoU against the drawing's side and top views, best shift, the
main rotor left out of both (in the top view, the blade's band blanked in both)."""
import numpy as np
from PIL import Image
D = np.asarray(Image.open('sil_all.png')) > 128


def load(n, flip=False, fill=True):
    """A render's silhouette with its enclosed holes filled, as the drawing's flood fill fills them."""
    from PIL import ImageDraw
    if not fill:
        m = np.asarray(Image.open(n).convert('L')) > 128
        return m[:, ::-1] if flip else m
    g = Image.open(n).convert('L').point(lambda v: 255 if v > 128 else 0)
    g = Image.merge('RGB', (g, g, g)); ImageDraw.floodfill(g, (0, 0), (255, 0, 0), thresh=10)
    a_ = np.asarray(g); m = ~((a_[..., 0] == 255) & (a_[..., 1] == 0))
    return m[:, ::-1] if flip else m


def crop(m):
    ys, xs = np.nonzero(m); return m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def iou(a, b, r=12):
    H = max(a.shape[0], b.shape[0]) + 2 * r; W = max(a.shape[1], b.shape[1]) + 2 * r
    A = np.zeros((H, W), bool); A[r:r + a.shape[0], r:r + a.shape[1]] = a
    best = (0, 0, 0)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            B = np.zeros((H, W), bool); B[r + dy:r + dy + b.shape[0], r + dx:r + dx + b.shape[1]] = b
            v = (A & B).sum() / max((A | B).sum(), 1)
            if v > best[0]:
                best = (v, dy, dx)
    return best


ds = crop(D[262:325, 183:575])                                    # above the belly: the skids' band left out
ms = load('mine_side.png', flip=True); zcut = int(round(ms.shape[0] / 2 - (3.0 - 1.8) * 24.36)); zlo = int(round(ms.shape[0] / 2 + (1.8 - 0.45) * 24.36)); ms = crop(ms[max(zcut, 0):zlo])
print("side IoU", [round(float(v), 3) if i == 0 else v for i, v in enumerate(iou(ds, ms))])
T = D[0:385, 0:180].copy()
yy, xx = np.mgrid[0:385, 0:180]
far = T & (np.abs(xx - 91.5) > 48)
py, px = np.nonzero(far); A_ = np.vstack([py, np.ones_like(py)]).T
k, b = np.linalg.lstsq(A_, px, rcond=None)[0]                        # the blade's centre line: x = k y + b
dist = np.abs(xx - (k * yy + b)) / np.sqrt(1 + k * k)
band = (dist < 14) | (np.abs(xx - 91.5) > 48) | ((np.abs(xx - 91.5) > 19) & (np.abs(xx - 91.5) < 31) & (yy > 186) & (yy < 280))   # the blade; the skids, which the drawing leaves out
T[band] = False
mt = crop(load('mine_top.png', fill=False))                         # the drawing's top view draws no skids to close
M = np.zeros((385, 180), bool); y0 = 56; x0 = int(round(91.5 - mt.shape[1] / 2))
h = min(mt.shape[0], 385 - y0); M[y0:y0 + h, x0:x0 + mt.shape[1]] = mt[:h]
best = (0, 0, 0)                                                    # shift mine first, then blank the band in both
for dy in range(-12, 13):
    for dx in range(-12, 13):
        Ms = np.roll(np.roll(M, dy, 0), dx, 1) & ~band
        v = (T & Ms).sum() / max((T | Ms).sum(), 1)
        if v > best[0]:
            best = (v, dy, dx)
print("top IoU", round(float(best[0]), 3), best[1:])
M = np.roll(np.roll(M, best[1], 0), best[2], 1) & ~band
Image.fromarray(np.stack([T, M, np.zeros_like(T)], -1).astype(np.uint8) * 255).save('top_pair.png')
Image.fromarray(np.vstack([ds, np.zeros((4, ds.shape[1]), bool), np.pad(ms, ((0, 0), (0, max(0, ds.shape[1] - ms.shape[1]))))[:, :ds.shape[1]]]).astype(np.uint8) * 255).save('side_pair.png')
