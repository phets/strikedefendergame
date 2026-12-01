"""WEASEL's pattern maps (the strike game's F-4G, a video game asset): the European I wrap-around camouflage, read from
Cybermodeler's colour profile of the F-4C/D/E/G in it (a private reference, not shipped: its left and right sides, its
top and its underside, the scheme's FS 36081 grey, FS 34102 green and the dark green), into the maps the adoption lays
(adopt.json "pattern"; assets/aircraft/tools/adopt_aircraft.py).

Each pixel takes the nearest of the scheme's colours; what is none of them (the markings, the bare metal, the canopy)
takes the camouflage round it. Black only on the radome. Each view is set on the source by its nose, its tail and (the
sides) its fin's top, and the maps are written in the game's frame (adopt.json's length and axis).

    python make_pattern_eu1.py <the profile, 1324 x 1800> <out folder>
"""
import os, sys
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1:3]
KEYS = {"grey": (74, 80, 81), "green": (86, 92, 68), "dark": (80, 80, 68), "black": (54, 48, 48)}   # the profile's
GREY, GREEN, DARK, BLACK = range(4)
UNKNOWN = -1
PX = 50
# the source (prep_source.py's out): nose to +Y; its extents, its nose's tip (z 0) and its fin's top
SY0, SY1, SX = -13.522, 7.325, 6.915
SZ0, SZ1, FIN_Z = -0.707, 4.114, 4.114
LENGTH, AXIS = 17.76, 0.27                                            # adopt.json
S = LENGTH / (SY1 - SY0)
CY, CZ = (SY0 + SY1) / 2, SZ0 + AXIS * (SZ1 - SZ0)
HALF, SPAN = LENGTH / 2, SX * S
Z0, Z1 = (SZ0 - CZ) * S - 0.1, (SZ1 - CZ) * S + 0.1
RADOME = SY1 - 1.6                                                    # the source's y forward of which the radome

im = np.asarray(Image.open(SRC).convert("RGBA")).astype(np.float32)
rgb, alpha = im[..., :3], im[..., 3]
pal = np.array(list(KEYS.values()), np.float32)
d2 = ((rgb[..., None, :] - pal) ** 2).sum(-1)
lab = d2.argmin(-1)
lab[(d2.min(-1) > 18.0 ** 2) | (alpha < 128) | (rgb.sum(-1) > 700)] = UNKNOWN
H_, W_ = lab.shape


def sample(xd, yd):
    xi = np.clip(np.round(xd).astype(int), 0, W_ - 1); yi = np.clip(np.round(yd).astype(int), 0, H_ - 1)
    out = lab[yi, xi].copy()
    out[(xd < 0) | (xd >= W_) | (yd < 0) | (yd >= H_)] = UNKNOWN
    return out


def fill(lab_, radome):
    """The black off the radome and the unknown take the nearest camouflage."""
    lab_ = lab_.copy()
    lab_[(lab_ == BLACK) & ~radome] = UNKNOWN
    lab_[radome] = BLACK
    bad = lab_ == UNKNOWN
    for _ in range(3000):
        if not bad.any():
            break
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nb = np.roll(np.roll(lab_, dy, 0), dx, 1); nbad = np.roll(np.roll(bad, dy, 0), dx, 1)
            ok = bad & ~nbad & (nb != BLACK)
            lab_[ok] = nb[ok]; bad &= ~ok
    lab_[bad] = GREY
    return lab_


def smooth(lab_, r=3):
    k = 2 * r + 1; h, w = lab_.shape
    votes = []
    for c in range(4):
        p = np.pad((lab_ == c).astype(np.float32), r + 1).cumsum(0).cumsum(1)
        votes.append((p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k])[:h, :w])
    v = np.stack(votes)
    return np.where(v.sum(0) > 0, np.argmax(v, 0), UNKNOWN)            # (no label round it: still unknown)


def src_y(gy):
    return gy / S + CY


def side(nose, tail, fin_y, a_sign):
    """A side view (a = a_sign * y, b = z): nose and tail (x, y px), the fin's top's row."""
    w, h = int(2 * HALF * PX), int((Z1 - Z0) * PX)
    a = -HALF + (np.arange(w) + 0.5) / PX; z = Z1 - (np.arange(h) + 0.5) / PX
    sy = src_y(a_sign * a); sz = z / S + CZ
    sx_ = (tail[0] - nose[0]) / (SY0 - SY1)                          # px a source unit along (signed)
    kz = (nose[1] - fin_y) / FIN_Z
    xd = nose[0] + (sy - SY1)[None, :] * sx_; yd = nose[1] - sz[:, None] * kz
    out = sample(np.broadcast_to(xd, (h, w)), np.broadcast_to(yd, (h, w)))
    return fill(smooth(out), np.broadcast_to((sy > RADOME)[None, :], (h, w)))


def plan(nose_y, tail_y, axis_x, a_sign):
    """A plan (a = a_sign * x, b = y): the nose's and the tail's rows, the axis's column; +x the image's right."""
    w = h = int(2 * HALF * PX)
    a = -HALF + (np.arange(w) + 0.5) / PX; gy = HALF - (np.arange(h) + 0.5) / PX
    sx = (a_sign * a) / S; sy = src_y(gy)
    s = (tail_y - nose_y) / (SY0 - SY1)                               # px a source unit along (signed)
    yd = nose_y + (sy - SY1)[:, None] * s
    xd = axis_x + sx[None, :] * abs(s)
    out = sample(np.broadcast_to(xd, (h, w)), np.broadcast_to(yd, (h, w)))
    return fill(smooth(out), np.broadcast_to((sy > RADOME)[:, None], (h, w)))


def save(name, lab_):
    rgb_ = pal.astype(np.uint8)[lab_]
    Image.fromarray(np.dstack([rgb_, np.full(lab_.shape, 255, np.uint8)]), "RGBA").save(os.path.join(OUT, f"f4g_{name}.png"))
    print(name, lab_.shape[1], "x", lab_.shape[0], {k: int((lab_ == i).sum()) for i, k in enumerate(KEYS)})


print("frame: half", round(HALF, 3), "z", round(Z0, 3), round(Z1, 3), "span", round(SPAN, 3))
save("left", side((45, 230), (1238, 138), 23, -1))                   # the left side, the nose to the left
save("right", side((1246, 483.5), (39, 326), 276, 1))                # the right side, the nose to the right
save("top", plan(549, 1795, 928, 1))                                  # the top, the nose up
save("bottom", plan(1795, 549, 420.5, -1))                            # the underside, the nose down
