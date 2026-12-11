"""The chapter screen's transport case (a video game prop): an olive-painted aluminium case in the Zarges style that the
game drops on the table and opens flat into the mission chooser (the owner's opening sequence, 2026-12-11). The sand map
lies in the open lid (`lid_inner_floor`), the base holds the foam with the player's unit models (`base_inner_floor`), and
the chapter's name is stencilled on the lid's top (`lid_stencil_area`).

Real size, metres; glTF +Y up, the latches' side toward +Z (the viewer), the hinge at the back (-Z):
- `zarges` (root, at the middle of the floor)
  - `base`: the open box (ribbed walls with two pressed beads, the rolled rim, bare aluminium inside), floor at y = 0
    - `base_fittings`: the base's eight cast corner caps, the latches' plates, the hinge's base knuckles, the
      handles' brackets
    - `base_inner_floor`: the flat floor inside (where the foam goes), facing +Y
    - `latch_1` `latch_2` `latch_3`: the clamp latches, left to right, each pivoted at its knuckle (axis X):
      rotation.x 0 shut, about +1.9 rad swung open, its top out toward +Z
    - `handle_l` (-X end), `handle_r` (+X end): the folding bail handles, pivoted at their brackets (axis Z): hanging at
      0; lifted out level at -PI/2 (handle_l) and +PI/2 (handle_r)
  - `lid`: its origin on the hinge line (axis X): rotation.x 0 shut, -PI/2 upright, -PI open flat behind the case
    - `lid_fittings`: the lid's four corner caps, the latches' keepers, the hinge's lid knuckles, the runners' bolts
    - `lid_inner_floor`: the flat inside of the lid (where the sand map goes): faces down when shut, up when open flat
    - `runner_1` (front), `runner_2` (back): the wooden slats on the lid's top, along X
    - `lid_stencil_area`: a flat quad on the lid's top between the runners, 0.5 mm proud, UV 0..1 over it

Materials: `paint` (olive, worn to bare aluminium at the rim, beads and edges: a 2048 albedo and ORM), `metal` (cast
and pressed aluminium: 1024), `wood` (weathered grey-brown: 512), `stencil` (clean olive paint: 1024 x 512), and three
plain ones with no texture: `alu_inner` (the bare inside walls), `base_inner_floor`, `lid_inner_floor`.

Blender 5.2, headless, every path absolute:
  blender -b --factory-startup --python gen_zarges.py -- <out folder> [--gpu]
It writes zarges.glb and its PNGs into the folder. The wear is seeded by position, so it comes out the same each time.
"""
import bpy, bmesh, math, os, sys, json, struct
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index("--") + 1:]
OUT = ARGS[0]
GPU = "--gpu" in ARGS
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- the measures (Blender: x right, -y the front, z up)
WX, WY = 0.393, 0.293          # half the wall's plane, so the rim and caps come to 0.80 x 0.60
R = 0.016                      # the walls' corner radius
ARC = 6                        # segments in each corner's arc
BASE_TOP = 0.300               # the base's rim top: the lid closes on it
LID_TOP = 0.3805               # the lid's top panel
CAP = 0.008                    # the corner caps stand this far out of the wall's plane
HINGE = Vector((0.0, WY + 0.011, BASE_TOP))   # the lid's pivot: the hinge's axis, behind the rim
LATCH_X = (-0.25, 0.0, 0.25)
LATCH_PIVOT_Z, LATCH_OUT = 0.236, WY + 0.013  # the latches' knuckles
HANDLE_Z, HANDLE_OUT, HANDLE_SPAN = 0.262, WX + 0.016, 0.068   # the handles' pivots (each end), their half spread
RUNNER_Y, RUNNER_W, RUNNER_H, RUNNER_L = 0.19, 0.046, 0.020, 0.74

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def obj(name, me=None, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    o.parent = parent; o.location = loc
    return o


# ---------------------------------------------------------------- mesh building: plain lists, then one mesh
class Builder:
    """Vertices, faces, a material per face and a wear weight per vertex (0 flat paint .. 1 the rim's crest)."""
    def __init__(self):
        self.v, self.f, self.m, self.w = [], [], [], []

    def vert(self, p, w=0.0):
        self.v.append(tuple(p)); self.w.append(w); return len(self.v) - 1

    def face(self, idx, mat=0):
        self.f.append(tuple(idx)); self.m.append(mat)

    def add_bm(self, bm, mat=0, offset=Vector()):
        base = len(self.v)
        bm.verts.index_update()
        for vv in bm.verts:
            self.vert(vv.co + offset, 0.0)
        for ff in bm.faces:
            self.face([base + vv.index for vv in ff.verts], mat)

    def mesh(self, name, mats, origin=Vector(), smooth_angle=38.0):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(Vector(p) - origin) for p in self.v], [], self.f)
        me.validate(clean_customdata=False)
        for p, k in zip(me.polygons, self.m):
            p.material_index = k
        for m in mats:
            me.materials.append(m)
        a = me.attributes.new("wear", "FLOAT", "POINT")
        a.data.foreach_set("value", self.w[:len(me.vertices)])
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(smooth_angle))
        return me


