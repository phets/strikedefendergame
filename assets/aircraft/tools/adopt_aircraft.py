"""Adopting a downloaded aircraft into the strike game (a video game) without changing its file: a packed copy in the
A-10's format. Its parts are merged into the game's nodes; its control surfaces are cut out at their hinges and turn
about their own +X; stores of the build's own carry the game's weapons; three levels are made by simplification. A new
paint set is baked in the period's scheme over the source's own drawn detail, with the A-10's damage mask. Blender,
headless:

    blender -b --factory-startup -P assets/aircraft/tools/adopt_aircraft.py -- <adopt.json> <CC0 folder> <absolute out dir>

adopt.json names:
- the source file, kept untouched beside it in source/ and credited;
- the real length the model is scaled to evenly, and which way its nose points;
- the source nodes to leave out, and the game's nodes (each a source node whose subtree it takes);
- the cuts (control surfaces: a polygon in plan or in side view, a hinge; the cut faces are left open, a slit too thin to see);
- the stores (kind, station, weapon, round, place) and the scheme;
- each level's triangle budget.

Every place in adopt.json is in the game's frame, in metres, as Blender holds it: +X right, +Y forward, +Z up, the
origin at the aircraft's middle on its fuselage axis.
"""
import bpy, bmesh, math, os, sys, json, struct
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
CFG_PATH, CC0, OUT = a[0], a[1], a[2]
CFG = json.load(open(CFG_PATH, encoding="utf-8"))
NAME = CFG["id"]
SIZE = 2048
REGIONS = {"near": (0, 0, SIZE, 1400), "middle": (0, 1416, SIZE, 400), "far": (0, 1832, 1024, 216)}
# "atlas": "shared": the near level on the whole set, the middle and far levels simplified from it with its uv (no
# regions of their own), so the near level has half as many texels again; baked from the near level only
# "texelBoost": {kind: factor}: the faces of that kind given factor times the texels along each side (a nozzle seen
# close behind); "texelBoostWhere": [{"where": {"ax"|"x"|"y"|"z": [lo, hi]}, "k": factor}]: the faces in a region
# (a fin carrying its code)
# "sharpAngle": degrees (35 if unset): edges sharper than this shade as creases (a print model's shallow ones: lower)
# "weightedNormals": true: each vertex's normal from its largest faces (flat panels stay flat where a print model's
# long thin triangles shaded in patches)
# "bakeApart": [node, ...]: parts that move (a rotor at rest) kept far off while the occlusion bakes: they occlude
# nothing, their own texels the same
SHARED = CFG.get("atlas") == "shared"
if SHARED:
    REGIONS = {"near": (0, 0, SIZE, SIZE)}
SCHEME = CFG["scheme"]

# ---------------------------------------------------------------- the source, untouched, and its parts by node
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(CFG_PATH), CFG["source"]))
for act_name in CFG.get("actions", []):                               # a clip held in the source's NLA, made active to pose it
    act = bpy.data.actions[act_name]
    for o in bpy.context.scene.objects:
        ad = o.animation_data
        if ad and any(st.action == act for t in ad.nla_tracks for st in t.strips):
            ad.action = act
if "frame" in CFG:                                                    # the source's animation at a frame (gear up, wings swept)
    bpy.context.scene.frame_set(CFG["frame"])
SRC = list(bpy.context.scene.objects)
BY_NAME = {o.name: o for o in SRC}
for nm in CFG.get("hide", []):                                        # left out: the gear, other eras' parts, its stores
    for o in [BY_NAME[nm]] + list(BY_NAME[nm].children_recursive):
        o.hide_render = True; o["out"] = True
bpy.context.view_layer.update()
MESHES = [o for o in SRC if o.type == "MESH" and not o.get("out")]
NODES = CFG.get("nodes", {})                                          # game node -> {"source", "parent"}


def owner(o):
    """The game node a source mesh belongs to: the nearest ancestor that a node takes; else the fuselage."""
    p = o
    while p is not None:
        for nm, nd in NODES.items():
            if nd.get("source") == p.name:
                return nm
        p = p.parent
    return "fuselage"


# the frame: nose to +Y, scaled evenly so the length is the real one, centred in plan, the origin's height given as a
# fraction of the model's height (the fuselage's axis)
turn = Matrix.Rotation(math.pi, 4, "Z") if CFG.get("nose", "-z") == "+z" else Matrix.Identity(4)
pts = [turn @ o.matrix_world @ Vector(c) for o in MESHES for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
S_ = CFG["length"] / (hi.y - lo.y)
cz = lo.z + CFG.get("axis", 0.35) * (hi.z - lo.z)
XS = CFG.get("xScale", 1.0)                                           # the span's correction, where the source is drawn wide
W = Matrix.Diagonal((S_ * XS, S_, S_, 1.0)) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -cz)) @ turn
if CFG.get("inGameFrame"):                                            # a source built in the game's frame, in metres
    S_, W = 1.0, turn
print("scale", round(S_, 4), "span", round((hi.x - lo.x) * S_ * XS, 3), "height", round((hi.z - lo.z) * S_, 3),
      "ground", round((lo.z - cz) * S_, 3))


def frame(origin, xdir=(1, 0, 0), fwd=(0, 1, 0)):
    """A node's frame: at origin, its +X along xdir, its +Y as near forward as it can be."""
    x = Vector(xdir).normalized()
    y = Vector(fwd) - x * x.dot(Vector(fwd))
    if y.length < 1e-4:
        y = Vector((0, 0, 1)) - x * x.z
    y.normalize(); z = x.cross(y)
    m = Matrix.Identity(4)
    m.col[0][:3], m.col[1][:3], m.col[2][:3], m.col[3][:3] = x, y, z, Vector(origin)
    return m


KIND_OF = {}                                                          # source material -> the paint's kind


def kind_of(mat):
    """paint, glass (the canopy, painted dark), black, steel, or a generated store's own kind."""
    if mat.name in KIND_OF:
        return KIND_OF[mat.name]
    if mat.name.startswith("gen_"):                                   # a part of the build's own: "skin" is the airframe's paint
        base = mat.name.split(".")[0]                                 # (a generated source's gen_ names meet the stores': .001)
        KIND_OF[mat.name] = "paint" if base == "gen_skin" else base[4:]; return KIND_OF[mat.name]
    if mat.name in CFG.get("kinds", {}):
        KIND_OF[mat.name] = CFG["kinds"][mat.name]; return KIND_OF[mat.name]
    for part, k_ in CFG.get("kindsLike", {}).items():                 # a kind for every material whose name has `part`
        if part in mat.name:
            KIND_OF[mat.name] = k_; return k_
    im = next((x.image for x in mat.node_tree.nodes if x.type == "TEX_IMAGE"), None) if mat.use_nodes else None
    if im:
        px_ = np.zeros(len(im.pixels), np.float32); im.pixels.foreach_get(px_); c = px_.reshape(-1, 4)[:, :3].mean(0)
    else:
        c = np.array(mat.diffuse_color[:3])
    l_ = float(c @ np.array([0.3, 0.59, 0.11]))
    k = "black" if l_ < 0.03 else ("glass" if c[2] > c[1] * 1.05 and c[2] > c[0] * 1.10 else "paint")
    KIND_OF[mat.name] = k
    return k


def node_mesh(nm):
    """One bmesh of a node's source parts in the game's frame (not yet about its pivot); the source's uv kept as 'src',
    its materials listed."""
    ms = [o for o in MESHES if owner(o) == nm]
    bm = bmesh.new()
    mats = []
    for o in ms:
        me = o.data.copy()
        me.transform(W @ o.matrix_world)
        if me.uv_layers:
            me.uv_layers[0].name = "src"
        idx = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            idx.append(mats.index(m))
        for p in me.polygons:
            p.material_index = idx[p.material_index] if idx else 0
        if W.determinant() < 0:
            me.flip_normals()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return bm, mats


# ---------------------------------------------------------------- the cuts: control surfaces out of their node
def in_poly(p, poly):
    inside = False
    for i in range(len(poly)):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % len(poly)]
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0:
            inside = not inside
    return inside


def cut(src_bm, c):
    """Cut the polygon's faces out of src_bm (bisected along its edges first); a new
    bmesh with them. c["view"] "plan" (x, y) or "side" (y, z); c["range"] the third axis's range."""
    ax = (0, 1) if c.get("view", "plan") == "plan" else (1, 2)
    third = 3 - ax[0] - ax[1]
    poly = c["poly"]; rng = c.get("range", [-99, 99])
    box_lo = [min(p[i] for p in poly) - 0.05 for i in (0, 1)]; box_hi = [max(p[i] for p in poly) + 0.05 for i in (0, 1)]
    planes = []
    for i in range(len(poly)):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % len(poly)]
        co, no = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        co[ax[0]], co[ax[1]] = x0, y0
        no[ax[0]], no[ax[1]] = (y1 - y0), -(x1 - x0)
        planes.append((Vector(co), Vector(no).normalized()))

    def near_box(f):
        return any(box_lo[0] <= v.co[ax[0]] <= box_hi[0] or box_lo[1] <= v.co[ax[1]] <= box_hi[1] for v in f.verts) and \
            any(rng[0] - 0.05 <= v.co[third] <= rng[1] + 0.05 for v in f.verts)
    for co, no in planes:
        geom = [f for f in src_bm.faces if near_box(f)]
        geom = list({e for f in geom for e in f.edges}) + list({v for f in geom for v in f.verts}) + geom
        bmesh.ops.bisect_plane(src_bm, geom=geom, plane_co=co, plane_no=no, dist=1e-5)
    src_bm.faces.ensure_lookup_table()
    take = []
    for f in src_bm.faces:
        cen = f.calc_center_median()
        if in_poly((cen[ax[0]], cen[ax[1]]), poly) and rng[0] <= cen[third] <= rng[1]:
            take.append(f)
    out = bmesh.new()
    uv_src = src_bm.loops.layers.uv.get("src")
    uv_out = out.loops.layers.uv.new("src") if uv_src else None
    vmap = {}
    for f in take:
        vs = []
        for v in f.verts:
            if v not in vmap:
                vmap[v] = out.verts.new(v.co)
            vs.append(vmap[v])
        g = out.faces.new(vs); g.material_index = f.material_index
        if uv_src:
            for l0, l1 in zip(f.loops, g.loops):
                l1[uv_out].uv = l0[uv_src].uv
    bmesh.ops.delete(src_bm, geom=take, context="FACES")

    print("cut", c["name"], len(take), "faces")
    return out


