"""The strike game's BTR-80 (a video game asset), its shape: the Soviet amphibious eight-wheeled armoured personnel
carrier, the owner's smoke-grenade carrier for Harz mission 4, built here from simple parts at the published dimensions
(7.65 m long over all, 2.90 m wide, 2.41 m high to the turret roof, ground clearance 0.475 m; eight wheels of about
1.11 m on four axles 1.35, 1.7 and 1.35 m apart, a 4.4 m wheelbase, a track of 2.41 m). It is the BTR-60PB's generator
(btr60/tools/gen_btr60.py) grown into the BTR-80: the same wedge-bowed boat hull and BPU-1 cone turret (the 14.5 mm KPVT
and the 7.62 mm PKT), with what tells the BTR-80 apart:
- the six 81 mm 902V "Tucha" smoke dischargers in a row on the turret's rear, pointing back and up;
- the side doors between the second and third axles, split: the upper half opening forward, the lower one folding
  down into a step;
- the raised engine compartment with its near-upright rear plate, its grilles and the water jet's door, the exhaust
  on the rear's right;
- the sides' upper slope steeper, with firing ports, and a stowage box on each side behind the doors.
It writes a plain GLB that assets/vehicles/tools/adopt_ground.py then packs and paints like the T-72. Blender, headless:

    blender -b --factory-startup -P assets/vehicles/btr80/tools/gen_btr80.py -- <out .glb>

Blender's frame: +Y forward, +Z up, +X right, the origin on the ground under the middle of the hull.
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
ORDER = ["paint", "steel", "track", "black"]
TURRET = (0.0, 1.05, 2.03)                                           # the turret ring's centre on the roof
TRUNNION = (0.0, 0.42, 0.17)                                          # the guns' trunnions, in the turret's frame
HALF = 7.55 / 2
AXLES = [2.375, 1.025, -0.675, -2.025]                               # 1.35, 1.7 and 1.35 m apart (a 4.4 m wheelbase)
R_WHEEL = 0.555                                                       # KI-80 tyres, 13.00-18


def obj(name, bm, parent=None, at=(0, 0, 0)):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for k in ORDER:
        me.materials.append(MATS[k])
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    o.location = at
    if parent:
        o.parent = parent
    return o


def empty(name, at, parent=None):
    e = bpy.data.objects.new(name, None); col.objects.link(e); e.location = at
    if parent:
        e.parent = parent
    return e


def face(bm, vs, kind):
    f = bm.faces.new(vs); f.material_index = ORDER.index(kind); return f


def cyl(bm, p0, p1, r, n, kind, r1=None, base=True):
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    r1 = r if r1 is None else r1
    ts = [2 * math.pi * k / n for k in range(n)]
    A = [bm.verts.new(p0 + (u * math.cos(t) + v * math.sin(t)) * r) for t in ts]
    B = [bm.verts.new(p1 + (u * math.cos(t) + v * math.sin(t)) * r1) for t in ts]
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind)
    ends = [(A[::-1], p0)] if base else []                           # the end at p0, left open where it is hidden
    for ring, c in ends + [(B, p1)]:                                 # each end a fan round its centre, not one n-gon
        m_ = bm.verts.new(c)
        for k in range(n):
            face(bm, [ring[k], ring[(k + 1) % n], m_], kind)


def box(bm, c, s, kind):
    vs = [bm.verts.new((c[0] + sx * s[0] / 2, c[1] + sy * s[1] / 2, c[2] + sz * s[2] / 2)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
        face(bm, [vs[i] for i in q], kind)


def prism(bm, poly, x0, x1, kind):
    """A polygon in (y, z) extruded across x from x0 to x1."""
    A = [bm.verts.new((x0, y, z)) for y, z in poly]; B = [bm.verts.new((x1, y, z)) for y, z in poly]
    n = len(poly)
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind)
    face(bm, A[::-1], kind); face(bm, B, kind)


def shell(bm, pts, kind):
    """The convex hull of points given as (y, z, half-width): a boat's hull from its stations, mirrored across x. One
    closed shell on shared vertices (the BTR-60's loose faces left some inside-out), each face turned outward."""
    tmp = bmesh.new()
    for y, z, w in pts:
        tmp.verts.new((-w, y, z)); tmp.verts.new((w, y, z))
    bmesh.ops.convex_hull(tmp, input=tmp.verts)
    tmp.normal_update(); centre = sum((v.co for v in tmp.verts), Vector()) / len(tmp.verts)
    vmap = {v: bm.verts.new(v.co) for v in tmp.verts if v.link_faces}
    for f in tmp.faces:
        vs = [vmap[v] for v in f.verts]
        if f.normal.dot(f.calc_center_median() - centre) < 0:
            vs = vs[::-1]
        face(bm, vs, kind)
    tmp.free()


def band(bm, poly, x0, x1, t, kind):
    """A closed band `t` thick round a convex polygon in (y, z), across x from x0 to x1: the track's run."""
    cy = sum(p[0] for p in poly) / len(poly); cz = sum(p[1] for p in poly) / len(poly)
    inner = []
    for y, z in poly:
        d = math.hypot(y - cy, z - cz); inner.append((y - (y - cy) / d * t * 1.6, z - (z - cz) / d * t * 1.6))
    loops = [[bm.verts.new((x, y, z)) for y, z in pl] for x in (x0, x1) for pl in (poly, inner)]
    O0, I0, O1, I1 = loops
    n = len(poly)
    for k in range(n):
        j = (k + 1) % n
        face(bm, [O0[k], O0[j], O1[j], O1[k]], kind)
        face(bm, [I0[j], I0[k], I1[k], I1[j]], kind)
        face(bm, [O0[j], O0[k], I0[k], I0[j]], kind)
        face(bm, [O1[k], O1[j], I1[j], I1[k]], kind)


bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MATS = {k: bpy.data.materials.new(k) for k in ORDER}
for k, c in (("paint", (0.06, 0.08, 0.05)), ("steel", (0.2, 0.2, 0.2)), ("track", (0.03, 0.03, 0.03)), ("black", (0.01, 0.01, 0.01))):
    MATS[k].diffuse_color = c + (1,)

# ---------------------------------------------------------------- the hull: a wedge-bowed boat, its sides sloping in above the wheels
bm = bmesh.new()
shell(bm, [(HALF - 0.85, 0.475, 0.98), (HALF, 1.22, 1.08), (-HALF + 0.3, 0.475, 0.98), (-HALF, 0.75, 1.0),             # below the belt
           (HALF - 0.25, 1.3, 1.30), (-HALF + 0.05, 1.3, 1.45), (1.9, 1.3, 1.45), (2.6, 1.88, 1.02), (2.15, 1.98, 0.98),
           (-1.3, 1.98, 1.02), (-HALF + 0.12, 2.0, 1.12), (-HALF, 1.92, 1.15), (-HALF, 1.3, 1.30)], "paint")
# the trim vane, folded on the lower bow, and its hinge
prism(bm, [(HALF - 0.1, 1.1), (HALF - 0.06, 1.15), (HALF - 0.62, 0.62), (HALF - 0.66, 0.6)], -0.88, 0.88, "paint")
for s in (-1, 1):
    box(bm, (s * 0.42, 2.45, 1.89), (0.62, 0.05, 0.28), "black")      # the driver's and commander's windows
    box(bm, (s * 0.42, 2.41, 1.96), (0.66, 0.08, 0.06), "steel")      # their flaps, raised
    cyl(bm, (s * 0.98, HALF - 0.32, 1.32), (s * 0.98, HALF - 0.15, 1.32), 0.08, 10, "steel")  # the headlights
    for y in (1.45, -1.25, -1.65):                                     # the firing ports
        box(bm, (s * 1.29, y, 1.62), (0.05, 0.14, 0.12), "black")
    # the side door between the second and third axles: the upper half (opens forward), the lower half (the step)
    box(bm, (s * 1.33, 0.18, 1.58), (0.05, 0.78, 0.5), "paint")
    box(bm, (s * 1.36, 0.18, 1.12), (0.05, 0.78, 0.38), "paint")
    box(bm, (s * 1.36, 0.18, 1.33), (0.06, 0.82, 0.04), "black")     # the split between them
    cyl(bm, (s * 1.36, 0.6, 1.2), (s * 1.36, 0.6, 1.75), 0.025, 6, "steel")   # the hinge
    box(bm, (s * 1.36, -0.95, 1.45), (0.12, 0.55, 0.28), "paint")    # a stowage box behind the door
    box(bm, (s * 0.45, 0.25, 2.0), (0.55, 0.6, 0.06), "paint")        # the roof's hatches over the troop compartment
    box(bm, (s * 0.45, -0.55, 2.0), (0.55, 0.6, 0.06), "paint")
    box(bm, (s * 0.42, 1.98, 2.01), (0.5, 0.45, 0.07), "paint")       # the driver's and commander's hatches
cyl(bm, (1.08, -HALF + 0.3, 1.7), (1.12, -HALF - 0.02, 1.76), 0.08, 8, "black")   # the exhaust, on the rear's right
for k in range(5):                                                   # the engine deck's grilles
    box(bm, (0, -1.75 - k * 0.32, 2.0), (1.6, 0.16, 0.04), "black")
box(bm, (0, -HALF - 0.01, 1.05), (0.55, 0.04, 0.42), "black")        # the water jet's door at the rear
box(bm, (0, -HALF - 0.02, 1.62), (1.8, 0.06, 0.05), "steel")          # the rear grab rail
for s in (-1, 1):
    box(bm, (s * 0.75, -HALF - 0.02, 1.4), (0.18, 0.05, 0.12), "black")   # the rear lights
# ---------------------------------------------------------------- the wheels: eight, on four axles
for s in (-1, 1):
    for y in AXLES:
        cyl(bm, (s * 1.03, y, R_WHEEL), (s * 1.38, y, R_WHEEL), R_WHEEL, 18, "black")       # the tyre
        cyl(bm, (s * 1.36, y, R_WHEEL), (s * 1.41, y, R_WHEEL), 0.28, 12, "steel", base=False)        # the hub
        cyl(bm, (s * 1.39, y, R_WHEEL), (s * 1.45, y, R_WHEEL), 0.09, 8, "steel", base=False)
obj("hull_mesh", bm)

# ---------------------------------------------------------------- the turret: the BPU-1's small cone, turning about +Z
turret = empty("turret", TURRET)
bm = bmesh.new()
cyl(bm, (0, 0, -0.04), (0, 0, 0.3), 0.61, 18, "paint", 0.44, base=False)
cyl(bm, (0.18, -0.15, 0.28), (0.18, -0.15, 0.34), 0.18, 10, "paint")  # the gunner's hatch
cyl(bm, (-0.2, 0.18, 0.28), (-0.2, 0.18, 0.38), 0.06, 8, "black")    # the sight
# the six 902V smoke dischargers in a row on the turret's rear, on their bracket, pointing back and up (spread a little)
box(bm, (0, -0.56, 0.12), (1.0, 0.14, 0.1), "paint")
for k in range(6):
    x = -0.4 + k * 0.16; a = math.radians(40); sp = math.radians(-12 + k * 4.8)
    d = Vector((math.sin(sp) * math.cos(a), -math.cos(sp) * math.cos(a), math.sin(a)))
    p0 = Vector((x, -0.56, 0.15)); cyl(bm, p0, p0 + d * 0.32, 0.058, 8, "paint")              # 81 mm, ~0.12 m over its tube
    cyl(bm, p0 + d * 0.32, p0 + d * 0.33, 0.042, 8, "black", base=False)  # the open end
obj("turret_mesh", bm, turret)

# ---------------------------------------------------------------- the guns: elevate together about +X at the trunnions
gun = empty("gun", TRUNNION, turret)
bm = bmesh.new()
box(bm, (0, 0.06, 0), (0.42, 0.22, 0.26), "paint")                   # the mantlet
cyl(bm, (-0.07, 0.15, 0.0), (-0.07, 0.55, 0.0), 0.07, 10, "paint")   # the KPVT's jacket
cyl(bm, (-0.07, 0.55, 0.0), (-0.07, 1.75, 0.0), 0.035, 10, "steel")  # its barrel
cyl(bm, (-0.07, 1.6, 0.0), (-0.07, 1.8, 0.0), 0.05, 10, "steel")     # its flash hider
cyl(bm, (0.12, 0.15, 0.0), (0.12, 0.75, 0.0), 0.022, 8, "steel")     # the PKT beside it
obj("gun_mesh", bm, gun)
m = Vector(TURRET) + Vector(TRUNNION) + Vector((-0.07, 1.8, 0))
print("muzzle", tuple(round(c, 3) for c in m))

bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in col.objects if o.type == "MESH" for c in o.bound_box]
print("extent x", round(min(p.x for p in pts), 3), round(max(p.x for p in pts), 3), "y", round(min(p.y for p in pts), 3),
      round(max(p.y for p in pts), 3), "z", round(max(p.z for p in pts), 3))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_animations=False)
print("written", OUT)