def ring(d, z, hx=WX, hy=WY, r=R):
    """The rounded rectangle `d` out of the wall's plane at height z: (point, on a corner) in order round +Z."""
    pts = []
    rr = max(r + d, 0.0008)
    for cx, cy, a0 in ((hx - r, -(hy - r), -90), (hx - r, hy - r, 0), (-(hx - r), hy - r, 90), (-(hx - r), -(hy - r), 180)):
        for k in range(ARC + 1):
            a = math.radians(a0 + 90 * k / ARC)
            pts.append(((cx + rr * math.cos(a), cy + rr * math.sin(a), z), 0 < k < ARC))
    return pts


def sweep(b, profile, mats):
    """A skin swept round the case along `profile` [(d, z, wear)], edge i given material mats[i]; the rings' indices."""
    rings = []
    for d, z, w in profile:
        rings.append([b.vert(p, min(1.0, w + (0.35 if corner else 0.0) * (1 if w > 0.05 else 0.4))) for p, corner in ring(d, z)])
    n = len(rings[0])
    for i in range(len(rings) - 1):
        a, c = rings[i], rings[i + 1]
        for j in range(n):
            k = (j + 1) % n
            b.face((a[j], a[k], c[k], c[j]), mats[i])
    return rings


def fill(b, ids, mat, flip=False):
    b.face(list(reversed(ids)) if flip else ids, mat)


def box_bm(lo, hi, bevel=0.0, segs=2, vertical_only=False):
    bm = bmesh.new()
    g = bmesh.ops.create_cube(bm, size=1.0)
    c = (Vector(lo) + Vector(hi)) / 2; s = Vector(hi) - Vector(lo)
    for v in g["verts"]:
        v.co = Vector((v.co.x * s.x, v.co.y * s.y, v.co.z * s.z)) + c
    if bevel > 0:
        edges = [e for e in bm.edges if not vertical_only or abs((e.verts[0].co - e.verts[1].co).normalized().z) > 0.9]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segs, affect="EDGES", profile=0.5, clamp_overlap=True)
    return bm


def cyl_bm(a, b_, r, n=12, cap=True):
    bm = bmesh.new()
    a, b_ = Vector(a), Vector(b_); d = b_ - a
    g = bmesh.ops.create_cone(bm, cap_ends=cap, segments=n, radius1=r, radius2=r, depth=d.length)
    q = d.normalized().to_track_quat("Z", "Y")
    for v in g["verts"]:
        v.co = q @ v.co + (a + b_) / 2
    return bm


def tube_bm(points, r, n=10):
    """A round bar along a polyline (the handles' bails, the latches' wire), its ends capped."""
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    loops, q, t0 = [], None, None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        # (the ring carried along the bar by the turn between tangents, so a bend never twists it)
        q = t.to_track_quat("Z", "Y") if q is None else t0.rotation_difference(t) @ q
        t0 = t
        loops.append([bm.verts.new(p + q @ Vector((r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), 0))) for k in range(n)])
    for a, c in zip(loops, loops[1:]):
        for k in range(n):
            bm.faces.new((a[k], a[(k + 1) % n], c[(k + 1) % n], c[k]))
    bm.faces.new(list(reversed(loops[0]))); bm.faces.new(loops[-1])
    return bm


def solid_shell(bm, keep, thickness):
    """`bm`'s faces that `keep(normal)` allows, given `thickness` inward (a cast cap over a corner)."""
    bm.normal_update()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.normal)], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    me = bpy.data.meshes.new("tmp"); bm.to_mesh(me); bm.free()
    o = obj("tmp", me); md = o.modifiers.new("s", "SOLIDIFY"); md.thickness = thickness; md.offset = -1; md.use_even_offset = True
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg)
    out = bmesh.new(); out.from_mesh(ev.to_mesh()); ev.to_mesh_clear()
    bpy.data.objects.remove(o); bpy.data.meshes.remove(me)
    out.verts.index_update()
    return out


def corner_cap(sx, sy, z0, z1, closed_z):
    """A cast corner cap over corner (sx, sy) from z0 to z1, closed on top (closed_z +1), bottom (-1) or open (0)."""
    L = 0.052
    lo = Vector((min(sx * (WX + CAP), sx * (WX - L)), min(sy * (WY + CAP), sy * (WY - L)), z0))
    hi = Vector((max(sx * (WX + CAP), sx * (WX - L)), max(sy * (WY + CAP), sy * (WY - L)), z1))
    bm = box_bm(lo, hi, bevel=0.022 if closed_z == 0 else 0.016, segs=4, vertical_only=closed_z == 0)

    def keep(n):
        if n.x * sx < -0.3 or n.y * sy < -0.3:
            return False
        if closed_z == 0:
            return abs(n.z) < 0.5
        return n.z * closed_z > -0.3
    return solid_shell(bm, keep, CAP)


