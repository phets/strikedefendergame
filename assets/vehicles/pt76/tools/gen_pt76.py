"""The strike game's PT-76B (a video game asset), its shape: the Soviet naval infantry's amphibious light tank of 1985,
built here from simple parts at the published dimensions (hull 6.91 m long, 7.63 m with the gun forward, 3.15 m wide,
2.33 m high, ground clearance 0.37 m; six hollow road wheels a side and no return rollers; the 76.2 mm D-56TM gun with
its fume extractor and double-baffle brake). Its hull is a boat: a long shallow glacis carrying the folded trim vane,
the upper hull wide over the tracks like a pontoon, the two water-jet ports in the rear plate. It writes a plain GLB
that assets/vehicles/tools/adopt_ground.py then packs and paints like the T-72. Blender, headless:

    blender -b --factory-startup -P assets/vehicles/pt76/tools/gen_pt76.py -- <out .glb>

Blender's frame: +Y forward, +Z up, +X right, the origin on the ground under the middle of the hull.
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
ORDER = ["paint", "steel", "track", "black"]
TURRET = (0.0, 0.55, 1.55)                                           # the turret ring's centre on the deck
TRUNNION = (0.0, 0.72, 0.27)                                         # the gun's trunnions, in the turret's frame
HALF = 6.91 / 2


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
    """The convex hull of points given as (y, z, half-width): a boat's hull from its stations, mirrored across x."""
    tmp = bmesh.new()
    for y, z, w in pts:
        tmp.verts.new((-w, y, z)); tmp.verts.new((w, y, z))
    bmesh.ops.convex_hull(tmp, input=tmp.verts)
    for f in list(tmp.faces):
        face(bm, [bm.verts.new(v.co) for v in f.verts], kind)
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

# ---------------------------------------------------------------- the hull: a boat, narrow below, a pontoon over the tracks
bm = bmesh.new()
shell(bm, [(HALF - 0.45, 0.37, 1.1), (HALF, 0.98, 1.12), (-HALF + 0.3, 0.37, 1.1), (-HALF, 0.55, 1.1), (-HALF, 1.0, 1.1)], "paint")
shell(bm, [(HALF, 0.98, 1.45), (HALF - 0.05, 1.04, 1.47), (2.35, 1.55, 1.32), (-HALF + 0.25, 1.55, 1.32), (-HALF, 1.42, 1.36),
           (-HALF, 0.98, 1.5), (HALF - 0.1, 0.95, 1.5), (-HALF + 0.1, 0.95, 1.5)], "paint")
# the trim vane, folded flat on the glacis, and its hinge
prism(bm, [(HALF - 0.08, 1.06), (HALF - 0.05, 1.11), (2.5, 1.6), (2.47, 1.56)], -1.05, 1.05, "paint")
cyl(bm, (-1.1, HALF - 0.07, 1.06), (1.1, HALF - 0.07, 1.06), 0.04, 8, "steel")
for s in (-1, 1):                                                    # the headlights and the tow hooks
    cyl(bm, (s * 1.12, 2.42, 1.5), (s * 1.12, 2.62, 1.47), 0.09, 10, "steel")
    box(bm, (s * 0.85, HALF - 0.12, 0.8), (0.12, 0.16, 0.14), "steel")
box(bm, (-0.45, 2.35, 1.58), (0.65, 0.55, 0.1), "paint")              # the driver's hatch, front left, its periscopes
for k in range(3):
    box(bm, (-0.65 + k * 0.2, 2.64, 1.63), (0.12, 0.05, 0.06), "black")
for k in range(4):                                                   # the engine deck's grilles, rear
    box(bm, (0, -1.55 - k * 0.38, 1.555), (1.9, 0.2, 0.04), "black")
for s in (-1, 1):                                                    # the long-range tanks on the rear deck
    cyl(bm, (s * 1.1, -1.3, 1.78), (s * 1.1, -3.0, 1.78), 0.2, 12, "paint")
    box(bm, (s * 1.1, -2.15, 1.58), (0.3, 0.12, 0.1), "steel")
    cyl(bm, (s * 0.62, -HALF - 0.03, 0.78), (s * 0.62, -HALF + 0.05, 0.78), 0.24, 14, "black")   # the water-jet ports
    box(bm, (s * 1.3, -HALF - 0.04, 1.2), (0.4, 0.08, 0.05), "steel")                        # the grab rails
