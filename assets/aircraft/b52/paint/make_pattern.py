"""BUFF's pattern maps (the strike game's B-52, a video game asset): the 1985 strategic camouflage as the adoption lays
it (adopt.json "pattern"; assets/aircraft/tools/adopt_aircraft.py). No full painting guide of this scheme was found, so
the patches are drawn as the period's photos show them: large patches of FS 34086 green and FS 36081 grey, each one
flat colour with a smooth clean edge, about 7 m across, over the top and the sides; the lower fuselage and the
underside FS 36118 grey. A fixed seed, so the maps come out the same every time.

    python make_pattern.py <out folder>

Each map is in the scheme's key colours (adopt.json pattern.colours): green, grey, under.
"""
import os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
PX = 40                                                               # pixels a metre
GREEN, GREY, UNDER = (60, 90, 50), (90, 90, 95), (170, 175, 180)
SPAN, LENGTH, Z0, Z1 = 55.7, 48.5, -2.1, 9.0                          # the game frame's extents (adopt.json pattern)
BELLY = -0.9                                                          # below it, the sides' lower fuselage is grey
FIN_Z = 2.0                                                           # above it only the fin: one grey


def patches(w_m, h_m, seed, cell=7.0):
    """Two colours in large smooth patches: a coarse random field (a value every `cell` m) smoothed up to the map's
    size and cut at its median, so each colour covers about half."""
    rng = np.random.default_rng(seed)
    gw, gh = int(w_m / cell) + 3, int(h_m / cell) + 3
    coarse = Image.fromarray((rng.random((gh, gw)) * 255).astype(np.uint8))
    W, H = int(w_m * PX), int(h_m * PX)
    big = np.asarray(coarse.resize((W + 2 * PX * int(cell), H + 2 * PX * int(cell)), Image.BICUBIC)).astype(np.float32)
    big = big[PX * int(cell):PX * int(cell) + H, PX * int(cell):PX * int(cell) + W]
    return big > np.median(big)


def save(name, mask, under=None):
    rgb = np.where(mask[..., None], np.array(GREEN, np.uint8), np.array(GREY, np.uint8)).astype(np.uint8)
    if under is not None:
        rgb[under] = UNDER
    Image.fromarray(rgb, "RGB").save(os.path.join(OUT, f"b52_{name}.png"))
    print(name, rgb.shape[1], "x", rgb.shape[0])


os.makedirs(OUT, exist_ok=True)
save("top", patches(SPAN, LENGTH, 11))
for name, seed in (("left", 23), ("right", 37)):
    m = patches(LENGTH, Z1 - Z0, seed)
    zs = Z1 - (np.arange(m.shape[0]) + 0.5) / PX                     # each row's height (the map's top row the highest)
    m[zs > FIN_Z] = False                                             # the fin one grey, as in the photos
    save(name, m, under=np.broadcast_to((zs < BELLY)[:, None], m.shape))
b = np.zeros((int(LENGTH * PX), int(SPAN * PX)), bool)
save("bottom", b, under=np.ones(b.shape, bool))