# ---------------------------------------------------------------- the stores: the build's own, about their own middle
def lathe(bm, prof, n, mat, y0=0.0):
    """A body of revolution along +Y: prof [(y, r)] from tail to nose; the ends closed (or pointed where r is 0)."""
    rings = []
    for y, r in prof:
        if r <= 1e-4:
            rings.append([bm.verts.new((0, y0 + y, 0))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * k / n), y0 + y, r * math.sin(2 * math.pi * k / n))) for k in range(n)])
    for A, B in zip(rings, rings[1:]):
        if len(A) == 1 and len(B) == 1:
            continue
        for k in range(n):
            if len(A) == 1:
                f = bm.faces.new([A[0], B[(k + 1) % n], B[k]])
            elif len(B) == 1:
                f = bm.faces.new([A[k], A[(k + 1) % n], B[0]])
            else:
                f = bm.faces.new([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]])
            f.material_index = mat
    for R, flip in ((rings[0], True), (rings[-1], False)):
        if len(R) > 2:
            f = bm.faces.new(R[::-1] if flip else R); f.material_index = mat


def fins(bm, n, r, y0, y1, span, mat, sweep=0.0, phase=math.pi / 4, thick=0.006):
    """n thin fins round a body of radius r, from y0 (aft) to y1 (fore); span out from the body."""
    for k in range(n):
        ang = phase + 2 * math.pi * k / n
        ca, sa = math.cos(ang), math.sin(ang)
        px_, pz = -sa * thick, ca * thick
        q = [((r) * ca, y0, r * sa), ((r) * ca, y1, r * sa), ((r + span) * ca, y1 - sweep, (r + span) * sa), ((r + span) * ca, y0, (r + span) * sa)]
        a_ = [bm.verts.new((x + px_, y, z + pz)) for x, y, z in q]
        b_ = [bm.verts.new((x - px_, y, z - pz)) for x, y, z in q]
        for f in (a_, b_[::-1]):
            bm.faces.new(f).material_index = mat
        for i in range(4):
            bm.faces.new([a_[i], b_[i], b_[(i + 1) % 4], a_[(i + 1) % 4]]).material_index = mat


