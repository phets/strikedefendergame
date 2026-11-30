"""HOG's fuselage sections, step 1 (the strike game's A-10A, a video game asset): the owner's cross-sections drawing (a
Russian magazine's A-10A, its hatched sections а to и, к, л, м, п, р; private reference, not shipped) traced: each
section's largest solid by ink density, its half-width at each height, written to sections_ru.json in the current folder,
and the trace drawn back on the drawing (ru_trace_*.png) for a check. Step 2: sections_profiles.py.

    python sections_trace.py <the drawing, 736 x 1008>
"""
import json
import numpy as np
from PIL import Image, ImageDraw

import sys
im = Image.open(sys.argv[1]).convert('L')
a = np.asarray(im).astype(np.float32)
# (x0, y0, x1, y1), station (m aft of the muzzle), turned (top to +x in the image)
BOX = {"a": (38, 208, 72, 232, 0.33, True), "b": (40, 235, 78, 262, 0.62, True), "v": (37, 272, 83, 315, 1.08, True),
       "g": (35, 322, 92, 367, 1.44, True), "d": (35, 377, 98, 430, 1.76, True), "e": (37, 437, 123, 492, 2.52, True),
       "zh": (37, 498, 135, 553, 3.33, True), "z": (37, 560, 140, 617, 4.73, True), "i": (32, 620, 130, 678, 6.26, True),
       "k": (207, 273, 273, 340, 7.24, False), "l": (280, 278, 368, 340, 8.87, False), "m": (383, 282, 478, 347, 9.67, False),
       "p": (307, 935, 353, 975, 13.57, False), "r": (356, 942, 398, 977, 15.32, False)}


def box_sum(m, r):
    p = np.pad(m, ((r + 1, r), (r + 1, r))).cumsum(0).cumsum(1)
    return p[2 * r + 1:, 2 * r + 1:] - p[:-2 * r - 1, 2 * r + 1:] - p[2 * r + 1:, :-2 * r - 1] + p[:-2 * r - 1, :-2 * r - 1]


ink = (a < 175).astype(np.float32)
fill = box_sum(ink, 2) >= 5                                          # the hatching's density: the section's solid
out = {}
big = im.convert('RGB').resize((im.width * 3, im.height * 3), Image.LANCZOS)
d = ImageDraw.Draw(big)
def largest(m):
    """The largest 4-connected region of a mask (a flood fill: the section, not stray dashes or labels)."""
    lab = np.zeros(m.shape, np.int32); best, best_n, n_ = 0, 0, 0
    for sy, sx in zip(*np.nonzero(m)):
        if lab[sy, sx]:
            continue
        n_ += 1; stack = [(sy, sx)]; lab[sy, sx] = n_; cnt = 0
        while stack:
            y, x = stack.pop(); cnt += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < m.shape[0] and 0 <= xx < m.shape[1] and m[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n_; stack.append((yy, xx))
        if cnt > best_n:
            best, best_n = n_, cnt
    return lab == best


for k, (x0, y0, x1, y1, st, turned) in BOX.items():
    f = largest(fill[y0:y1, x0:x1])
    if turned:
        f = f.T[::-1]                                                 # rows now run top to bottom of the section
    rows = []
    for r in range(f.shape[0]):
        xs = np.nonzero(f[r])[0]
        if len(xs) >= 3:
            rows.append((r, xs.min(), xs.max()))
    top, bot = rows[0][0], rows[-1][0]
    ax_ = np.median([(r0 + r1) / 2 for _, r0, r1 in rows[:max(3, int(len(rows) * 0.6))]])
    hw = np.array([min(ax_ - r0, r1 - ax_) for _, r0, r1 in rows]); mx = hw.max()
    prof = [(round(1 - (r - top) / max(bot - top, 1), 3), round(h / mx, 3)) for (r, _, _), h in zip(rows, hw)]
    out[k] = {"st": st, "height_px": int(bot - top), "width_px": round(2 * mx, 1), "profile": prof}
    for r, r0, r1 in rows:                                            # the trace, drawn back on the drawing
        for c in (r0, r1):
            if turned:
                X, Y = x0 + (f.shape[0] - 1 - r), y0 + c
            else:
                X, Y = x0 + c, y0 + r
            d.point([(X * 3 + i, Y * 3 + j) for i in (0, 1) for j in (0, 1)], fill=(255, 0, 0))
json.dump(out, open('sections_ru.json', 'w'), indent=0)
big.crop((90, 600, 450, 2060)).save('ru_trace_left.png')
big.crop((600, 800, 1460, 1060)).save('ru_trace_mid.png')
print({k: (v['height_px'], v['width_px']) for k, v in out.items()})
