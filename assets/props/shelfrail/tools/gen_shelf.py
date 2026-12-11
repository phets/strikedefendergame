"""The unit shelf: the battle HUD's varnished wooden rail with felt, its tag frames, the money end and the stars end.

Run headless: blender -b --factory-startup --python assets/props/shelfrail/tools/gen_shelf.py -- <out.glb>
It needs the textures beside <out.glb>: shelf_wood_{albedo,normal,orm}.png and shelf_cork_{albedo,normal,orm}.png
(made by prep_textures.py from the SINNON generator's maps, see the README).

File frame (glTF, Y-up): metres in the depot table's units, the felt's top at y = 0, the shelf running along X, its front
(the tags' lip) towards +Z, the camera's side. Modules the game places side by side, each with its origin at its middle
on the felt's top:
- shelf_bay (0.32 wide): one stand's slot (the stand stands at its origin) and its `tag` on the lip;
- shelf_end_money (0.26 wide, closed on its left, -X): `tray` with five wells, `money_tag` on the lip;
- shelf_end_stars (0.26 wide, closed on its right, +X): `cork`, `pin_1..4`, `star_tag_1..4`;
and the loose pieces the game clones: `counter` (one 100 counter, origin at its bottom middle) and `pennant` (origin at
its hoist's top, on the pin's axis; a `droop` shape key hangs it down the pin). Every tag's card has UVs 0..1 over the
card (U along +X, V up the card): the game paints it. No text anywhere.

@module
"""
import bpy, bmesh, math, os, re, sys, json, struct
import mathutils
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..", "shelf.glb")
OUT = os.path.abspath(OUT); DIR = os.path.dirname(OUT)

W_BAY, W_END = 0.32, 0.26
WOOD_UV = 0.32                 # metres of wood per texture tile: one bay, so the grain runs on across the joins
CORK_UV = 0.12
# The rail's profile (Blender: y towards the back, z up; the camera's side is -y), the wood round the felt.
PROFILE = [(0.152, -0.022), (-0.150, -0.022), (-0.172, -0.020), (-0.176, -0.016), (-0.154, 0.010), (-0.150, 0.0145),
           (-0.144, 0.0165), (-0.137, 0.0150), (-0.130, 0.0060), (-0.126, 0.0005), (-0.124, -0.0030),
           (0.128, -0.0030), (0.130, 0.0010), (0.132, 0.0090), (0.137, 0.0120), (0.143, 0.0122), (0.149, 0.0095),
           (0.152, 0.0040)]
FACE = ((-0.176, -0.016), (-0.154, 0.010))     # the lip's sloping front face, where the tags sit
FELT = (-0.124, 0.128)
COUNTER = (0.0175, 0.006)       # radius, thickness
STACKS = 5
PINS = 4

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = {}


def material(name, base, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1.0); b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    MAT[name] = m


for k, c, m_, r in (("wood", (1, 1, 1), 0.0, 1.0), ("felt", (0.030, 0.052, 0.036), 0.0, 1.0), ("brass", (0.80, 0.60, 0.30), 1.0, 0.34),
                    ("tag_card", (0.86, 0.82, 0.70), 0.0, 0.85), ("cork", (1, 1, 1), 0.0, 1.0), ("counter", (0.82, 0.63, 0.32), 1.0, 0.30),
                    ("pennant", (0.92, 0.91, 0.86), 0.0, 0.9), ("pin_head", (0.80, 0.60, 0.30), 1.0, 0.25), ("rivet", (0.72, 0.73, 0.72), 1.0, 0.42)):
    material(k, c, m_, r)


def obj(name, bm, mats, loc=(0, 0, 0), smooth=True, parent=None, angle=35):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(MAT[m])
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(angle))
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.location = loc; o.parent = parent
    return o


def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None); col.objects.link(o); o.location = loc; o.parent = parent
    return o


def merge(bm, other):
    me = bpy.data.meshes.new("tmp"); other.to_mesh(me); other.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)