# ---------------------------------------------------------------- the materials (procedural, baked below)
def mat(name, colour=(0.5, 0.5, 0.5), metal=0.0, rough=0.5):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1); b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    return m


M = {k: mat(k) for k in ("paint", "metal", "wood", "stencil")}
M["alu_inner"] = mat("alu_inner", (0.42, 0.42, 0.40), 1.0, 0.48)
M["base_inner_floor"] = mat("base_inner_floor", (0.16, 0.16, 0.16), 0.0, 0.9)
M["lid_inner_floor"] = mat("lid_inner_floor", (0.16, 0.16, 0.16), 0.0, 0.9)

# ---------------------------------------------------------------- the base: ribbed skin, rim, bare inside
root = obj("zarges")
BEAD = lambda z0: [(0.0, z0, 0.0), (0.0015, z0 + 0.004, 0.35), (0.0035, z0 + 0.010, 0.75), (0.0035, z0 + 0.021, 0.75),
                   (0.0015, z0 + 0.027, 0.35), (0.0, z0 + 0.031, 0.0)]
P_BASE = ([(-0.03, 0.004, 0.0), (-0.008, 0.004, 0.6), (-0.003, 0.005, 0.9), (0.0, 0.010, 0.6)] + BEAD(0.082) + BEAD(0.172) +
          [(0.0, 0.279, 0.05), (0.003, 0.283, 0.5), (0.0055, 0.288, 0.9), (0.006, 0.293, 1.0), (0.0045, 0.2975, 1.0),
           (0.0015, 0.2995, 0.95), (-0.003, BASE_TOP, 0.8), (-0.004, 0.297, 0.3), (-0.004, 0.0045, 0.0)])
PAINT, ALU = 0, 1
base_mats = [PAINT] * (len(P_BASE) - 3) + [ALU, ALU]
b = Builder()
rings = sweep(b, P_BASE, base_mats)
fill(b, rings[0], PAINT, flip=True)                                  # the bottom, facing down
base = obj("base", b.mesh("base", [M["paint"], M["alu_inner"]]), root)

b = Builder(); fill(b, [b.vert(p) for p, _ in ring(-0.004, 0.0045)], 0)
base_floor = obj("base_inner_floor", b.mesh("base_inner_floor", [M["base_inner_floor"]]), base)

# ---------------------------------------------------------------- the lid: a shallow tray, its origin on the hinge line
P_LID = [(-0.004, 0.376, 0.0), (-0.004, 0.3035, 0.2), (-0.003, 0.3005, 0.6), (0.0015, 0.3005, 0.95), (0.0045, 0.3025, 1.0),
         (0.006, 0.307, 1.0), (0.0055, 0.312, 0.9), (0.003, 0.317, 0.5), (0.0, 0.321, 0.1), (0.0, 0.368, 0.15),
         (-0.0015, 0.3745, 0.7), (-0.0045, 0.3785, 0.9), (-0.009, LID_TOP, 0.45), (-0.03, LID_TOP, 0.0)]
lid_mats = [ALU, ALU] + [PAINT] * (len(P_LID) - 3)
b = Builder()
rings = sweep(b, P_LID, lid_mats)
fill(b, rings[-1], PAINT)                                            # the top panel, facing up
lid = obj("lid", b.mesh("lid", [M["paint"], M["alu_inner"]], origin=HINGE), root, HINGE)

b = Builder(); fill(b, [b.vert(p) for p, _ in ring(-0.004, 0.376)], 0, flip=True)   # faces down when shut
lid_floor = obj("lid_inner_floor", b.mesh("lid_inner_floor", [M["lid_inner_floor"]], origin=HINGE), lid)

# ---------------------------------------------------------------- the fittings: caps, hinge, latch plates and keepers, brackets
bf, lf = Builder(), Builder()
for sx in (-1, 1):
    for sy in (-1, 1):
        bf.add_bm(corner_cap(sx, sy, 0.0, 0.058, -1))
        bf.add_bm(corner_cap(sx, sy, 0.246, 0.2985, 0))
        lf.add_bm(corner_cap(sx, sy, 0.3012, LID_TOP + 0.0008, 1))
