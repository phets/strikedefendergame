"""The strike game's village kit (a video game: 1985, the villages round Geisa and in the Harz): the street props,
each whole and wrecked (its cheap damaged state, swapped in where a strike lands), as nodes of
assets/props/village/village_kit.glb in the yard kit's form. Made again with assets/props/village/README.md.

    python assets/props/village/tools/build_village.py assets/props/village

Every piece: its origin on the ground at its footprint's middle, its front toward +Z (a car's nose), +Y up, metres.
One material, `village`, alpha-tested at 0.5 and double-sided, on the atlas of paint_village.py. A wrecked piece is
`<piece>_wrecked`, on the same footprint, so the swap needs no other placing.

@module
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "village_atlas.json"), encoding="utf-8"))["regions"]


class Piece:
    """One node's mesh: positions, normals, uvs and triangles, on the atlas's regions."""

    def __init__(self):
        self.pos, self.nrm, self.uv, self.idx = [], [], [], []

    def poly(self, P, region, uvs):
        """A flat convex polygon `P` (counter-clockwise seen from its front) on `region`, uvs 0..1 within it."""
        u0, v0, u1, v1 = A[region]["uv"]
        P = [np.array(p, float) for p in P]
        nv = np.cross(P[1] - P[0], P[2] - P[0]); nv = nv / (np.linalg.norm(nv) or 1)
        base = len(self.pos)
        for p, (s, t) in zip(P, uvs):
            self.pos.append(tuple(float(x) for x in p)); self.nrm.append(tuple(float(x) for x in nv))
            self.uv.append((u0 + s * (u1 - u0), v0 + t * (v1 - v0)))
        for k in range(1, len(P) - 1):
            self.idx += [base, base + k, base + k + 1]

    def quad(self, P, region, uvs=None):
        self.poly(P, region, uvs or [(0, 1), (1, 1), (1, 0), (0, 0)])

    def box(self, x0, x1, y0, y1, z0, z1, region, sides=("front", "back", "left", "right", "top"), regions=None):
        F = {"front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
             "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
             "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
             "bottom": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]}
        for k in sides:
            self.quad(F[k], (regions or {}).get(k, region))

    def beam(self, p0, p1, t, region):
        """A square beam `t` thick from p0 to p1, its four sides."""
        p0, p1 = np.array(p0, float), np.array(p1, float); d = p1 - p0; d /= np.linalg.norm(d)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        c = [u * t / 2 + v * t / 2, -u * t / 2 + v * t / 2, -u * t / 2 - v * t / 2, u * t / 2 - v * t / 2]
        for k in range(4):
            self.quad([p0 + c[k], p0 + c[(k + 1) % 4], p1 + c[(k + 1) % 4], p1 + c[k]], region)

    def drum(self, centre, axis, r, length, n, side, end, flat=1.0):
        """A cylinder: its middle at `centre`, along unit `axis` ("x" or "z"), radius `r` (its height `flat` times
        that), `n` sides on `side` (wrapped once round), both ends on `end` (the picture's disc)."""
        cx, cy, cz = centre
        ring = [(math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n)) for k in range(n)]

        def at(c, s, e):                                                  # c, s on the round; e along the axis
            if axis == "x":
                return (cx + e, cy + s * r * flat, cz + c * r)
            return (cx + c * r, cy + s * r * flat, cz + e)
        h = length / 2
        for k in range(n):
            (ca, sa), (cb, sb) = ring[k], ring[(k + 1) % n]
            self.quad([at(ca, sa, -h), at(cb, sb, -h), at(cb, sb, h), at(ca, sa, h)], side,
                      [(k / n, 1), ((k + 1) / n, 1), ((k + 1) / n, 0), (k / n, 0)])
        for e, sgn in ((h, 1), (-h, -1)):
            ks = range(n) if (sgn > 0) == (axis == "x") else range(n - 1, -1, -1)
            ks = list(ks) if axis == "x" else list(reversed(list(ks)))
            self.poly([at(*ring[k], e) for k in ks], end, [(0.5 + 0.5 * ring[k][0], 0.5 - 0.5 * ring[k][1]) for k in ks])

    def turned(self, angle, about="z", pivot=(0, 0, 0), start=0):
        """The vertices from `start` on turned by `angle` (radians) about the axis through `pivot`."""
        c, s = math.cos(angle), math.sin(angle)
        R = {"z": np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]), "x": np.array([[1, 0, 0], [0, c, -s], [0, s, c]]),
             "y": np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])}[about]
        pv = np.array(pivot, float)
        for i in range(start, len(self.pos)):
            self.pos[i] = tuple(float(x) for x in R @ (np.array(self.pos[i]) - pv) + pv)
            self.nrm[i] = tuple(float(x) for x in R @ np.array(self.nrm[i]))
        return self

    def tris(self):
        return len(self.idx) // 3


