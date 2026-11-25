"""The strike game's fence kit (a video game: 1985, the villages round Geisa): fences, a garden wall, two gates and a
lone post, each a node of assets/fences/kit.glb in Rendering's format (its brief of 2026-11-25). Made again with
assets/fences/README.md.

    python assets/fences/tools/build_kit.py assets/fences

Every segment: its origin on the ground at its start, running along +X for exactly its length, its thickness centred
on Z, +Y up, metres; plain vertical faces (Rendering shears each instance to the slope); posts and walls reach 0.3 m
below the ground. One material, `fence`, alpha-tested at 0.5 and double-sided, on the atlas of build_atlas.py
(atlas.json). The pickets and the wire mesh are cards; the rest are boxes.
"""
import json, math, os, struct, sys

OUT = sys.argv[1]
ATLAS = json.load(open(os.path.join(OUT, "atlas.json"), encoding="utf-8"))["regions"]
SKIRT = -0.3


class Piece:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.idx = [], [], [], []

    def quad(self, P, region, uvs=None):
        """A quad (four corners in order) on an atlas region; `uvs` its corners' place in the region (0 to 1, from the
        region's top-left), the whole region by default."""
        u0, v0, u1, v1 = ATLAS[region]["uv"]
        uvs = uvs or [(0, 1), (1, 1), (1, 0), (0, 0)]
        a, b, c = P[0], P[1], P[2]
        e1 = [b[i] - a[i] for i in range(3)]; e2 = [c[i] - a[i] for i in range(3)]
        n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
        l = math.sqrt(sum(x * x for x in n)) or 1; n = [x / l for x in n]
        base = len(self.pos)
        for p, (s, t) in zip(P, uvs):
            self.pos.append(p); self.nrm.append(n); self.uv.append((u0 + s * (u1 - u0), v0 + t * (v1 - v0)))
        self.idx += [base, base + 1, base + 2, base, base + 2, base + 3]

    def box(self, x0, x1, y0, y1, z0, z1, region, sides=("front", "back", "left", "right", "top"), along="y"):
        """A box; each face mapped on the whole region, its grain (the region's height) along `along`."""
        F = {
            "front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
            "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
            "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
            "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
            "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
            "bottom": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
        }
        for k in sides:
            uvs = None
            if along == "x" and k in ("front", "back", "top", "bottom"):
                uvs = [(1, 1), (1, 0), (0, 0), (0, 1)]                    # the region turned: its height along x
            self.quad(F[k], region, uvs)

    def card(self, x0, x1, y0, y1, region, s0=0.0, s1=1.0):
        """A double-sided card in the plane z = 0, on part of a region (s0..s1 across it)."""
        self.quad([(x0, y0, 0.0), (x1, y0, 0.0), (x1, y1, 0.0), (x0, y1, 0.0)], region, [(s0, 1), (s1, 1), (s1, 0), (s0, 0)])

    def tris(self):
        return len(self.idx) // 3


def post(p, x, w, top, region):
    p.box(x - w / 2, x + w / 2, SKIRT, top, -w / 2, w / 2, region)


def brace(p, x0, x1, y0, y1, t, region):
    """A diagonal brace from (x0, y0) to (x1, y1), t thick, a box turned in the XY plane."""
    dx, dy = x1 - x0, y1 - y0; L = math.hypot(dx, dy); ux, uy = dx / L, dy / L; nx, ny = -uy * t / 2, ux * t / 2
    z0, z1 = -0.035, -0.005
    for z, rev in ((z1, False), (z0, True)):
        P = [(x0 - nx, y0 - ny, z), (x1 - nx, y1 - ny, z), (x1 + nx, y1 + ny, z), (x0 + nx, y0 + ny, z)]
        p.quad(P[::-1] if rev else P, region, [(1, 1), (1, 0), (0, 0), (0, 1)])


pieces, info = {}, {}

# the picket fence: 2.0 m, 1.0 m; its post at x = 0, the pickets and their rails a card
p = Piece(); post(p, 0.0, 0.09, 1.08, "wood_paint"); p.card(0.045, 2.0, 0.0, 1.0, "picket")
pieces["fence_picket"] = p; info["fence_picket"] = {"length": 2.0, "height": 1.0, "paintable": True}

# the wire mesh on concrete posts: 2.5 m, 1.2 m, the usual garden fence of the 1980s on both sides of the border
p = Piece(); post(p, 0.0, 0.10, 1.32, "concrete"); p.card(0.05, 2.5, 0.03, 1.2, "wire")
pieces["fence_wire"] = p; info["fence_wire"] = {"length": 2.5, "height": 1.2, "paintable": False}

# close boards: 2.0 m, 1.6 m
p = Piece(); post(p, 0.0, 0.10, 1.66, "wood_paint")
p.box(0.05, 2.0, 0.0, 1.6, -0.012, 0.012, "board", sides=("front", "back", "top"))
pieces["fence_board"] = p; info["fence_board"] = {"length": 2.0, "height": 1.6, "paintable": True}

# the two-rail pasture fence: 3.0 m, 1.1 m, bare weathered wood
p = Piece(); post(p, 0.0, 0.14, 1.12, "wood_raw")
for y in (0.45, 0.95):
    p.box(0.07, 3.0, y - 0.05, y + 0.05, -0.11, -0.07, "wood_raw", sides=("front", "back", "top", "bottom"), along="x")
