"""The strike game's border on the Geisa campaign's big table (a video game: 1985, the inner-German border between
Rasdorf and Geisa): where the border kit's pieces stand, worked out from the border's line (areas/pointalpha-1985/
border.json's `state`, the boundary as the map has it) and the GDR's patrol road (geisa_kolonnenweg.json, from OpenStreetMap), written to geisa_course.json for
src/render/props/borderCourse.ts.

    python assets/props/border/tools/course.py

The layout, west (the line) to east, as the fortifications stood in 1985 (README.md's sources):
- the GDR's border pillars, 2 m behind the line on the GDR's side, about every 500 m, their emblem facing the West;
- the expanded-metal fence (`border_fence`, a 3 m panel a post), 12 m from the patrol road's middle toward the line;
- the control strip (K6), 6 m of bare raked earth from 1 to 7 m behind the fence, and the fence's foot (its line, `foot`),
  a dark trodden band under it (both drawn by borderCourse.ts);
- the patrol road itself (the area's own track, already drawn);
- the watchtowers beside the patrol road on its far side: the square BT-9 at Point Alpha where it stands (OSM way
  135260819), round BT-11s about every 1 to 1.4 km;
- where the Rasdorf - Geisa road was cut, a row of concrete road blocks across it on the line's side of the fence.

Every place in the pointalpha-1985 area frame, m east and north; `turn` the kit's turn about up (props.ts placeOf: its
+X along (cos, sin), its front, +Z, toward (sin, -cos)).

@module
"""
import json, math, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(KIT)))
BOX = (-3260.0, -5456.0, 1900.0, -2400.0)               # patch-geisa-wide: x0, y0, x1, y1
FENCE_FROM_ROAD, STRIP_IN, STRIP_W, PANEL = 12.0, 1.0, 6.0, 3.0
# The towers beside the patrol road: (kind, at the road's arc length m from its south end, or a fixed place and turn).
POINT_ALPHA_BT9 = {"piece": "watchtower_square", "x": -499.1, "y": -3632.6, "turn": math.radians(30.6)}
BT11_AT = [700.0, 2050.0, 3120.0]                          # south, Wiesenfeld's side, the road cut
ROAD_CUT = "r15899"                                         # the Rasdorf - Geisa road (areas network.json)

# The boundary as the map has it (border.json's `state`; its `lines`, the line the players see, take this file's fence
# course: tools/bake/border.ts, run after this).
_border = json.load(open(os.path.join(ROOT, "areas/pointalpha-1985/border.json")))
lines = [[np.array(p, float) for p in l] for l in _border.get("state", _border["lines"])]
segs = [(a, b) for l in lines for a, b in zip(l, l[1:]) if BOX[0] - 300 < a[0] < BOX[2] + 300 and BOX[1] - 300 < a[1] < BOX[3] + 300]


def nearest_on_line(p):
    best = None
    for a, b in segs:
        d = b - a; t = max(0.0, min(1.0, float(np.dot(p - a, d) / (np.dot(d, d) or 1)))); q = a + d * t
        dist = float(np.linalg.norm(p - q))
        if best is None or dist < best[1]:
            best = (q, dist)
    return best


def resample(pts, step):
    """`pts` again every `step` m along it (its ends kept)."""
    out = [pts[0]]; carry = 0.0
    for a, b in zip(pts, pts[1:]):
        L = float(np.linalg.norm(b - a)); t = step - carry
        while t <= L:
            out.append(a + (b - a) * t / L); t += step
        carry = L - (t - step)
    return out


def smooth(pts, k):
    P = np.array(pts); out = P.copy()
    for i in range(len(P)):
        a, b = max(0, i - k), min(len(P), i + k + 1); out[i] = P[a:b].mean(0)
    return [p for p in out]


# The patrol road, one chain south to north, every 2 m, its kinks eased.
ways = json.load(open(os.path.join(KIT, "geisa_kolonnenweg.json"), encoding="utf-8"))["ways"]
road = []
for w in ways:
    for p in w["pts"]:
        q = np.array(p, float)
        if not road or np.linalg.norm(q - road[-1]) > 0.5:
            road.append(q)
road = smooth(resample(road, 2.0), 3)
# The fence: each point of the road moved FENCE_FROM_ROAD m toward the line, then eased over about 40 m.
fence = []
for p in road:
    q, d = nearest_on_line(p); v = (q - p) / (d or 1)
    fence.append(p + v * min(FENCE_FROM_ROAD, d - 4.0))
