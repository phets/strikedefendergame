"""The strike game's wall-foot kit (a video game: 1985, the villages round Geisa): door steps, foundation shrubs,
climbers and weeds, each a node of assets/wallfoot/wallfoot_kit.glb in the form agreed with Rendering (2026-11-25).
Made again with assets/wallfoot/README.md.

    python assets/wallfoot/tools/build_kit.py assets/wallfoot

Every piece: its origin on the ground at the wall's foot, the wall toward -Z (the piece stands at +Z of it), +Y up,
metres. One material, `wallfoot`, alpha-tested at 0.5 and double-sided, on the atlas of build_atlas.py. On every
vertex `_WIND` (VEC2: the weight, (height over the piece's)^2, and a phase), as the trees'; on the shrubs' leaves
`_CROWN` (VEC4: the crown ellipsoid's centre and the depth in it) and normals 85 % the ellipsoid's, as agreed for the
trees. Slabs, kerbs and gravel are Rendering's (its streets' own lines); their tiling regions are in the atlas.
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "wallfoot_atlas.json"), encoding="utf-8"))["regions"]
SKIRT = -0.3


class Piece:
    def __init__(self, height=1.0):
        self.pos, self.nrm, self.uv, self.wind, self.crown, self.idx = [], [], [], [], [], []
        self.H = height; self.centre = None; self.radii = None

    def quad(self, P, region, uvs=None, phase=0.0, normals=None):
        u0, v0, u1, v1 = A[region]["uv"]
        uvs = uvs or [(0, 1), (1, 1), (1, 0), (0, 0)]
        a, b, c = (np.array(p, float) for p in P[:3])
        n = np.cross(b - a, c - a); n = n / (np.linalg.norm(n) or 1)
        base = len(self.pos)
        for k, (p, (s, t)) in enumerate(zip(P, uvs)):
            self.pos.append(tuple(p)); self.uv.append((u0 + s * (u1 - u0), v0 + t * (v1 - v0)))
            self.nrm.append(tuple(normals[k]) if normals else tuple(n))
            self.wind.append((min(1.0, max(0.0, p[1] / self.H)) ** 2, phase))
            if self.centre is not None:
                e = (np.array(p) - self.centre) / self.radii
                self.crown.append((*self.centre, float(max(0.0, min(1.0, 1 - np.linalg.norm(e))))))
        self.idx += [base, base + 1, base + 2, base, base + 2, base + 3]

    def box(self, x0, x1, y0, y1, z0, z1, region, sides, top_region=None):
        F = {"front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
             "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
             "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)]}
        for k in sides:
            self.quad(F[k], top_region if (k == "top" and top_region) else region)

    def tris(self):
        return len(self.idx) // 3


pieces, info = {}, {}


def add(name, p, **extra):
    pieces[name] = p; info[name] = {"triangles": p.tris(), **extra}


# ---- door steps: one step (1.2 m wide, 35 cm deep, 17 cm high), sandstone; two steps (1.4 m), concrete
p = Piece(0.2)
p.box(-0.6, 0.6, SKIRT, 0.17, 0.0, 0.35, "step_sandstone", ("front", "left", "right", "top"))
add("step_1", p, width=1.2, depth=0.35, height=0.17, note="sandstone, its nose worn")
p = Piece(0.4)
p.box(-0.7, 0.7, SKIRT, 0.17, 0.0, 0.60, "step_concrete", ("front", "left", "right", "top"))
p.box(-0.7, 0.7, 0.17, 0.34, 0.0, 0.30, "step_concrete", ("front", "left", "right", "top"))
add("step_2", p, width=1.4, depth=0.6, height=0.34, note="concrete, two treads of 30 cm")


# ---- foundation shrubs: cards on an ellipsoid's shell, a few stems; normals bent to the crown
def shrub(name, region, height, rx, cards, card_m, stems, seed, flat_top=0.0):
    rng = np.random.default_rng(seed)
    p = Piece(height)
    cy = height * 0.55; radii = np.array([rx, height * 0.45, rx * 0.85])
    for k in range(stems):                                             # the stems, thin boxes from the ground
        a = rng.uniform(0, 2 * math.pi); r = rx * 0.25
        x, z = math.cos(a) * r * 0.3, 0.25 + math.sin(a) * r * 0.3
        tx, tz = math.cos(a) * r, 0.25 + math.sin(a) * r
        p.quad([(x - 0.015, 0, z), (x + 0.015, 0, z), (tx + 0.01, cy, tz), (tx - 0.01, cy, tz)], "stems", phase=rng.random())
    p.centre = np.array([0.0, cy, 0.25 + 0.0]); p.radii = radii
    for k in range(cards):
        d = rng.normal(size=3); d /= np.linalg.norm(d)
        if d[1] < -0.6:
            d[1] = -d[1] * 0.5                                         # few cards underneath
        c = p.centre + d * radii * rng.uniform(0.75, 1.0)
        c[1] = min(c[1], height * (1 - flat_top * 0.1))
        s = card_m * rng.uniform(0.8, 1.2) / 2
        t1 = np.cross(d, [0, 1, 0]); t1 = t1 / (np.linalg.norm(t1) or 1)
        t2 = np.cross(d, t1)
        ang = rng.uniform(0, math.pi); u_ = t1 * math.cos(ang) + t2 * math.sin(ang); v_ = np.cross(d, u_)
        P = [c - u_ * s - v_ * s, c + u_ * s - v_ * s, c + u_ * s + v_ * s, c - u_ * s + v_ * s]
        P = [(float(q[0]), max(0.02, float(q[1])), float(q[2])) for q in P]
        nrm = []
        for q in P:                                                    # 85 % the ellipsoid's normal, 15 % the card's
            e = (np.array(q) - p.centre) / radii ** 2; e /= np.linalg.norm(e) or 1
            m = 0.85 * e + 0.15 * d; nrm.append(m / np.linalg.norm(m))
        p.quad(P, region, phase=rng.random(), normals=nrm)
    p.centre_out = p.centre
    add(name, p, height=height, radius=rx, crown={"centre": [0.0, round(cy, 3), 0.25], "radii": [round(float(v), 3) for v in radii]})


shrub("shrub_box", "leaves_box", 0.65, 0.4, 70, 0.32, 0, 51)
shrub("shrub_lilac", "leaves_lilac", 1.6, 0.8, 120, 0.55, 5, 52)
shrub("shrub_privet", "leaves_privet", 1.1, 0.55, 95, 0.42, 4, 53)


# ---- climbers: cards 2 cm off the wall (the wall's face at z = 0), the ivy a little fuller toward its foot
def climber(name, region, w, h, bulge):
    p = Piece(h)
    zs = [0.02, 0.02 + bulge, 0.02]
    p.quad([(-w / 2, 0, zs[1]), (w / 2, 0, zs[1]), (w / 2, h * 0.5, zs[0] + bulge * 0.5), (-w / 2, h * 0.5, zs[0] + bulge * 0.5)], region,
           [(0, 1), (1, 1), (1, 0.5), (0, 0.5)], phase=0.3)
    p.quad([(-w / 2, h * 0.5, zs[0] + bulge * 0.5), (w / 2, h * 0.5, zs[0] + bulge * 0.5), (w / 2, h, zs[2]), (-w / 2, h, zs[2])], region,
           [(0, 0.5), (1, 0.5), (1, 0), (0, 0)], phase=0.6)
    add(name, p, width=w, height=h)


climber("climber_ivy", "ivy", 2.0, 3.0, 0.08)
climber("climber_vine", "vine", 1.6, 2.4, 0.03)


# ---- weeds: cross cards, 0.4 m, to scatter along the walls' feet and kerbs
def weed(name, region, size):
    p = Piece(size)
    for a in (0.0, math.pi / 2):
        dx, dz = math.cos(a) * size / 2, math.sin(a) * size / 2
        p.quad([(-dx, 0, -dz), (dx, 0, dz), (dx, size, dz), (-dx, size, -dz)], region, phase=a / math.pi)
    add(name, p, height=size)


for k in ("grass", "nettle", "dandelion"):
    weed("weed_" + k, "weed_" + k, 0.4)
weed("weed_moss", "weed_moss", 0.2)

for k, p in pieces.items():
    assert p.tris() <= 400, (k, p.tris())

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
    at = {"POSITION": acc(p.pos, "VEC3", minmax=True), "NORMAL": acc(p.nrm, "VEC3"), "TEXCOORD_0": acc(p.uv, "VEC2"),
          "_WIND": acc(p.wind, "VEC2")}
    if p.crown and len(p.crown) == len(p.pos):
        at["_CROWN"] = acc(p.crown, "VEC4")
    elif p.crown:                                                      # the stems before the crown was set: depth 1
        crown = [(*p.centre, 1.0)] * (len(p.pos) - len(p.crown)) + p.crown
        at["_CROWN"] = acc(crown, "VEC4")
    meshes.append({"name": k, "primitives": [{"attributes": at, "indices": acc(p.idx, "SCALAR", 5123, 34963), "material": 0}]})
    nodes.append({"name": k, "mesh": len(meshes) - 1, "extras": info[k]})
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/wallfoot/tools/build_kit.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "wallfoot", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2},
                                                                "metallicFactor": 0.0},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True, "extras": {"weather": "wallfoot_weather.png, wallfoot_atlas.json's weathering"}}],
     "images": [{"uri": "wallfoot_albedo.png"}, {"uri": "wallfoot_normal.png"}, {"uri": "wallfoot_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "wallfoot_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
