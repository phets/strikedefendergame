"""The Herrenbrücke of 1964 over the Trave at Lübeck-Herrenwyk (the strike video game's Lübeck landmark: BRIDGE's
destructible span, src/missions/luebeck/m3.json bridges[0]), and its fall. One script makes the standing bridge and
its collapses, so the two share every vertex:

- herrenbruecke.glb: the standing bridge, static, one material (`bridge`, on paint_bridge.py's atlas).
- herrenbruecke_collapse_<v>.glb: the same bridge as ONE skinned mesh (a bone per falling piece, the rest on the
  bone `standing`), one clip `collapse` (15 keys a second, 7 s; its last frame the wreck), the house bakes' layout
  (assets/destruction/house-collapse) so it plays through the same code. `a`: both pairs of bascule leaves break off
  their hinges and fall into the Trave, the approach spans by the river piers break and drop, concrete thrown into
  the water; `b`: only the west pair and the west span.
- herrenbruecke_collapse_<v>_far.glb: the same fall without the railings, the lamps and the small debris.

The frame: the origin at the middle of the mission's span (its `from` and `to`, m in the area frame); +X along it
from `from` to `to`; +Y up; y = 0 is the area's height zero (the Trave's water at about y = 1), as the deck is not
level; Z across (glTF's +Z to the span's right, looking from `from`). The deck meets the road at the west abutment
x = -139.4 (y 12.0) and the east abutment x = +270.6 (y 7.6), the patch's ground there (heights.bin).

Measures: Structurae and the German Wikipedia (27 m wide, two 7.5 m carriageways, about 550 m with its approaches,
four steel leaves in a movable field of 2 x 40.66 m, reinforced-concrete piers, prestressed approach viaducts) and
the WSA Lübeck's slides of 1970-1987 (CC BY 4.0) for its shape: two round river piers, paired leaves, viaducts on slim
columns, a control kiosk on the west pier.

    python assets/landmarks/herrenbruecke/tools/gen_bridge.py assets/landmarks/herrenbruecke

@module
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "bridge_atlas.json"), encoding="utf-8"))["regions"]
FPS, SECONDS = 15, 7.0

# ---- the bridge's plan along X
XW, XE = -139.4, 270.6                       # the abutments
PIERS = (-87.0, 10.0)                        # the river piers' centres; radius R_PIER
R_PIER = 8.0
FACE_W, FACE_E = PIERS[0] + R_PIER, PIERS[1] - R_PIER   # the movable field between the piers' faces (81 m)
MID = (FACE_W + FACE_E) / 2
COLS_W = [-117.0]                            # the west viaduct's column pairs
COLS_E = [46.0 + 28.0 * k for k in range(8)] # the east viaduct's
COLS_E = [c for c in COLS_E if c < XE - 6]
DECK_T = 1.8                                 # the viaducts' deck depth; the leaves 1.6 at the hinge, 0.8 at the tip
CARR = ((-12.0, -4.5), (4.5, 12.0))          # the two carriageways (z); footways out to +-13.5, the median between


def deck_y(x):
    """The deck's top at x: up from the west abutment, level over the river, down to the east abutment."""
    if x <= -110.0:
        return 12.0 + (x - XW) / (-110.0 - XW) * 3.0
    if x <= 40.0:
        return 15.0
    return 15.0 + (x - 40.0) / (XE - 40.0) * (7.6 - 15.0)


