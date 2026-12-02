"""The strike game's forest and roads kit (a video game: 1985, the forests and roads round Geisa and in the Harz):
the props of the woods and the roads through them, each whole and wrecked (its cheap damaged state, swapped in where a
strike lands), as nodes of assets/props/forest/forest_kit.glb in the yard kit's form. Made again with
assets/props/forest/README.md.

    python assets/props/forest/tools/build_forest.py assets/props/forest

Every piece: its origin on the ground at its footprint's middle (a guard rail's segment: at its first post, running
along +X), its front toward +Z (the road), +Y up, metres. One material, `forest`, alpha-tested at 0.5 (the scorched
ground's soft edge) and double-sided, on the atlas of paint_forest.py. A wrecked piece is `<piece>_wrecked`, on the
same footprint, so the swap needs no other placing.

@module
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "forest_atlas.json"), encoding="utf-8"))["regions"]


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


def scorch(p, w, d, at=(0, 0)):
    """The burnt ground under a wreck: an `w` x `d` m card just above the ground (alpha-tested, soft-edged)."""
    x, z = at
    p.quad([(x - w / 2, 0.02, z + d / 2), (x + w / 2, 0.02, z + d / 2), (x + w / 2, 0.02, z - d / 2), (x - w / 2, 0.02, z - d / 2)], "ash")


def pile(wrecked):
    """A roadside pile of felled spruce: 5 m logs along X, a trapezoid 2.6 m deep at the foot, 1.5 m high, the logs'
    ends on its two short faces (the picture at half scale: logs 15-35 cm across); wrecked: the pile thrown down, logs
    rolled out, some burnt."""
    p = Piece(); L = 5.0
    if not wrecked:
        Hb, Db, Dt = 1.5, 2.6, 1.3
        ring = [(-Db / 2, 0.0), (Db / 2, 0.0), (Dt / 2, Hb), (-Dt / 2, Hb)]   # (z, y) round the section
        for sx in (-1, 1):
            P = [(sx * L / 2, y, z) for z, y in ring]
            U = [((z + Db / 2) / Db * 0.9, 1 - y / Hb * 0.55) for z, y in ring]
            p.poly(P if sx > 0 else P[::-1], "logs_face", U if sx > 0 else U[::-1])
        for k in range(4):
            (za, ya), (zb, yb) = ring[k], ring[(k + 1) % 4]
            if ya == 0 and yb == 0:
                continue
            p.quad([(L / 2, ya, za), (L / 2, yb, zb), (-L / 2, yb, zb), (-L / 2, ya, za)], "pile_side",
                   [(1, 1 - ya / Hb), (1, 1 - yb / Hb), (0, 1 - yb / Hb), (0, 1 - ya / Hb)] if yb != ya else
                   [(1, 0.5 + za / Db), (1, 0.5 + zb / Db), (0, 0.5 + zb / Db), (0, 0.5 + za / Db)])   # (the top: logs side by side)
        return p
    Hb, Db, Dt = 0.6, 3.2, 2.0
    ring = [(-Db / 2, 0.0), (Db / 2, 0.0), (Dt / 2, Hb), (-Dt / 2, Hb)]
    for sx in (-1, 1):
        P = [(sx * L / 2, y, z) for z, y in ring]
        U = [((z + Db / 2) / Db * 0.9, 1 - y / Hb * 0.25) for z, y in ring]
        p.poly(P if sx > 0 else P[::-1], "wood_char" if sx > 0 else "logs_face", U if sx > 0 else U[::-1])
    for k in range(4):
        (za, ya), (zb, yb) = ring[k], ring[(k + 1) % 4]
        if ya == 0 and yb == 0:
            continue
        p.quad([(L / 2, ya, za), (L / 2, yb, zb), (-L / 2, yb, zb), (-L / 2, ya, za)], "wood_char" if k == 2 else "pile_side",
               [(1, 1 - ya / 1.5), (1, 1 - yb / 1.5), (0, 1 - yb / 1.5), (0, 1 - ya / 1.5)])
    for x, z, a, burnt in ((-0.6, 2.2, 0.15, False), (0.4, 2.8, -0.1, True), (1.0, -2.3, 0.3, False), (-1.2, -2.9, -0.25, True)):
        s = len(p.pos); p.drum((x, 0.15, z), "x", 0.15, 5.0, 6, "wood_char" if burnt else "log_side", "wood_char" if burnt else "logs_face")
        p.turned(a, "y", (x, 0, z), s)
    scorch(p, 6.0, 6.0, (0.5, 0.4))
    return p


add("log_pile", pile(False), footprint=[5.0, 2.6], height=1.5, what="a roadside pile of felled spruce, 5 m logs, their ends on the short faces")
add("log_pile_wrecked", pile(True), footprint=[5.0, 2.6], height=0.6, what="thrown down, logs rolled out, some burnt")


def stand(wrecked):
    """A hunting stand (a Hochsitz): four legs splayed to a platform at 3.5 m, a closed hide of grey boards 1.4 m square
    with a pent roof and its open front window, a ladder at the front; wrecked: the legs broken, the hide fallen and
    lying on its side, a leg and the ladder beside it."""
    p = Piece(); Hp = 3.5; w = 0.7
    if not wrecked:
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.beam((sx * 1.0, -0.2, sz * 1.0), (sx * w, Hp, sz * w), 0.12, "bark")
        p.box(-w - 0.05, w + 0.05, Hp - 0.08, Hp, -w - 0.05, w + 0.05, "boards", ("top", "front", "back", "left", "right", "bottom"))
        cab_y0 = Hp
    else:
        scorch(p, 4.0, 4.0)
        p.beam((-1.0, -0.2, -1.0), (-0.8, 1.1, -0.8), 0.12, "bark"); p.beam((1.0, -0.2, -1.0), (0.85, 0.8, -0.85), 0.12, "bark")
        p.beam((-1.6, 0.07, 1.2), (1.6, 0.07, 1.9), 0.12, "bark")         # a leg thrown down
        cab_y0 = 0.0
    s = len(p.pos)
    y0 = cab_y0; y1, y2 = y0 + 1.6, y0 + 1.9
    p.box(-w, w, y0, y1, -w, w, "boards_grey", ("back", "left", "right"))
    p.box(-w, w, y0, y0 + 0.9, w - 0.01, w, "boards_grey", ("front",))       # the front: open above 0.9 m
    p.quad([(-w - 0.15, y2, w + 0.25), (w + 0.15, y2, w + 0.25), (w + 0.15, y1, -w - 0.2), (-w - 0.15, y1, -w - 0.2)], "boards")
    for sx in (-1, 1):                                                   # the gable's triangles under the pent roof
        q = [(sx * w, y1, -w), (sx * w, y1, w), (sx * w, y2, w)]
        p.poly(q if sx > 0 else q[::-1], "boards_grey", [(0, 1), (1, 1), (1, 0.8)] if sx > 0 else [(1, 0.8), (1, 1), (0, 1)])
    if wrecked:
        p.turned(math.radians(80), "z", (w, 0, 0), s)
        for i in range(s, len(p.pos)):
            x, y, z = p.pos[i]; p.pos[i] = (x + 0.9, y + 0.7, z)
        p.beam((-1.6, 0.06, -1.6), (0.6, 0.06, -2.4), 0.08, "bark")       # the ladder lying
    else:
        p.beam((-0.25, -0.1, 1.9), (-0.25, Hp, w + 0.05), 0.07, "bark"); p.beam((0.25, -0.1, 1.9), (0.25, Hp, w + 0.05), 0.07, "bark")
        for k in range(1, 9):                                            # its rungs
            t = k / 9; y = -0.1 + t * (Hp + 0.1); z = 1.9 + t * (w + 0.05 - 1.9)
            p.beam((-0.25, y, z), (0.25, y, z), 0.04, "bark")
    return p


add("hunting_stand", stand(False), footprint=[2.2, 3.0], height=5.4, what="a hunting stand: legs splayed to a closed hide of grey boards at 3.5 m, its ladder at the front")
add("hunting_stand_wrecked", stand(True), footprint=[2.2, 3.0], height=1.6, what="its legs broken, the hide fallen on its side, a leg and the ladder beside it")


def km(wrecked):
    """A kilometre post at the road's edge: white, a black band at its top, its number; wrecked: snapped, lying."""
    p = Piece()
    if not wrecked:
        p.box(-0.12, 0.12, -0.2, 0.8, -0.06, 0.06, "km_post", ("front", "back", "left", "right", "top")); return p
    p.box(-0.12, 0.12, -0.2, 0.15, -0.06, 0.06, "km_post", ("front", "back", "left", "right", "top"))
    s = len(p.pos); p.box(-0.12, 0.12, 0.0, 0.65, -0.06, 0.06, "km_post", ("front", "back", "left", "right", "top"))
    p.turned(math.radians(85), "x", (0, 0, 0.06), s)
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 0.2, y + 0.06, z + 0.1)
    return p


