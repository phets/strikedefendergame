"""The strike game's garden kit (a video game: 1985, the villages round Geisa): picket, post-and-rail and wire-mesh
fences and a low garden wall, each with a segment, a corner, an end and a gate, as the nodes `<type>_<piece>` of
assets/garden/garden_kit.glb (the form agreed with Rendering, 2026-11-25). Made again with assets/garden/README.md.

    python assets/garden/tools/build_kit.py assets/garden

Every segment: its origin on the ground at its start, running along +X for exactly its length, its thickness centred
on Z, +Y up, metres, the plot to -Z; plain vertical faces (Rendering shears each instance to the slope); posts and
walls reach 0.3 m below the ground. A gate is hinged at its origin. One material, `garden`, alpha-tested at 0.5 and double-sided, on the atlas of build_atlas.py
(garden_atlas.json). The pickets and the wire mesh are cards; the rest are boxes.
"""
import json, math, os, struct, sys

OUT = sys.argv[1]
ATLAS = json.load(open(os.path.join(OUT, "garden_atlas.json"), encoding="utf-8"))["regions"]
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


def add(name, p, length, height, paintable, **extra):
    pieces[name] = p; info[name] = {"length": length, "height": height, "paintable": paintable, **extra}


GATE = {"hinge": "at the origin, about +Y; the leaf opens toward -Z (into the plot)",
        "posts": "none of its own: lay the type's `_end` at the gate's origin for the hinge post; the next segment's post "
                 "takes the latch"}

# ---- picket: 2.0 m, 1.0 m; a post at x = 0, the pickets and their rails a card
p = Piece(); post(p, 0.0, 0.09, 1.08, "wood_paint"); p.card(0.045, 2.0, 0.0, 1.0, "picket")
add("picket_segment", p, 2.0, 1.0, True)
p = Piece(); post(p, 0.0, 0.12, 1.12, "wood_paint"); add("picket_corner", p, 0.0, 1.12, True)
p = Piece(); post(p, 0.0, 0.09, 1.08, "wood_paint"); add("picket_end", p, 0.0, 1.08, True)
p = Piece(); p.card(0.06, 0.95, 0.05, 1.05, "gate_picket"); brace(p, 0.10, 0.90, 0.22, 0.80, 0.07, "wood_paint")
p.box(0.89, 0.94, 0.52, 0.58, 0.0, 0.04, "concrete", sides=("front", "top", "left", "right"))      # the latch
add("picket_gate", p, 1.0, 1.05, True, **GATE)

# ---- rail: the post-and-rail fence, 2.5 m, 1.1 m, bare weathered wood
p = Piece(); post(p, 0.0, 0.14, 1.12, "wood_raw")
for y in (0.45, 0.95):
    p.box(0.07, 2.5, y - 0.05, y + 0.05, -0.11, -0.07, "wood_raw", sides=("front", "back", "top", "bottom"), along="x")
add("rail_segment", p, 2.5, 1.1, False)
p = Piece(); post(p, 0.0, 0.17, 1.15, "wood_raw"); add("rail_corner", p, 0.0, 1.15, False)
p = Piece(); post(p, 0.0, 0.14, 1.12, "wood_raw"); add("rail_end", p, 0.0, 1.12, False)
p = Piece()                                                            # a field gate, 3.0 m: four rails, two stiles, a brace
for xa, xb in ((0.08, 0.16), (2.86, 2.94)):
    p.box(xa, xb, 0.12, 1.12, -0.04, 0.04, "wood_raw", sides=("front", "back", "top", "left", "right"))
for y in (0.18, 0.48, 0.78, 1.06):
    p.box(0.16, 2.86, y - 0.045, y + 0.045, -0.03, 0.03, "wood_raw", sides=("front", "back", "top"), along="x")
brace(p, 0.2, 2.8, 0.2, 1.02, 0.09, "wood_raw")
add("rail_gate", p, 3.0, 1.12, False, **GATE)