def block(bm, c, s, mat):
    vs = [bm.verts.new((c[0] + sx * s[0] / 2, c[1] + sy * s[1] / 2, c[2] + sz * s[2] / 2)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
        bm.faces.new([vs[i] for i in q]).material_index = mat


STORE_MATS = ["store_od", "store_white", "store_grey", "seeker", "steel", "band_yellow", "skin"]


def store_mesh(kind, n):
    """A store along +Y (forward), about its own middle; materials by STORE_MATS."""
    bm = bmesh.new()
    M = {k: i for i, k in enumerate(STORE_MATS)}
    if kind == "agm65":                                               # AGM-65A/B: 2.49 m, 0.305 m, long-chord wings
        L, r = 2.49, 0.1525
        lathe(bm, [(-L / 2, 0.11), (-L / 2 + 0.06, r), (L / 2 - 0.30, r)], n, M["store_white"])
        lathe(bm, [(L / 2 - 0.30, r), (L / 2 - 0.12, 0.12), (L / 2, 0.0)], n, M["seeker"])
        lathe(bm, [(L / 2 - 0.62, r + 0.002), (L / 2 - 0.56, r + 0.002)], n, M["band_yellow"])   # its yellow band
        fins(bm, 4, r, -0.15, 0.55, 0.22, M["store_white"], sweep=0.15)
        fins(bm, 4, r, -L / 2 + 0.05, -L / 2 + 0.35, 0.16, M["store_white"], sweep=0.1)
    elif kind == "mk20":                                              # Mk 20 Rockeye: 2.34 m, 0.335 m, its four tail fins
        L, r = 2.34, 0.1675
        lathe(bm, [(-L / 2, 0.09), (-L / 2 + 0.45, r), (L / 2 - 0.40, r), (L / 2 - 0.10, 0.07), (L / 2, 0.0)], n, M["store_od"])
        lathe(bm, [(L / 2 - 0.62, r + 0.003), (L / 2 - 0.56, r + 0.003)], n, M["band_yellow"])
        fins(bm, 4, 0.09, -L / 2 - 0.02, -L / 2 + 0.42, 0.17, M["store_od"], sweep=-0.1)
    elif kind == "lau88":                                             # LAU-88: the triple launcher's beam, 2.4 m
        block(bm, (0, 0, 0.06), (0.16, 2.4, 0.14), M["store_grey"])
        for sx in (-1, 1):
            block(bm, (sx * 0.17, 0, -0.10), (0.22, 1.9, 0.06), M["store_grey"])
        block(bm, (0, 0, -0.06), (0.10, 1.9, 0.14), M["store_grey"])
    elif kind == "pylon":                                             # a wing pylon of the period
        block(bm, (0, 0, 0), (0.10, 1.6, 0.34), M["store_grey"])
    elif kind == "mk82se":                                            # Mk 82 Snakeye: 2.5 m, 0.273 m, the four petals folded
        L, r = 2.5, 0.1365
        lathe(bm, [(-L / 2, 0.08), (-L / 2 + 0.55, r), (L / 2 - 0.55, r), (L / 2 - 0.12, 0.07), (L / 2, 0.0)], n, M["store_od"])
        lathe(bm, [(L / 2 - 0.75, r + 0.003), (L / 2 - 0.69, r + 0.003)], n, M["band_yellow"])
        fins(bm, 4, 0.08, -L / 2 - 0.05, -L / 2 + 0.55, 0.12, M["store_od"], sweep=-0.1)
    elif kind == "agm88":                                             # AGM-88 HARM: 4.17 m, 0.254 m
        L, r = 4.17, 0.127
        lathe(bm, [(-L / 2, 0.10), (-L / 2 + 0.05, r), (L / 2 - 0.55, r), (L / 2, 0.0)], n, M["store_white"])
        fins(bm, 4, r, 0.55, 1.15, 0.24, M["store_white"], sweep=0.3)
        fins(bm, 4, r, -L / 2 + 0.05, -L / 2 + 0.45, 0.20, M["store_white"])
    elif kind == "m117":                                              # M117: 2.16 m, 0.408 m, the bomber's 750 lb bomb
        L, r = 2.16, 0.204
        lathe(bm, [(-L / 2, 0.10), (-L / 2 + 0.45, r), (L / 2 - 0.55, r), (L / 2 - 0.10, 0.08), (L / 2, 0.0)], n, M["store_od"])
        fins(bm, 4, 0.10, -L / 2 - 0.05, -L / 2 + 0.45, 0.14, M["store_od"])
    elif kind == "hsab":                                              # the bomber's heavy stores adapter beam under the wing
        block(bm, (0, 0, 0), (0.42, 6.4, 0.5), M["store_grey"])
        block(bm, (0, 0, 0.55), (0.3, 3.0, 0.6), M["store_grey"])
    elif kind == "fintip":                                            # the F-4G's fin-tip fairing (its warning receiver's aerials)
        lathe(bm, [(-0.95, 0.04), (-0.75, 0.15), (0.55, 0.17), (0.95, 0.03)], n, M["skin"])
    elif kind == "ecm":                                               # an ECM pod of the period: 2.9 m
        L = 2.9
        block(bm, (0, 0, 0), (0.26, L - 0.5, 0.34), M["store_grey"])
        lathe(bm, [(L / 2 - 0.25, 0.16), (L / 2, 0.0)], n, M["store_grey"])
        lathe(bm, [(-L / 2, 0.0), (-L / 2 + 0.25, 0.16)], n, M["store_grey"])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------------------------------------------------------------- the nodes: their meshes and frames (in the game's frame)
BM, MATS_OF, FRAME, PARENT, EXTRAS = {}, {}, {}, {}, {}
for nm in ["fuselage"] + list(NODES):
    BM[nm], MATS_OF[nm] = node_mesh(nm)
    PARENT[nm] = NODES.get(nm, {}).get("parent", "fuselage") if nm != "fuselage" else None
    if nm in NODES:                                                   # its pivot: a place in the game's frame, a source node's
        pv = NODES[nm].get("pivot")                                   # origin, or a place in the source's frame
        at = (W @ BY_NAME[pv].matrix_world.translation) if isinstance(pv, str) else (W @ Vector(pv)) if pv else Vector(NODES[nm].get("at", (0, 0, 0)))
        FRAME[nm] = frame(at, NODES[nm].get("xAxis", (1, 0, 0)), NODES[nm].get("fwd", (0, 1, 0)))
        if "scale" in NODES[nm]:                                      # a part drawn too large (the wings), scaled about its pivot
            c_ = FRAME[nm].translation
            bmesh.ops.scale(BM[nm], vec=(NODES[nm]["scale"],) * 3, space=Matrix.Translation(-c_), verts=BM[nm].verts)
    else:
        FRAME[nm] = Matrix.Identity(4)
    EXTRAS[nm] = NODES.get(nm, {}).get("extras", {})
for c in CFG.get("cuts", []):                                         # each surface out of its node, about its hinge
    nm = c["name"]; src = c.get("from", "fuselage")
    BM[nm] = cut(BM[src], c); MATS_OF[nm] = MATS_OF[src]
    h0, h1 = Vector(c["hinge"][0]), Vector(c["hinge"][1])
    FRAME[nm] = frame((h0 + h1) / 2, h1 - h0, c.get("fwd", (0, 1, 0)))
    PARENT[nm] = c.get("parent", src)
    EXTRAS[nm] = c.get("extras", {"hingeLimits": c.get("limits")})   # (a propeller cut out spins: its own extras)
GEN = {k: bpy.data.materials.new("gen_" + k) for k in STORE_MATS}
for st in CFG.get("stores", []):                                      # the stores, the game's weapons in their extras
    nm = st["name"]
    BM[nm] = store_mesh(st["kind"], 12)
    MATS_OF[nm] = [GEN[k] for k in STORE_MATS]
    if "atSource" in st:                                              # where a hidden source store hung: its box's middle
        ms_ = [o for o in [BY_NAME[st["atSource"]]] + list(BY_NAME[st["atSource"]].children_recursive) if o.type == "MESH"]
        pp = [W @ o.matrix_world @ Vector(c) for o in ms_ for c in o.bound_box]
        st["at"] = [(min(q[i] for q in pp) + max(q[i] for q in pp)) / 2 for i in range(3)]
        st["at"][2] += st.get("dz", 0.0)
        st["at"] = [st["at"][i] + st.get("offset", (0, 0, 0))[i] for i in range(3)]
        par_ = st.get("parent")
        if par_ in NODES and "scale" in NODES[par_]:                  # the store moves with its scaled wing
            c_ = FRAME[par_].translation
            st["at"] = list(c_ + (Vector(st["at"]) - c_) * NODES[par_]["scale"])
    FRAME[nm] = Matrix.Translation(st["at"]) @ Matrix.Rotation(math.radians(st.get("roll", 0.0)), 4, "Y")
    BM[nm].transform(FRAME[nm])                                       # held in the game's frame like the others
    PARENT[nm] = st.get("parent", "fuselage")
    EXTRAS[nm] = {k: st[k] for k in ("station", "weapon", "round") if k in st}
ORDER = ["fuselage"]
while len(ORDER) < len(BM):
    ORDER += [n for n in BM if n not in ORDER and PARENT[n] in ORDER]


def to_mesh(nm):
    me = bpy.data.meshes.new(nm); BM[nm].to_mesh(me)
    for m in MATS_OF[nm]:
        me.materials.append(m)
    me.transform(FRAME[nm].inverted())
    return me


def drop_small(me, size):
    """Leave out the mesh's loose parts whose box is under `size` metres across (antennas, lamps at a distance)."""
    if size <= 0:
        return
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    seen, gone = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, part = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); part.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
        vs = {v for g in part for v in g.verts}
        lo_ = [min(v.co[i] for v in vs) for i in range(3)]; hi_ = [max(v.co[i] for v in vs) for i in range(3)]
        if max(hi_[i] - lo_[i] for i in range(3)) < size:
            gone += part
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(me); bm.free()


# ---------------------------------------------------------------- the atlas: each level packed in its region
def unwrap(objs, region):
    # the uv tools correct for the aspect of the materials' images: a source's palette strip (the F-111's, 256 x 4)
    # squashes every island; the image nodes left empty while unwrapping
    was = {}
    for o in objs:
        for m in o.data.materials:
            if m and m.use_nodes:
                for n in m.node_tree.nodes:
                    if n.type == "TEX_IMAGE" and n not in was:
                        was[n] = n.image; n.image = None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True); o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    boost = CFG.get("texelBoost", {})                                 # kinds given more texels: their faces' uv scaled up,
    if boost or CFG.get("texelBoostWhere"):                           # then all of it back into the unit square (the packer
        lo, hi = [1e9, 1e9], [-1e9, -1e9]                             # keeps the islands' bounds; it moves islands apart)
        for o in objs:
            bm = bmesh.from_edit_mesh(o.data); uvl = bm.loops.layers.uv["UVMap"]
            for f in bm.faces:
                k_ = boost.get(kind_of(o.material_slots[f.material_index].material)) if f.material_index < len(o.material_slots) else None
                c_ = o.matrix_world @ f.calc_center_median()
                for zone in CFG.get("texelBoostWhere", []):             # a region given more texels (a fin's code)
                    w_ = zone["where"]
                    if all(w_[ax][0] <= (abs(c_.x) if ax == "ax" else c_["xyz".index(ax)]) <= w_[ax][1] for ax in w_):
                        k_ = (k_ or 1.0) * zone["k"]
                for l in f.loops:
                    if k_:
                        l[uvl].uv = (l[uvl].uv[0] * k_, l[uvl].uv[1] * k_)
                    for i in (0, 1):
                        lo[i] = min(lo[i], l[uvl].uv[i]); hi[i] = max(hi[i], l[uvl].uv[i])
            bmesh.update_edit_mesh(o.data)
        span = max(hi[0] - lo[0], hi[1] - lo[1], 1e-9)
        for o in objs:
            bm = bmesh.from_edit_mesh(o.data); uvl = bm.loops.layers.uv["UVMap"]
            for f in bm.faces:
                for l in f.loops:
                    l[uvl].uv = ((l[uvl].uv[0] - lo[0]) / span, (l[uvl].uv[1] - lo[1]) / span)
            bmesh.update_edit_mesh(o.data)
    x, y, w, h = region
    for o in objs:                                                    # into the region's shape, then packed there
        bm = bmesh.from_edit_mesh(o.data); uvl = bm.loops.layers.uv["UVMap"]
        for f in bm.faces:
            for l in f.loops:
                l[uvl].uv = (l[uvl].uv[0] * w / SIZE, l[uvl].uv[1] * h / SIZE)
        bmesh.update_edit_mesh(o.data)
    if SHARED:                                                        # the whole set for one level: packed tight, by shape
        bpy.ops.uv.pack_islands(udim_source="CLOSEST_UDIM", margin=0.002, rotate=True, shape_method="CONCAVE")   # (the whole square)
    else:
        bpy.ops.uv.pack_islands(udim_source="ORIGINAL_AABB", margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        uv = o.data.uv_layers["UVMap"].data
        for l in uv:
            u_, v_ = l.uv
            l.uv = (x / SIZE + u_, 1 - (y + h) / SIZE + v_)
    for n, im in was.items():
        n.image = im


# ---------------------------------------------------------------- the levels
root = bpy.data.objects.new(NAME, None); col.objects.link(root)
LEVELS = {}
for lvl in ("near", "middle", "far"):
    e = bpy.data.objects.new(lvl, None); col.objects.link(e); e.parent = root
    keep = [n for n in ORDER if lvl in CFG.get("levelsOf", {}).get(n, ["near", "middle", "far"])]
    if SHARED and lvl != "near":                                      # simplified from the near level, its uv kept
        near_of = {o.name[len("near_"):]: o for o in LEVELS["near"][1]}
        base = {n: near_of[n].data.copy() for n in keep}
    else:
        base = {n: to_mesh(n) for n in keep}
    for n in keep:                                                    # small parts left out, unless the whole node would go
        drop_small(base[n], CFG.get("minPart", {}).get(lvl, 0.0))
        if not base[n].polygons:
            bpy.data.meshes.remove(base[n]); base[n] = near_of[n].data.copy() if SHARED and lvl != "near" else to_mesh(n)
        weld = CFG.get("weld", {}).get(lvl, 0.0)                     # the loose parts that touch fused into one surface,
        if weld > 0:                                                  # so the simplification can cross between them (each
            bm = bmesh.new(); bm.from_mesh(base[n])                   # loose part otherwise keeps its own outline)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld)
            bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=weld * 0.01)
            bm.to_mesh(base[n]); bm.free()
    have = sum(sum(len(p.vertices) - 2 for p in base[n].polygons) for n in keep)
    ratio = min(1.0, CFG["levels"][lvl] / max(1, have))
    objs, by = [], {}
    for nm in keep:
        me = base[nm]; me.name = f"{lvl}_{nm}"
        o = bpy.data.objects.new(f"{lvl}_{nm}", me); col.objects.link(o)
        par = PARENT[nm]
        while par is not None and par not in by:                      # a parent left out at this level: its own
            par = PARENT[par]
        o.parent = by[par] if par else e
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_basis = (FRAME[par].inverted() if par else Matrix.Identity(4)) @ FRAME[nm]
        small = len(o.data.polygons) < CFG.get("keepSmall", 0)            # a node drawn in few faces kept whole (the F-4's
        if ratio < 1.0 and not small:                                 # 21-face stabilators collapse to one)
            bpy.context.view_layer.objects.active = o
            mod = o.modifiers.new("dec", "DECIMATE"); mod.decimate_type = "COLLAPSE"; mod.ratio = ratio; mod.use_collapse_triangulate = True
            dg = bpy.context.evaluated_depsgraph_get()
            new = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            o.modifiers.clear()
            if new.polygons:                                          # a small part that would collapse stays as it is
                old = o.data; o.data = new; new.name = f"{lvl}_{nm}"; bpy.data.meshes.remove(old)
            else:
                bpy.data.meshes.remove(new)
        for k_, v in EXTRAS[nm].items():
            o[k_] = v
        o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
        o.data.set_sharp_from_angle(angle=math.radians(CFG.get("sharpAngle", 35)))   # (a print model's shallow creases: lower)
        if CFG.get("weightedNormals"):                                # flat panels kept flat: each vertex's normal from its
            bpy.context.view_layer.objects.active = o                     # largest faces (a print model's long thin triangles
            wn = o.modifiers.new("wn", "WEIGHTED_NORMAL"); wn.mode = "FACE_AREA"; wn.keep_sharp = True   # shade in patches)
            dg = bpy.context.evaluated_depsgraph_get()
            new_ = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            o.modifiers.clear(); old_ = o.data; o.data = new_; new_.name = old_.name; bpy.data.meshes.remove(old_)
        if "UVMap" not in o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        by[nm] = o; objs.append(o)
    LEVELS[lvl] = (e, objs)
    if SHARED and lvl == "near":                                      # unwrapped now: the others copy its uv
        unwrap(objs, REGIONS["near"])
tris = {lvl: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs) for lvl, (e, objs) in LEVELS.items()}
print("triangles", tris)