class Mesh:
    """Positions, normals, uvs, a bone per vertex, triangles; faces on the atlas's regions."""

    def __init__(self):
        self.pos, self.nrm, self.uv, self.bone, self.idx = [], [], [], [], []
        self.b = 0

    def poly(self, P, region, uvs):
        u0, v0, u1, v1 = A[region]["uv"]
        P = [np.array(p, float) for p in P]
        nv = np.cross(P[1] - P[0], P[2] - P[0]); nv = nv / (np.linalg.norm(nv) or 1)
        base = len(self.pos)
        for p, (s, t) in zip(P, uvs):
            self.pos.append(tuple(float(c) for c in p)); self.nrm.append(tuple(float(c) for c in nv))
            self.uv.append((u0 + min(max(s, 0), 1) * (u1 - u0), v0 + min(max(t, 0), 1) * (v1 - v0))); self.bone.append(self.b)
        for k in range(1, len(P) - 1):
            self.idx += [base, base + k, base + k + 1]

    def quad(self, P, region, uvs=None):
        self.poly(P, region, uvs or [(0, 1), (1, 1), (1, 0), (0, 0)])

    def box(self, x0, x1, y0, y1, z0, z1, region, sides=("front", "back", "left", "right", "top", "bottom")):
        F = {"front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
             "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
             "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
             "bottom": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]}
        for k in sides:
            self.quad(F[k], region)

    def tris(self):
        return len(self.idx) // 3


def deck(m, xa, xb, top, depth, z_ranges, ends=("w", "e"), detail=True, steel=False, step=8.0):
    """A stretch of deck from xa to xb: its top along `top(x)`, `depth` deep (a function of x too), across the
    `z_ranges` (asphalt carriageways; concrete footways and median between when they touch); its sides, its underside;
    its cut ends `ends` (concrete, or steel); railings at its outer edges when `detail`."""
    n = max(1, int(math.ceil((xb - xa) / step)))
    xs = [xa + (xb - xa) * k / n for k in range(n + 1)]
    side = "steel" if steel else "concrete"
    z0 = min(r[0] for r in z_ranges) - 1.5; z1 = max(r[1] for r in z_ranges) + 1.5
    strips = []                                                          # (za, zb, region) across the deck
    edges = sorted({z0, z1} | {z for r in z_ranges for z in r})
    for za, zb in zip(edges, edges[1:]):
        strips.append((za, zb, "asphalt" if any(abs(za - r[0]) < 1e-6 and abs(zb - r[1]) < 1e-6 for r in z_ranges) else ("steel" if steel else "concrete")))
    for xa_, xb_ in zip(xs, xs[1:]):
        ya, yb = top(xa_), top(xb_); da, db = depth(xa_), depth(xb_)
        for za, zb, reg in strips:
            if reg == "asphalt":
                m.quad([(xa_, ya, zb), (xb_, yb, zb), (xb_, yb, za), (xa_, ya, za)], reg, [(0, 1), ((xb_ - xa_) / 8, 1), ((xb_ - xa_) / 8, 0), (0, 0)])
            elif abs(zb - za) > 0.3 and not (steel and za < -1 and zb > 1):   # (no deck across the leaves' gap)
                m.quad([(xa_, ya, zb), (xb_, yb, zb), (xb_, yb, za), (xa_, ya, za)], reg, [(0, (zb - za) / 8), ((xb_ - xa_) / 8, (zb - za) / 8), ((xb_ - xa_) / 8, 0), (0, 0)])
        L = (xb_ - xa_) / 8
        m.quad([(xa_, ya - da, z1), (xb_, yb - db, z1), (xb_, yb, z1), (xa_, ya, z1)], side, [(0, da / 8), (L, db / 8), (L, 0), (0, 0)])
        m.quad([(xb_, yb - db, z0), (xa_, ya - da, z0), (xa_, ya, z0), (xb_, yb, z0)], side, [(0, db / 8), (L, da / 8), (L, 0), (0, 0)])
        m.quad([(xa_, ya - da, z0), (xb_, yb - db, z0), (xb_, yb - db, z1), (xa_, ya - da, z1)], side, [(0, 1), (L, 1), (L, 0), (0, 0)])
        if detail:
            for zz in (z0, z1):                                          # the railings, cut-out cards
                q = [(xa_, ya, zz), (xb_, yb, zz), (xb_, yb + 1.1, zz), (xa_, ya + 1.1, zz)]
                m.quad(q if zz > 0 else q[::-1], "railing", [(0, 1), (L * 2, 1), (L * 2, 0), (0, 0)])
    for x_, end in ((xa, "w"), (xb, "e")):
        if end in ends:
            y_, d_ = top(x_), depth(x_)
            q = [(x_, y_ - d_, z0), (x_, y_ - d_, z1), (x_, y_, z1), (x_, y_, z0)]
            m.quad(q if end == "e" else q[::-1], "concrete_broken" if not steel else "steel", [(0, d_ / 8), ((z1 - z0) / 8, d_ / 8), ((z1 - z0) / 8, 0), (0, 0)])


