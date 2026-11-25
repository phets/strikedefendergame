"""The strike game's yard kit (a video game: 1985, the villages round Geisa): the clutter of a village garden for
Rendering's rule-based gardens. A garden shed, a woodpile, a hand cart, a washing line with laundry, a rabbit hutch
and a water butt, each a node of assets/yard/yard_kit.glb in the wall-foot kit's form. Made again with
assets/yard/README.md.

    python assets/yard/tools/build_kit.py assets/yard

Every piece: its origin on the ground at its footprint's middle, its front toward +Z, +Y up, metres. One material,
`yard`, alpha-tested at 0.5 and double-sided, on the atlas of build_atlas.py; `_WIND` (VEC2) on every vertex, for the
laundry (the rest 0).
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "yard_atlas.json"), encoding="utf-8"))["regions"]


class Piece:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.wind, self.idx = [], [], [], [], []

    def quad(self, P, region, uvs=None, wind=None):
        u0, v0, u1, v1 = A[region]["uv"]
        uvs = uvs or [(0, 1), (1, 1), (1, 0), (0, 0)]
        a, b, c = (np.array(p, float) for p in P[:3])
        n = np.cross(b - a, c - a); n = n / (np.linalg.norm(n) or 1)
        base = len(self.pos)
        for k, (p, (s, t)) in enumerate(zip(P, uvs)):
            self.pos.append(tuple(float(x) for x in p)); self.nrm.append(tuple(n)); self.uv.append((u0 + s * (u1 - u0), v0 + t * (v1 - v0)))
            self.wind.append(wind[k] if wind else (0.0, 0.0))
        self.idx += [base, base + 1, base + 2, base, base + 2, base + 3]

    def tri(self, P, region, uvs):
        self.quad([P[0], P[1], P[2], P[2]], region, [uvs[0], uvs[1], uvs[2], uvs[2]])
        self.idx = self.idx[:-3]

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
        """A thin square beam from p0 to p1."""
        p0, p1 = np.array(p0, float), np.array(p1, float); d = p1 - p0; d /= np.linalg.norm(d)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        c = [u * t / 2 + v * t / 2, -u * t / 2 + v * t / 2, -u * t / 2 - v * t / 2, u * t / 2 - v * t / 2]
        for k in range(4):
            self.quad([p0 + c[k], p0 + c[(k + 1) % 4], p1 + c[(k + 1) % 4], p1 + c[k]], region)

    def tris(self):
        return len(self.idx) // 3


pieces, info = {}, {}


def add(name, p, **extra):
    pieces[name] = p; info[name] = {"triangles": p.tris(), **extra}


# ---- the garden shed: 2.5 x 2.0 m, boards, a pent roof of felt falling to the back, a door and a small window
p = Piece(); L, D, HF, HB, O = 2.5, 2.0, 2.15, 1.85, 0.15
x0, x1, z0, z1 = -L / 2, L / 2, -D / 2, D / 2
p.quad([(x0, -0.05, z1), (x1, -0.05, z1), (x1, HF, z1), (x0, HF, z1)], "shed_wall", [(0, 1), (1, 1), (1, 0), (0, 0)])
p.quad([(x1, -0.05, z0), (x0, -0.05, z0), (x0, HB, z0), (x1, HB, z0)], "shed_wall", [(0, 1), (1, 1), (1, 0.08), (0, 0.08)])
for xs, za, zb in ((x0, z0, z1), (x1, z1, z0)):
    ha, hb = (HB, HF) if za == z0 else (HF, HB)
    p.quad([(xs, -0.05, za), (xs, -0.05, zb), (xs, hb, zb), (xs, ha, za)], "shed_wall", [(0, 1), (0.8, 1), (0.8, 1 - hb / 2.1), (0, 1 - ha / 2.1)])
p.quad([(x0 - O, HF + 0.03, z1 + O), (x1 + O, HF + 0.03, z1 + O), (x1 + O, HB + 0.03, z0 - O), (x0 - O, HB + 0.03, z0 - O)], "felt")
p.quad([(x0 - O, HF - 0.05, z1 + O), (x1 + O, HF - 0.05, z1 + O), (x1 + O, HF + 0.03, z1 + O), (x0 - O, HF - 0.05 + 0.08, z1 + O)], "felt")
p.quad([(0.15, 0.0, z1 + 0.012), (0.95, 0.0, z1 + 0.012), (0.95, 1.8, z1 + 0.012), (0.15, 1.8, z1 + 0.012)], "shed_door")
p.quad([(x1 + 0.01, 1.2, 0.2), (x1 + 0.01, 1.2, -0.3), (x1 + 0.01, 1.6, -0.3), (x1 + 0.01, 1.6, 0.2)], "shed_window")
add("shed", p, footprint=[L, D], height=HF + 0.03)

# ---- the woodpile: 1.5 m of split logs, 1.0 m high, 0.5 m deep, a few boards over it
p = Piece()
p.box(-0.75, 0.75, 0.0, 1.0, -0.25, 0.25, "logs_face", ("front", "back", "left", "right", "top"),
      regions={"left": "bark", "right": "bark", "top": "bark"})
p.box(-0.82, 0.82, 1.0, 1.04, -0.32, 0.32, "cart_boards", ("top", "front", "back", "left", "right"))
add("woodpile", p, footprint=[1.5, 0.5], height=1.04)

# ---- the hand cart: a box of boards on two spoked wheels, its handle forward
p = Piece(); bx0, bx1, bz0, bz1, by0, by1 = -0.3, 0.3, -0.55, 0.55, 0.42, 0.72
for side in ("front", "back", "left", "right"):
    p.box(bx0, bx1, by0, by1, bz0, bz1, "cart_boards", (side,))
p.box(bx0, bx1, by0, by0 + 0.03, bz0, bz1, "cart_boards", ("top",))     # its floor
for xs in (-0.36, 0.36):                                               # its wheels: cards either side
    p.quad([(xs, 0.0, -0.3), (xs, 0.0, 0.3), (xs, 0.6, 0.3), (xs, 0.6, -0.3)], "cart_wheel")
p.beam((-0.38, 0.3, 0.0), (0.38, 0.3, 0.0), 0.04, "iron")
p.beam((0.0, 0.5, bz1), (0.0, 0.85, bz1 + 0.75), 0.05, "cart_boards")
p.beam((-0.22, 0.85, bz1 + 0.75), (0.22, 0.85, bz1 + 0.75), 0.04, "cart_boards")
add("hand_cart", p, footprint=[0.75, 1.9], height=0.85)

# ---- the washing line: two iron T-posts 4 m apart, the line with its laundry stirring in the wind
p = Piece()
for xs in (-2.1, 2.1):
    p.beam((xs, -0.3, 0.0), (xs, 1.95, 0.0), 0.05, "iron")
    p.beam((xs, 1.92, -0.35), (xs, 1.92, 0.35), 0.04, "iron")
wind = lambda y: (min(1.0, (1.9 - y) / 1.0) ** 1.5, 0.37)
for z in (-0.3, 0.3):
    P = [(-2.0, 0.9, z), (2.0, 0.9, z), (2.0, 1.9, z), (-2.0, 1.9, z)]
    p.quad(P, "laundry", wind=[wind(q[1]) for q in P])
add("washing_line", p, footprint=[4.3, 0.7], height=1.95, note="two lines, 0.6 m apart")

# ---- the rabbit hutch: a box of boards on legs, its mesh front, a felt lid falling to the back
p = Piece(); hx0, hx1, hz0, hz1, hy0, hy1 = -0.6, 0.6, -0.3, 0.3, 0.4, 1.0
p.box(hx0, hx1, hy0, hy1, hz0, hz1, "hutch_boards", ("back", "left", "right", "bottom"))
p.quad([(hx0, hy0, hz1), (0.0, hy0, hz1), (0.0, hy1, hz1), (hx0, hy1, hz1)], "hutch_boards")
p.quad([(0.02, hy0 + 0.05, hz1 + 0.01), (hx1 - 0.02, hy0 + 0.05, hz1 + 0.01), (hx1 - 0.02, hy1 - 0.05, hz1 + 0.01), (0.02, hy1 - 0.05, hz1 + 0.01)], "hutch_mesh")
p.quad([(hx0 - 0.05, hy1 + 0.06, hz1 + 0.08), (hx1 + 0.05, hy1 + 0.06, hz1 + 0.08), (hx1 + 0.05, hy1 - 0.04, hz0 - 0.08), (hx0 - 0.05, hy1 - 0.04, hz0 - 0.08)], "felt")
for xs in (hx0 + 0.05, hx1 - 0.05):
    for zs in (hz0 + 0.05, hz1 - 0.05):
        p.beam((xs, 0.0, zs), (xs, hy0, zs), 0.05, "hutch_boards")
add("rabbit_hutch", p, footprint=[1.2, 0.6], height=1.06)

# ---- the water butt: a ribbed green plastic butt, 0.6 m across, 0.9 m tall, its lid
p = Piece(); n = 12; R, Hb = 0.3, 0.9
ring = [(R * math.cos(2 * math.pi * k / n), R * math.sin(2 * math.pi * k / n)) for k in range(n)]
for k in range(n):
    (xa, za), (xb, zb) = ring[k], ring[(k + 1) % n]
    p.quad([(xa, 0.0, za), (xb, 0.0, zb), (xb * 1.06, Hb, zb * 1.06), (xa * 1.06, Hb, za * 1.06)], "butt",
           [(k / n, 1), ((k + 1) / n, 1), ((k + 1) / n, 0), (k / n, 0)])
lid = [(x * 1.1, Hb + 0.02, z * 1.1) for x, z in ring]
for k in range(1, n - 1):
    p.tri([lid[0], lid[k + 1], lid[k]], "butt_lid", [(0.5, 0.5), (0.5 + 0.5 * math.cos(2 * math.pi * (k + 1) / n), 0.5 + 0.5 * math.sin(2 * math.pi * (k + 1) / n)),
                                                     (0.5 + 0.5 * math.cos(2 * math.pi * k / n), 0.5 + 0.5 * math.sin(2 * math.pi * k / n))])
add("water_butt", p, footprint=[0.66, 0.66], height=Hb + 0.02)

for k, p in pieces.items():
    assert p.tris() <= 200, (k, p.tris())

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
    at = {"POSITION": acc(p.pos, "VEC3", minmax=True), "NORMAL": acc(p.nrm, "VEC3"), "TEXCOORD_0": acc(p.uv, "VEC2"), "_WIND": acc(p.wind, "VEC2")}
    meshes.append({"name": k, "primitives": [{"attributes": at, "indices": acc(p.idx, "SCALAR", 5123, 34963), "material": 0}]})
    nodes.append({"name": k, "mesh": len(meshes) - 1, "extras": info[k]})
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/yard/tools/build_kit.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "yard", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True, "extras": {"weather": "yard_weather.png, yard_atlas.json's weathering"}}],
     "images": [{"uri": "yard_albedo.png"}, {"uri": "yard_normal.png"}, {"uri": "yard_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "yard_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