for lvl, (e, objs) in LEVELS.items():
    if not SHARED:
        unwrap(objs, REGIONS[lvl])
if os.environ.get("ADOPT_GEOMETRY_ONLY"):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "geometry_check.blend"))
    sys.exit(0)


# ---------------------------------------------------------------- the paint: the scheme over the source's drawn detail
def load(folder, key, colour):
    d = os.path.join(CC0, folder)
    f = next(x for x in os.listdir(d) if key in x)
    im = bpy.data.images.load(os.path.join(d, f), check_existing=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


def mean_lin(im):
    a_ = np.zeros(len(im.pixels), np.float32); im.pixels.foreach_get(a_)
    a_ = a_.reshape(-1, 4)[:, :3]
    a_ = np.where(a_ <= 0.04045, a_ / 12.92, ((a_ + 0.055) / 1.055) ** 2.4)
    return float((a_ @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean()), float(a_.max(axis=1).mean())


PM = load("PaintedMetal005_2K-JPG", "_Color", True)
# the panel maps (adopt.json "panelMaps"): the aircraft's own panel lines, rivets and panel tones in its plan and side
# views (R, G, B), each with its extent in the game's frame; projected onto the skin by the facing of each face
PMAPS = {}
for k_, v_ in CFG.get("panelMaps", {}).items():
    im_ = bpy.data.images.load(os.path.join(os.path.dirname(CFG_PATH), v_["image"]), check_existing=True)
    im_.colorspace_settings.name = "Non-Color"
    PMAPS[k_] = (im_, v_["extent"])
PM_MEAN = mean_lin(PM)[1]
METAL_OUT, DAMAGE_OUT = {}, {}
STORE_COL = {"store_od": (78, 82, 62), "store_white": (196, 198, 192), "store_grey": (118, 122, 124),
             "seeker": (30, 34, 36), "steel": (92, 92, 90), "band_yellow": (196, 160, 40)}


def panels(col_, rough, nrm, X, Y, Z, sepn, nd, mth, mix, mixf, ramp, noise):
    """The panel maps on the skin: the plan's on the faces looking up or down, the side's on those looking sideways
    (weighted by the normal's z and x squared); the lines darker and recessed, the rivets raised, each panel's own tone
    and sheen, and grime run aft from the seams on the upper faces. Not on what hangs under the wings (|x| > 1.15
    below z -0.12: the tanks and their pylons)."""
    def samp(name, ua, va, dv=0.0):
        im, (a0, b0, a1, b1) = PMAPS[name]
        u = mth("DIVIDE", mth("SUBTRACT", ua, a0), a1 - a0)
        v = mth("DIVIDE", mth("SUBTRACT", mth("ADD", va, dv) if dv else va, b0), b1 - b0)
        cmb = nd("ShaderNodeCombineXYZ"); TREE.links.new(u, cmb.inputs[0]); TREE.links.new(v, cmb.inputs[1])
        t = nd("ShaderNodeTexImage", interpolation="Linear", extension="CLIP"); t.image = im
        TREE.links.new(cmb.outputs[0], t.inputs[0])
        sp = nd("ShaderNodeSeparateColor"); TREE.links.new(t.outputs["Color"], sp.inputs[0])
        return sp.outputs[0], sp.outputs[1], sp.outputs[2]
    nx2 = mth("MULTIPLY", sepn.outputs[0], sepn.outputs[0]); nz2 = mth("MULTIPLY", sepn.outputs[2], sepn.outputs[2])
    wp = mth("DIVIDE", nz2, mth("ADD", mth("ADD", nz2, nx2), 1e-4))
    pr, pg, pb = samp("plan", X, Y); sr, sg, sb = samp("side", Y, Z)
    keep = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(mth("ABSOLUTE", X), 1.12, 1.18), ramp(Z, -0.10, -0.14)))
    line = mth("MULTIPLY", mixf(sr, pr, wp), keep); rivet = mth("MULTIPLY", mixf(sg, pg, wp), keep)
    tone = mth("SUBTRACT", mixf(sb, pb, wp), 0.5)
    P_ = CFG.get("panelLook", {})
    # each panel's own tone (the touch-up paint) and sheen; the lines dark in their grooves
    tint = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); tint.inputs[0].default_value = 1.0
    TREE.links.new(col_, tint.inputs[6]); cm = nd("ShaderNodeCombineColor")
    f_ = mth("ADD", 1.0, mth("MULTIPLY", tone, mth("MULTIPLY", keep, P_.get("tone", 0.09))))
    for i in range(3):
        TREE.links.new(f_, cm.inputs[i])
    TREE.links.new(cm.outputs[0], tint.inputs[7]); col_ = tint.outputs[2]
    col_ = mix(col_, lin((40, 42, 44)), mth("MULTIPLY", line, P_.get("lineDark", 0.45)))
    # grime run aft from the seams, on the faces looking up: the plan's lines a little ahead, fading, broken by streaks
    run = None
    run_n, run_step = P_.get("seamRunSteps", 5), P_.get("seamRun", 0.045)
    for k in range(1, run_n + 1):
        r_, _, _ = samp("plan", X, Y, dv=run_step * k)
        r_ = mth("MULTIPLY", r_, 1.0 - k / (run_n + 1.0))
        run = r_ if run is None else mth("MAXIMUM", run, r_)
    streak = ramp(noise(9.0, (6.0, 0.25, 6.0), detail_=3.0), 0.35, 0.75)
    run = mth("MULTIPLY", mth("MULTIPLY", run, streak), mth("MULTIPLY", ramp(sepn.outputs[2], 0.2, 0.6), keep))
    col_ = mix(col_, lin((58, 58, 54)), mth("MULTIPLY", run, P_.get("seamGrime", 0.35)))
    rough = mth("ADD", rough, mth("ADD", mth("MULTIPLY", tone, P_.get("sheen", 0.12)), mth("MULTIPLY", line, 0.12)))
    # the grooves and the rivets in the normal map
    h_ = mth("SUBTRACT", mth("MULTIPLY", rivet, P_.get("rivet", 0.35)), line)
    bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = P_.get("bump", 0.6)
    bump.inputs["Distance"].default_value = P_.get("depth", 0.0012)
    TREE.links.new(h_, bump.inputs["Height"]); TREE.links.new(nrm, bump.inputs["Normal"])
    return col_, rough, bump.outputs["Normal"]