pieces["fence_rail"] = p; info["fence_rail"] = {"length": 3.0, "height": 1.1, "paintable": False}

# the garden wall: 2.0 m, 1.2 m, 0.4 m thick; rendered over a rubble foot, a stone cap overhanging 3 cm
p = Piece()
p.quad([(0, SKIRT, 0.2), (2.0, SKIRT, 0.2), (2.0, 1.12, 0.2), (0, 1.12, 0.2)], "wall", [(0, 1), (1, 1), (1, 0.08), (0, 0.08)])
p.quad([(2.0, SKIRT, -0.2), (0, SKIRT, -0.2), (0, 1.12, -0.2), (2.0, 1.12, -0.2)], "wall", [(0, 1), (1, 1), (1, 0.08), (0, 0.08)])
for x, zs in ((0.0, (-0.2, 0.2)), (2.0, (0.2, -0.2))):
    p.quad([(x, SKIRT, zs[0]), (x, SKIRT, zs[1]), (x, 1.12, zs[1]), (x, 1.12, zs[0])], "wall_end", [(0, 1), (1, 1), (1, 0.08), (0, 0.08)])
p.box(0.0, 2.0, 1.12, 1.2, -0.23, 0.23, "cap", sides=("front", "back", "top", "left", "right", "bottom"), along="x")
pieces["wall_garden"] = p; info["wall_garden"] = {"length": 2.0, "height": 1.2, "thickness": 0.4, "paintable": False}

# the garden wicket: 1.0 m, its hinge post at x = 0, the leaf a picket card with a Z brace
p = Piece(); post(p, 0.0, 0.10, 1.12, "wood_paint")
p.card(0.07, 0.97, 0.05, 1.05, "gate_picket")
brace(p, 0.10, 0.92, 0.22, 0.80, 0.07, "wood_paint")
p.box(0.90, 0.95, 0.52, 0.58, 0.0, 0.04, "concrete", sides=("front", "top", "left", "right"))     # the latch
pieces["gate_garden"] = p; info["gate_garden"] = {"length": 1.0, "height": 1.05, "paintable": True}

# the drive gate: 3.0 m, two leaves closed, stout posts at both ends
p = Piece(); post(p, 0.0, 0.16, 1.25, "wood_paint"); post(p, 3.0, 0.16, 1.25, "wood_paint")
for xa, xb in ((0.09, 1.49), (1.51, 2.91)):
    p.card(xa, xb, 0.06, 1.1, "picket", 0.0, 0.7)
    for y in (0.22, 0.88):
        p.box(xa, xb, y - 0.05, y + 0.05, -0.045, -0.005, "wood_paint", sides=("front", "back", "top"), along="x")
    brace(p, xa + 0.05, xb - 0.05, 0.27, 0.83, 0.08, "wood_paint")
pieces["gate_drive"] = p; info["gate_drive"] = {"length": 3.0, "height": 1.1, "paintable": True}

# a lone post to close a run
p = Piece(); post(p, 0.0, 0.10, 1.25, "wood_paint")
pieces["post"] = p; info["post"] = {"length": 0.0, "height": 1.25, "paintable": True}

for k, p in pieces.items():
    info[k]["triangles"] = p.tris()
    limit = 120 if k.startswith("gate") else 60
    assert p.tris() <= limit, (k, p.tris())

# ---- the glTF binary
chunks, views, accessors, off = [], [], [], 0


def acc(vals, comps, typ, kind=5126, target=34962, minmax=False):
    global off
    flat = [x for v in vals for x in (v if isinstance(v, (tuple, list)) else (v,))]
    fmt = {5126: "f", 5123: "H"}[kind]
    buf = struct.pack(f"<{len(flat)}{fmt}", *flat); pad = (4 - len(buf) % 4) % 4
    views.append({"buffer": 0, "byteOffset": off, "byteLength": len(buf), "target": target}); chunks.append(buf + b"\0" * pad); off += len(buf) + pad
    a = {"bufferView": len(views) - 1, "componentType": kind, "count": len(vals), "type": typ}
    if minmax:
        a["min"] = [min(v[i] for v in vals) for i in range(3)]; a["max"] = [max(v[i] for v in vals) for i in range(3)]
    accessors.append(a); return len(accessors) - 1


meshes, nodes = [], []
for k, p in pieces.items():
    prim = {"attributes": {"POSITION": acc(p.pos, 3, "VEC3", minmax=True), "NORMAL": acc(p.nrm, 3, "VEC3"),
                           "TEXCOORD_0": acc(p.uv, 2, "VEC2")},
            "indices": acc(p.idx, 1, "SCALAR", 5123, 34963), "material": 0}
    meshes.append({"name": k, "primitives": [prim]})
    nodes.append({"name": k, "mesh": len(meshes) - 1, "extras": info[k]})
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/fences/tools/build_kit.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "fence", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2},
                                                             "metallicFactor": 0.0},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True,
                    "extras": {"paintMask": "fence_orm.png's B (metalness unused, metallicFactor 0): 1 where Rendering tints per instance"}}],
     "images": [{"uri": "fence_albedo.png"}, {"uri": "fence_normal.png"}, {"uri": "fence_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