def cylinder(m, cx, cz, r, y0, y1, n, region, cap=True):
    """An upright `n`-sided cylinder, its side wrapped in `region` by metres, its top capped."""
    ring = [(cx + r * math.cos(2 * math.pi * k / n), cz + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    w = 2 * math.pi * r / n
    for k in range(n):
        (xa, za), (xb, zb) = ring[k], ring[(k + 1) % n]
        m.quad([(xb, y0, zb), (xa, y0, za), (xa, y1, za), (xb, y1, zb)], region, [(0, (y1 - y0) / 8), (w / 8, (y1 - y0) / 8), (w / 8, 0), (0, 0)])
    if cap:
        m.poly([(x, y1, z) for x, z in ring][::-1], region, [(0.5 + 0.5 * math.cos(2 * math.pi * k / n), 0.5 + 0.5 * math.sin(2 * math.pi * k / n)) for k in range(n)][::-1])


def build(far=False, falls=("leaf_wn", "leaf_ws", "leaf_en", "leaf_es", "span_w", "span_e")):
    """The bridge's mesh, each falling piece on its own bone (bone 0, `standing`, the rest), and the pieces' pivots."""
    m = Mesh(); bones = ["standing"]; pivots = [(0.0, 0.0, 0.0)]
    detail = not far
    zr = CARR
    lvl = lambda x: deck_y(x)
    D = lambda x: DECK_T

    def bone(name, pivot):
        bones.append(name); pivots.append(pivot); m.b = len(bones) - 1

    # the piers: round, from the riverbed to the deck; the kiosk on the west one
    m.b = 0
    for cx in PIERS:
        cylinder(m, cx, 0.0, R_PIER, -6.0, 15.0 - DECK_T, 16, "concrete")
        deck(m, cx - R_PIER, cx + R_PIER, lvl, D, zr, ends=(), detail=detail)
    if detail:
        m.box(PIERS[0] - 2.5, PIERS[0] + 2.5, 15.0, 18.2, -16.5, -13.6, "kiosk", ("front", "back", "left", "right"))
        m.box(PIERS[0] - 2.8, PIERS[0] + 2.8, 18.2, 18.5, -16.8, -13.3, "dark")
        for x in [x for x in range(int(XW) + 10, int(XE), 36) if not FACE_W - 2 < x < FACE_E + 2]:   # lamp posts on the median (none on the leaves)
            m.box(x - 0.1, x + 0.1, lvl(x), lvl(x) + 9.0, -0.1, 0.1, "dark", ("front", "back", "left", "right"))
    # the viaducts' columns (pairs) and their decks, standing; the spans by the piers fall when named
    for c in COLS_W + COLS_E:
        for zc in (-8.0, 8.0):
            m.box(c - 0.7, c + 0.7, -4.0, lvl(c) - DECK_T, zc - 0.7, zc + 0.7, "concrete", ("front", "back", "left", "right"))
    deck(m, XW, COLS_W[0], lvl, D, zr, ends=("w",), detail=detail)
    for a, b in zip(COLS_E, COLS_E[1:] + [XE]):
        deck(m, a, b, lvl, D, zr, ends=("e",) if b == XE else (), detail=detail)
    # the west span by the pier (from the column to the pier's face), its pivot at the column end
    if "span_w" in falls:
        bone("span_w", (COLS_W[0], lvl(COLS_W[0]) - DECK_T, 0.0))
    deck(m, COLS_W[0], PIERS[0] - R_PIER, lvl, D, zr, ends=("e",) if "span_w" in falls else (), detail=detail)
    m.b = 0
    if "span_e" in falls:
        bone("span_e", (COLS_E[0], lvl(COLS_E[0]) - DECK_T, 0.0))
    deck(m, PIERS[1] + R_PIER, COLS_E[0], lvl, D, zr, ends=("w",) if "span_e" in falls else (), detail=detail)
    m.b = 0
    # the leaves: four steel boxes, two from each pier's face to the field's middle, one under each carriageway
    for side_, x0_, x1_, piv_x in (("w", FACE_W, MID - 0.15, FACE_W), ("e", MID + 0.15, FACE_E, FACE_E)):
        for half, (za, zb) in (("n", CARR[1]), ("s", CARR[0])):
            nm = f"leaf_{side_}{half}"
            if nm in falls:
                bone(nm, (piv_x, 15.0 - 1.6, (za + zb) / 2))
            else:
                m.b = 0
            dep = (lambda x, pv=piv_x: 1.6 - 0.8 * abs(x - pv) / (MID - FACE_W))
            deck(m, x0_, x1_, lvl, dep, ((za + 0.3, zb - 0.3),), ends=("w", "e"), detail=detail, steel=True, step=10.0)
            m.b = 0
    return m, bones, pivots


def ease(t, a, b):
    """0 before a, 1 after b, accelerating like a fall between."""
    return 0.0 if t <= a else 1.0 if t >= b else ((t - a) / (b - a)) ** 2


def motion(name, t, variant):
    """A falling piece's pose at time t: its rotation (axis, radians) about its pivot and its move (dx, dy, dz)."""
    rnd = {"leaf_wn": (0.06, -0.03, 0.0), "leaf_ws": (-0.05, 0.04, 0.25), "leaf_en": (0.04, 0.05, 0.12), "leaf_es": (-0.06, -0.02, 0.35),
           "span_w": (0.0, 0.03, 0.05), "span_e": (0.0, -0.04, 0.2)}[name]
    yaw, roll, delay = rnd
    if name.startswith("leaf"):                                          # torn from its hinge: the tip swings down, then
        f = ease(t, 0.2 + delay, 2.0 + delay)                            # the hinge end drops onto the pier's foot
        g = ease(t, 1.3 + delay, 2.6 + delay)
        sgn = 1.0 if name[5] == "w" else -1.0                            # (the west leaves' tips point +X)
        return ((0.0, 0.0, 1.0), -sgn * math.radians(31) * f, (roll * f, yaw * f)), (sgn * 1.5 * g, -3.5 * g, 0.0)
    sgn = 1.0 if name == "span_w" else -1.0                              # a span: its pier end drops to the bank
    f = ease(t, 0.1 + delay, 1.6 + delay)
    ang = math.radians(34 if name == "span_w" else 30)
    return ((0.0, 0.0, 1.0), -sgn * ang * f, (roll * f, yaw * f)), (0.0, -0.6 * f, 0.0)


def quat(axis, ang):
    s = math.sin(ang / 2)
    return np.array([axis[0] * s, axis[1] * s, axis[2] * s, math.cos(ang / 2)])


def qmul(a, b):
    x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
    return np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                     w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])