def material(src):
    """A bake material for one source (or store) material: the scheme's colours with the paint's grain, times the
    source's own detail (its texture's brightness over its mean, held to 0.75-1.15), then light wear, grime, the
    exhaust's soot and the occlusion; the damage mask beside it."""
    kind = kind_of(src)
    m = bpy.data.materials.new("bake_" + src.name); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    global TREE
    TREE = m.node_tree
    bsdf = N["Principled BSDF"]

    def nd(t, **kw):
        x = N.new(t)
        for k, v in kw.items():
            setattr(x, k, v)
        return x

    def mth(op, x, y=None):
        n_ = nd("ShaderNodeMath", operation=op)
        for i, v in enumerate((x, y)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n_.inputs[i].default_value = v
            else:
                L(v, n_.inputs[i])
        return n_.outputs[0]

    def mix(c1, c2, f):
        n_ = nd("ShaderNodeMix", data_type="RGBA")
        for s_, v in ((n_.inputs[6], c1), (n_.inputs[7], c2), (n_.inputs[0], f)):
            if isinstance(v, (tuple, int, float)):
                s_.default_value = v
            else:
                L(v, s_)
        return n_.outputs[2]

    def mixf(a_, b_, f):
        n_ = nd("ShaderNodeMix", data_type="FLOAT")
        for s_, v in ((n_.inputs[2], a_), (n_.inputs[3], b_), (n_.inputs[0], f)):
            if isinstance(v, (int, float)):
                s_.default_value = v
            else:
                L(v, s_)
        return n_.outputs[0]

    def ramp(x, a_, b_):
        r = nd("ShaderNodeMapRange", clamp=True); L(x, r.inputs[0]); r.inputs[1].default_value = a_; r.inputs[2].default_value = b_
        return r.outputs[0]

    geo = nd("ShaderNodeNewGeometry")
    sep = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Position"], sep.inputs[0])
    sepn = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Normal"], sepn.inputs[0])
    X, Y, Z, nz = sep.outputs[0], sep.outputs[1], sep.outputs[2], sepn.outputs[2]

    def box_img(im, scale):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = (scale,) * 3
        t = nd("ShaderNodeTexImage", projection="BOX", projection_blend=0.25); t.image = im; L(mp.outputs[0], t.inputs[0])
        return t

    def noise(scale, stretch=(1, 1, 1), detail_=4.0, offset=(0, 0, 0)):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = stretch
        mp.inputs["Location"].default_value = offset
        n_ = nd("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = scale; n_.inputs["Detail"].default_value = detail_
        L(mp.outputs[0], n_.inputs["Vector"])
        return n_.outputs["Fac"]

    # the scheme: camouflage patches (hard-edged, large, wrapping round) or the grey's top, sides and belly
    if "camo" in SCHEME:
        cols = [lin(c) for c in SCHEME["camo"]]
        sc_ = SCHEME.get("camoScale", 0.12)
        p1 = ramp(noise(sc_, detail_=1.5, offset=(3.1, 7.7, 1.3)), 0.49, 0.51)
        p2 = ramp(noise(sc_ * 1.3, detail_=1.5, offset=(9.2, 2.4, 5.8)), 0.53, 0.55)
        base = mix(mix(cols[0], cols[1], p1), cols[2], p2) if len(cols) > 2 else mix(cols[0], cols[1], p1)
    else:
        top, side = lin(SCHEME["top"]), lin(SCHEME["side"])
        # the darker grey over the spine and the wings' inner tops, the medium grey beyond, both broken softly
        spine = mth("MULTIPLY", ramp(nz, 0.35, 0.65), ramp(mth("ABSOLUTE", X), SCHEME.get("topHalfWidth", 2.0) + 0.3, SCHEME.get("topHalfWidth", 2.0) - 0.3))
        base = mix(side, top, spine)
    if "under" in SCHEME:
        base = mix(lin(SCHEME["under"]), base, ramp(nz, -0.45, -0.15))
    if "radome" in SCHEME:                                            # the nose's cone in its own grey
        base = mix(base, lin(SCHEME["radome"]), ramp(Y, SCHEME["radomeFrom"], SCHEME["radomeFrom"] + 0.05))
    pm_c = box_img(PM, 0.8)
    hsv = nd("ShaderNodeHueSaturation"); L(pm_c.outputs["Color"], hsv.inputs["Color"]); hsv.inputs["Saturation"].default_value = 0.0
    grain = nd("ShaderNodeMix", data_type="RGBA"); grain.inputs[0].default_value = 1.0 - CFG.get("grain", 0.25)   # the texture's share of the grain
    L(hsv.outputs[0], grain.inputs[6]); grain.inputs[7].default_value = (PM_MEAN, PM_MEAN, PM_MEAN, 1)
    gm = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); gm.inputs[0].default_value = 1.0
    L(base, gm.inputs[6]); g2 = nd("ShaderNodeMix", data_type="RGBA", blend_type="DIVIDE"); g2.inputs[0].default_value = 1.0
    L(grain.outputs[2], g2.inputs[6]); g2.inputs[7].default_value = (PM_MEAN, PM_MEAN, PM_MEAN, 1)
    L(g2.outputs[2], gm.inputs[7])
    col_ = gm.outputs[2]
    rough = mth("ADD", CFG.get("roughBase", 0.62), mth("MULTIPLY", box_img(load("PaintedMetal005_2K-JPG", "_Roughness", False), 0.8).outputs[0], 0.2))   # roughBase: a matter paint
    metal = 0.0
    pm_n = box_img(load("PaintedMetal005_2K-JPG", "_NormalGL", False), 0.8)
    nmap = nd("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = CFG.get("normalStrength", 0.35); L(pm_n.outputs["Color"], nmap.inputs["Color"])
    nrm = nmap.outputs[0]
    if kind == "glass":                                               # the canopy, painted: dark, a soft sheen
        col_, rough = mix(lin((16, 20, 24)), lin((52, 60, 66)), mth("MULTIPLY", ramp(nz, 0.2, 0.9), 0.6)), 0.22
    elif kind == "black":
        col_, rough = lin((20, 20, 20)), 0.7
    elif kind == "steel":
        col_, rough, metal = mix(col_, lin((70, 70, 68)), 0.7), 0.45, 0.6
    elif kind in STORE_COL:
        col_ = lin(STORE_COL[kind]); rough = 0.25 if kind == "seeker" else 0.55
    elif kind in CFG.get("kindColours", {}):                          # a generated part's own colour and roughness
        kc_ = CFG["kindColours"][kind]                                # (r, g, b, roughness, metalness)
        col_, rough = lin(kc_[:3]), kc_[3] if len(kc_) > 3 else 0.6
        metal = kc_[4] if len(kc_) > 4 else 0.0
    # the source's drawn detail: its texture's brightness over its mean, by its own uv
    im = next((x.image for x in src.node_tree.nodes if x.type == "TEX_IMAGE"), None) if src.use_nodes else None
    if im and kind == "paint":
        uvn = nd("ShaderNodeUVMap", uv_map="src")
        t = nd("ShaderNodeTexImage", interpolation="Closest"); t.image = im; L(uvn.outputs[0], t.inputs[0])
        lum = nd("ShaderNodeRGBToBW"); L(t.outputs["Color"], lum.inputs[0])
        mean = max(mean_lin(im)[0], 1e-3)
        detail = mth("MULTIPLY", mth("MINIMUM", mth("MAXIMUM", mth("DIVIDE", lum.outputs[0], mean), CFG.get("detail", [0.75, 1.15])[0]), CFG.get("detail", [0.75, 1.15])[1]), CFG.get("value", 1.0))
        dm = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); dm.inputs[0].default_value = 1.0
        L(col_, dm.inputs[6]); cmb = nd("ShaderNodeCombineColor")
        for i in range(3):
            L(detail, cmb.inputs[i])
        L(cmb.outputs[0], dm.inputs[7]); col_ = dm.outputs[2]
    if PMAPS and kind == "paint":
        col_, rough, nrm = panels(col_, rough, nrm, X, Y, Z, sepn, nd, mth, mix, mixf, ramp, noise)
    if kind not in ("glass",) and kind not in CFG.get("kindColours", {}):
        # light wear on the edges, grime streaking aft, the exhaust's soot, the occlusion
        bev = nd("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.02; L(nrm, bev.inputs["Normal"])
        dot = nd("ShaderNodeVectorMath", operation="DOT_PRODUCT"); L(bev.outputs[0], dot.inputs[0]); L(geo.outputs["Normal"], dot.inputs[1])
        chips = mth("MULTIPLY", ramp(mth("SUBTRACT", 1.0, dot.outputs["Value"]), 0.004, 0.04), ramp(noise(16.0, detail_=8.0), 0.42, 0.56))
        col_ = mix(col_, lin((150, 152, 150)), mth("MULTIPLY", chips, CFG.get("chips", 0.5)))
        col_ = mix(col_, lin((52, 52, 50)), mth("MULTIPLY", ramp(noise(2.0, (1.5, 0.12, 1.5)), 0.52, 0.8), CFG.get("grime", 0.22)))
        if "exhaust" in CFG:                                          # the soot round and behind each nozzle
            for ex in CFG["exhaust"]:
                d_ = nd("ShaderNodeVectorMath", operation="DISTANCE"); L(geo.outputs["Position"], d_.inputs[0])
                d_.inputs[1].default_value = ex[:3]
                soot = mth("MULTIPLY", ramp(d_.outputs["Value"], ex[3], ex[3] * 0.4), ramp(noise(6.0, detail_=6.0), 0.3, 0.7))
                col_ = mix(col_, lin((26, 25, 24)), mth("MULTIPLY", soot, 0.8)); rough = mixf(rough, 0.85, soot)
        aon = nd("ShaderNodeAmbientOcclusion", samples=16); aon.inputs["Distance"].default_value = 0.3
        ao_ = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); L(col_, ao_.inputs[6])
        L(mth("SUBTRACT", 1.0, aon.outputs["AO"]), ao_.inputs[0]); ao_.inputs[7].default_value = (0.5, 0.5, 0.5, 1)
        col_ = ao_.outputs[2]
    for nm_, v in (("Base Color", col_), ("Roughness", rough), ("Metallic", metal)):
        if isinstance(v, (int, float, tuple)):
            bsdf.inputs[nm_].default_value = v
        else:
            L(v, bsdf.inputs[nm_])
    L(nrm, bsdf.inputs["Normal"])
    METAL_OUT[m.name] = metal
    # the damage mask, the A-10's: each channel's value the damage level beyond which that texel shows, 1 never;
    # R holes in clusters at levels 1, 2 or 3; G soot spreading round them; B scorch, the burnt core
    vor = nd("ShaderNodeTexVoronoi"); vor.inputs["Scale"].default_value = 3.0; L(geo.outputs["Position"], vor.inputs["Vector"])
    zone = noise(0.55, detail_=2.0, offset=(5.5, 2.2, 8.8))
    lvl_ = mth("ADD", 0.30, mth("MULTIPLY", mth("ROUND", mth("MULTIPLY", ramp(noise(0.9, offset=(1, 9, 4)), 0.3, 0.7), 2.0)), 0.335))
    hole = mth("MULTIPLY", ramp(vor.outputs["Distance"], 0.10, 0.08), ramp(zone, 0.58, 0.61))
    holes = mth("SUBTRACT", 1.0, mth("MULTIPLY", hole, mth("SUBTRACT", 1.0, lvl_)))
    soot_d = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(zone, 0.58, 0.80), 0.70))
    scorch = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(zone, 0.64, 0.78), 0.70))
    comb = nd("ShaderNodeCombineColor")
    for i, v in enumerate((holes, soot_d, scorch)):
        L(v, comb.inputs[i])
    DAMAGE_OUT[m.name] = comb.outputs[0]
    return m