def revolve(bm, prof, n, mats=0, flip=False, cx=0.0, cy=0.0, uv_scale=None):
    uv = bm.loops.layers.uv.verify(); made = []
    L = [0.0]
    for a, b in zip(prof, prof[1:]):
        L.append(L[-1] + math.dist(a, b))
    rings = []
    for (r, z) in prof:
        rings.append([bm.verts.new((cx, cy, z))] * n if r < 1e-9 else
                     [bm.verts.new((cx + r * math.sin(2 * math.pi * i / n), cy + r * math.cos(2 * math.pi * i / n), z)) for i in range(n)])
    for k in range(len(prof) - 1):
        A, B = rings[k], rings[k + 1]
        mi = mats[k] if isinstance(mats, (list, tuple)) else mats
        for i in range(n):
            j = (i + 1) % n
            vs = [A[i], A[j], B[j], B[i]]
            uvs = [(i / n, L[k] / L[-1]), ((i + 1) / n, L[k] / L[-1]), ((i + 1) / n, L[k + 1] / L[-1]), (i / n, L[k + 1] / L[-1])]
            keep = [q for q in range(4) if q == 0 or vs[q] is not vs[q - 1]]
            if len(keep) > 1 and vs[keep[-1]] is vs[keep[0]]:
                keep = keep[:-1]
            if len(keep) < 3:
                continue
            f = bm.faces.new([vs[q] for q in keep]); f.material_index = mi; made.append(f)
            for lp, q in zip(f.loops, keep):
                lp[uv].uv = uvs[q]
    if flip:
        bmesh.ops.reverse_faces(bm, faces=made)
    return made


