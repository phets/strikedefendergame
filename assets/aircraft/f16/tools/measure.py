"""The F-16's three-view measured (a video game asset's reference): each view's silhouette rasterised from
reference/f16_threeview.json, its outside flood-filled, and its extent read along the aircraft in metres.

    python assets/aircraft/f16/tools/measure.py [step m]

Prints, every `step` metres from the nose (s, the pitot's tip at 0): the plan's half-width, the side's top and bottom
(above the side view's datum, the fuselage's reference line), in metres. The drawing's lateral scale is its own: its
span is 7 % short of its length (8.79 m over 15.03 m against the real 9.45 m), so lateral sizes use SPAN, lengths LENGTH
and heights HEIGHT (the side's 5.09 m over the gear's ground line).
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
J = json.load(open(os.path.join(HERE, "..", "reference", "f16_threeview.json"), encoding="utf-8"))
K = 20                                                              # px per drawing unit
LENGTH, SPAN, HEIGHT = 15.03, 9.45, 5.09
BELLY = [(7.95, 0.97), (9.54, 1.02), (10.83, 1.03), (12.21, 1.095)]   # the ends of the drawing's belly lines 4, 26, 12


def silhouette(view):
    x0, y0, x1, y1 = J["box"][view]
    W, H = int((x1 - x0) * K) + 41, int((y1 - y0) * K) + 41
    im = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(im)
    for p in J["views"][view]:
        q = [((x - x0) * K + 20, (y - y0) * K + 20) for x, y in p["pts"]]
        if len(q) > 1:
            dr.line(q, fill=255, width=7)                             # (thick enough to close the drawing's small gaps)
        if p["kind"] in ("black", "white") and len(q) > 2:
            dr.polygon(q, fill=255)
    if view == "side":                                                # the belly's outline, open across the gear well in
        su_, sv_ = LENGTH / (x1 - x0), HEIGHT / (y1 - y0)             # the drawing: joined through its own lines' ends
        q = [((x0 + s_ / su_ - x0) * K + 20, (y1 - h_ / sv_ - y0) * K + 20) for s_, h_ in BELLY]
        dr.line(q, fill=255, width=7)
    ImageDraw.floodfill(im, (0, 0), 128)
    a = np.array(im)
    return a != 128, x0, y0


def unit(view):
    """metres per drawing unit: (along, across) for the view."""
    x0, y0, x1, y1 = J["box"][view]
    if view == "plan":
        return LENGTH / (x1 - x0), SPAN / (y1 - y0)
    if view == "side":
        return LENGTH / (x1 - x0), HEIGHT / (y1 - y0)
    return SPAN / (x1 - x0), HEIGHT / (y1 - y0)


if __name__ == "__main__":
    step = float(sys.argv[1]) if len(sys.argv) > 1 else 0.25
    P, px0, py0 = silhouette("plan"); S, sx0, sy0 = silhouette("side")
    pu, pv = unit("plan"); su, sv = unit("side")
    pb, sb = J["box"]["plan"], J["box"]["side"]
    yc = (pb[1] + pb[3]) / 2
    ground = sb[3]
    print(" s(m)  plan_half  side_top  side_bot   (heights above the ground line)")
    s = 0.0
    while s <= LENGTH + 1e-6:
        # the plan's nose is at its right (x max), the side's at its left (x min)
        cp = int(((pb[2] - s / pu) - px0) * K) + 20
        cs = int(((sb[0] + s / su) - sx0) * K) + 20
        col = np.where(P[:, min(max(cp, 0), P.shape[1] - 1)])[0]
        half = (max(abs((col.min() - 20) / K + py0 - yc), abs((col.max() - 20) / K + py0 - yc)) * pv) if len(col) else 0
        cs_ = np.where(S[:, min(max(cs, 0), S.shape[1] - 1)])[0]
        top = (ground - ((cs_.min() - 20) / K + sy0)) * sv if len(cs_) else 0
        bot = (ground - ((cs_.max() - 20) / K + sy0)) * sv if len(cs_) else 0
        print(f"{s:5.2f}  {half:8.3f}  {top:8.3f}  {bot:8.3f}")
        s += step