# The piano hinge: alternate knuckles on the base and the lid, each with its leaf on its wall.
KN = 12
x0, x1 = -0.33, 0.33
for k in range(KN):
    a = x0 + (x1 - x0) * k / KN + 0.0007; c = x0 + (x1 - x0) * (k + 1) / KN - 0.0007
    (bf if k % 2 == 0 else lf).add_bm(cyl_bm((a, HINGE.y, HINGE.z), (c, HINGE.y, HINGE.z), 0.0048, 10))
bf.add_bm(box_bm((x0, WY + 0.0035, 0.262), (x1, WY + 0.0065, 0.297), 0.0012, 1))
for k in range(KN // 2):                                  # the base leaf's tongues up to its knuckles
    a = x0 + (x1 - x0) * (2 * k) / KN + 0.002; c = x0 + (x1 - x0) * (2 * k + 1) / KN - 0.002
    bf.add_bm(box_bm((a, WY + 0.0065, 0.290), (c, HINGE.y - 0.003, 0.2985)))
lf.add_bm(box_bm((x0, WY + 0.0035, 0.3035), (x1, WY + 0.0065, 0.338), 0.0012, 1))
for k in range(KN // 2):
    a = x0 + (x1 - x0) * (2 * k + 1) / KN + 0.002; c = x0 + (x1 - x0) * (2 * k + 2) / KN - 0.002
    lf.add_bm(box_bm((a, WY + 0.0065, 0.3015), (c, HINGE.y - 0.003, 0.310)))
# The latches' plates on the base (with the knuckle's two cheeks) and their keepers on the lid.
for x in LATCH_X:
    bf.add_bm(box_bm((x - 0.030, -WY - 0.004, 0.214), (x + 0.030, -WY + 0.0005, 0.276), 0.003, 2))
    for s in (-1, 1):
        bf.add_bm(box_bm((x + s * 0.0215 - 0.003, -LATCH_OUT - 0.005, LATCH_PIVOT_Z - 0.008),
                         (x + s * 0.0215 + 0.003, -WY - 0.003, LATCH_PIVOT_Z + 0.008), 0.0015, 1))
    bf.add_bm(cyl_bm((x - 0.026, -LATCH_OUT, LATCH_PIVOT_Z), (x + 0.026, -LATCH_OUT, LATCH_PIVOT_Z), 0.0022, 8))
    lf.add_bm(box_bm((x - 0.026, -WY - 0.0045, 0.3215), (x + 0.026, -WY + 0.0005, 0.348), 0.0025, 2))
    lf.add_bm(box_bm((x - 0.019, -WY - 0.0135, 0.3255), (x + 0.019, -WY - 0.004, 0.3315), 0.002, 2))   # the keeper's lip
# The handles' brackets on each end: two bosses where the bail turns.
for sx in (-1, 1):
    bf.add_bm(box_bm((min(sx * (WX - 0.0005), sx * (WX + 0.0045)), -0.092, 0.240), (max(sx * (WX - 0.0005), sx * (WX + 0.0045)), 0.092, 0.282), 0.003, 2))
    for sy in (-1, 1):
        bf.add_bm(box_bm((min(sx * WX, sx * (HANDLE_OUT + 0.007)), sy * HANDLE_SPAN - 0.011, HANDLE_Z - 0.011),
                         (max(sx * WX, sx * (HANDLE_OUT + 0.007)), sy * HANDLE_SPAN + 0.011, HANDLE_Z + 0.011), 0.004, 2))
# The runners' carriage bolts (three domes on each).
for sy in (-1, 1):
    for x in (-0.31, 0.0, 0.31):
        lf.add_bm(cyl_bm((x, sy * RUNNER_Y, LID_TOP + RUNNER_H - 0.0005), (x, sy * RUNNER_Y, LID_TOP + RUNNER_H + 0.0025), 0.0075, 12))
base_fit = obj("base_fittings", bf.mesh("base_fittings", [M["metal"]], smooth_angle=50), base)
lid_fit = obj("lid_fittings", lf.mesh("lid_fittings", [M["metal"]], origin=HINGE, smooth_angle=50), lid)

# ---------------------------------------------------------------- the latches: a lever on its knuckle, its wire hook over the keeper
for i, x in enumerate(LATCH_X):
    pv = Vector((x, -LATCH_OUT, LATCH_PIVOT_Z))
    b = Builder()
    b.add_bm(cyl_bm((-0.0175, 0, 0), (0.0175, 0, 0), 0.0055, 12))                          # its knuckle
    lever = box_bm((-0.0195, -0.0045, 0.0), (0.0195, -0.0005, 0.066), 0.0018, 2)            # the lever plate, up the front
    for v in lever.verts:                                                                   # bowed out a touch at the top
        v.co.y -= 0.004 * (v.co.z / 0.066) ** 2
    b.add_bm(lever)
    b.add_bm(box_bm((-0.016, -0.0095, 0.058), (0.016, -0.004, 0.068), 0.002, 2))            # the thumb lip
    # The wire hook: from the lever's middle up over the keeper's lip (shut), pinned to the lever.
    for s in (-1, 1):
        b.add_bm(tube_bm([(s * 0.0225, -0.004, 0.030), (s * 0.0225, -0.0085, 0.070), (s * 0.0225, -0.0085, 0.0935),
                          (s * 0.0225, -0.004, 0.0975), (s * 0.0225, 0.004, 0.0975)], 0.0018, 8))
    b.add_bm(tube_bm([(-0.0225, 0.004, 0.0975), (0.0225, 0.004, 0.0975)], 0.0018, 8))
    b.add_bm(cyl_bm((-0.0245, -0.004, 0.030), (0.0245, -0.004, 0.030), 0.0026, 8))
    obj(f"latch_{i + 1}", b.mesh(f"latch_{i + 1}", [M["metal"]], smooth_angle=50), base, pv)

# ---------------------------------------------------------------- the handles: a bent bail with a grip, hanging from its pivots
for name, sx in (("handle_l", -1), ("handle_r", 1)):
    pv = Vector((sx * HANDLE_OUT, 0.0, HANDLE_Z))
    b = Builder()
    drop = 0.068
    # the bends: down from the pivot, a quarter turn, then across under the grip
    pts = [(0, -HANDLE_SPAN - 0.004, 0), (0, -HANDLE_SPAN, -0.004)] + [(0, -HANDLE_SPAN + 0.014 - 0.014 * math.cos(math.radians(90 * k / 4)), -drop + 0.014 - 0.014 * math.sin(math.radians(90 * k / 4))) for k in range(5)]
    mirror = [(p[0], -p[1], p[2]) for p in reversed(pts)]
    b.add_bm(tube_bm(pts + mirror, 0.0042, 10))
    b.add_bm(cyl_bm((0, -0.045, -drop), (0, 0.045, -drop), 0.0085, 14))                  # the grip
    for sy in (-1, 1):
        b.add_bm(cyl_bm((-0.007 * sx, sy * HANDLE_SPAN - 0.009 * sy, 0), (0.008 * sx, sy * HANDLE_SPAN - 0.009 * sy, 0), 0.0035, 8))
    obj(name, b.mesh(name, [M["metal"]], smooth_angle=50), base, pv)

# ---------------------------------------------------------------- the runners, and the stencil's quad between them
for i, sy in enumerate((-1, 1)):
    c = Vector((0.0, sy * RUNNER_Y, LID_TOP + RUNNER_H / 2))
    bm = box_bm((-RUNNER_L / 2, -RUNNER_W / 2, -RUNNER_H / 2), (RUNNER_L / 2, RUNNER_W / 2, RUNNER_H / 2), 0.0025, 2)
    for v in bm.verts:                                  # the ends chamfered down to the lid
        if abs(v.co.x) > RUNNER_L / 2 - 0.03 and v.co.z > 0:
            v.co.z -= (abs(v.co.x) - (RUNNER_L / 2 - 0.03)) * 0.4
    b = Builder(); b.add_bm(bm)
    obj(f"runner_{i + 1}", b.mesh(f"runner_{i + 1}", [M["wood"]], smooth_angle=50), lid, c - HINGE)

SX, SY = 0.33, 0.15                                     # the stencil's half sizes
b = Builder()
q = [b.vert((x, y, LID_TOP + 0.0005)) for x, y in ((-SX, -SY), (SX, -SY), (SX, SY), (-SX, SY))]
b.face(q, 0)
stencil = obj("lid_stencil_area", b.mesh("lid_stencil_area", [M["stencil"]], origin=HINGE), lid)

# ---------------------------------------------------------------- UVs
def uv_planar(o, u_axis, v_axis, lo, hi):
    """UV 0..1 over the box lo..hi along the object's world axes u_axis/v_axis (signed: -1 flips)."""
    me = o.data; uv = me.uv_layers.new(name="UVMap")
    mw = o.matrix_world
    for loop in me.loops:
        p = mw @ me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = tuple(
            ((p[abs(ax) - 1] - lo[abs(ax) - 1]) / (hi[abs(ax) - 1] - lo[abs(ax) - 1]) if ax > 0
             else (hi[abs(ax) - 1] - p[abs(ax) - 1]) / (hi[abs(ax) - 1] - lo[abs(ax) - 1])) for ax in (u_axis, v_axis))


bpy.context.view_layer.update()
uv_planar(base_floor, 1, 2, (-WX + 0.004, -WY + 0.004, 0), (WX - 0.004, WY - 0.004, 1))      # U +x, V toward the back
uv_planar(lid_floor, 1, -2, (-WX + 0.004, -WY + 0.004, 0), (WX - 0.004, WY - 0.004, 1))      # V toward the front shut: away from the base when open
uv_planar(stencil, 1, 2, (-SX, -SY, 0), (SX, SY, 1))                                            # U +x, V toward the back: reads from the front


def smart(objs, only_mat=None, margin=0.004):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        for p in o.data.polygons:
            p.select = only_mat is None or p.material_index == only_mat
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=margin, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")


smart([base, lid], only_mat=PAINT, margin=0.002)
metal_objs = [o for o in sc.objects if o.type == "MESH" and o.data.materials and o.data.materials[0] == M["metal"]]
smart(metal_objs, margin=0.003)
runners = [o for o in sc.objects if o.name.startswith("runner_")]
smart(runners, margin=0.006)


# ---------------------------------------------------------------- the procedural looks
def graph(m):
    nt = m.node_tree; N = nt.nodes; L = nt.links.new
    for n in list(N):
        if n.type != "OUTPUT_MATERIAL":
            N.remove(n)
    geo = N.new("ShaderNodeNewGeometry")

    def op(kind, a, b_=None, c=None):
        n = N.new("ShaderNodeMath"); n.operation = kind; n.use_clamp = False
        for i, x in enumerate((a, b_, c)):
            if x is None:
                continue
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L(x, n.inputs[i])
        return n.outputs[0]

    def mr(x, a, b_, c=0.0, d=1.0):
        n = N.new("ShaderNodeMapRange"); n.clamp = True
        L(x, n.inputs[0]); n.inputs[1].default_value = a; n.inputs[2].default_value = b_
        n.inputs[3].default_value = c; n.inputs[4].default_value = d
        return n.outputs[0]

    def noise(scale, det, stretch=None, rough=0.55, w=0.0):
        n = N.new("ShaderNodeTexNoise"); n.noise_dimensions = "4D"
        n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = det
        n.inputs["Roughness"].default_value = rough; n.inputs["W"].default_value = w
        if stretch:
            vm = N.new("ShaderNodeVectorMath"); vm.operation = "MULTIPLY"; vm.inputs[1].default_value = stretch
            L(geo.outputs["Position"], vm.inputs[0]); L(vm.outputs[0], n.inputs["Vector"])
        else:
            L(geo.outputs["Position"], n.inputs["Vector"])
        return n.outputs["Fac"]

    def mix(f, a, b_):
        n = N.new("ShaderNodeMix"); n.data_type = "RGBA"
        if isinstance(f, (int, float)):
            n.inputs[0].default_value = f
        else:
            L(f, n.inputs[0])
        for i, x in ((6, a), (7, b_)):
            if isinstance(x, tuple):
                n.inputs[i].default_value = (*x, 1)
            else:
                L(x, n.inputs[i])
        return n.outputs[2]

    def mul(col, f):
        n = N.new("ShaderNodeMix"); n.data_type = "RGBA"; n.blend_type = "MULTIPLY"; n.inputs[0].default_value = 1
        L(col, n.inputs[6])
        if isinstance(f, (int, float)):
            n.inputs[7].default_value = (f, f, f, 1)
        else:
            L(f, n.inputs[7])
        return n.outputs[2]

    def ao(dist):
        n = N.new("ShaderNodeAmbientOcclusion"); n.samples = 16; n.inputs["Distance"].default_value = dist
        return n.outputs["AO"]
    return N, L, op, mr, noise, mix, mul, ao, geo


OLIVE = (0.046, 0.056, 0.020)          # #3c4326 in linear
OLIVE_B = (0.052, 0.054, 0.022)        # a browner, sun-faded patch
BARE = (0.52, 0.52, 0.50)


def look_paint(m, wear=True):
    N, L, op, mr, noise, mix, mul, ao, geo = graph(m)
    col = mix(mr(noise(2.5, 3, w=1.0), 0.35, 0.7), OLIVE, OLIVE_B)
    col = mul(col, mr(noise(9.0, 6, w=2.0), 0.3, 0.7, 0.86, 1.10))                  # mottled, slightly uneven paint
    col = mul(col, mr(noise(3.0, 2, stretch=(1.0, 1.0, 9.0), w=3.0), 0.35, 0.75, 0.92, 1.04))   # faint run-down streaks
    if wear:
        at = N.new("ShaderNodeAttribute"); at.attribute_type = "GEOMETRY"; at.attribute_name = "wear"
        n1 = noise(70.0, 8, w=4.0)
        v = op("ADD", op("MULTIPLY", at.outputs["Fac"], 0.42), op("MULTIPLY", op("SUBTRACT", n1, 0.5), 0.9))
        chips = mr(noise(28.0, 10, w=5.0), 0.75, 0.77)                                 # rare chips anywhere
        bare = op("MAXIMUM", mr(v, 0.33, 0.36), op("MULTIPLY", chips, 0.9))
        scuff = mr(noise(140.0, 4, stretch=(1.0, 0.25, 1.0), w=6.0), 0.68, 0.72)       # fine horizontal scuffs
        bare = op("MAXIMUM", bare, op("MULTIPLY", scuff, 0.6))
        halo = op("SUBTRACT", mr(v, 0.26, 0.33), bare)                                 # darker worn ground round a chip
        col = mul(col, mr(halo, 0.0, 1.0, 1.0, 0.7))
        metal_col = mul(mix(mr(noise(40.0, 6, w=7.0), 0.3, 0.7), BARE, (0.40, 0.40, 0.39)), 1.0)
        col = mix(bare, col, metal_col)
    else:
        bare = 0.0
    o_ = ao(0.035)
    col = mul(col, mr(o_, 0.0, 1.0, 0.45, 1.0))
    rough = op("ADD", mr(noise(12.0, 4, w=8.0), 0.3, 0.7, 0.58, 0.70), 0.0)
    if wear:
        rough = mr(bare, 0.0, 1.0, 0.0, 1.0)
        rn = N.new("ShaderNodeMix"); rn.data_type = "FLOAT"
        L(bare, rn.inputs[0]); L(mr(noise(12.0, 4, w=8.0), 0.3, 0.7, 0.58, 0.70), rn.inputs[2]); rn.inputs[3].default_value = 0.36
        rough = rn.outputs[0]; metal = mr(bare, 0.0, 1.0, 0.0, 0.9)
    else:
        metal = None
    return col, mr(o_, 0.0, 1.0, 0.35, 1.0), rough, metal


def look_metal(m):
    N, L, op, mr, noise, mix, mul, ao, geo = graph(m)
    col = mix(mr(noise(18.0, 6, w=11.0), 0.3, 0.7), (0.50, 0.50, 0.48), (0.36, 0.36, 0.34))
    col = mul(col, mr(noise(4.0, 3, w=12.0), 0.3, 0.7, 0.85, 1.05))
    o_ = ao(0.02)
    col = mul(col, mr(o_, 0.0, 1.0, 0.35, 1.0))                                        # grime in the corners
    rough = mr(noise(25.0, 6, w=13.0), 0.3, 0.7, 0.38, 0.58)
    return col, mr(o_, 0.0, 1.0, 0.35, 1.0), rough, mr(o_, 0.0, 1.0, 0.75, 0.95)


def look_wood(m):
    N, L, op, mr, noise, mix, mul, ao, geo = graph(m)
    grain = noise(6.0, 10, stretch=(0.6, 30.0, 30.0), rough=0.65, w=21.0)
    col = mix(mr(grain, 0.35, 0.65), (0.095, 0.080, 0.060), (0.045, 0.038, 0.029))
    col = mix(mr(noise(5.0, 4, w=22.0), 0.4, 0.75, 0.0, 0.45), col, (0.115, 0.108, 0.095))  # sun-greyed patches
    cracks = mr(noise(14.0, 12, stretch=(0.3, 40.0, 40.0), rough=0.7, w=23.0), 0.70, 0.74)
    col = mul(col, mr(cracks, 0.0, 1.0, 1.0, 0.45))
    o_ = ao(0.02)
    col = mul(col, mr(o_, 0.0, 1.0, 0.5, 1.0))
    return col, mr(o_, 0.0, 1.0, 0.5, 1.0), mr(grain, 0.3, 0.7, 0.80, 0.92), None


looks = {"paint": look_paint(M["paint"]), "metal": look_metal(M["metal"]), "wood": look_wood(M["wood"]),
         "stencil": look_paint(M["stencil"], wear=False)}

# ---------------------------------------------------------------- the bake
sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.use_denoising = False
if GPU:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = kind; prefs.get_devices()
            for d in prefs.devices:
                d.use = d.type == kind
            sc.cycles.device = "GPU"; break
        except Exception:
            continue
SIZES = {"paint": (2048, 2048), "metal": (1024, 1024), "wood": (512, 512), "stencil": (1024, 512)}
dummy = bpy.data.images.new("dummy", 8, 8)
for k in ("alu_inner", "base_inner_floor", "lid_inner_floor"):
    t = M[k].node_tree.nodes.new("ShaderNodeTexImage"); t.image = dummy; M[k].node_tree.nodes.active = t
users = {"paint": [base, lid], "metal": metal_objs, "wood": runners, "stencil": [stencil]}


def bake(name, what):
    m = M[name]; N = m.node_tree.nodes; L = m.node_tree.links.new
    col, occ, rough, metal = looks[name]
    w, h = SIZES[name]
    im = bpy.data.images.new(f"zarges_{name}_{what}", w, h, alpha=False)   # 8 bits a channel
    im.colorspace_settings.name = "sRGB" if what == "albedo" else "Non-Color"
    t = N.get("bake_t") or N.new("ShaderNodeTexImage"); t.name = "bake_t"; t.image = im; N.active = t
    em = N.get("bake_em") or N.new("ShaderNodeEmission"); em.name = "bake_em"
    for l_ in list(em.inputs["Color"].links):
        m.node_tree.links.remove(l_)
    if what == "albedo":
        L(col, em.inputs["Color"])
    else:                                               # ORM: occlusion, roughness, metalness
        cmb = N.new("ShaderNodeCombineColor"); L(occ, cmb.inputs[0]); L(rough, cmb.inputs[1])
        if metal is None:
            cmb.inputs[2].default_value = 0.0
        else:
            L(metal, cmb.inputs[2])
        L(cmb.outputs[0], em.inputs["Color"])
    L(em.outputs[0], N["Material Output"].inputs["Surface"])
    bpy.ops.object.select_all(action="DESELECT")
    for o in users[name]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = users[name][0]
    bpy.ops.object.bake(type="EMIT", margin=6)
    im.filepath_raw = os.path.join(OUT, im.name + ".png"); im.file_format = "PNG"; im.save()
    print("baked", im.name, flush=True)
    return im


imgs = {k: (bake(k, "albedo"), bake(k, "orm")) for k in ("paint", "metal", "wood", "stencil")}

# ---------------------------------------------------------------- the exported materials
for k, (alb, orm) in imgs.items():
    m = M[k]; N = m.node_tree.nodes; L = m.node_tree.links.new
    for n in list(N):
        if n.type != "OUTPUT_MATERIAL":
            N.remove(n)
    b_ = N.new("ShaderNodeBsdfPrincipled"); L(b_.outputs[0], N["Material Output"].inputs["Surface"])
    ta = N.new("ShaderNodeTexImage"); ta.image = alb; L(ta.outputs["Color"], b_.inputs["Base Color"])
    to = N.new("ShaderNodeTexImage"); to.image = orm; orm.colorspace_settings.name = "Non-Color"
    sp = N.new("ShaderNodeSeparateColor"); L(to.outputs["Color"], sp.inputs[0])
    L(sp.outputs[1], b_.inputs["Roughness"]); L(sp.outputs[2], b_.inputs["Metallic"])
for k in ("alu_inner", "base_inner_floor", "lid_inner_floor"):
    N = M[k].node_tree.nodes
    for n in list(N):
        if n.type == "TEX_IMAGE":
            N.remove(n)

bpy.ops.object.select_all(action="DESELECT")
glb = os.path.join(OUT, "zarges.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_image_format="NONE",
                          export_materials="EXPORT", export_apply=False, export_attributes=False)

# The baked maps referenced beside the GLB (as the other props): each textured material's colour and its
# occlusion-roughness-metalness (glTF reads roughness from G, metalness from B).
raw = open(glb, "rb").read(); n = struct.unpack_from("<I", raw, 12)[0]
g = json.loads(raw[20:20 + n]); rest = raw[20 + n:]
order = ["paint", "metal", "wood", "stencil"]
g["images"] = [{"uri": f"zarges_{k}_{w}.png"} for k in order for w in ("albedo", "orm")]
g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
g["textures"] = [{"sampler": 0, "source": i} for i in range(len(g["images"]))]
for m in g["materials"]:
    m.pop("doubleSided", None)
    if m["name"] in order:
        k = 2 * order.index(m["name"])
        m["pbrMetallicRoughness"] = {"baseColorTexture": {"index": k}, "metallicRoughnessTexture": {"index": k + 1}}
        m["occlusionTexture"] = {"index": k + 1}
g.setdefault("scenes", [{}])[0].setdefault("extras", {})
for nd in g["nodes"]:
    if nd.get("name") == "zarges":
        nd["extras"] = {"nativeSize_m": [0.80, 0.40, 0.60], "lidOpenFlat": "lid rotation.x = -PI", "latchOpen": "rotation.x = +1.9",
                        "handleLift": {"handle_l": "rotation.z = -PI/2", "handle_r": "rotation.z = +PI/2"}}
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
body = struct.pack("<I", len(js)) + b"JSON" + js + rest
open(glb, "wb").write(struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body)

dg = bpy.context.evaluated_depsgraph_get()
total = 0
for o in sc.objects:
    if o.type == "MESH":
        t = sum(len(p.vertices) - 2 for p in o.data.polygons); total += t
        print(f"  {o.name}: {t} triangles", flush=True)
mn = Vector((9, 9, 9)); mx = -mn
for o in sc.objects:
    if o.type == "MESH":
        for v in o.data.vertices:
            p = o.matrix_world @ v.co; mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
print("triangles", total, "bounds", tuple(round(c, 4) for c in mn), tuple(round(c, 4) for c in mx), flush=True)