pieces, info = {}, {}


def add(name, p, **extra):
    pieces[name] = p; info[name] = {"triangles": p.tris(), **extra}


def scorch(p, w, d):
    """The burnt ground under a wreck: an `w` x `d` m card just above the ground (alpha-tested, soft-edged)."""
    p.quad([(-w / 2, 0.02, d / 2), (w / 2, 0.02, d / 2), (w / 2, 0.02, -d / 2), (-w / 2, 0.02, -d / 2)], "ash")


def ears(pts):
    """A simple polygon's triangles by ear clipping (`pts`: (u, v), counter-clockwise): index triples."""
    idx = list(range(len(pts))); out = []
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    def inside(p, a, b, c):
        return cross(a, b, p) >= 0 and cross(b, c, p) >= 0 and cross(c, a, p) >= 0
    guard = 0
    while len(idx) > 3 and guard < 1000:
        guard += 1
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = pts[i0], pts[i1], pts[i2]
            if cross(a, b, c) <= 1e-9:
                continue
            if any(inside(pts[j], a, b, c) for j in idx if j not in (i0, i1, i2)):
                continue
            out.append((i0, i1, i2)); idx.pop(k); break
    out.append(tuple(idx))
    return out


def side(p, prof, x, region, box, outward):
    """The flat side of a car at `x`: its profile `prof` ((z, y), counter-clockwise seen from +X), mapped on `region`
    by `box` (z0, z1, y0, y1); facing +X when `outward` > 0, else -X."""
    z0, z1, y0, y1 = box
    for tri in ears(prof):
        P = [(x, prof[i][1], prof[i][0]) for i in tri]
        U = [((prof[i][0] - z0) / (z1 - z0), 1 - (prof[i][1] - y0) / (y1 - y0)) for i in tri]
        if outward < 0:
            P, U = P[::-1], U[::-1]
        p.poly(P, region, U)


# The cars' side profiles (z along the car, its nose toward +Z; y up), counter-clockwise seen from +X (the right side),
# measured from the cars' published figures and side views: the body's outline, the windows' (glass), the B-pillar.
CARS = {
    "trabant": {"L": 3.56, "W": 1.51, "what": "Trabant 601, the GDR's commonest car: small and short, its rear rounded and sloping, pastel blue",
                "body": [(-1.76, 0.30), (1.74, 0.30), (1.78, 0.62), (1.70, 0.82), (1.40, 0.88), (0.62, 0.96), (0.12, 1.42),
                         (-0.88, 1.40), (-1.30, 1.10), (-1.62, 0.92), (-1.78, 0.76)],
                "glass": [(-1.20, 0.98), (0.52, 0.98), (0.10, 1.36), (-0.84, 1.34)], "pillars": [-0.40],
                "front": [(0.30, 0.62), (0.52, 0.80)], "wheels": (-0.95, 1.07), "r": 0.27},
    "wartburg": {"L": 4.22, "W": 1.63, "what": "Wartburg 353: a longer, flat-sided three-box saloon, its long boot, beige",
                 "body": [(-2.10, 0.30), (2.08, 0.30), (2.11, 0.66), (2.05, 0.84), (1.00, 0.92), (0.45, 1.46), (-0.70, 1.48),
                          (-1.10, 0.96), (-2.05, 0.92), (-2.11, 0.74)],
                 "glass": [(-1.00, 1.00), (0.90, 1.00), (0.42, 1.40), (-0.66, 1.42)], "pillars": [-0.12],
                 "front": [(0.38, 0.62), (0.64, 0.78)], "wheels": (-1.18, 1.28), "r": 0.30},
    "lada": {"L": 4.07, "W": 1.61, "what": "Lada 2105: a squarer three-box, its flat bonnet, a plain black front, red",
             "body": [(-2.02, 0.30), (2.01, 0.30), (2.03, 0.62), (2.02, 0.88), (0.86, 0.94), (0.38, 1.42), (-0.78, 1.43),
                      (-1.16, 0.96), (-2.00, 0.94), (-2.03, 0.70)],
             "glass": [(-1.06, 1.00), (0.78, 1.00), (0.36, 1.37), (-0.74, 1.38)], "pillars": [-0.18],
             "front": [(0.22, 0.66), (0.62, 0.84)], "wheels": (-1.22, 1.20), "r": 0.29},
}