def box(bm, x0, x1, y0, y1, z0, z1, mat=0):
    vs = [bm.verts.new(p) for p in [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]]
    made = [bm.faces.new([vs[a] for a in q]) for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    for f in made:
        f.material_index = mat
    return made


def planar_uv(bm, mats, scale, u0=0.0):
    """Wood/cork UVs: U along X (the grain), V along the other axis given; scale metres per tile."""
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index not in mats:
            continue
        n = f.normal
        for lp in f.loops:
            p = lp.vert.co
            if abs(n.x) > 0.7:                      # an end: the grain runs up it
                lp[uv].uv = (p.y / scale, p.z / scale)
            elif abs(n.z) > 0.7:
                lp[uv].uv = (p.x / scale + u0, p.y / scale)
            else:
                lp[uv].uv = (p.x / scale + u0, (p.z + p.y * 0.3) / scale)


# The end-cap (the olive case's language, art direction 2026-12-11: "olive rail, foam, DYMO"; the Zarges case's,
# assets/props/zarges): a pressed aluminium end-cap closing the rail's extrusion, painted olive with it (its faces are
# the rail's `wood`, which the game paints as the rail: src/ui/shelf/foamBed.ts paintModules), its corners rounded, a
# rib pressed round its face and two bare aluminium rivets. Its outline and thickness are the old board's, so the
# shelf's measures and the modules' joins are unchanged.
CAP_OUTLINE = [(0.156, -0.024), (-0.180, -0.024), (-0.181, -0.016), (-0.156, 0.022), (-0.140, 0.026), (0.140, 0.020),
               (0.156, 0.012)]
CAP = {"t": 0.010, "round": 0.008, "rib_in": 0.011, "rib_w": 0.005, "rib_h": 0.0014, "edge": 0.0022,
       "rivet_r": 0.0034, "rivet_h": 0.0017, "rivets": ((-0.128, -0.004), (0.118, -0.008))}


def rounded(pts, r, steps=6):
    """The closed outline `pts` (y, z) with each corner filleted by up to `r` (never past a third of its edges)."""
    out = []
    n = len(pts)
    for i in range(n):
        p0, p1, p2 = mathutils.Vector(pts[i - 1]), mathutils.Vector(pts[i]), mathutils.Vector(pts[(i + 1) % n])
        a, b = (p0 - p1), (p2 - p1)
        la, lb = a.length, b.length
        a.normalize(); b.normalize()
        ang = math.acos(max(-1.0, min(1.0, a.dot(b))))
        if ang > math.radians(175):
            out.append(tuple(p1)); continue
        d = min(r / math.tan(ang / 2), la / 3, lb / 3)
        s, e = p1 + a * d, p1 + b * d
        # a quadratic arc through the corner: s -> p1 (control) -> e
        for k in range(steps + 1):
            t = k / steps
            q = s * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + e * t * t
            out.append((q.x, q.y))
    return out


def offset(pts, d):
    """The closed outline moved in by `d` (each point along its two edges' inward normals; counter-clockwise or not)."""
    n = len(pts)
    area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
    sgn = 1 if area > 0 else -1
    out = []
    for i in range(n):
        p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
        ns = []
        for a, b in ((p0, p1), (p1, p2)):
            ty, tz = b[0] - a[0], b[1] - a[1]; l = math.hypot(ty, tz) or 1.0
            ns.append((-tz / l * sgn, ty / l * sgn))
        ny, nz = ns[0][0] + ns[1][0], ns[0][1] + ns[1][1]; l = math.hypot(ny, nz) or 1.0
        k = d / max(0.4, (ny / l) * ns[0][0] + (nz / l) * ns[0][1])
        out.append((p1[0] + ny / l * k, p1[1] + nz / l * k))
    return out


def end_cap(side, w):
    """The end-cap closing side `side` (-1 left, +1 right) of a module `w` wide: its plate (`wood`, the rail's paint),
    the rib pressed round its outer face and its rivets (`rivet`)."""
    bm = bmesh.new()
    rim = rounded(CAP_OUTLINE, CAP["round"])
    x_in = side * w / 2                                   # the face against the rail
    x_out = x_in + side * CAP["t"]                       # the outer face
    e = CAP["edge"]
    # the plate: its inner face, a soft edge round its outer face (the extrusion's pressing), its outer face
    soft = offset(rim, e)
    inner = [bm.verts.new((x_in, y, z)) for y, z in rim]
    mid = [bm.verts.new((x_out - side * e, y, z)) for y, z in rim]
    outer = [bm.verts.new((x_out, y, z)) for y, z in soft]
    n = len(rim)
    for A, B in ((inner, mid), (mid, outer)):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([A[i], A[j], B[j], B[i]])
    bm.faces.new(inner); bm.faces.new(outer)
    # the rib: a band pressed out of the outer face, `rib_in` inside the edge, `rib_w` wide, `rib_h` proud
    a_, c_ = offset(rim, CAP["rib_in"]), offset(rim, CAP["rib_in"] + CAP["rib_w"])
    b_ = offset(rim, CAP["rib_in"] + CAP["rib_w"] / 2)
    x_rib = x_out + side * CAP["rib_h"]
    ra = [bm.verts.new((x_out + side * 0.0002, y, z)) for y, z in a_]
    rb = [bm.verts.new((x_rib, y, z)) for y, z in b_]
    rc = [bm.verts.new((x_out + side * 0.0002, y, z)) for y, z in c_]
    for A, B in ((ra, rb), (rb, rc)):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([A[i], A[j], B[j], B[i]])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # (Every face out of the plate's middle: recalc can't tell for the open rib band, so orient by the outer side.)
    for f in bm.faces:
        f.normal_update()
        c = f.calc_center_median()
        if abs(f.normal.x) > 0.5 and (f.normal.x > 0) != (side > 0) and abs(c.x - x_in) > 1e-5:
            f.normal_flip()
    for f in bm.faces:
        f.material_index = 0
    # the rivets: low domes on the outer face, inside the rib
    for y, z in CAP["rivets"]:
        rv = bmesh.new()
        prof = [(CAP["rivet_r"], 0.0), (CAP["rivet_r"] * 0.92, CAP["rivet_h"] * 0.55), (CAP["rivet_r"] * 0.6, CAP["rivet_h"] * 0.92), (0.0, CAP["rivet_h"])]
        made = revolve(rv, prof, n=14, mats=2)
        # (Revolved about z; turned to stand out of the plate along ±x, then moved onto it.)
        bmesh.ops.rotate(rv, verts=rv.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(side * math.pi / 2, 3, "Y"))
        bmesh.ops.translate(rv, verts=rv.verts, vec=(x_out, y, z))
        bmesh.ops.recalc_face_normals(rv, faces=list(rv.faces))
        merge(bm, rv)
    return bm


def rail(w, cap=0, u0=0.0):
    """The rail's wood (profile extruded along X over width w) and its felt; `cap` -1/+1 closes the left/right end with
    the olive case's pressed end-cap (end_cap), standing a little proud of the profile."""
    bm = bmesh.new()
    n = len(PROFILE)
    L = [bm.verts.new((-w / 2, y, z)) for y, z in PROFILE]; R = [bm.verts.new((w / 2, y, z)) for y, z in PROFILE]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([L[i], L[j], R[j], R[i]])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    ends = []
    for side, ring in ((-1, L), (1, R)):
        if side == cap:
            continue
        # an open end (it meets the next module): closed flat, hidden by the neighbour
        tris = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=[e for e in bm.edges if all(v in ring for v in e.verts)])["geom"]
        ends += [f for f in tris if isinstance(f, bmesh.types.BMFace)]
    for f in ends:
        f.normal_update()
        if (f.normal.x > 0) != (f.calc_center_median().x > 0):
            f.normal_flip()
    if cap:
        merge(bm, end_cap(cap, w))
    for f in bm.faces:
        if f.material_index != 2:
            f.material_index = 0
    planar_uv(bm, [0], WOOD_UV, u0)
    # the felt: a slab in the recess, its own material
    fb = bmesh.new(); made = box(fb, -w / 2, w / 2, FELT[0], FELT[1], -0.0030, 0.0)
    uv = fb.loops.layers.uv.verify()
    for f in made:
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x * 4, lp.vert.co.y * 4)
        f.material_index = 1
    merge(bm, fb)
    return bm


