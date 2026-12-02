"""The far levels' pop measured (a video game's LOD plan; tools/lodShots.mjs's shots): per distance and class, the
pixels that change by more than STEP (of 255, in luma) between the near frame and the frame with that class at its far
level, against the noise between two near pages (near2); and the dolly sheet: per distance, the frame with each class
at the level its switch picks, and beside it the near frame and the difference, magnified.

    python tools/lodSheet.py <shots folder> <switch json: {"houses": d, "landmarks": d, "props": d}>  (d: the distance
                                                                    beyond which the class draws its far level, m)
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

D = sys.argv[1]
SWITCH = json.loads(sys.argv[2]) if len(sys.argv) > 2 else {}
rep = json.load(open(os.path.join(D, "lodShots.json")))
STEP = 16
luma = lambda im: (np.asarray(im.convert("RGB"), np.float32) @ np.array([0.2126, 0.7152, 0.0722], np.float32))
load = lambda v, d: Image.open(os.path.join(D, f"{v}-{d}.png")).convert("RGB")
table = {}
for d in rep["dists"]:
    base = luma(load("near", d)); row = {}
    for v in [v for v in rep["variants"] if v != "near"]:
        diff = np.abs(luma(load(v, d)) - base); row[v] = round(float((diff > STEP).mean() * 100), 3)
    table[d] = row
print("changed pixels, % of the frame (|luma| >", STEP, "of 255):")
print("dist  " + "  ".join(f"{v:>9}" for v in table[rep["dists"][0]]))
for d, row in table.items(): print(f"{d:>4}  " + "  ".join(f"{x:9.3f}" for x in row.values()))
json.dump(table, open(os.path.join(D, "pop.json"), "w"), indent=1)
# the sheet: per distance, near | as switched | difference x4
W = 480; rows = []
for d in rep["dists"]:
    near = load("near", d); classes = [c for c in ("houses", "landmarks", "props") if d >= SWITCH.get(c, 1e9)]
    v = "all" if len(classes) == 3 else (classes[0] if len(classes) == 1 else None)
    picked = load(v, d) if v else near
    if len(classes) == 2:                                                 # two classes far: their changes laid together
        a = np.asarray(near, np.int16); picked = Image.fromarray(np.clip(a + sum(np.asarray(load(c, d), np.int16) - a for c in classes), 0, 255).astype(np.uint8))
    diff = Image.fromarray(np.clip(np.abs(np.asarray(picked, np.int16) - np.asarray(near, np.int16)) * 4, 0, 255).astype(np.uint8))
    h = int(near.height * W / near.width); strip = Image.new("RGB", (3 * W, h + 22), (20, 20, 20))
    for k, im in enumerate((near, picked, diff)): strip.paste(im.resize((W, h)), (k * W, 22))
    ImageDraw.Draw(strip).text((6, 4), f"{d} m   near | as switched ({', '.join(classes) or 'all near'}) | difference x4", fill=(230, 230, 230))
    rows.append(strip)
sheet = Image.new("RGB", (3 * W, sum(r.height for r in rows)))
y = 0
for r in rows: sheet.paste(r, (0, y)); y += r.height
sheet.save(os.path.join(D, "dolly-sheet.jpg"), quality=86)
print("sheet", os.path.join(D, "dolly-sheet.jpg"))