# ---------------------------------------------------------------- the running gear: six road wheels, the sprocket at the rear
WHEELS = [2.55, 1.57, 0.59, -0.39, -1.37, -2.35]
for s in (-1, 1):
    x0, x1 = s * 1.13, s * 1.49
    band(bm, [(2.5, 0.0), (2.85, 0.12), (2.98, 0.42), (2.82, 0.74), (-2.9, 0.92), (-3.32, 0.68), (-3.2, 0.3), (-2.4, 0.0)],
         min(x0, x1), max(x0, x1), 0.055, "track")
    for y in WHEELS:
        cyl(bm, (s * 1.16, y, 0.42), (s * 1.46, y, 0.42), 0.36, 16, "track")
        cyl(bm, (s * 1.44, y, 0.42), (s * 1.5, y, 0.42), 0.12, 10, "steel", base=False)        # the hubs
    cyl(bm, (s * 1.16, -3.0, 0.62), (s * 1.46, -3.0, 0.62), 0.29, 14, "steel")    # the sprocket
    cyl(bm, (s * 1.44, -3.0, 0.62), (s * 1.52, -3.0, 0.62), 0.14, 10, "steel", base=False)
obj("hull_mesh", bm)

# ---------------------------------------------------------------- the turret: a flattened cone, forward, turning about +Z
turret = empty("turret", TURRET)
bm = bmesh.new()
cyl(bm, (0, 0, -0.04), (0, 0, 0.6), 1.04, 24, "paint", 0.76, base=False)              # the cone, its roof
box(bm, (0.05, -0.15, 0.63), (0.95, 0.7, 0.1), "paint")             # the big oval hatch
cyl(bm, (0.45, 0.35, 0.58), (0.45, 0.35, 0.72), 0.14, 10, "paint")    # the ventilator's dome
cyl(bm, (-0.4, 0.35, 0.58), (-0.4, 0.35, 0.76), 0.08, 8, "black")     # the commander's periscope
cyl(bm, (0.0, -0.95, 0.12), (0.0, -1.06, 0.12), 0.06, 8, "steel")    # the rear hand-hold
box(bm, (-0.7, -0.55, 0.42), (0.08, 0.4, 0.25), "paint")             # the stowage box on the left side
obj("turret_mesh", bm, turret)

# ---------------------------------------------------------------- the gun: elevates about +X at the trunnions
gun = empty("gun", TRUNNION, turret)
bm = bmesh.new()
box(bm, (0, 0.12, 0), (0.62, 0.4, 0.42), "paint")                    # the mantlet
cyl(bm, (0, 0.3, 0), (0, 0.7, 0), 0.13, 12, "paint", 0.1)            # the sleeve
cyl(bm, (0, 0.7, 0), (0, 2.75, 0), 0.065, 12, "steel", 0.06)         # the tube
cyl(bm, (0, 1.6, 0), (0, 2.05, 0), 0.11, 12, "steel")               # the fume extractor
cyl(bm, (0, 2.65, 0), (0, 2.9, 0), 0.1, 12, "steel")                 # the double-baffle brake
cyl(bm, (0, 2.74, 0), (0, 2.81, 0), 0.115, 12, "black")
obj("gun_mesh", bm, gun)
m = Vector(TURRET) + Vector(TRUNNION) + Vector((0, 2.9, 0))
print("muzzle", tuple(round(c, 3) for c in m))

bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in col.objects if o.type == "MESH" for c in o.bound_box]
print("extent x", round(min(p.x for p in pts), 3), round(max(p.x for p in pts), 3), "y", round(min(p.y for p in pts), 3),
      round(max(p.y for p in pts), 3), "z", round(max(p.z for p in pts), 3))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_animations=False)
print("written", OUT)