def on_face(u, v, n=0.0):
    """A point on the lip's sloping face: u along X, v up the face from its foot (metres), n out of it."""
    (y0, z0), (y1, z1) = FACE
    d = mathutils.Vector((y1 - y0, z1 - z0)); ln = d.length; d /= ln
    nn = mathutils.Vector((-d.y, d.x))             # out of the face, towards -y (the camera)
    if nn.x > 0:
        nn = -nn
    return (u, y0 + d.x * v + nn.x * n, z0 + d.y * v + nn.y * n)


def face_len():
    return math.dist(*FACE)


def tag(name, w, h, cu, parent):
    """A brass card frame on the lip's face, centred at u = cu, with a cream card inset (UVs 0..1 over the card)."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.verify()
    v0 = (face_len() - h) / 2; b = 0.0022; t = 0.0012
    def quad(pts, mat, uvs=None):
        f = bm.faces.new([bm.verts.new(on_face(*p)) for p in pts]); f.material_index = mat
        for lp, q in zip(f.loops, uvs or [(0.5, 0.5)] * len(pts)):
            lp[uv].uv = q
        return f
    x0, x1, y0, y1 = cu - w / 2, cu + w / 2, v0, v0 + h
    # the frame: four bars standing t proud, each a top and its inner and outer sides
    for (a0, a1, c0, c1) in ((x0 - b, x1 + b, y0 - b, y0), (x0 - b, x1 + b, y1, y1 + b), (x0 - b, x0, y0, y1), (x1, x1 + b, y0, y1)):
        quad([(a0, c0, t), (a1, c0, t), (a1, c1, t), (a0, c1, t)], 0)
        quad([(a0, c0, 0), (a1, c0, 0), (a1, c0, t), (a0, c0, t)], 0)
        quad([(a1, c1, 0), (a0, c1, 0), (a0, c1, t), (a1, c1, t)], 0)
        quad([(a0, c1, 0), (a0, c0, 0), (a0, c0, t), (a0, c1, t)], 0)
        quad([(a1, c0, 0), (a1, c1, 0), (a1, c1, t), (a1, c0, t)], 0)
    # the card, a hair proud of the wood
    quad([(x0, y0, 0.0004), (x1, y0, 0.0004), (x1, y1, 0.0004), (x0, y1, 0.0004)], 1, [(0, 0), (1, 0), (1, 1), (0, 1)])
    for f in bm.faces:
        f.normal_update()
    # every face looks out of the face (towards -y) or sideways: orient by the face's centre against the lip
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for f in bm.faces:
        if f.material_index == 1 and f.normal.y > 0:
            f.normal_flip()
    return obj(name, bm, ["brass", "tag_card"], smooth=False, parent=parent)


# ---------------------------------------------------------------- shelf_bay
bay = empty("shelf_bay")
obj("rail", rail(W_BAY), ["wood", "felt"], parent=bay, angle=40)
tag("tag", 0.130, 0.024, 0.0, bay)

# ---------------------------------------------------------------- shelf_end_money: the tray and its tag
money = empty("shelf_end_money", (-(W_BAY + W_END) / 2 - 0.02, 0, 0))
obj("rail", rail(W_END, cap=-1, u0=-0.5 - W_END / 2 / WOOD_UV), ["wood", "felt", "rivet"], parent=money, angle=40)
bm = bmesh.new()
pitch = 0.040; xs = [pitch * (i - (STACKS - 1) / 2) for i in range(STACKS)]
tw, td = pitch * STACKS + 0.012, 0.056
# a shallow brass tray: a flat plate with a rolled rim, five wells pressed into it
box(bm, -tw / 2, tw / 2, -td / 2, td / 2, 0.0, 0.0030)
bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0012, segments=2, affect="EDGES")
for x in xs:
    t = bmesh.new()
    revolve(t, [(COUNTER[0] + 0.0030, 0.0030), (COUNTER[0] + 0.0022, 0.0040), (COUNTER[0] + 0.0014, 0.0040), (COUNTER[0] + 0.0010, 0.0031)], n=32, cx=x, cy=0.0)
    merge(bm, t)
uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co.x * 6 + 0.5, lp.vert.co.y * 6 + 0.5)
tray = obj("tray", bm, ["brass"], loc=(0.0, 0.010, 0.0), parent=money)
tray["wells"] = [[x, 0.0030, -0.010] for x in xs]     # glTF: x, y (the well's floor), z
tag("money_tag", 0.110, 0.024, 0.0, money)

# ---------------------------------------------------------------- shelf_end_stars: the cork strip, pins, their tags
stars = empty("shelf_end_stars", ((W_BAY + W_END) / 2 + 0.02, 0, 0))
obj("rail", rail(W_END, cap=1, u0=0.5 + W_END / 2 / WOOD_UV), ["wood", "felt", "rivet"], parent=stars, angle=40)
bm = bmesh.new()
cw, cd, ch = 0.21, 0.050, 0.012
box(bm, -cw / 2, cw / 2, -cd / 2, cd / 2, 0.0, ch)
bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0015, segments=2, affect="EDGES")
planar_uv(bm, [0], CORK_UV)
obj("cork", bm, ["cork"], loc=(0, 0.030, 0), parent=stars, angle=50)
px = [cw / PINS * (i - (PINS - 1) / 2) for i in range(PINS)]
PIN_H = 0.150
for i, x in enumerate(px):
    bm = bmesh.new()
    revolve(bm, [(0.0, -0.006), (0.0011, -0.006), (0.0011, PIN_H - 0.003), (0.0, PIN_H - 0.003)], n=10, flip=True)
    revolve(bm, [(0.0, PIN_H + 0.0034)] + [(0.0036 * math.sin(a), PIN_H + 0.0034 * math.cos(a)) for a in np.linspace(0.3, math.pi - 0.3, 6)] + [(0.0, PIN_H - 0.0034)], n=16, mats=1)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5, 0.5)
    obj(f"pin_{i + 1}", bm, ["brass", "pin_head"], loc=(x, 0.030, ch), parent=stars)
    # its count tag: a small blank cream card leaning on the cork's front, at the pin's foot
    tb = bmesh.new(); uv = tb.loops.layers.uv.verify()
    tw_, th_ = 0.030, 0.016
    lean = math.radians(18)
    p = [(-tw_ / 2, 0), (tw_ / 2, 0), (tw_ / 2, th_), (-tw_ / 2, th_)]
    vs = [tb.verts.new((u, -0.0008 - v * math.sin(lean), v * math.cos(lean))) for u, v in p]
    vb = [tb.verts.new((u, -v * math.sin(lean), v * math.cos(lean))) for u, v in p]
    f = tb.faces.new(vs[::-1])
    f.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
    for lp in f.loops:
        k = vs.index(lp.vert); lp[uv].uv = [(0, 0), (1, 0), (1, 1), (0, 1)][k]
    fb2 = tb.faces.new(vb); fb2.normal_update()
    if fb2.normal.y < 0:
        fb2.normal_flip()
    for i2 in range(4):
        j2 = (i2 + 1) % 4; s = tb.faces.new([vs[i2], vs[j2], vb[j2], vb[i2]]); s.normal_update()
    for g in tb.faces:
        if g is not f:
            for lp in g.loops:
                lp[uv].uv = (0.5, 0.5)
    obj(f"star_tag_{i + 1}", tb, ["tag_card"], loc=(x, 0.030 - cd / 2 - 0.004, 0.0), smooth=False, parent=stars)

# ---------------------------------------------------------------- the loose pieces: a counter, a pennant
bm = bmesh.new()
r, h = COUNTER
prof = [(0.0, 0.0), (r - 0.0006, 0.0), (r, 0.0006), (r, h - 0.0006), (r - 0.0006, h), (r - 0.0026, h), (r - 0.0030, h - 0.0005),
        (r - 0.0060, h - 0.0005), (r - 0.0064, h), (0.0, h)]
revolve(bm, prof, n=48, flip=True)
for v in bm.verts:                                     # the milled edge
    rr = math.hypot(v.co.x, v.co.y)
    if abs(rr - r) < 1e-6 and 0.0005 < v.co.z < h - 0.0005:
        th = math.atan2(v.co.x, v.co.y); k = 1.0 - 0.012 * (0.5 + 0.5 * math.cos(24 * th))
        v.co.x *= k; v.co.y *= k
uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co.x / (2 * r) + 0.5, lp.vert.co.y / (2 * r) + 0.5)
obj("counter", bm, ["counter"], loc=(0, -0.30, 0), angle=30)

bm = bmesh.new(); uv = bm.loops.layers.uv.verify()
PL, PH, NU, NV = 0.040, 0.026, 10, 4                   # the pennant: length out from the pin, hoist height, grid
grid = []
for i in range(NU + 1):
    u = i / NU; row = []
    y = 0.0025 * math.sin(u * math.pi * 1.6) * u        # a gentle wave
    if i == NU:                                         # the tip: one point
        grid.append([bm.verts.new((PL + 0.0014, y, -PH / 2))] * (NV + 1)); continue
    for j in range(NV + 1):
        v = j / NV
        hh = PH * (1 - u)                              # a tapering triangle from the hoist (z 0 to -PH)
        row.append(bm.verts.new((u * PL + 0.0014, y, -PH / 2 + (v - 0.5) * hh)))
    grid.append(row)
faces = []
for i in range(NU):
    for j in range(NV):
        vs = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]
        uniq = []
        for v_ in vs:
            if v_ not in uniq:
                uniq.append(v_)
        f = bm.faces.new(uniq); faces.append(f)
for f in faces:
    for lp in f.loops:
        for i in range(NU + 1):
            if lp.vert in grid[i]:
                j = grid[i].index(lp.vert); lp[uv].uv = (i / NU, j / NV if i < NU else 0.5); break
# the hoist sleeve round the pin
revolve(bm, [(0.0016, -PH), (0.0016, 0.0)], n=10, mats=0)
pen = obj("pennant", bm, ["pennant"], loc=(0.10, -0.30, 0), smooth=True, angle=60)
# its droop: the cloth hangs down the pin, its tip below the hoist
pen.shape_key_add(name="Basis", from_mix=False)
dk = pen.shape_key_add(name="droop", from_mix=False); dk.value = 0.0
for i, v in enumerate(pen.data.vertices):
    x, y, z = v.co
    if x > 0.0017:
        d = x - 0.0014; a = math.radians(78) * min(1.0, d / PL * 1.3)
        dk.data[i].co = (0.0014 + d * math.cos(a) * 0.35, y + 0.0015 * math.sin(d * 60), z - d * math.sin(a) * 0.95)

# ---------------------------------------------------------------- the export (Y-up), then names and materials fixed
for o, about in ((bay, "one stand's slot: the stand at the origin; tag: its card UVs 0..1 (U along +X, V up)"),
                 (money, "tray: the wells' floors in its extras (glTF x, y, z); stacks of counters 0.006 apart"),
                 (stars, "pennants run up pin_N from the cork's top to its head (0.150); star_tag_N: card UVs 0..1")):
    o["about"] = about
bpy.ops.object.select_all(action="DESELECT")
for o in col.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                          export_materials="EXPORT", export_extras=True, export_animations=False, export_morph=True,
                          export_morph_normal=True)
b = open(OUT, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
for nd in j["nodes"]:
    nd["name"] = re.sub(r"\.\d{3}$", "", nd["name"])
for me in j["meshes"]:
    me["name"] = re.sub(r"\.\d{3}$", "", me["name"])
    if "weights" in me:
        me["weights"] = [0.0] * len(me["weights"])        # the pennant flies at rest: its droop is 0
IM = ["shelf_wood_albedo", "shelf_wood_normal", "shelf_wood_orm", "shelf_cork_albedo", "shelf_cork_normal", "shelf_cork_orm"]
j["images"] = [{"uri": f"{n}.png"} for n in IM]
j["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
j["textures"] = [{"source": i, "sampler": 0} for i in range(len(IM))]


def textured(k):
    return {"pbrMetallicRoughness": {"baseColorTexture": {"index": k}, "metallicFactor": 0, "roughnessFactor": 1,
                                     "metallicRoughnessTexture": {"index": k + 2}},
            "normalTexture": {"index": k + 1}, "occlusionTexture": {"index": k + 2}}


def plain(c, m, r, extra=None):
    d = {"pbrMetallicRoughness": {"baseColorFactor": [*c, 1], "metallicFactor": m, "roughnessFactor": r}}
    d.update(extra or {})
    return d


DEF = {"wood": textured(0), "cork": textured(3), "felt": plain((0.030, 0.052, 0.036), 0, 1),
       "brass": plain((0.80, 0.60, 0.30), 1, 0.34), "tag_card": plain((0.86, 0.82, 0.70), 0, 0.85),
       "counter": plain((0.82, 0.63, 0.32), 1, 0.30), "pin_head": plain((0.80, 0.60, 0.30), 1, 0.25),
       "pennant": plain((0.92, 0.91, 0.86), 0, 0.9, {"doubleSided": True}),
       "rivet": plain((0.72, 0.73, 0.72), 1, 0.42)}
j["materials"] = [{"name": m["name"], **DEF[m["name"]]} for m in j["materials"]]
t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * ((4 - len(t) % 4) % 4)
open(OUT, "wb").write(b[:8] + struct.pack("<I", 20 + len(t) + len(rest)) + struct.pack("<I", len(t)) + b"JSON" + t + rest)
tris = {}
for o in col.objects:
    if o.type == "MESH":
        k = f"{o.parent.name if o.parent else '-'}/{o.name}"; tris[k] = sum(len(p.vertices) - 2 for p in o.data.polygons)
print("written", OUT, tris, "total", sum(tris.values()))
