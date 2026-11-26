"""The AH-1F's lofting profile from the public-domain three-view (a video game asset): per station along the fuselage,
the side view's top and bottom and the top view's half-width, in metres. The drawing is only measured, never traced
into textures or shipped."""
import numpy as np, json, sys
from PIL import Image
s = np.asarray(Image.open(sys.argv[1])) > 128
L = 13.59                                       # the AH-1F's fuselage length, nose to the fin's trailing edge
NOSE_X, TAIL_X, GROUND_Y = 228, 559, 335        # side view: nose, fin's trailing edge, skids' bottom
TOP_NOSE, TOP_TAIL, CX = 56, 376, 91.5          # top view: nose row, tail row, centre column
ks = (TAIL_X - NOSE_X) / L; kt = (TOP_TAIL - TOP_NOSE) / L


def runs(v):
    ys = np.nonzero(v)[0]
    if not len(ys):
        return []
    out = []; st = pv = ys[0]
    for y in ys[1:]:
        if y != pv + 1:
            out.append((st, pv)); st = y
        pv = y
    out.append((st, pv)); return out


st = []
for i in range(int(L / 0.2) + 1):
    d = i * 0.2
    x = int(round(NOSE_X + d * ks)); col = s[262:331, x]
    rs = [(a + 262, b + 262) for a, b in runs(col)]
    body = max(rs, key=lambda r: r[1] - r[0]) if rs else None
    y = int(round(TOP_NOSE + d * kt)); row = s[y, :180]
    rr = [r for r in runs(row) if r[0] <= CX + 1 and r[1] >= CX - 1]
    hw = (rr[0][1] - rr[0][0] + 1) / 2 / kt if rr else 0.0
    st.append({"d": round(d, 2), "top": round((GROUND_Y - body[0]) / ks, 3) if body else None,
               "bot": round((GROUND_Y - min(body[1], 324)) / ks, 3) if body else None, "hw": round(hw, 3)})
# the half-width where the blade or the stub wings run into the body's row: from the neighbours (the body is at most 0.52)
hw = np.array([p["hw"] for p in st]); bad = (hw > 0.53)
idx = np.arange(len(hw)); hw[bad] = np.interp(idx[bad], idx[~bad], hw[~bad])
for p, h in zip(st, hw):
    p["hw"] = round(float(h), 3)
json.dump({"about": "AH-1F lofting profile (a video game asset), metres from the nose", "length": L, "pxPerM": [ks, kt], "stations": st},
          open(sys.argv[2], "w"), indent=1)
for p in st[::5]:
    print(p)