BAKE_MATS = {}
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        for i, sm in enumerate(o.data.materials):
            if sm.name not in BAKE_MATS:
                BAKE_MATS[sm.name] = material(sm)
            o.data.materials[i] = BAKE_MATS[sm.name]
print("kinds", KIND_OF)
MATS = list(BAKE_MATS.values())

# ---------------------------------------------------------------- the bake, one level at a time
sc = bpy.context.scene
sc.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dt in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = "GPU"; break
        except Exception:
            pass
except Exception:
    pass
for o in SRC:
    o.hide_render = True
IMGS = {}


def target(name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for m in MATS:
        n_ = m.node_tree.nodes.get("bake_target") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n_.name = "bake_target"; n_.image = im
        m.node_tree.nodes.active = n_
    IMGS[name] = im


def bake(kind, name, colour, samples, **kw):
    target(name, colour)
    sc.cycles.samples = samples
    first = True
    for lvl, (e, objs) in LEVELS.items():
        if SHARED and lvl != "near":
            continue
        for l2, (e2, o2) in LEVELS.items():
            for o in o2:
                o.hide_render = l2 != lvl
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]; o.data.uv_layers["UVMap"].active_render = True
        bpy.context.view_layer.objects.active = objs[0]
        apart = [o for o in objs if kind == "AO" and o.name.split(".")[0][len(lvl) + 1:] in CFG.get("bakeApart", [])]
        for o in apart:                                               # parts that move (a rotor at rest) occlude nothing:
            o.location.z += 100.0                                     # far off while the occlusion bakes, its texels the same
        bpy.ops.object.bake(type=kind, margin=6, use_clear=first, **kw)
        for o in apart:
            o.location.z -= 100.0
        first = False
    print("baked", name)


bake("DIFFUSE", "albedo", True, 16, pass_filter={"COLOR"})
bake("NORMAL", "normal", False, 8, normal_space="TANGENT")
bake("ROUGHNESS", "rough", False, 4)
bake("AO", "ao", False, 64)
for m in MATS:                                                        # metalness, then the damage mask, by emission
    v = METAL_OUT[m.name]
    em = m.node_tree.nodes.new("ShaderNodeEmission"); em.name = "metal_em"
    if isinstance(v, (int, float)):
        em.inputs["Color"].default_value = (v, v, v, 1)
    else:
        m.node_tree.links.new(v, em.inputs["Color"])
    m.node_tree.links.new(em.outputs[0], m.node_tree.nodes["Material Output"].inputs["Surface"])
bake("EMIT", "metal", False, 4)
for m in MATS:
    m.node_tree.links.new(DAMAGE_OUT[m.name], m.node_tree.nodes["metal_em"].inputs["Color"])
bake("EMIT", "damage", False, 4)
# the probes for the finish: each texel's place, normal and whether it is the airframe's paint
SRC_OF = {bm_.name: sm for sm, bm_ in BAKE_MATS.items()}
for what in ("pos", "nrm", "paint"):
    for m in MATS:
        em = m.node_tree.nodes["metal_em"]
        for l_ in list(em.inputs["Color"].links):
            m.node_tree.links.remove(l_)
        if what == "paint":
            v = 1.0 if kind_of(bpy.data.materials[SRC_OF[m.name]]) == "paint" else 0.0
            em.inputs["Color"].default_value = (v, v, v, 1)
        else:
            g_ = m.node_tree.nodes.new("ShaderNodeNewGeometry")
            m.node_tree.links.new(g_.outputs["Position" if what == "pos" else "Normal"], em.inputs["Color"])
    bake("EMIT", what, False, 1)
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        o.hide_render = False


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


def save_png(arr, name):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()


# ---------------------------------------------------------------- the finish, per texel: the scheme's dark tone, panel
# lines, the exhaust's staining and the markings (low visibility), laid over the baked albedo
POS, NRM = px(IMGS["pos"])[..., :3], px(IMGS["nrm"])[..., :3]
PAINTED = (px(IMGS["paint"])[..., 0] > 0.5) & (np.linalg.norm(NRM, axis=-1) > 0.5)
XS, YS, ZS = POS[..., 0], POS[..., 1], POS[..., 2]
AX = np.abs(XS)
NX, NZ = NRM[..., 0], NRM[..., 2]
alb = px(IMGS["albedo"])
lin_ = np.where(alb[..., :3] <= 0.04045, alb[..., :3] / 12.92, ((alb[..., :3] + 0.055) / 1.055) ** 2.4)


def srgb2lin(c):
    return np.array(lin(c)[:3], np.float32)


def vnoise(a_, b_, sa, sb, seed):
    """A smooth value noise of two coordinates (sa, sb metres a cell)."""
    r_ = np.random.default_rng(seed); G = r_.random((64, 64)).astype(np.float32)
    u = a_ / sa; v = b_ / sb
    i0 = np.floor(u).astype(np.int64); j0 = np.floor(v).astype(np.int64); fu = u - i0; fv = v - j0
    fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv)
    g = lambda i, j: G[i % 64, j % 64]
    return (g(i0, j0) * (1 - fu) * (1 - fv) + g(i0 + 1, j0) * fu * (1 - fv) + g(i0, j0 + 1) * (1 - fu) * fv + g(i0 + 1, j0 + 1) * fu * fv)


def where(w):
    """The airframe's painted texels inside a region: ranges on |x| (ax), x, y, z and the normal's z (nz) or x (nx)."""
    m = PAINTED.copy()
    for k, arr in (("ax", AX), ("x", XS), ("y", YS), ("z", ZS), ("nz", NZ), ("nx", NX)):
        if k in w:
            m &= (arr >= w[k][0]) & (arr <= w[k][1])
    return m


FIN = CFG.get("finish", {})
PAT = CFG.get("pattern")
if PAT:                                                               # a camouflage pattern painted from its maps: each
    # texel takes the view it faces most squarely (top, bottom, left, right, a fin's inner face: "normal"), where that
    # view's map has paint; the map's colour, nearest of the scheme's, sets the texel's colour over the scheme's side
    # (pattern_maps.py; adopt.json "pattern": {"colours", "views": [{"image", "normal", "a", "b", "extent", "where"}]})
    def load_map(path):                                               # (Blender's own image reader: rows bottom up)
        im_ = bpy.data.images.load(path); im_.colorspace_settings.name = "Non-Color"
        w0, h0 = im_.size; a_ = np.zeros(w0 * h0 * 4, np.float32); im_.pixels.foreach_get(a_)
        return a_.reshape(h0, w0, 4)[::-1] * 255.0
    names = list(PAT["colours"]); pal = np.array([PAT["colours"][n] for n in names], np.float32)
    paint = [PAT.get("paint", PAT["colours"])[n] for n in names]       # (the maps' colours, then the paint's own)
    AX_OF = {"x": XS, "y": YS, "z": ZS, "-x": -XS, "-y": -YS, "-z": -ZS}
    best = np.full(XS.shape, -2.0, np.float32); lab_ = np.full(XS.shape, -1, np.int64); vix = np.full(XS.shape, -1, np.int64)
    for vi_, v_ in enumerate(PAT["views"]):
        m_ = load_map(os.path.join(os.path.dirname(CFG_PATH), v_["image"]))
        H_, W_ = m_.shape[:2]
        vl = ((m_[..., None, :3] - pal[None, None]) ** 2).sum(-1).argmin(-1)
        a0, b0, a1, b1 = v_["extent"]
        u = np.clip(((AX_OF[v_["a"]] - a0) / (a1 - a0) * W_).astype(np.int64), 0, W_ - 1)
        w_ = np.clip(((b1 - AX_OF[v_["b"]]) / (b1 - b0) * H_).astype(np.int64), 0, H_ - 1)
        inside = (AX_OF[v_["a"]] >= a0) & (AX_OF[v_["a"]] <= a1) & (AX_OF[v_["b"]] >= b0) & (AX_OF[v_["b"]] <= b1)
        has = inside & (m_[w_, u, 3] > 127) & where(v_.get("where", {}))
        nv = np.array(v_["normal"], np.float32)
        score = NRM[..., 0] * nv[0] + NRM[..., 1] * nv[1] + NRM[..., 2] * nv[2] + v_.get("priority", 0.0)
        take = has & (score > best)
        best[take] = score[take]; lab_[take] = vl[w_, u][take]; vix[take] = vi_
    if PAT.get("smooth", 0):                                          # the labels' majority over a few texels: no
        r_ = PAT["smooth"]; k_ = 2 * r_ + 1                           # speckle where neighbouring texels face two views
        votes = []
        for li in range(len(names)):
            q = np.pad((lab_ == li).astype(np.float32), r_ + 1).cumsum(0).cumsum(1)
            votes.append(q[k_:, k_:] - q[:-k_, k_:] - q[k_:, :-k_] + q[:-k_, :-k_])
        best_ = np.argmax(np.stack(votes), 0)[:lab_.shape[0], :lab_.shape[1]]
        lab_ = np.where(lab_ >= 0, best_, lab_)
    ratio = np.stack([srgb2lin(c_) / srgb2lin(SCHEME["side"]) for c_ in paint])
    got = lab_ >= 0
    lin_[got] *= ratio[lab_[got]]
    # a view's "shade" (linear, one number or r, g, b; 1 by default): the upper faces darker and warmer, so a wide wing
    # top lit by the sky holds the scheme's darkness and tone (BUFF)
    shade = np.array([np.broadcast_to(np.array(v_.get("shade", 1.0), np.float32), (3,)) for v_ in PAT["views"]])
    lin_[got] *= shade[vix[got]]
    print("pattern: painted", int(got.sum()), "of", int(PAINTED.sum()), {n: int((lab_ == k).sum()) for k, n in enumerate(names)})