def car(nm, burnt=False):
    """A car of the period from its profile: its two flat sides, the outline's edges across its width (the windscreen,
    the roof, the boot), glass on the sides over the windows, four wheels, lamps and grille at the front. Burnt: the
    same outline blackened and settled on its rims, the glass gone (the windows open, dark inside)."""
    c = CARS[nm]; L, W = c["L"], c["W"]; prof = c["body"]; hw = W / 2
    p = Piece(); P = "car_char" if burnt else nm; drop = 0.1 if burnt else 0.0
    zr, zf = c["wheels"]; r = c["r"] * (0.75 if burnt else 1.0)
    for sx in (-1, 1):
        for z in (zr, zf):
            p.drum((sx * (hw - 0.06), r, z), "x", r, 0.17, 8, "car_char" if burnt else "tyre", "car_char" if burnt else "wheel")
    prof = [(z, y - drop) for z, y in prof]
    zs = [q[0] for q in prof]; ys = [q[1] for q in prof]; box = (min(zs), max(zs), min(ys), max(ys))
    glass = [(z, y - drop) for z, y in c["glass"]]
    gz0, gz1 = glass[0][0], glass[1][0]
    for sx in (-1, 1):
        side(p, prof, sx * hw, P, box, sx)
        side(p, glass, sx * (hw + 0.012), "black" if burnt else "glass", (gz0, gz1, min(q[1] for q in glass), max(q[1] for q in glass)), sx)
        for pz in c["pillars"]:                                          # the B-pillar over the glass
            q = [(sx * (hw + 0.02), glass[0][1], pz - 0.05), (sx * (hw + 0.02), glass[0][1], pz + 0.05),
                 (sx * (hw + 0.02), max(q_[1] for q_ in glass), pz + 0.05), (sx * (hw + 0.02), max(q_[1] for q_ in glass), pz - 0.05)]
            p.quad(q if sx > 0 else q[::-1], P)
    n = len(prof)
    for k in range(n):                                                   # the outline's edges across the width
        (za, ya), (zb, yb) = prof[k], prof[(k + 1) % n]
        if ya < 0.31 - drop and yb < 0.31 - drop:
            continue                                                     # (no floor)
        steep = abs(yb - ya) > 0.3 and min(ya, yb) > 0.85 - drop         # the windscreen and the rear window
        reg = ("black" if burnt else "glass") if steep else P
        p.quad([(hw, ya, za), (hw, yb, zb), (-hw, yb, zb), (-hw, ya, za)], reg)
    if not burnt:
        zf_ = max(zs); (la, lb) = c["front"]
        for sx in (-1, 1):                                               # the lamps
            q = [(sx * 0.42, la[0], zf_ + 0.01), (sx * 0.42 + sx * 0.22, la[0], zf_ + 0.01),
                 (sx * 0.42 + sx * 0.22, lb[1], zf_ + 0.01), (sx * 0.42, lb[1], zf_ + 0.01)]
            p.quad(q if sx > 0 else q[::-1], "lamp")
        p.quad([(-0.36, la[0], zf_ + 0.012), (0.36, la[0], zf_ + 0.012), (0.36, lb[1], zf_ + 0.012), (-0.36, lb[1], zf_ + 0.012)],
               "black" if nm == "lada" else "chrome")                    # the grille: the Lada's plain black
        for z in (min(zs), zf_):                                         # the bumpers
            bump = "black" if nm == "lada" else "chrome"
            p.box(-hw, hw, 0.32, 0.42, z - 0.05, z + 0.05, bump, ("front", "back", "top"))
    else:
        scorch(p, W + 2.5, L + 2.5)
        p.turned(math.radians(-3), "x", (0, 0, 0))
    return p


for nm, c in CARS.items():
    H = max(q[1] for q in c["body"])
    add("car_" + nm, car(nm), footprint=[c["W"], c["L"]], height=H, what=c["what"])
    add("car_" + nm + "_wrecked", car(nm, True), footprint=[c["W"], c["L"]], height=H - 0.1,
        what="burnt out: its own outline blackened, settled on its rims, the glass gone")

