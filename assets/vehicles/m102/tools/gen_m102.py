"""The strike game's M102 (a video game asset), its shape: the light battery's 105 mm towed howitzer, built here from
simple parts at the published dimensions (1.96 m wide; the L/32 tube 3.37 m; the bow-shaped box trail on its roller), in
firing position: lowered onto its round firing base, the wheels just off the ground, the gun raised over the front. It
writes a plain GLB that assets/vehicles/tools/adopt_ground.py then packs and paints like the M1 and the Bradley.
Blender, headless:

    blender -b --factory-startup -P assets/vehicles/m102/tools/gen_m102.py -- <out .glb>

Blender's frame: +Y forward, +Z up, +X right, the origin on the ground under the firing base.
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
ORDER = ["paint", "steel", "track", "black"]
ELEV = math.radians(20)                                              # the gun's elevation in the pose
PIVOT = (0.0, 0.25, 1.0)                                             # the trunnions, over the firing base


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


def cyl(bm, p0, p1, r, n, kind, r1=None):
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    r1 = r if r1 is None else r1
    ts = [2 * math.pi * k / n for k in range(n)]
    A = [bm.verts.new(p0 + (u * math.cos(t) + v * math.sin(t)) * r) for t in ts]
    B = [bm.verts.new(p1 + (u * math.cos(t) + v * math.sin(t)) * r1) for t in ts]
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind)
    face(bm, A[::-1], kind); face(bm, B, kind)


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
        face(bm, [O0[k], O0[j], O1[j], O1[k]], kind)                 # the outer face (the treads)
        face(bm, [I0[j], I0[k], I1[k], I1[j]], kind)                 # the inner face, on the wheels
        face(bm, [O0[j], O0[k], I0[k], I0[j]], kind)                 # the side faces
        face(bm, [O1[k], O1[j], I1[j], I1[k]], kind)


bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MATS = {k: bpy.data.materials.new(k) for k in ORDER}
for k, c in (("paint", (0.06, 0.08, 0.05)), ("steel", (0.2, 0.2, 0.2)), ("track", (0.03, 0.03, 0.03)), ("black", (0.01, 0.01, 0.01))):
    MATS[k].diffuse_color = c + (1,)

# ---------------------------------------------------------------- the base, on the ground: the round firing base and its jack
bm = bmesh.new()
cyl(bm, (0, 0.1, 0.0), (0, 0.1, 0.1), 0.58, 20, "paint")
cyl(bm, (0, 0.1, 0.1), (0, 0.1, 0.42), 0.14, 10, "steel")
body = obj("base_mesh", bm)

# ---------------------------------------------------------------- the carriage: traverses about +Z on its base, the trail behind on its roller
car = empty("carriage", (0, 0.1, 0.42))
bm = bmesh.new()
box(bm, (0, 0.0, 0.12), (1.3, 0.55, 0.22), "paint")                  # the axle's beam
for s in (-1, 1):
    cyl(bm, (s * 0.62, 0.0, 0.0), (s * 0.82, 0.0, 0.0), 0.06, 8, "steel")
    cyl(bm, (s * 0.76, 0.0, 0.0), (s * 0.98, 0.0, 0.0), 0.38, 18, "track")   # the tyres, just off the ground
    cyl(bm, (s * 0.98, 0.0, 0.0), (s * 1.0, 0.0, 0.0), 0.17, 12, "paint")    # the wheel discs
    prism(bm, [(-0.2, 0.2), (0.35, 0.2), (0.25, 0.62), (0.0, 0.66), (-0.25, 0.5)], s * 0.2, s * 0.3, "paint")  # the trunnion cheeks
# the bow-shaped box trail, low under the breech, arched up behind it, down to its roller
TRAIL = [(-0.2, 0.02), (-0.8, 0.08), (-1.6, 0.34), (-2.3, 0.3), (-2.95, 0.02)]
prev = None
for k, (y, z) in enumerate(TRAIL):
    w = 0.42 - 0.04 * k; h = 0.2 - 0.015 * k
    ring = [bm.verts.new((sx * w / 2, y - 0.0, z + sz * h / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    if prev:
        for j in range(4):
            face(bm, [prev[j], prev[(j + 1) % 4], ring[(j + 1) % 4], ring[j]], "paint")
    else:
        face(bm, ring[::-1], "paint")
    prev = ring
face(bm, prev, "paint")
cyl(bm, (-0.16, -2.98, -0.24), (0.16, -2.98, -0.24), 0.18, 14, "track")    # the trail's roller on the ground
box(bm, (0, -2.75, -0.18), (0.55, 0.22, 0.06), "steel")                   # the spade and its lifting bar
cyl(bm, (-0.35, -2.55, 0.12), (0.35, -2.55, 0.12), 0.025, 6, "steel")
box(bm, (-0.42, 0.35, 0.45), (0.12, 0.25, 0.25), "black")                 # the sight's mount, left
cyl(bm, (-0.5, 0.15, 0.3), (-0.58, 0.15, 0.3), 0.13, 10, "steel")        # the handwheels
cyl(bm, (0.5, 0.15, 0.3), (0.58, 0.15, 0.3), 0.13, 10, "steel")
obj("carriage_mesh", bm, car)

# ---------------------------------------------------------------- the gun: elevates about +X at the trunnions
gun = empty("gun", (0, PIVOT[1] - 0.1, PIVOT[2] - 0.42), car)
bm = bmesh.new()
box(bm, (0, -0.1, -0.12), (0.26, 1.3, 0.2), "paint")                 # the cradle
cyl(bm, (0, -0.45, -0.2), (0, 0.55, -0.2), 0.08, 10, "paint")         # the recoil cylinders under the tube
cyl(bm, (0, -0.45, 0.0), (0, 0.9, 0.0), 0.11, 14, "paint")           # the sleigh round the tube's rear


def raised(bm):
    """The pose: the parts raised ELEV about the trunnions."""
    for v in bm.verts:
        y, z = v.co.y, v.co.z
        v.co.y, v.co.z = y * math.cos(ELEV) - z * math.sin(ELEV), y * math.sin(ELEV) + z * math.cos(ELEV)


raised(bm)
obj("gun_mesh", bm, gun)
# ---------------------------------------------------------------- the barrel: the recoiling parts, sliding back along the bore
barrel = empty("barrel", (0, 0, 0), gun)
bm = bmesh.new()
box(bm, (0, -0.65, 0.0), (0.3, 0.42, 0.3), "steel")                  # the breech ring and block
cyl(bm, (0, 0.9, 0.0), (0, 2.67, 0.0), 0.085, 14, "steel", 0.07)     # the tube, plain, no muzzle brake
cyl(bm, (0, 2.55, 0.0), (0, 2.72, 0.0), 0.08, 14, "steel")
raised(bm)
obj("barrel_mesh", bm, barrel)
m = Vector((0, 2.72 * math.cos(ELEV), 2.72 * math.sin(ELEV)))
print("muzzle", tuple(round(c, 3) for c in (Vector(PIVOT) + m)))

bpy.ops.object.select_all(action="SELECT")
pts = [o.matrix_world @ Vector(c) for o in col.objects if o.type == "MESH" for c in o.bound_box]
print("extent y", round(min(p.y for p in pts), 3), round(max(p.y for p in pts), 3), "x", round(max(p.x for p in pts), 3), "z", round(min(p.z for p in pts), 3), round(max(p.z for p in pts), 3))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_animations=False)
print("written", OUT)
