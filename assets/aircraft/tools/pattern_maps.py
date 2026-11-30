"""Camouflage pattern maps for the strike game's aircraft (a video game's paint): each view of a painting guide (left,
right, top, bottom, a fin's inner face) cut out, every pixel sorted into the scheme's colours, the guide's ink (outlines,
panel lines, markings) filled from the colours round it, the patches' edges smoothed at four times the guide's size,
and saved as a picture in the scheme's own colours. `adopt_aircraft.py` lays them on the model by the faces' facing
(adopt.json "pattern").

    python pattern_maps.py <spec.json> <guide image> <out folder>

The spec: {"colours": {"name": [r, g, b] as the guide draws it, ...}, "paint": {"name": [r, g, b] the map's own},
"views": {"left": [x0, y0, x1, y1], ...}, "blank": {"view": [[x0, y0, x1, y1], ...]}} (boxes in the guide's pixels;
"blank" whites out what of another view or the guide's key falls inside a view's box). Each view is saved as <out>/<id>_<view>.png,
its box trimmed to the aircraft's own pixels; the trimmed boxes are printed, to align each map with the model.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

SPEC, GUIDE, OUT = sys.argv[1:4]
spec = json.load(open(SPEC, encoding="utf-8"))
NAMES = list(spec["colours"])
GUIDE_RGB = np.array([spec["colours"][n] for n in NAMES], np.float32)
PAINT = np.array([spec["paint"][n] for n in NAMES], np.uint8)
UP = 4                                                                # the smoothing's scale
im = np.asarray(Image.open(GUIDE).convert("RGB")).astype(np.float32)


def box_sum(a, r):
    """Each pixel's sum over the (2r+1)^2 box round it (edges clamped)."""
    p = np.pad(a, ((r + 1, r), (r + 1, r)), mode="edge").cumsum(0).cumsum(1)
    return p[2 * r + 1:, 2 * r + 1:] - p[:-2 * r - 1, 2 * r + 1:] - p[2 * r + 1:, :-2 * r - 1] + p[:-2 * r - 1, :-2 * r - 1]


def fill(lab, known, steps=40):
    """Unknown pixels (ink) take the most common known label round them, growing inward."""
    lab = lab.copy()
    for _ in range(steps):
        if known.all():
            break
        votes = np.stack([box_sum(((lab == k) & known).astype(np.float32), 1) for k in range(len(NAMES))])
        best, got = votes.argmax(0), votes.max(0) > 0
        grow = ~known & got
        lab[grow] = best[grow]
        known = known | grow
    return lab


def smooth(lab, r):
    """Each pixel the label most common within r: the patches' edges rounded, their specks gone."""
    return np.stack([box_sum((lab == k).astype(np.float32), r) for k in range(len(NAMES))]).argmax(0)


os.makedirs(OUT, exist_ok=True)
for view, (x0, y0, x1, y1) in spec["views"].items():
    c = im[y0:y1, x0:x1].copy()
    for bx0, by0, bx1, by1 in spec.get("blank", {}).get(view, []):
        c[max(by0 - y0, 0):max(by1 - y0, 0), max(bx0 - x0, 0):max(bx1 - x0, 0)] = 255
    d = ((c[:, :, None, :] - GUIDE_RGB[None, None]) ** 2).sum(-1)
    lab = d.argmin(-1)
    paper = c.min(-1) > 200                                           # the guide's white
    known = (np.sqrt(d.min(-1)) < spec.get("tolerance", 14)) & ~paper
    body = ~paper
    ys, xs = np.nonzero(body)
    t0, t1, l0, l1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1   # trimmed to the aircraft
    lab, known, body = lab[t0:t1, l0:l1], known[t0:t1, l0:l1], body[t0:t1, l0:l1]
    lab = fill(lab, known)
    big = np.kron(lab, np.ones((UP, UP), np.int64))
    big = smooth(big, spec.get("smooth", 5))
    mask = np.kron(body, np.ones((UP, UP), bool))
    rgba = np.zeros(big.shape + (4,), np.uint8)
    rgba[..., :3] = PAINT[big]
    rgba[..., 3] = np.where(mask, 255, 0)
    Image.fromarray(rgba, "RGBA").save(os.path.join(OUT, f"{spec['id']}_{view}.png"))
    print(view, "trimmed box", [int(x0 + l0), int(y0 + t0), int(x0 + l1), int(y0 + t1)], "share",
          {n: round(float((lab == k).mean()), 3) for k, n in enumerate(NAMES)})
