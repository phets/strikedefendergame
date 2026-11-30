"""The strike game's BTR-60PB (a video game asset), its shape: the Soviet amphibious eight-wheeled armoured personnel
carrier of 1985, built here from simple parts at the published dimensions (7.56 m long, 2.825 m wide, 2.31 m high to the
turret roof, ground clearance 0.475 m; eight wheels of about 1.07 m on four axles 1.35, 1.525 and 1.35 m apart, a
track of 2.37 m; the small cone turret with the 14.5 mm KPVT and the 7.62 mm PKT beside it). Its hull is a boat: a sharp
wedge bow carrying the folded trim vane, the driver's and commander's windows under their armoured flaps, the roof's
hatches, the engine deck sloping down to the water-jet's door at the rear. It writes a plain GLB that
assets/vehicles/tools/adopt_ground.py then packs and paints like the T-72. Blender, headless:

    blender -b --factory-startup -P assets/vehicles/btr60/tools/gen_btr60.py -- <out .glb>

Blender's frame: +Y forward, +Z up, +X right, the origin on the ground under the middle of the hull.
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
ORDER = ["paint", "steel", "track", "black"]
TURRET = (0.0, 1.05, 1.95)                                           # the turret ring's centre on the roof
TRUNNION = (0.0, 0.42, 0.17)                                          # the guns' trunnions, in the turret's frame
HALF = 7.56 / 2
AXLES = [2.35, 1.0, -0.525, -1.875]                                  # 1.35, 1.525 and 1.35 m apart
R_WHEEL = 0.535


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
    closed shell on shared vertices, each face turned outward (loose faces left the normals' fix nothing to go by, and
    some came out inside-out)."""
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
shell(bm, [(HALF - 0.85, 0.475, 0.95), (HALF, 1.22, 1.05), (-HALF + 0.35, 0.475, 0.95), (-HALF, 0.7, 0.95),          # below the belt
           (HALF - 0.25, 1.3, 1.25), (-HALF + 0.05, 1.3, 1.41), (1.9, 1.3, 1.41), (2.6, 1.85, 1.0), (2.15, 1.95, 0.95),
           (-1.6, 1.95, 0.95), (-HALF, 1.72, 0.95), (-HALF, 1.3, 1.25)], "paint")
# the trim vane, folded on the lower bow, and its hinge
prism(bm, [(HALF - 0.1, 1.1), (HALF - 0.06, 1.15), (HALF - 0.62, 0.62), (HALF - 0.66, 0.6)], -0.85, 0.85, "paint")
for s in (-1, 1):
    box(bm, (s * 0.42, 2.42, 1.86), (0.62, 0.05, 0.28), "black")      # the driver's and commander's windows
    box(bm, (s * 0.42, 2.38, 1.93), (0.66, 0.08, 0.06), "steel")      # their flaps, raised
    cyl(bm, (s * 0.95, HALF - 0.32, 1.32), (s * 0.95, HALF - 0.15, 1.32), 0.08, 10, "steel")  # the headlights
    for y in (0.55, -0.2, -0.95):                                      # the firing ports
        box(bm, (s * 1.24, y, 1.55), (0.05, 0.14, 0.12), "black")
    box(bm, (s * 0.45, 0.25, 1.97), (0.55, 0.6, 0.06), "paint")       # the roof's hatches over the troop compartment
    box(bm, (s * 0.45, -0.55, 1.97), (0.55, 0.6, 0.06), "paint")
    box(bm, (s * 0.42, 1.95, 1.98), (0.5, 0.45, 0.07), "paint")       # the driver's and commander's hatches
    cyl(bm, (s * 1.0, -HALF + 0.35, 1.6), (s * 1.08, -HALF + 0.12, 1.66), 0.07, 8, "black")  # the exhausts
for k in range(5):                                                   # the engine deck's grilles
    box(bm, (0, -2.05 - k * 0.3, 1.88 - k * 0.04), (1.5, 0.16, 0.04), "black")
box(bm, (0, -HALF - 0.01, 1.0), (0.55, 0.04, 0.42), "black")         # the water jet's door at the rear
box(bm, (0, -HALF + 0.05, 1.55), (1.7, 0.08, 0.05), "steel")          # the rear grab rail
# ---------------------------------------------------------------- the wheels: eight, on four axles
for s in (-1, 1):
    for y in AXLES:
        cyl(bm, (s * 1.02, y, R_WHEEL), (s * 1.35, y, R_WHEEL), R_WHEEL, 18, "black")       # the tyre
        cyl(bm, (s * 1.33, y, R_WHEEL), (s * 1.38, y, R_WHEEL), 0.27, 12, "steel", base=False)        # the hub
        cyl(bm, (s * 1.36, y, R_WHEEL), (s * 1.42, y, R_WHEEL), 0.09, 8, "steel", base=False)
obj("hull_mesh", bm)

# ---------------------------------------------------------------- the turret: a small cone, turning about +Z
turret = empty("turret", TURRET)
bm = bmesh.new()
cyl(bm, (0, 0, -0.04), (0, 0, 0.3), 0.61, 18, "paint", 0.44, base=False)
cyl(bm, (0.18, -0.15, 0.28), (0.18, -0.15, 0.34), 0.18, 10, "paint")  # the gunner's hatch
cyl(bm, (-0.2, 0.18, 0.28), (-0.2, 0.18, 0.38), 0.06, 8, "black")    # the sight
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