# ---- wire: diamond mesh on concrete posts, 2.5 m, 1.2 m, the usual garden fence of the 1980s on both sides of the border
p = Piece(); post(p, 0.0, 0.10, 1.32, "concrete"); p.card(0.05, 2.5, 0.03, 1.2, "wire")
add("wire_segment", p, 2.5, 1.2, False)
p = Piece(); post(p, 0.0, 0.14, 1.36, "concrete"); add("wire_corner", p, 0.0, 1.36, False)
p = Piece(); post(p, 0.0, 0.12, 1.34, "concrete"); add("wire_end", p, 0.0, 1.34, False)
p = Piece()                                                            # a wicket of grey tube framing the mesh
for xa, xb, ya, yb, al in ((0.06, 0.10, 0.04, 1.2, "y"), (0.90, 0.94, 0.04, 1.2, "y"), (0.10, 0.90, 0.04, 0.08, "x"), (0.10, 0.90, 1.16, 1.2, "x")):
    p.box(xa, xb, ya, yb, -0.02, 0.02, "concrete", sides=("front", "back", "top", "left", "right"), along=al)
p.card(0.10, 0.90, 0.08, 1.16, "wire")
add("wire_gate", p, 1.0, 1.2, False, **GATE)

# ---- board: close boards, 2.0 m, 1.6 m, painted (Rendering: the front gardens' road side)
p = Piece(); post(p, 0.0, 0.10, 1.66, "wood_paint")
p.box(0.05, 2.0, 0.0, 1.6, -0.012, 0.012, "board", sides=("front", "back", "top"))
add("board_segment", p, 2.0, 1.6, True)
p = Piece(); post(p, 0.0, 0.13, 1.70, "wood_paint"); add("board_corner", p, 0.0, 1.70, True)
p = Piece(); post(p, 0.0, 0.10, 1.66, "wood_paint"); add("board_end", p, 0.0, 1.66, True)
p = Piece(); p.box(0.06, 0.95, 0.04, 1.6, -0.015, 0.015, "board", sides=("front", "back", "top", "left", "right"))
brace(p, 0.10, 0.91, 0.20, 1.40, 0.08, "wood_paint")
p.box(0.89, 0.94, 0.80, 0.86, 0.015, 0.05, "concrete", sides=("front", "top", "left", "right"))      # the latch
add("board_gate", p, 1.0, 1.6, True, **GATE)

# ---- wall: a low garden wall, 2.0 m, 0.8 m tall, 0.35 m thick; render over a rubble foot, a stone cap
TOP, CAP, T = 0.72, 0.8, 0.175
t_top = 1 - (TOP + 0.3) / 1.5                                         # the face's top in the wall region (its foot at 0)
p = Piece()
p.quad([(0, SKIRT, T), (2.0, SKIRT, T), (2.0, TOP, T), (0, TOP, T)], "wall", [(0, 1), (1, 1), (1, t_top), (0, t_top)])
p.quad([(2.0, SKIRT, -T), (0, SKIRT, -T), (0, TOP, -T), (2.0, TOP, -T)], "wall", [(0, 1), (1, 1), (1, t_top), (0, t_top)])
p.box(0.0, 2.0, TOP, CAP, -T - 0.03, T + 0.03, "cap", sides=("front", "back", "top", "bottom"), along="x")
add("wall_segment", p, 2.0, CAP, False, thickness=0.35)


def pier(p, w, top):
    p.box(-w / 2, w / 2, SKIRT, top, -w / 2, w / 2, "wall_end", sides=("front", "back", "left", "right"))
    p.box(-w / 2 - 0.03, w / 2 + 0.03, top, top + 0.09, -w / 2 - 0.03, w / 2 + 0.03, "cap", sides=("front", "back", "left", "right", "top", "bottom"), along="x")


p = Piece(); pier(p, 0.45, 0.88); add("wall_corner", p, 0.0, 0.97, False, thickness=0.45)
p = Piece(); pier(p, 0.40, 0.88); add("wall_end", p, 0.0, 0.97, False, thickness=0.40)
p = Piece(); p.box(0.22, 1.0, 0.04, 0.9, -0.02, 0.02, "board", sides=("front", "back", "top", "left", "right"))   # a board door between piers
add("wall_gate", p, 1.0, 0.9, True, **GATE, note="laid between two `wall_end` piers; its leaf starts clear of the hinge pier")

for k, p in pieces.items():
    info[k]["triangles"] = p.tris()
    limit = 120 if k.endswith("gate") or k.startswith("wall") else 60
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
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/garden/tools/build_kit.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "garden", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2},
                                                             "metallicFactor": 0.0},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True,
                    "extras": {"weather": "garden_weather.png, garden_atlas.json's weathering", "paintMask": "garden_orm.png's B (metalness unused, metallicFactor 0): 1 where Rendering tints per instance"}}],
     "images": [{"uri": "garden_albedo.png"}, {"uri": "garden_normal.png"}, {"uri": "garden_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "garden_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
