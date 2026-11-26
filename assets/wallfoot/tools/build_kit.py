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


# ---- foundation shrubs: crowns of several lumps (an irregular outline, not a ball), small leaf cards densest at the
# surface; each card's normal 85 % the normal of the lump it sits on, 15 % its own, as the trees' crowns
def shrub(name, region, lumps, cards, card_m, stems, seed, core=0):
    """`lumps`: (centre x, y, z, radii x, y, z) of each lump; `stems`: (foot, top) pairs drawn as thin cards."""
    rng = np.random.default_rng(seed)
    L = [(np.array(l_[:3], float), np.array(l_[3:], float)) for l_ in lumps]
    height = max(c[1] + r[1] for c, r in L)
    p = Piece(height)
    for foot, top in stems:                                            # the stems, seen through the open crowns
        f, t_ = np.array(foot, float), np.array(top, float)
        side = np.cross(t_ - f, [0, 0, 1]); side = side / (np.linalg.norm(side) or 1) * 0.018
        p.quad([f - side, f + side, t_ + side * 0.6, t_ - side * 0.6], "stems", phase=rng.random())
    lo = np.min([c - r for c, r in L], axis=0); hi = np.max([c + r for c, r in L], axis=0)
    p.centre = (lo + hi) / 2; p.radii = (hi - lo) / 2
    vol = np.array([r.prod() for c, r in L]); vol = vol / vol.sum()
    for k in range(cards):
        i = rng.choice(len(L), p=vol); c0, r0 = L[i]
        d = rng.normal(size=3); d /= np.linalg.norm(d)
        c = c0 + d * r0 * rng.uniform(0.7, 1.0) ** 0.5                  # most cards near the lump's surface
        c[1] = max(c[1], 0.04)
        s = card_m * rng.uniform(0.75, 1.25) / 2
        t1 = np.cross(d, [0, 1, 0]); t1 = t1 / (np.linalg.norm(t1) or 1); t2 = np.cross(d, t1)
        ang = rng.uniform(0, math.pi); u_ = t1 * math.cos(ang) + t2 * math.sin(ang); v_ = np.cross(d, u_)
        P = [c - u_ * s - v_ * s, c + u_ * s - v_ * s, c + u_ * s + v_ * s, c - u_ * s + v_ * s]
        P = [(float(q[0]), max(0.0, float(q[1])), float(q[2])) for q in P]
        nrm = []
        for q in P:
            e = (np.array(q) - c0) / r0 ** 2; e /= np.linalg.norm(e) or 1
            m = 0.85 * e + 0.15 * d; nrm.append(m / np.linalg.norm(m))
        p.quad(P, region, phase=rng.random(), normals=nrm)
    for k in range(core):                                              # the inside: dark cards that close the crown
        i = rng.choice(len(L), p=vol); c0, r0 = L[i]
        d = rng.normal(size=3); d /= np.linalg.norm(d)
        c = c0 + d * r0 * rng.uniform(0.15, 0.6); c[1] = max(c[1], 0.05)
        s = card_m * 1.6 * rng.uniform(0.8, 1.2) / 2
        t1 = np.cross(d, [0, 1, 0]); t1 = t1 / (np.linalg.norm(t1) or 1); t2 = np.cross(d, t1)
        P = [c - t1 * s - t2 * s, c + t1 * s - t2 * s, c + t1 * s + t2 * s, c - t1 * s + t2 * s]
        P = [(float(q[0]), max(0.0, float(q[1])), float(q[2])) for q in P]
        nrm = []
        for q in P:
            e = (np.array(q) - c0) / r0 ** 2; e /= np.linalg.norm(e) or 1
            m = 0.85 * e + 0.15 * d; nrm.append(m / np.linalg.norm(m))
        p.quad(P, "leaves_core", phase=rng.random(), normals=nrm)
    add(name, p, height=round(float(height), 3), crown={"centre": [round(float(v), 3) for v in p.centre],
                                                        "radii": [round(float(v), 3) for v in p.radii]})


# box: a low clipped mound, a little uneven, no trunk
shrub("shrub_box", "leaves_box", [(0, 0.28, 0.32, 0.42, 0.3, 0.34), (0.22, 0.24, 0.3, 0.26, 0.24, 0.26), (-0.2, 0.22, 0.36, 0.24, 0.22, 0.24)],
      180, 0.2, [], 51)
# lilac: tall, its leaves in several overlapping masses at different heights, down to a third of its stems
lil = [(-0.4, 1.45, 0.45, 0.42, 0.4, 0.36), (0.3, 1.65, 0.42, 0.42, 0.36, 0.36), (0.0, 1.15, 0.55, 0.5, 0.42, 0.38),
       (0.5, 1.05, 0.48, 0.34, 0.36, 0.32), (-0.55, 0.9, 0.4, 0.32, 0.34, 0.3), (0.05, 0.75, 0.45, 0.4, 0.3, 0.32),
       (-0.15, 1.75, 0.4, 0.3, 0.26, 0.28)]
stems = [((x * 0.2, 0.0, 0.45), (x, 0.9 + 0.3 * abs(x), 0.45 + 0.1 * x)) for x in (-0.5, -0.25, 0.0, 0.2, 0.45)]
shrub("shrub_lilac", "leaves_lilac", lil, 135, 0.36, stems, 52, core=45)
# privet: a low, wide mound like the box, bigger, closed from inside
shrub("shrub_privet", "leaves_privet", [(-0.4, 0.45, 0.45, 0.55, 0.45, 0.42), (0.35, 0.5, 0.42, 0.55, 0.5, 0.4),
                                       (0.0, 0.4, 0.6, 0.5, 0.38, 0.36), (0.75, 0.35, 0.48, 0.32, 0.33, 0.32), (-0.8, 0.32, 0.5, 0.3, 0.3, 0.3)],
      140, 0.3, [], 53, core=45)


# ---- climbers: a mat on the wall, a 4 x 6 grid waved 1 to 6 cm off the wall (the wall's face at z = 0); its normals
# mostly the wall's, a little turned by the wave
def climber(name, region, w, h, depth, seed):
    rng = np.random.default_rng(seed)
    p = Piece(h); nx, ny = 4, 6
    off = 0.02 + depth * rng.random((ny + 1, nx + 1))
    off[:, 0] *= 0.5; off[:, -1] *= 0.5                                # thinner at its sides
    V = lambda i, j: (-w / 2 + w * i / nx, h * j / ny, float(off[j, i]))
    for j in range(ny):
        for i in range(nx):
            P = [V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)]
            uvs = [(i / nx, 1 - j / ny), ((i + 1) / nx, 1 - j / ny), ((i + 1) / nx, 1 - (j + 1) / ny), (i / nx, 1 - (j + 1) / ny)]
            nrm = [(float(rng.normal(0, 0.15)), float(rng.normal(0, 0.15)), 1.0) for _ in range(4)]
            nrm = [tuple(np.array(q) / np.linalg.norm(q)) for q in nrm]
            p.quad(P, region, uvs, phase=0.2 + 0.1 * j, normals=nrm)
    add(name, p, width=w, height=h)


climber("climber_ivy", "ivy", 2.0, 3.0, 0.05, 61)
climber("climber_vine", "vine", 1.6, 2.4, 0.03, 62)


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
