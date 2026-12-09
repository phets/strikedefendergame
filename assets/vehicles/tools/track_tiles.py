"""In the strike video game: the T-72's track link tiles copied into another tank's texture set (its albedo, normal
and ORM), for the belts running_gear.py makes. The tiles keep the T-72's rows (the game's scroll shader,
src/render/units/trackScroll.ts, knows a tile by its v) and go to the columns adopt.json "runningGear.tiles" gives, which
the vehicle's own atlas leaves free (the copy refuses a texel already painted there). Python with Pillow:

    python assets/vehicles/tools/track_tiles.py <adopt.json>
"""
import json, os, sys
import numpy as np
from PIL import Image

CFG_PATH = sys.argv[1]
CFG = json.load(open(CFG_PATH, encoding="utf-8"))
HERE, NAME = os.path.dirname(os.path.abspath(CFG_PATH)), CFG["id"]
T72 = os.path.join(HERE, "..", "t72")
SRC = {"track_outer": (808, 1832, 256, 64), "track_inner": (808, 1912, 256, 64), "track_edge": (808, 1992, 256, 40)}
for map_ in ("albedo", "normal", "orm"):
    src = np.asarray(Image.open(os.path.join(T72, f"t72_{map_}.png")).convert("RGB"))
    path = os.path.join(HERE, f"{NAME}_{map_}.png")
    im = Image.open(path); mode = im.mode; dst = np.array(im.convert("RGB"))
    for k, (sx, sy, w, h) in SRC.items():
        x, y, w2, h2 = CFG["runningGear"]["tiles"][k]
        assert (w2, h2) == (w, h) and y == sy, f"{k}: the T-72's size and rows ({w}x{h} at row {sy})"
        if map_ == "albedo" and dst[y:y + h, x:x + w].any() and not np.array_equal(dst[y:y + h, x:x + w], src[sy:sy + h, sx:sx + w]):
            raise SystemExit(f"{k}: texels at {x},{y} are painted already")
        dst[y:y + h, x:x + w] = src[sy:sy + h, sx:sx + w]
    Image.fromarray(dst).convert(mode).save(path)
    print("tiles into", path)