DEBRIS = [(-97.0, 1.6, -6.0, 6.0), (-93.0, 0.8, 9.0, 4.5), (-42.0, 0.4, -3.0, 5.0), (-34.0, 0.2, 6.0, 4.0),
          (17.0, 0.8, -8.0, 5.0), (22.0, 1.2, 5.0, 4.0), (-60.0, 0.3, 12.0, 3.0), (-12.0, 0.0, -12.0, 3.5)]   # (x, its rest height, z, size), m


def write(path, m, bones, pivots, variant, skinned):
    """The glTF binary: the mesh (skinned with its clip when `skinned`), one material on the atlas."""
    chunks, views, accessors = [], [], []
    off = [0]

    def acc(arr, typ, comp=5126, target=None, minmax=False, normalized=False):
        arr = np.ascontiguousarray(arr); buf = arr.tobytes(); pad = (4 - len(buf) % 4) % 4
        v = {"buffer": 0, "byteOffset": off[0], "byteLength": len(buf)}
        if target:
            v["target"] = target
        views.append(v); chunks.append(buf + b"\0" * pad); off[0] += len(buf) + pad
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": int(arr.shape[0]), "type": typ}
        if minmax:
            a["min"] = arr.min(0).tolist() if arr.ndim > 1 else [float(arr.min())]; a["max"] = arr.max(0).tolist() if arr.ndim > 1 else [float(arr.max())]
        if normalized:
            a["normalized"] = True
        accessors.append(a); return len(accessors) - 1

    pos = np.array(m.pos, np.float32); nrm = np.array(m.nrm, np.float32); uv = np.array(m.uv, np.float32)
    idx = np.array(m.idx, np.uint32)
    attrs = {"POSITION": acc(pos, "VEC3", target=34962, minmax=True), "NORMAL": acc(nrm, "VEC3", target=34962), "TEXCOORD_0": acc(uv, "VEC2", target=34962)}
    nodes, extra = [], {}
    if skinned:
        j = np.zeros((len(m.bone), 4), np.uint8); j[:, 0] = m.bone
        w_ = np.zeros((len(m.bone), 4), np.float32); w_[:, 0] = 1.0
        attrs["JOINTS_0"] = acc(j, "VEC4", 5121, 34962); attrs["WEIGHTS_0"] = acc(w_, "VEC4", target=34962)
    prim = {"attributes": attrs, "indices": acc(idx, "SCALAR", 5125, 34963), "material": 0}
    meshes = [{"name": "herrenbruecke", "primitives": [prim]}]
    root = {"name": "herrenbruecke", "children": [], "extras": {
        "about": ("The Herrenbrücke of 1964 (a video game landmark, Lübeck's BRIDGE). Origin: the middle of the mission's span "
                  "(m3.json bridges[0] from and to); +X from `from` to `to`; y = 0 the area's height zero (the water at about 1); "
                  "the deck meets the road at x = -139.4 (y 12.0) and x = +270.6 (y 7.6)."),
        "deckEnds": [[XW, 12.0], [XE, 7.6]], "piers": list(PIERS), "water": 1.0, "span": 838.78}}
    nodes.append(root)
    anims = []
    if not skinned:
        nodes.append({"name": "bridge", "mesh": 0}); root["children"].append(1)
    else:
        jn = []
        for b, p in zip(bones, pivots):
            nodes.append({"name": b, "translation": list(p)}); root["children"].append(len(nodes) - 1); jn.append(len(nodes) - 1)
        ibm = np.zeros((len(bones), 16), np.float32)
        for k, p in enumerate(pivots):
            M = np.eye(4); M[:3, 3] = -np.array(p); ibm[k] = M.T.reshape(-1)
        nodes.append({"name": "collapse_mesh", "mesh": 0, "skin": 0}); root["children"].append(len(nodes) - 1)
        skin = {"joints": jn, "inverseBindMatrices": acc(ibm, "MAT4"), "skeleton": 0}
        times = np.arange(0, int(SECONDS * FPS) + 1, dtype=np.float32) / FPS
        tin = acc(times, "SCALAR", minmax=True)
        samplers, channels = [], []
        for k, b in enumerate(bones):
            if b == "standing":
                continue
            T, Q = [], []
            for t in times:
                (axis, ang, (roll, yaw)), d = motion(b, float(t), variant)
                q = qmul(quat((0, 1, 0), yaw), qmul(quat((1, 0, 0), roll), quat(axis, ang)))
                Q.append(q); T.append(np.array(pivots[k]) + np.array(d))
            samplers.append({"input": tin, "output": acc(np.array(T, np.float32), "VEC3"), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": jn[k], "path": "translation"}})
            samplers.append({"input": tin, "output": acc(np.array(Q, np.float32), "VEC4"), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": jn[k], "path": "rotation"}})
        anims = [{"name": "collapse", "samplers": samplers, "channels": channels}]
        extra = {"skins": [skin]}
    g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/landmarks/herrenbruecke/tools/gen_bridge.py"},
         "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes, "meshes": meshes,
         "materials": [{"name": "bridge", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                        "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5, "doubleSided": True}],
         "images": [{"uri": "bridge_albedo.png"}, {"uri": "bridge_normal.png"}, {"uri": "bridge_orm.png"}],
         "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
         "textures": [{"source": i, "sampler": 0} for i in range(3)], **extra}
    if anims:
        g["animations"] = anims
    binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]; g["accessors"] = accessors; g["bufferViews"] = views
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(binb), 0x004E4942) + binb
    open(path, "wb").write(out)
    return m.tris()


def debris(m, variant, far):
    """Concrete thrown into the water and onto the banks: each chunk on its own bone, from the deck's edge by the
    breaks to where it lies, half in the water; the far level keeps the four biggest."""
    bones, pivots, paths = [], [], []
    picks = DEBRIS if variant == "a" else [d for d in DEBRIS if d[0] < -30]
    if far:
        picks = sorted(picks, key=lambda d: -d[3])[:4]
    for k, (x, yend, z, s) in enumerate(picks):
        start = np.array([x + (6 if x < -60 else -6), deck_y(x) - 1.0, z * 0.7])
        end = np.array([x, yend, z])
        bones.append(f"debris_{k}"); pivots.append(tuple(start)); paths.append((start, end, 0.3 + 0.12 * k))
        m.b = len(m_bones) + k
        m.box(start[0] - s / 2, start[0] + s / 2, start[1] - s * 0.35, start[1] + s * 0.35, start[2] - s * 0.4, start[2] + s * 0.4, "concrete_broken")
    return bones, pivots, paths


if __name__ == "__main__":
    rep = {}
    m, bones, pivots = build(); m_bones = bones
    rep["herrenbruecke"] = write(os.path.join(OUT, "herrenbruecke.glb"), m, bones, pivots, None, False)
    for variant, falls in (("a", ("leaf_wn", "leaf_ws", "leaf_en", "leaf_es", "span_w", "span_e")), ("b", ("leaf_wn", "leaf_ws", "span_w"))):
        for far in (False, True):
            m, bones, pivots = build(far, falls); m_bones = bones
            db, dp, paths = debris(m, variant, far)
            allb, allp = bones + db, pivots + dp
            _motion = motion

            def motion(name, t, v, _m=_motion, _paths=dict(zip(db, paths))):
                if name in _paths:
                    s, e, t0 = _paths[name]
                    f = ease(t, t0, t0 + 1.6)
                    d = (e - s) * np.array([math.sqrt(f), f, math.sqrt(f)])
                    return ((1.0, 0.0, 0.0), 2.5 * f, (0.4 * f, 0.8 * f)), tuple(d)
                return _m(name, t, v)
            name = f"herrenbruecke_collapse_{variant}{'_far' if far else ''}.glb"
            rep[name] = write(os.path.join(OUT, name), m, allb, allp, variant, True)
            motion = _motion
    json.dump({"about": "The Herrenbrücke's files (a video game asset): triangles each.", "triangles": rep},
              open(os.path.join(OUT, "bridge_report.json"), "w", encoding="utf-8"), indent=1)
    print(rep)