add("km_post", km(False), footprint=[0.24, 0.12], height=0.8, what="a kilometre post at the road's edge, white, its black band and number")
add("km_post_wrecked", km(True), footprint=[0.24, 0.12], height=0.15, what="snapped, lying beside its stump")


def rail(bent):
    """A 4 m guard rail segment from x = 0 along +X: its steel W-beam at 0.45-0.75 m on posts at x = 0 and 2, the road
    toward +Z; bent: the beam stove in and down in its middle, the middle post knocked flat."""
    p = Piece(); L = 4.0; n = 8
    def at(t):                                                           # the beam's front line at t along it
        if not bent:
            return 0.0, 0.0
        d = math.sin(math.pi * t) ** 2
        return -0.55 * d, -0.35 * d
    for k in range(n):
        ta, tb = k / n, (k + 1) / n
        (za, da), (zb, db) = at(ta), at(tb)
        q = [(ta * L, 0.45 + da, 0.12 + za), (tb * L, 0.45 + db, 0.12 + zb), (tb * L, 0.75 + db, 0.12 + zb), (ta * L, 0.75 + da, 0.12 + za)]
        p.quad(q, "rail", [(ta, 1), (tb, 1), (tb, 0), (ta, 0)])
    p.beam((0.0, -0.4, 0.0), (0.0, 0.72, 0.0), 0.1, "steel")
    if bent:
        p.beam((2.0, 0.05, -0.2), (2.0, 0.05, -1.2), 0.1, "steel_char")
    else:
        p.beam((2.0, -0.4, 0.0), (2.0, 0.72, 0.0), 0.1, "steel")
    return p


add("guard_rail", rail(False), footprint=[4.0, 0.25], height=0.75, length=4.0, what="a 4 m guard rail segment, its W-beam on posts at x = 0 and 2, the road toward +Z")
add("guard_rail_wrecked", rail(True), footprint=[4.0, 0.25], height=0.75, length=4.0, what="stove in and down in its middle, the middle post knocked flat")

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
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/props/forest/tools/build_forest.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "forest", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True}],
     "images": [{"uri": "forest_albedo.png"}, {"uri": "forest_normal.png"}, {"uri": "forest_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "forest_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