# ---- the telephone box: 1.0 x 1.0 x 2.3 m, yellow, panes all round, its sign band
p = Piece()
p.box(-0.5, 0.5, 0, 2.3, -0.5, 0.5, "phone", ("front", "back", "left", "right"))
p.box(-0.54, 0.54, 2.3, 2.38, -0.54, 0.54, "steel", ("top", "front", "back", "left", "right"))
add("phone_box", p, footprint=[1.0, 1.0], height=2.38, what="a public telephone box, yellow, panes all round")
p = Piece()
p.box(-0.5, 0.5, 0, 2.3, -0.5, 0.5, "phone", ("front", "back", "left", "right"))
p.box(-0.54, 0.54, 2.3, 2.38, -0.54, 0.54, "steel_char", ("top", "front", "back", "left", "right"))
p.turned(math.radians(90), "x", (0, 0.5, 0.5))                              # blown over onto its front
p.quad([(-0.7, 0.02, 0.7), (0.7, 0.02, 0.7), (0.7, 0.02, -0.7), (-0.7, 0.02, -0.7)], "concrete_broken")
add("phone_box_wrecked", p, footprint=[1.0, 1.0], height=1.0, what="blown over onto its front, its base torn up")


def shelter(broken):
    """The bus shelter: precast concrete, 3.0 m wide, 1.4 m deep, 2.3 m high, its bench; the stop's H sign beside it.
    Broken: a side wall down, the roof's slab dropped at one end, the sign's pole bent over."""
    p = Piece(); W, D, H, t = 3.0, 1.4, 2.3, 0.14
    p.box(-W / 2, W / 2, 0, H, -D / 2, -D / 2 + t, "concrete", ("front", "back", "left", "right", "top"))   # the back wall
    for sx in ((-1,) if broken else (-1, 1)):
        xa, xb = (W / 2 - t, W / 2) if sx > 0 else (-W / 2, -W / 2 + t)
        p.box(xa, xb, 0, H, -D / 2, D / 2 - 0.3, "concrete", ("front", "back", "left", "right", "top"))
    p.box(-W / 2 + 0.3, W / 2 - 0.3, 0.42, 0.47, -D / 2 + t, -D / 2 + t + 0.4, "bench", ("top", "front"))
    s = len(p.pos)
    p.box(-W / 2 - 0.2, W / 2 + 0.2, H, H + 0.16, -D / 2 - 0.1, D / 2 + 0.2, "concrete", ("top", "front", "back", "left", "right", "bottom"))
    if broken:
        p.turned(math.radians(-24), "z", (-W / 2, H, 0), s)
        p.box(W / 2 - 0.4, W / 2 + 0.3, 0, 0.45, -0.2, 0.6, "concrete_broken", ("front", "back", "left", "right", "top"))
    s = len(p.pos)
    p.beam((W / 2 + 0.6, -0.3, D / 2), (W / 2 + 0.6, 2.6, D / 2), 0.07, "pole")
    p.quad([(W / 2 + 0.38, 2.15, D / 2 + 0.04), (W / 2 + 0.82, 2.15, D / 2 + 0.04), (W / 2 + 0.82, 2.6, D / 2 + 0.04),
            (W / 2 + 0.38, 2.6, D / 2 + 0.04)], "sign_bus")
    if broken:
        p.turned(math.radians(-55), "z", (W / 2 + 0.6, 0.0, D / 2), s)
    return p


add("bus_shelter", shelter(False), footprint=[4.2, 1.6], height=2.6, what="a precast concrete bus shelter, its bench, the stop's H sign on a pole")
add("bus_shelter_wrecked", shelter(True), footprint=[4.2, 1.6], height=2.3, what="a side wall down, the roof slab dropped at one end, the sign bent over")


def town(bent):
    """The yellow place-name sign on two posts at a village's edge; bent: knocked flat."""
    p = Piece()
    for x in (-0.45, 0.45):
        p.beam((x, -0.3, 0), (x, 2.0, 0), 0.06, "pole")
    p.quad([(-0.5, 1.5, 0.04), (0.5, 1.5, 0.04), (0.5, 2.0, 0.04), (-0.5, 2.0, 0.04)], "sign_town")
    if bent:
        p.turned(math.radians(62), "x", (0, 0.2, 0))
    return p


def direction(bent):
    """A direction post with two arrows; bent: bent over."""
    p = Piece(); p.beam((0, -0.3, 0), (0, 2.5, 0), 0.07, "pole")
    p.quad([(0.05, 2.1, 0.04), (1.25, 2.1, 0.04), (1.25, 2.4, 0.04), (0.05, 2.4, 0.04)], "sign_arrow")
    p.quad([(-1.25, 1.7, 0.04), (-0.05, 1.7, 0.04), (-0.05, 2.0, 0.04), (-1.25, 2.0, 0.04)], "sign_arrow", [(1, 1), (0, 1), (0, 0), (1, 0)])
    if bent:
        p.turned(math.radians(-70), "z", (0, 0.3, 0))
    return p


