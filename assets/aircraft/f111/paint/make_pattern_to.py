"""The F-111's pattern maps from the technical order's drawing (the strike game's F-111E, a video game asset): T.O.
1-1-4's SEA Night Tactical pattern for the F-111 (its left side, top view and right side, hatched by colour: stipple
FS 30219 tan, single hatch FS 34079 dark green, cross-hatch FS 34102 green, blank FS 37038 black), read into the maps
the adoption lays (adopt.json "pattern"; assets/aircraft/tools/adopt_aircraft.py). The drawing is a private reference
(Cybermodeler's copy of the T.O.'s page), not shipped.

Each pixel of the drawing gets its colour from the hatching round it (long lines one way, both ways, or dots), the
labels smoothed; each view is set on the game's frame by two points (the side views: the radome's tip and the fin's
top, the drawing being taller than the airframe; the top view: the radome's tip and the tail, on the axis). The top
view draws the left wing swept: the right wing, swept too in the game, takes its pattern mirrored. Black only where
the scheme has it: the belly under the camouflage, the radome; the underside all black.

    python make_pattern_to.py <the drawing> <out folder>
"""
import os, sys
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1:3]
KEYS = {"tan": (168, 138, 106), "green": (100, 104, 76), "dark": (58, 66, 50), "black": (24, 24, 28)}   # adopt.json pattern.colours
TAN, GREEN, DARK, BLACK = range(4)
PX = 50                                                               # the maps' pixels a metre
HALF, Z0, Z1 = 11.2, -1.44, 3.23                                      # the game frame's extents (adopt.json pattern.views)
NOSE_Z, FIN_Z = -0.362, 3.126                                         # the radome's tip and the fin's top, game frame
NOSE_Y = 8.6                                                          # forward of it the radome, black

g = np.asarray(Image.open(SRC).convert("L")).astype(np.float32)
ink = (g < 150).astype(np.float32)
H_, W_ = ink.shape


def box(a, r):
    """The mean of a over a (2r+1)^2 window."""
    k = 2 * r + 1; p = np.pad(a, r + 1, mode="edge").cumsum(0).cumsum(1)
    return (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k])[:H_, :W_] / (k * k)


# each pixel's hatching described by the lines through it (long runs along each diagonal and level or upright) and by
# its shading's gradients in four directions, each window's features matched to the nearest of samples of the three
# hatchings (the legend's and the drawing's own: the nose's single hatch, the intake's cross-hatch, the spine's dots)
def run(dy, dx, n=4):
    """How many of the 2n+1 pixels along a line through each pixel are ink."""
    acc = np.zeros_like(ink)
    for k in range(-n, n + 1):
        acc += np.roll(np.roll(ink, k * dy, 0), k * dx, 1)
    return acc


gy, gx = np.gradient(g / 255.0)
ang = np.arctan2(gy, gx) % np.pi; mag = np.hypot(gx, gy)
E = [box(mag * np.maximum(0.0, np.cos(2 * (ang - c))) ** 4, 6) for c in (0, np.pi / 4, np.pi / 2, 3 * np.pi / 4)]
R = [box((run(dy, dx) >= 7) * ink, 6) for dy, dx in ((1, 1), (1, -1), (0, 1), (1, 0))]
tot = sum(E) + 1e-6
F = np.stack([np.maximum(R[0], R[1]), np.minimum(R[0], R[1]), np.maximum(R[2], R[3]),
              np.maximum(E[1], E[3]) / tot, np.minimum(E[1], E[3]) / tot, np.maximum(E[0], E[2]) / tot], -1)
SAMPLES = {DARK: [(95, 103), (445, 756)], GREEN: [(255, 99), (445, 800)], TAN: [(385, 99), (75, 756)]}
ex = [(k, F[y, x]) for k, pts in SAMPLES.items() for x, y in pts]
scale = np.array([0.2, 0.2, 0.1, 0.5, 0.5, 0.5], np.float32)
BIAS = {TAN: 2.0, DARK: 1.0, GREEN: 1.0}                             # the ambiguous (outlines, panel lines over hatching)
dist = np.stack([BIAS[k] * (((F - f) / scale) ** 2).sum(-1) for k, f in ex])   # away from the dots: a third each
lab = np.array([k for k, _ in ex])[dist.argmin(0)]
lab[box(ink, 5) < 0.08] = BLACK                                       # no ink: blank
solid = lab != BLACK                                                  # the outline's strokes read as dots: the rim's
inner = solid.copy()                                                  # labels taken from inside it
for _ in range(7):
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        inner &= np.roll(np.roll(solid, dy, 0), dx, 1)
rim = solid & ~inner
for _ in range(60):
    if not rim.any():
        break
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nb = np.roll(np.roll(lab, dy, 0), dx, 1); ok = rim & np.roll(np.roll(inner, dy, 0), dx, 1)
        lab[ok] = nb[ok]; inner |= ok; rim &= ~ok