if "dark" in FIN:                                                     # the scheme's darker tone, its edges soft and wavy
    dark = np.zeros(XS.shape, np.float32)
    wob = (vnoise(XS, YS, 0.9, 0.9, 21) - 0.5) * FIN["dark"].get("wobble", 0.3)
    for r in FIN["dark"]["regions"]:
        e_ = 0.12
        f = np.ones(XS.shape, np.float32)
        for k, arr in (("ax", AX), ("y", YS), ("z", ZS)):
            if k in r:
                a0, a1 = r[k]
                f = np.minimum(f, np.clip((arr + wob - a0) / e_ + 0.5, 0, 1) * np.clip((a1 - arr - wob) / e_ + 0.5, 0, 1))
        dark = np.maximum(dark, np.where(PAINTED, f, 0) * np.clip((NZ - r.get("nzMin", 0.3)) / 0.15, 0, 1))
    if os.environ.get("ADOPT_DEBUG"):
        np.save(os.path.join(OUT, "debug_dark.npy"), dark); np.save(os.path.join(OUT, "debug_pos.npy"), POS); np.save(os.path.join(OUT, "debug_nrm.npy"), NRM)
        np.save(os.path.join(OUT, "debug_painted.npy"), PAINTED)
    ratio = srgb2lin(FIN["dark"]["colour"]) / srgb2lin(SCHEME["side"])
    lin_ *= 1 + dark[..., None] * (ratio - 1)
if "topside" in FIN:                                                  # a topside pattern: the dark grey over every upper
    T_ = FIN["topside"]                                               # surface behind a front edge curving forward from the
    # middle behind the canopy (yCentre) to the strakes' edges (yEdge at |x| xEdge); on the body, down to the strake's line
    # (zChine); on the wings and tails, their upper faces; not on the fin, the missile rails or the stores under the wings
    soft = T_.get("soft", 0.04)
    front = T_["yCentre"] + (T_["yEdge"] - T_["yCentre"]) * np.clip(AX / T_["xEdge"], 0, 1.4) ** T_.get("curve", 1.5)
    f_front = np.clip((front - YS) / soft + 0.5, 0, 1)
    body = AX <= T_.get("bodyHalfWidth", 1.15)
    f_body = np.clip((ZS - T_.get("zChine", -0.02)) / soft + 0.5, 0, 1)
    f_wing = np.clip((NZ - 0.05) / 0.2, 0, 1) * (ZS > -0.12)
    fin_ = (AX < T_.get("finHalfWidth", 0.2)) & (ZS > T_.get("finZ", 0.75)) & (YS < T_.get("finY", -1.6))
    top_ = np.where(body, f_body, f_wing) * f_front * (~fin_) * (AX < T_.get("xMax", 4.5))
    top_ = np.where(PAINTED, top_, 0)
    ratio = srgb2lin(T_["colour"]) / srgb2lin(SCHEME["side"])
    lin_ *= 1 + top_[..., None] * (ratio - 1)
lines = np.zeros(XS.shape, bool)
for pl in FIN.get("panels", []):                                      # the panel lines: frames, ribs, spars
    arr = {"x": AX, "y": YS, "z": ZS}[pl["axis"]]
    w = pl.get("width", 0.012)
    sel = where(pl.get("where", {}))
    if "every" in pl:
        ph = np.mod(arr - pl.get("from", 0.0), pl["every"])
        lines |= sel & ((ph < w) | (ph > pl["every"] - w))
    for v in pl.get("at", []):
        lines |= sel & (np.abs(arr - v) < w)
lin_ *= np.where(lines, FIN.get("panelShade", 0.72), 1.0)[..., None]
for st_ in FIN.get("streaks", []):                                    # staining aft of the nozzle and along the belly
    sel = where(st_.get("where", {}))
    s_ = np.clip((vnoise(XS * 6 + ZS * 6, YS, 0.25, 2.0, 7) - 0.35) * 2.0, 0, 1)
    fade = np.clip((st_["from"] - YS) / max(st_["from"] - st_["to"], 1e-3), 0, 1)
    lin_ *= (1 - np.where(sel, s_ * fade * st_.get("strength", 0.5), 0))[..., None]
GLYPHS = {  # segments on a 4 x 6 grid, (x0, y0, x1, y1), y up: the build's own small stencil font (the A-10's)
    "W": [(0, 6, 0.8, 0), (0.8, 0, 2, 4), (2, 4, 3.2, 0), (3.2, 0, 4, 6)], "R": [(0, 0, 0, 6), (0, 6, 3, 6), (3, 6, 4, 5), (4, 5, 4, 4), (4, 4, 3, 3), (3, 3, 0, 3), (2, 3, 4, 0)],
    "U": [(0, 6, 0, 1), (0, 1, 1, 0), (1, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 6)], "S": [(4, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 4), (0, 4, 1, 3), (1, 3, 3, 3), (3, 3, 4, 2), (4, 2, 4, 1), (4, 1, 3, 0), (3, 0, 0, 0)],
    "A": [(0, 0, 2, 6), (2, 6, 4, 0), (0.8, 2.4, 3.2, 2.4)], "F": [(0, 0, 0, 6), (0, 6, 4, 6), (0, 3, 3, 3)],
    "0": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)], "1": [(1, 5, 2, 6), (2, 6, 2, 0), (1, 0, 3, 0)],
    "2": [(0, 6, 4, 6), (4, 6, 4, 3), (4, 3, 0, 3), (0, 3, 0, 0), (0, 0, 4, 0)], "3": [(0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0), (1, 3, 4, 3)],
    "4": [(0, 6, 0, 3), (0, 3, 4, 3), (3, 6, 3, 0)], "5": [(4, 6, 0, 6), (0, 6, 0, 3), (0, 3, 4, 3), (4, 3, 4, 0), (4, 0, 0, 0)],
    "6": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0), (4, 0, 4, 3), (4, 3, 0, 3)], "7": [(0, 6, 4, 6), (4, 6, 1.5, 0)],
    "8": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0), (0, 3, 4, 3)], "9": [(4, 3, 0, 3), (0, 3, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)],
    "H": [(0, 0, 0, 6), (4, 0, 4, 6), (0, 3, 4, 3)], "N": [(0, 0, 0, 6), (0, 6, 4, 0), (4, 0, 4, 6)], "O": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)],
    "M": [(0, 0, 0, 6), (0, 6, 2, 3), (2, 3, 4, 6), (4, 6, 4, 0)], "Y": [(0, 6, 2, 3), (4, 6, 2, 3), (2, 3, 2, 0)],
    "T": [(0, 6, 4, 6), (2, 6, 2, 0)], "E": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0), (0, 3, 3, 3)], "P": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 3), (4, 3, 0, 3)],
    "C": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0)], "-": [(0.5, 3, 3.5, 3)], " ": []}


def text_mask(a_, b_, text, a0, b0, height, stroke=0.16):
    """Texels where `text` is written, its baseline starting at (a0, b0), letters `height` tall, reading along +a."""
    out = np.zeros(a_.shape, bool)
    s = height / 6.0; adv = 5.2 * s; w = stroke * height / 2
    pos = a0
    for ch in text:
        for x0, y0, x1, y1 in GLYPHS.get(ch, []):
            p0 = np.array([pos + x0 * s, b0 + y0 * s]); p1 = np.array([pos + x1 * s, b0 + y1 * s])
            d = p1 - p0; L2 = max(float(d @ d), 1e-9)
            t = np.clip(((a_ - p0[0]) * d[0] + (b_ - p0[1]) * d[1]) / L2, 0, 1)
            out |= (a_ - (p0[0] + t * d[0])) ** 2 + (b_ - (p0[1] + t * d[1])) ** 2 < w * w
        pos += adv
    return out


def outline(a_, b_, poly, w):
    out = np.zeros(a_.shape, bool)
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        dx, dy = x1 - x0, y1 - y0; L2 = max(dx * dx + dy * dy, 1e-9)
        t = np.clip(((a_ - x0) * dx + (b_ - y0) * dy) / L2, 0, 1)
        out |= (a_ - (x0 + t * dx)) ** 2 + (b_ - (y0 + t * dy)) ** 2 < w * w
    return out


def star_bar(a_, b_, ca, cb, r, stroke=0.05):
    """The national insignia in outline, the low-visibility kind: its circle, its five-point star, its bars."""
    w = stroke * r
    d = np.sqrt((a_ - ca) ** 2 + (b_ - cb) ** 2)
    star = [(ca + (r if k % 2 == 0 else r * 0.382) * math.cos(math.pi / 2 + k * math.pi / 5),
             cb + (r if k % 2 == 0 else r * 0.382) * math.sin(math.pi / 2 + k * math.pi / 5)) for k in range(10)]
    bar = lambda s: [(ca + s * r * 0.93, cb + 0.33 * r), (ca + s * r * 2.0, cb + 0.33 * r), (ca + s * r * 2.0, cb - 0.33 * r), (ca + s * r * 0.93, cb - 0.33 * r)]
    return (np.abs(d - r) < w) | outline(a_, b_, star, w) | ((d > r) & (outline(a_, b_, bar(1), w) | outline(a_, b_, bar(-1), w)))


if "grade" in FIN:                                                    # the paint graded (linear multipliers): darker, bluer
    lin_ = np.where(PAINTED[..., None], lin_ * np.array(FIN["grade"], np.float32)[None, None, :], lin_)
