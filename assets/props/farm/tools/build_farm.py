"""The strike game's farm kit (a video game: 1985, the farms round Geisa and the Harz): the field and farmyard props,
each whole and wrecked (its cheap damaged state, swapped in where a strike lands), as nodes of
assets/props/farm/farm_kit.glb in the yard kit's form. Made again with assets/props/farm/README.md.

    python assets/props/farm/tools/build_farm.py assets/props/farm

Every piece: its origin on the ground at its footprint's middle (a fence segment: at its start post, running along
+X), its front toward +Z, +Y up, metres. One material, `farm`, alpha-tested at 0.5 and double-sided (the wire is a
cut-out card), on the atlas of paint_farm.py. A wrecked piece is `<piece>_wrecked`, on the same footprint, so the swap
needs no other placing.

@module
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "farm_atlas.json"), encoding="utf-8"))["regions"]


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


# ---- a round bale: 1.5 m across, 1.2 m long, lying on its round, its axis across (x)
p = Piece(); p.drum((0, 0.75, 0), "x", 0.75, 1.2, 12, "straw", "bale_end")
add("bale_round", p, footprint=[1.2, 1.5], height=1.5, what="a round straw bale, the newer kind of the 1980s")
p = Piece(); scorch(p, 2.6, 2.6); p.drum((0, 0.42, 0.1), "x", 0.78, 1.25, 10, "straw_char", "straw_char", flat=0.55)
add("bale_round_wrecked", p, footprint=[1.2, 1.5], height=0.85, what="burnt out, slumped to a black heap")

# ---- a stack of small bales: 4 long x 2 deep x 4 high, 3.6 x 0.9 x 1.4 m, the common bale of the period
p = Piece(); L, D, H = 3.6, 0.9, 1.4
for c, (dx, dz, dl) in enumerate(((0.0, 0.0, 0.0), (0.07, -0.04, -0.05), (-0.05, 0.03, 0.04), (0.04, 0.05, -0.12))):
    # each course of bales its own box, set a little off the one below (stacked by hand), its quarter of the picture
    y0, y1 = c * 0.35, (c + 1) * 0.35; xa, xb = -L / 2 + dx - dl / 2, L / 2 + dx + dl / 2; za, zb = -D / 2 + dz, D / 2 + dz
    v0, v1 = 1 - (c + 1) / 4, 1 - c / 4
    p.quad([(xa, y0, zb), (xb, y0, zb), (xb, y1, zb), (xa, y1, zb)], "bales_side", [(0, v1), (1, v1), (1, v0), (0, v0)])
    p.quad([(xb, y0, za), (xa, y0, za), (xa, y1, za), (xb, y1, za)], "bales_side", [(0.1, v1), (0.9, v1), (0.9, v0), (0.1, v0)])
    p.quad([(xa, y0, za), (xa, y0, zb), (xa, y1, zb), (xa, y1, za)], "bales_end", [(0, v1), (1, v1), (1, v0), (0, v0)])
    p.quad([(xb, y0, zb), (xb, y0, za), (xb, y1, za), (xb, y1, zb)], "bales_end", [(0, v1), (1, v1), (1, v0), (0, v0)])
    p.quad([(xa, y1, zb), (xb, y1, zb), (xb, y1, za), (xa, y1, za)], "straw")
add("bale_stack", p, footprint=[L, D], height=H, what="small square bales, 0.9 x 0.45 x 0.35 m each, stacked by hand")
p = Piece(); scorch(p, 5.0, 3.0)
p.box(-L / 2, L / 2, 0, 0.5, -D / 2 - 0.1, D / 2 + 0.1, "straw_char", ("front", "back", "top", "left", "right"))
for k, (x, z, a) in enumerate(((-1.2, 1.0, 0.4), (0.3, 1.2, -0.3), (1.4, 0.9, 0.9), (-0.4, -1.1, 0.2))):
    s = len(p.pos); p.box(x - 0.45, x + 0.45, 0, 0.35, z - 0.22, z + 0.22, "straw_char" if k % 2 else "straw", ("front", "back", "top", "left", "right"))
    p.turned(a, "y", (x, 0, z), s)
add("bale_stack_wrecked", p, footprint=[L, D], height=0.5, what="burnt down to its lowest course, loose bales thrown")

# ---- a firewood stack: metre logs stacked against a barn wall, 3.0 x 1.0 x 1.6 m, a sheet of boards over it
p = Piece(); L, D, H = 3.0, 1.0, 1.6
p.box(-L / 2, L / 2, 0, H, -D / 2, D / 2, "logs_face", ("front", "back"))
p.box(-L / 2, L / 2, 0, H, -D / 2, D / 2, "bark", ("left", "right", "top"))
p.box(-L / 2 - 0.1, L / 2 + 0.1, H, H + 0.04, -D / 2 - 0.1, D / 2 + 0.1, "boards", ("top", "front", "back", "left", "right"))
add("firewood", p, footprint=[L, D], height=H + 0.04, what="split metre logs, a year's firewood, stacked")
p = Piece(); scorch(p, 4.0, 3.0)
p.quad([(-L / 2, 0, 1.3), (L / 2, 0, 1.3), (L / 2, 0.7, -0.2), (-L / 2, 0.7, -0.2)], "logs_face")  # the heap's slope
p.quad([(L / 2, 0, -0.6), (-L / 2, 0, -0.6), (-L / 2, 0.7, -0.2), (L / 2, 0.7, -0.2)], "wood_char")
for sx in (-1, 1):
    p.poly([(sx * L / 2, 0, -0.6), (sx * L / 2, 0, 1.3), (sx * L / 2, 0.7, -0.2)][::sx], "bark", [(0, 1), (1, 1), (0.4, 0)][::sx])
for x, z, a in ((-1.0, 1.7, 0.3), (0.2, 1.9, -0.5), (1.1, 1.6, 1.2), (1.9, 0.4, 0.2)):
    s = len(p.pos); p.beam((x - 0.5, 0.07, z), (x + 0.5, 0.07, z), 0.14, "bark"); p.turned(a, "y", (x, 0, z), s)
add("firewood_wrecked", p, footprint=[L, D], height=0.7, what="thrown down into a heap, logs scattered")


# ---- a tractor: the Fortschritt ZT 300, the GDR's farms' common tractor of the 1980s, 4.1 x 2.0 x 2.75 m
def tractor(burnt):
    p = Piece(); R = "red_char" if burnt else "red"; K = "red_char" if burnt else "black"; P = "red_char" if burnt else "pale"
    drop = 0.18 if burnt else 0.0                                       # (on its rims, the tyres burnt away)
    rr, rf = (0.6, 0.36) if burnt else (0.775, 0.475)                   # rear and front wheels' radii
    tyre, side = ("red_char", "red_char") if burnt else ("tyre", "rim")
    for sx in (-1, 1):
        p.drum((sx * 0.8, rr, -0.9), "x", rr, 0.42, 12, tyre, side)
        p.drum((sx * 0.72, rf, 1.5), "x", rf, 0.26, 10, tyre, side)
    y = lambda v: v - drop
    p.box(-0.32, 0.32, y(0.55), y(0.92), -1.1, 2.0, K)                   # the chassis
    p.box(-0.4, 0.4, y(0.92), y(1.55), -0.15, 2.0, R, ("front", "left", "right", "top"))   # the bonnet
    p.box(-0.36, 0.36, y(0.6), y(1.45), 2.0, 2.06, K, ("front",))        # the grille
    for sx in (-1, 1):                                                  # the rear wheels' mudguards
        p.box(sx * 0.58 if sx > 0 else -1.06, 1.06 if sx > 0 else -0.58, y(1.55), y(1.62), -1.75, -0.05, R, ("top", "front", "back", "left", "right"))
    cx, cy0, cy1, cz0, cz1 = 0.72, y(1.55), y(2.68), -1.45, -0.2         # the cab
    if burnt:
        for x_ in (-cx, cx):
            for z_ in (cz0, cz1):
                p.beam((x_, cy0, z_), (x_, cy1, z_), 0.06, R)
    else:
        p.box(-cx, cx, cy0, cy1, cz0, cz1, "glass", ("front", "back", "left", "right"))
        for x_ in (-cx, cx):
            for z_ in (cz0, cz1):
                p.beam((x_, cy0, z_), (x_, cy1, z_), 0.07, R)
    p.box(-cx - 0.04, cx + 0.04, cy1, cy1 + 0.08, cz0 - 0.06, cz1 + 0.08, P, ("top", "front", "back", "left", "right"))
    p.box(-0.45, 0.45, y(0.92), y(1.55), cz0, -0.15, R, ("left", "right"))      # the cab's floor sides
    p.beam((0.28, y(1.55), 1.35), (0.28, y(2.55), 1.35), 0.09, "black" if not burnt else "red_char")   # the exhaust
    if burnt:
        scorch(p, 6.0, 7.0)
        p.turned(math.radians(3.5), "z", (0, 0, 0))                       # sat down harder on one side
    return p


add("tractor", tractor(False), footprint=[2.1, 4.1], height=2.76, what="Fortschritt ZT 300, red, its cab roof pale")
add("tractor_wrecked", tractor(True), footprint=[2.1, 4.1], height=2.6, what="burnt out: on its rims, the cab's glass gone, blackened and rusting")


# ---- the pasture fence: a weathered post every 3 m and three strands of barbed wire (a cut-out card), slope-sheared
def fence(broken):
    p = Piece(); Lf, Hp = 3.0, 1.25
    if broken:                                                          # the post snapped and leaning, the wire slack
        s = len(p.pos); p.beam((0, -0.3, 0), (0, Hp, 0), 0.12, "post"); p.turned(math.radians(38), "x", (0, 0.05, 0), s)
        p.quad([(0, 0.0, 0.03), (Lf, 0.0, 0.03), (Lf, 1.05, 0.03), (0, 1.05 * 0.55, 0.03)], "wire_slack")
    else:
        p.beam((0, -0.3, 0), (0, Hp, 0), 0.12, "post")
        p.quad([(0, 0.05, 0.03), (Lf, 0.05, 0.03), (Lf, 1.05, 0.03), (0, 1.05, 0.03)], "wire")
    return p


add("fence_pasture", fence(False), footprint=[3.0, 0.12], height=1.25, length=3.0,
    what="a 3 m segment: its post at x = 0, three strands of barbed wire to the next segment's post; the field toward -Z")
add("fence_pasture_wrecked", fence(True), footprint=[3.0, 0.12], height=0.9, length=3.0,
    what="the post snapped and leaning, the wire slack to the ground")
p = Piece(); p.beam((0, -0.3, 0), (0, 1.35, 0), 0.16, "post")
add("fence_pasture_end", p, footprint=[0.16, 0.16], height=1.35, what="the stouter post that closes a run")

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
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/props/farm/tools/build_farm.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "farm", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True}],
     "images": [{"uri": "farm_albedo.png"}, {"uri": "farm_normal.png"}, {"uri": "farm_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "farm_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