if os.environ.get("RAW_LABELS"):
    Image.fromarray(np.array(list(KEYS.values()), np.uint8)[lab]).save(os.environ["RAW_LABELS"])
for _ in range(2):                                                    # the labels smoothed: the outlines and the panel
    votes = np.stack([box((lab == k).astype(np.float32), 6) for k in range(4)])   # lines go
    lab = np.argmax(votes, 0)
Image.fromarray(np.array(list(KEYS.values()), np.uint8)[lab]).save(os.path.join(OUT, "_drawing_labels.png"))


def sample(xd, yd):
    xi = np.clip(np.round(xd).astype(int), 0, W_ - 1); yi = np.clip(np.round(yd).astype(int), 0, H_ - 1)
    out = lab[yi, xi]
    out[(xd < 0) | (xd >= W_) | (yd < 0) | (yd >= H_)] = BLACK
    return out


def fill(lab_, keep):
    """The black outside `keep` takes the nearest camouflage (the drawing's outline differs from the airframe's)."""
    lab_ = lab_.copy(); bad = (lab_ == BLACK) & ~keep
    for _ in range(2000):
        if not bad.any():
            break
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nb = np.roll(np.roll(lab_, dy, 0), dx, 1); nbad = np.roll(np.roll(bad, dy, 0), dx, 1)
            ok = bad & ~nbad & (nb != BLACK)
            lab_[ok] = nb[ok]; bad &= ~ok
    return lab_


def side(nose_x, nose_y, fin_y, tail_x, a_sign):
    """A side view: its map's pixels (a = a_sign * y, b = z) read from the drawing's view."""
    w, h = int(2 * HALF * PX), int((Z1 - Z0) * PX)
    a = -HALF + (np.arange(w) + 0.5) / PX; z = Z1 - (np.arange(h) + 0.5) / PX
    y = a_sign * a
    s = (tail_x - nose_x) / (2 * HALF)                                # px a metre along (signed: the nose's side)
    k = (nose_y - fin_y) / (FIN_Z - NOSE_Z)
    xd = nose_x + (HALF - y)[None, :] * s; yd = nose_y - (z[:, None] - NOSE_Z) * k
    out = sample(np.broadcast_to(xd, (h, w)), np.broadcast_to(yd, (h, w)))
    camo = out != BLACK
    rows = np.arange(h)[:, None]
    floor = np.where(camo.any(0), (camo * rows).max(0), -1)           # the belly: black from the bottom up
    keep = (rows > floor[None]) | (y > NOSE_Y)[None, :]
    out[:, y > NOSE_Y] = BLACK                                       # the radome
    return fill(out, keep)


def top(nose_x, axis_y, tail_x):
    w = h = int(2 * HALF * PX)
    x = -HALF + (np.arange(w) + 0.5) / PX; y = HALF - (np.arange(h) + 0.5) / PX
    s = (tail_x - nose_x) / (2 * HALF)
    xg = np.where(np.abs(x) > 2.75, -np.abs(x), x)                     # the right wing: the swept left wing mirrored
    xd = nose_x + (HALF - y)[:, None] * s
    yd = axis_y - xg[None, :] * s                                     # (the drawing's top half is the right side)
    out = sample(np.broadcast_to(xd, (h, w)), np.broadcast_to(yd, (h, w)))
    keep = np.broadcast_to((y > NOSE_Y)[:, None], (h, w))
    out[y > NOSE_Y, :] = BLACK                                       # the radome
    return fill(out, keep)


def save(name, lab_):
    rgb = np.array(list(KEYS.values()), np.uint8)[lab_]
    Image.fromarray(np.dstack([rgb, np.full(lab_.shape, 255, np.uint8)]), "RGBA").save(os.path.join(OUT, f"f111_{name}.png"))
    print(name, lab_.shape[1], "x", lab_.shape[0], {k: int((lab_ == i).sum()) for i, k in enumerate(KEYS)})


# the drawing's views (Cybermodeler's 600 x 823 copy): the left side nose left, the top view nose left (its top half
# the right side, the left wing drawn swept), the right side nose right
save("left", side(41, 106.5, 6, 554, -1))
save("right", side(575, 613.5, 520, 63, 1))
save("top", top(31, 352, 547))
save("bottom", np.full((int(2 * HALF * PX), int(2 * HALF * PX)), BLACK))