MARK = np.zeros(XS.shape, bool)
MCOL = np.zeros(XS.shape + (3,), np.float32)                          # each marking's own colour (markColour by default)
FACES = {"top": (XS, YS, NZ > 0.5), "bottom": (-XS, YS, NZ < -0.5), "right": (YS, ZS, NX > 0.45), "left": (-YS, ZS, NX < -0.45)}
for mk in FIN.get("markings", []):                                    # a, b: the face as seen from outside
    a_, b_, facing = FACES[mk["face"]]
    sel = facing & where(mk.get("where", {}))
    if mk["kind"] == "star":
        here = sel & star_bar(a_, b_, mk["at"][0], mk["at"][1], mk["r"], mk.get("stroke", 0.05))
    elif mk["kind"] == "triangle":                                    # a warning triangle, filled
        r_, (ca, cb) = mk["r"], mk["at"]
        tri = [(ca, cb + r_), (ca - r_ * 0.87, cb - r_ * 0.5), (ca + r_ * 0.87, cb - r_ * 0.5)]
        here = np.ones(XS.shape, bool)
        for (x0, y0), (x1, y1) in zip(tri, tri[1:] + tri[:1]):
            here &= ((x1 - x0) * (b_ - y0) - (y1 - y0) * (a_ - x0)) >= 0
        here &= sel
    elif mk["kind"] == "box":                                         # a filled rectangle (a walkway's edge, a band)
        (ca, cb), (wa, wb) = mk["at"], mk["size"]
        here = sel & (np.abs(a_ - ca) < wa / 2) & (np.abs(b_ - cb) < wb / 2)
    else:
        here = sel & text_mask(a_, b_, mk["text"], mk["at"][0], mk["at"][1], mk["height"], mk.get("stroke", 0.16))
    MARK |= here
    MCOL[here] = srgb2lin(mk.get("colour", FIN.get("markColour", (48, 52, 56))))
lin_ = np.where(MARK[..., None], lin_ * (1 - FIN.get("markOpacity", 1.0)) + MCOL * FIN.get("markOpacity", 1.0), lin_)
out_ = np.where(lin_ <= 0.0031308, lin_ * 12.92, 1.055 * np.power(np.clip(lin_, 0, None), 1 / 2.4) - 0.055)
alb[..., :3] = np.clip(out_, 0, 1)
IMGS["albedo"].pixels.foreach_set(np.ascontiguousarray(alb, np.float32).ravel())
print("finish: panels", int(lines.sum()), "marks", int(MARK.sum()))



IMGS["albedo"].filepath_raw = os.path.join(OUT, NAME + "_albedo.png"); IMGS["albedo"].file_format = "PNG"; IMGS["albedo"].save()
save_png(px(IMGS["normal"]), NAME + "_normal")
ao, ro, me_ = px(IMGS["ao"]), px(IMGS["rough"]), px(IMGS["metal"])
save_png(np.stack([ao[..., 0], ro[..., 0], me_[..., 0], np.ones_like(ao[..., 0])], axis=-1), NAME + "_orm")
dm = px(IMGS["damage"]); dm[..., 3] = 1.0
save_png(dm, NAME + "_damage")

# ---------------------------------------------------------------- rotor discs: translucent, hidden by default, shown spinning
DISCS = CFG.get("discs", [])
for lvl in ("near", "middle"):
    for dsc in DISCS:
        par = bpy.data.objects.get(f"{lvl}_{dsc['node']}")
        if par is None:
            continue
        r, n = dsc["radius"], 48
        bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
        pt = (lambda a_, b_: (a_, b_, 0.0)) if dsc.get("plane", "xy") == "xy" else (lambda a_, b_: (0.0, a_, b_))
        cen = bm.verts.new(pt(0.0, 0.0))
        ring = [bm.verts.new(pt(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n))) for k in range(n)]
        for k in range(n):
            for f_ in (bm.faces.new([cen, ring[k], ring[(k + 1) % n]]),):
                for l_ in f_.loops:                                   # one side (the material is double-sided), mapped flat
                    q = [c_ for c_ in l_.vert.co if True]
                    a2, b2 = (q[0], q[1]) if dsc.get("plane", "xy") == "xy" else (q[1], q[2])
                    l_[uvl].uv = (0.5 + a2 / (2 * r), 0.5 + b2 / (2 * r))
        me = bpy.data.meshes.new(f"{lvl}_{dsc['name']}_disc"); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(f"{lvl}_{dsc['name']}", me); col.objects.link(o); o.parent = par
        o.matrix_parent_inverse = Matrix.Identity(4); o.matrix_basis = Matrix.Translation(dsc.get("offset", (0, 0, 0)))
        o["hiddenByDefault"] = True
if DISCS:                                                             # the disc's image: a faint blur, denser toward the tips
    F_ = 256
    yy_, xx_ = np.mgrid[0:F_, 0:F_].astype(np.float32) / (F_ - 1)
    rr = np.sqrt((xx_ - 0.5) ** 2 + (yy_ - 0.5) ** 2) * 2
    al = np.clip((rr - 0.08) / 0.1, 0, 1) * (0.16 + 0.14 * rr) + 0.22 * np.exp(-((rr - 0.95) / 0.03) ** 2)
    al = np.where(rr <= 1.0, np.clip(al * (0.85 + 0.15 * np.cos(rr * 40.0)), 0, 1), 0.0)
    dimg = np.stack([np.full_like(al, 0.06), np.full_like(al, 0.06), np.full_like(al, 0.055), al], -1)
    im_ = bpy.data.images.new(NAME + "_disc", F_, F_, alpha=True); im_.colorspace_settings.name = "sRGB"
    im_.pixels.foreach_set(np.ascontiguousarray(dimg, np.float32).ravel())
    im_.filepath_raw = os.path.join(OUT, NAME + "_disc.png"); im_.file_format = "PNG"; im_.save()

# ---------------------------------------------------------------- export: only the game's nodes, one material
for o in SRC:
    bpy.data.objects.remove(o, do_unlink=True)
ALL = [o for lvl in LEVELS.values() for o in lvl[1]]
for o in ALL:                                                         # only the atlas's uv: a source's own (its first
    for l_ in [l_.name for l_ in o.data.uv_layers if l_.name != "UVMap"]:   # "src", a second one too) would be exported
        o.data.uv_layers.remove(o.data.uv_layers[l_])                     # before it, as TEXCOORD_0
    o.data.materials.clear()
root["size"] = CFG["size"]
root["credit"] = CFG["credit"]
root["about"] = CFG["about"]
GLB = os.path.join(OUT, NAME + ".glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True,
                          export_attributes=False, export_animations=False)
DAMAGE = {"texture": 3, "channels": {"R": "holes", "G": "soot", "B": "scorch"}, "levels": [0.33, 0.66, 1.0],
          "rule": "a texel's channel shows at damage level d (0 to 1) when d > its value; 1 never shows (levels 1, 2, 3 are d = 0.33, 0.66, 1.0)"}


def finish(path):
    """One material on every primitive, its images named beside the GLB; the level prefixes off the node names; the
    source's credit in the asset's copyright."""
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": NAME + s + ".png"} for s in ("_albedo", "_normal", "_orm", "_damage") + (("_disc",) if DISCS else ())]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(len(g["images"]))]
    g["materials"] = [{"name": NAME, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                       "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "extras": {"damage": DAMAGE}}]
    if DISCS:                                                         # the rotor discs: their own blended material
        g["materials"].append({"name": NAME + "_disc", "pbrMetallicRoughness": {"baseColorTexture": {"index": 4}, "metallicFactor": 0,
                               "roughnessFactor": 1}, "alphaMode": "BLEND", "doubleSided": True})
    glass = None
    if "glass" in CFG:                                                # the canopy's glass: its own blended material
        gl_ = CFG["glass"]
        glass = len(g["materials"]); g["materials"].append({"name": NAME + "_glass", "pbrMetallicRoughness": {
            "baseColorFactor": gl_.get("colour", [0.10, 0.13, 0.17, 0.30]), "metallicFactor": 0, "roughnessFactor": gl_.get("roughness", 0.05)},
            "alphaMode": "BLEND"})
        glass_meshes = {nd_["mesh"] for nd_ in g["nodes"] if "mesh" in nd_ and nd_.get("name", "").split("_", 1)[-1] == gl_.get("node", "canopy")}
    for i_, m in enumerate(g["meshes"]):
        for p in m["primitives"]:
            p["material"] = 1 if (DISCS and m.get("name", "").endswith("_disc")) else 0
            if glass is not None and i_ in glass_meshes:
                p["material"] = glass
    for nd_ in g["nodes"]:
        for lvl in ("near_", "middle_", "far_"):
            if nd_.get("name", "").startswith(lvl):
                nd_["name"] = nd_["name"][len(lvl):]
    g.setdefault("asset", {})["copyright"] = CFG["credit"]
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
gl_uv = lambda r: [round(r[0] / SIZE, 6), round(r[1] / SIZE, 6), round((r[0] + r[2]) / SIZE, 6), round((r[1] + r[3]) / SIZE, 6)]
layout = {"about": f"{NAME}'s texture layout (a video game asset). uv as glTF reads it, from the image's top-left: [u0, v0, u1, v1].",
          "size": CFG["size"], "triangles": tris, "kinds": KIND_OF,
          "regions": {k: {"px": list(v), "uv": gl_uv(v)} for k, v in REGIONS.items()},
          "damage": dict(DAMAGE, image=NAME + "_damage.png", about="The damage mask on the same layout (linear), the A-10's rule."),
          "nodes": CFG.get("nodesAbout", {})}
with open(os.path.join(OUT, NAME + ".json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(layout, f, indent=1); f.write("\n")
print("triangles", tris)