add("sign_town", town(False), footprint=[1.0, 0.1], height=2.0, what="the yellow place-name sign at a village's edge")
add("sign_town_wrecked", town(True), footprint=[1.0, 0.1], height=0.8, what="knocked flat")
add("sign_direction", direction(False), footprint=[2.5, 0.1], height=2.5, what="a white direction post, two arrows")
add("sign_direction_wrecked", direction(True), footprint=[2.5, 0.1], height=0.9, what="bent over")


def shed(flat):
    """A corrugated-iron shed or garage, 3 x 4 m, 2.4 m high at the front, its pent roof falling to the back; flat:
    flattened, sheets torn off and thrown."""
    p = Piece(); W, D = 3.0, 4.0; Hf, Hb = (0.7, 0.5) if flat else (2.4, 2.1)
    p.quad([(-W / 2, 0, D / 2), (W / 2, 0, D / 2), (W / 2, Hf, D / 2), (-W / 2, Hf, D / 2)], "corrugated")
    p.quad([(W / 2, 0, -D / 2), (-W / 2, 0, -D / 2), (-W / 2, Hb, -D / 2), (W / 2, Hb, -D / 2)], "corrugated")
    for sx in (-1, 1):
        q = [(sx * W / 2, 0, -D / 2), (sx * W / 2, 0, D / 2), (sx * W / 2, Hf, D / 2), (sx * W / 2, Hb, -D / 2)]
        p.quad(q if sx > 0 else q[::-1], "corrugated")
    p.quad([(-W / 2 - 0.15, Hf + 0.05, D / 2 + 0.2), (W / 2 + 0.15, Hf + 0.05, D / 2 + 0.2),
            (W / 2 + 0.15, Hb + 0.05, -D / 2 - 0.2), (-W / 2 - 0.15, Hb + 0.05, -D / 2 - 0.2)], "corrugated")
    if flat:
        for x, z, a in ((-2.6, 1.0, 0.5), (2.4, -1.5, -0.8), (0.8, 3.2, 1.3)):
            s = len(p.pos)
            p.quad([(x - 0.5, 0.05, z - 1.0), (x + 0.5, 0.05, z - 1.0), (x + 0.5, 0.25, z + 1.0), (x - 0.5, 0.05, z + 1.0)], "corrugated")
            p.turned(a, "y", (x, 0, z), s)
    return p


add("shed_corrugated", shed(False), footprint=[3.0, 4.0], height=2.45, what="a corrugated-iron shed or garage, its pent roof falling to the back")
add("shed_corrugated_wrecked", shed(True), footprint=[3.0, 4.0], height=0.75, what="flattened, sheets torn off and thrown")

for k, p in pieces.items():
    assert p.tris() <= 400, (k, p.tris())
for k in list(pieces):
    if not k.endswith("_wrecked") and k + "_wrecked" in pieces:
        info[k]["wrecked"] = k + "_wrecked"; info[k + "_wrecked"]["of"] = k

# ---- the glTF binary
chunks, views, accessors, off = [], [], [], 0


def acc(vals, typ, kind=5126, target=34962, minmax=False):
    global off
    flat = [x for v in vals for x in (v if isinstance(v, (tuple, list)) else (v,))]
    buf = struct.pack(f"<{len(flat)}{'f' if kind == 5126 else 'H'}", *flat); pad = (4 - len(buf) % 4) % 4
    views.append({"buffer": 0, "byteOffset": off, "byteLength": len(buf), "target": target}); chunks.append(buf + b"\0" * pad); off += len(buf) + pad
    a = {"bufferView": len(views) - 1, "componentType": kind, "count": len(vals), "type": typ}
    if minmax:
        a["min"] = [min(v[i] for v in vals) for i in range(3)]; a["max"] = [max(v[i] for v in vals) for i in range(3)]
    accessors.append(a); return len(accessors) - 1


meshes, nodes = [], []
for k, p in pieces.items():
    at = {"POSITION": acc(p.pos, "VEC3", minmax=True), "NORMAL": acc(p.nrm, "VEC3"), "TEXCOORD_0": acc(p.uv, "VEC2")}
    meshes.append({"name": k, "primitives": [{"attributes": at, "indices": acc(p.idx, "SCALAR", 5123, 34963), "material": 0}]})
    nodes.append({"name": k, "mesh": len(meshes) - 1, "extras": info[k]})
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/props/village/tools/build_village.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "village", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True}],
     "images": [{"uri": "village_albedo.png"}, {"uri": "village_normal.png"}, {"uri": "village_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "village_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