fence = smooth(fence, 10)
inside = lambda p, m=0.0: BOX[0] + m <= p[0] <= BOX[2] - m and BOX[1] + m <= p[1] <= BOX[3] - m
fence = [p for p in resample(fence, PANEL) if inside(p, 2.0)]


def toward_line(p):
    q, d = nearest_on_line(p); return (q - p) / (d or 1)


panels = []
for a, b in zip(fence, fence[1:]):
    d = b - a; west = toward_line((a + b) / 2)
    right = np.array([d[1], -d[0]])                                      # the panel's front for a run from a to b
    if float(np.dot(right, west)) >= 0:
        panels.append({"piece": "border_fence", "x": round(float(a[0]), 2), "y": round(float(a[1]), 2), "turn": round(math.atan2(d[1], d[0]), 4)})
    else:
        panels.append({"piece": "border_fence", "x": round(float(b[0]), 2), "y": round(float(b[1]), 2), "turn": round(math.atan2(-d[1], -d[0]), 4)})

# The control strip's middle line, STRIP_IN + STRIP_W / 2 m behind the fence (away from the line).
strip = []
for p in fence:
    strip.append(p - toward_line(p) * (STRIP_IN + STRIP_W / 2))
strip = [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in smooth(strip, 2)]

# The pillars: along the line inside the table, every 500 m, 2 m on the GDR's side (toward the patrol road).
pillars = []
road_arr = np.array(road)
for l in lines:
    pts = [p for p in resample(l, 500.0)]
    for p in pts[1:]:
        if not inside(p, 20.0):
            continue
        k = int(np.argmin(np.linalg.norm(road_arr - p, axis=1))); u = road_arr[k] - p; u /= np.linalg.norm(u) or 1
        q = p + u * 2.0
        pillars.append({"piece": "border_pillar", "x": round(float(q[0]), 2), "y": round(float(q[1]), 2), "turn": round(math.atan2(-u[0], u[1]), 4)})

# The towers: beside the patrol road, 11 m on its far side, their front toward the line.
towers = [dict(POINT_ALPHA_BT9, turn=round(POINT_ALPHA_BT9["turn"], 4))]
arc = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(road_arr, axis=0), axis=1))])
for s in BT11_AT:
    k = int(np.searchsorted(arc, s)); p = road_arr[k]; w = toward_line(p); q = p - w * 11.0
    towers.append({"piece": "watchtower", "x": round(float(q[0]), 2), "y": round(float(q[1]), 2), "turn": round(math.atan2(-w[0], w[1]) + math.pi, 4)})

# The road cut: where the fence crosses the Rasdorf - Geisa road, three blocks across it, 5 m on the line's side.
blocks = []
R = [np.array(p) for r in json.load(open(os.path.join(ROOT, "areas/pointalpha-1985/network.json")))["roads"] if r["id"] == ROAD_CUT for p in r["pts"]]
for a, b in zip(fence, fence[1:]):
    for c, e in zip(R, R[1:]):
        d1, d2 = b - a, e - c; den = d1[0] * d2[1] - d1[1] * d2[0]
        if abs(den) < 1e-9:
            continue
        t = ((c[0] - a[0]) * d2[1] - (c[1] - a[1]) * d2[0]) / den; s = ((c[0] - a[0]) * d1[1] - (c[1] - a[1]) * d1[0]) / den
        if 0 <= t <= 1 and 0 <= s <= 1:
            x = a + d1 * t; w = toward_line(x); along = d2 / np.linalg.norm(d2); across = np.array([-along[1], along[0]])
            for k in (-1, 0, 1):
                q = x + w * 5.0 + across * (k * 2.3)
                blocks.append({"piece": "road_block", "x": round(float(q[0]), 2), "y": round(float(q[1]), 2), "turn": round(math.atan2(across[1], across[0]), 4)})

out = {"about": "The border kit's places on the Geisa campaign's big table (patch-geisa-wide), a video game's scenery: made by assets/props/border/tools/course.py from the area's border line and OpenStreetMap's Kolonnenweg (ODbL). Area frame, m; turn about up (props.ts).",
       "patch": "patch-geisa-wide", "strip": {"width": STRIP_W, "line": strip}, "foot": [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in fence], "places": panels + pillars + towers + blocks}
json.dump(out, open(os.path.join(KIT, "geisa_course.json"), "w"), separators=(",", ":"))
print(len(panels), "panels", len(pillars), "pillars", len(towers), "towers", len(blocks), "blocks", len(strip), "strip points",
      "fence", round(len(panels) * PANEL), "m")
