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


def car(L, W, H, colour, cab, burnt=False):
    """A small saloon of the period, `L` x `W` x `H` m, its nose toward +Z: the body a box with its bonnet and boot
    lower, the cabin narrowing to its roof between `cab` (z from, z to), four wheels. Burnt: blackened, on its rims,
    its glass gone, settled."""
    p = Piece(); P = "car_char" if burnt else colour; G = "car_char" if burnt else "glass"
    drop = 0.1 if burnt else 0.0; r = 0.22 if burnt else 0.29
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.drum((sx * (W / 2 - 0.05), r, sz * (L / 2 - 0.72)), "x", r, 0.17, 8,
                   "car_char" if burnt else "tyre", "car_char" if burnt else "wheel")
    y0, yb = 0.28 - drop, 0.86 - drop
    p.box(-W / 2, W / 2, y0, yb, -L / 2, L / 2, P, ("front", "back", "left", "right"))
    z0, z1 = cab
    p.box(-W / 2, W / 2, yb - 0.02, yb, z1, L / 2, P, ("top",))             # the bonnet
    p.box(-W / 2, W / 2, yb - 0.02, yb, -L / 2, z0, P, ("top",))            # the boot
    t = 0.12; yt = H - drop                                                  # the cabin: its sides lean in to the roof
    zr0, zr1 = z0 + 0.25, z1 - 0.3
    for sx in (-1, 1):
        q = [(sx * W / 2, yb, z0), (sx * W / 2, yb, z1), (sx * (W / 2 - t), yt, zr1), (sx * (W / 2 - t), yt, zr0)]
        p.quad(q if sx > 0 else q[::-1], G, [(0, 1), (1, 1), (0.85, 0), (0.15, 0)])
    p.quad([(-W / 2, yb, z1), (W / 2, yb, z1), (W / 2 - t, yt, zr1), (-W / 2 + t, yt, zr1)], G)   # the windscreen
    p.quad([(W / 2, yb, z0), (-W / 2, yb, z0), (-W / 2 + t, yt, zr0), (W / 2 - t, yt, zr0)], G)   # the rear window
    p.quad([(-W / 2 + t, yt, zr1), (W / 2 - t, yt, zr1), (W / 2 - t, yt, zr0), (-W / 2 + t, yt, zr0)], P)  # the roof
    if not burnt:
        for sx in (-1, 1):                                                   # headlamps
            q = [(sx * (W / 2 - 0.35), 0.58, L / 2 + 0.01), (sx * (W / 2 - 0.12), 0.58, L / 2 + 0.01),
                 (sx * (W / 2 - 0.12), 0.72, L / 2 + 0.01), (sx * (W / 2 - 0.35), 0.72, L / 2 + 0.01)]
            p.quad(q if sx > 0 else q[::-1], "lamp")
        for sz in (-1, 1):                                                   # bumpers
            p.box(-W / 2, W / 2, 0.3, 0.4, sz * L / 2 - 0.04, sz * L / 2 + 0.04, "chrome", ("front", "back", "top"))
    else:
        scorch(p, W + 2.5, L + 2.5)
        p.turned(math.radians(-3), "x", (0, 0, 0))
    return p


for nm, (L, W, H, cab, what) in {"trabant": (3.56, 1.51, 1.44, (-0.95, 0.55), "Trabant 601, the GDR's commonest car, pastel blue"),
                                 "wartburg": (4.22, 1.63, 1.50, (-1.05, 0.65), "Wartburg 353, beige"),
                                 "lada": (4.07, 1.61, 1.44, (-1.0, 0.65), "Lada 2105, red")}.items():
    add("car_" + nm, car(L, W, H, nm, cab), footprint=[W, L], height=H, what=what)
    add("car_" + nm + "_wrecked", car(L, W, H, nm, cab, True), footprint=[W, L], height=H - 0.1,
        what="burnt out: black, on its rims, its glass gone")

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
