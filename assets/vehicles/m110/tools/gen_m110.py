"""The strike game's M110A2 (a video game asset), its shape: the heavy battery's 203 mm self-propelled howitzer, built
here from simple parts at the published dimensions (hull 5.72 m long, 3.15 m wide; road wheels 0.81 m; the L/39 tube
about 8 m), in firing position: the spade down behind, the gun raised over the front. It writes a plain GLB that
assets/vehicles/tools/adopt_ground.py then packs and paints like the M1 and the Bradley. Blender, headless:

    blender -b --factory-startup -P assets/vehicles/m110/tools/gen_m110.py -- <out .glb>

Blender's frame: +Y forward, +Z up, +X right, the origin on the ground under the middle of the hull.
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
ORDER = ["paint", "steel", "track", "black"]
ELEV = math.radians(25)                                              # the gun's elevation in the pose
PIVOT = (0.0, -1.35, 2.3)                                            # the trunnions, over the rear of the hull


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

# ---------------------------------------------------------------- the hull: low and boxy, the engine and driver forward
bm = bmesh.new()
HULL = [(2.86, 0.55), (2.98, 0.95), (2.35, 1.5), (-2.7, 1.5), (-2.86, 1.35), (-2.86, 0.55), (-2.6, 0.45), (2.6, 0.45)]
prism(bm, HULL, -1.11, 1.11, "paint")
for s in (-1, 1):
    box(bm, (s * 1.36, 0.0, 1.13), (0.52, 5.95, 0.05), "paint")       # the fenders over the tracks
    box(bm, (s * 1.36, 2.98, 1.0), (0.5, 0.05, 0.24), "paint")       # their front mud flaps
box(bm, (-0.62, 2.05, 1.6), (0.7, 0.7, 0.2), "paint")                # the driver's hatch, front left
cyl(bm, (-0.62, 2.05, 1.7), (-0.62, 2.05, 1.78), 0.26, 12, "paint")
for k in range(5):                                                   # the engine's grilles, front right
    box(bm, (0.55, 1.2 + k * 0.22, 1.52), (0.95, 0.12, 0.05), "black")
box(bm, (0.55, 0.15, 1.56), (1.0, 0.6, 0.12), "paint")               # the exhaust's box
cyl(bm, (1.0, 0.2, 1.6), (1.18, 0.2, 1.75), 0.08, 8, "black")
box(bm, (-0.6, 0.9, 1.57), (0.9, 1.1, 0.14), "paint")                # the stowage box behind the driver
for x in (-0.8, 0.8):                                                # the travel lock, folded down at the front
    cyl(bm, (x * 0.3, 2.4, 1.5), (x * 0.25, 2.75, 1.62), 0.05, 6, "steel")
# the open rear deck the crew stands on, its rails, and the hydraulic spade lowered behind
box(bm, (0, -2.25, 1.52), (2.2, 1.2, 0.06), "steel")
for s in (-1, 1):
    cyl(bm, (s * 1.08, -2.8, 1.52), (s * 1.08, -2.8, 2.15), 0.03, 6, "steel")
    cyl(bm, (s * 1.08, -1.7, 1.52), (s * 1.08, -1.7, 2.15), 0.03, 6, "steel")
    cyl(bm, (s * 1.08, -2.8, 2.15), (s * 1.08, -1.7, 2.15), 0.03, 6, "steel")
SPADE = [(-2.85, 0.95), (-2.95, 1.05), (-3.95, 0.12), (-3.95, 0.0), (-3.7, 0.0)]
prism(bm, SPADE, -1.3, 1.3, "paint")
for s in (-1, 1):                                                    # its rams
    cyl(bm, (s * 0.9, -2.75, 1.3), (s * 0.9, -3.4, 0.6), 0.07, 8, "steel")
# ---------------------------------------------------------------- the running gear: five road wheels, the sprocket forward
WHEELS = [1.95, 1.0, 0.05, -0.9, -1.85]
for s in (-1, 1):
    x0, x1 = s * 1.115, s * 1.575
    band(bm, [(2.45, 0.0), (2.95, 0.42), (2.9, 0.85), (2.55, 1.06), (-2.5, 1.0), (-2.92, 0.7), (-2.85, 0.28), (-2.5, 0.0)],
         min(x0, x1), max(x0, x1), 0.06, "track")
    for y in WHEELS + [-2.58]:
        r = 0.4 if y != -2.58 else 0.33
        z = r + 0.07 if y != -2.58 else 0.42
        cyl(bm, (s * 1.15, y, z), (s * 1.54, y, z), r, 16, "track")
        cyl(bm, (s * 1.54, y, z), (s * 1.6, y, z), 0.13, 10, "steel")  # the hubs
    cyl(bm, (s * 1.15, 2.6, 0.72), (s * 1.54, 2.6, 0.72), 0.32, 14, "steel")
    cyl(bm, (s * 1.54, 2.6, 0.72), (s * 1.62, 2.6, 0.72), 0.16, 10, "steel")
body = obj("hull_mesh", bm)

# ---------------------------------------------------------------- the mount: its own node, turning about +Z (traverse)
mount = empty("mount", (PIVOT[0], PIVOT[1], 1.5))
bm = bmesh.new()
box(bm, (0, 0, 0.12), (1.6, 1.6, 0.24), "paint")                     # the turntable on the deck
for s in (-1, 1):                                                    # the trunnion brackets
    prism(bm, [(-0.55, 0.2), (0.45, 0.2), (0.25, 1.0), (-0.3, 1.0)], s * 0.38, s * 0.6, "paint")
    box(bm, (s * 0.95, -0.25, 0.55), (0.5, 0.5, 0.08), "steel")      # the gun crew's seats either side
    box(bm, (s * 0.95, -0.5, 0.82), (0.5, 0.06, 0.5), "steel")
    box(bm, (s * 0.72, 0.05, 0.75), (0.08, 0.3, 0.3), "black")       # the laying handwheels' boxes
obj("mount_mesh", bm, mount)

# ---------------------------------------------------------------- the gun: elevates about +X at the trunnions
gun = empty("gun", (0, 0, PIVOT[2] - 1.5), mount)
bm = bmesh.new()
box(bm, (0, -0.5, 0), (0.7, 1.25, 0.62), "paint")                    # the cradle and the breech ring
for z in (0.3, -0.3):                                                # the recoil and recuperator cylinders
    cyl(bm, (0, -0.9, z), (0, 1.6, z), 0.11, 10, "paint")
cyl(bm, (0, 0.1, 0), (0, 1.7, 0), 0.3, 16, "paint")                  # the cradle's sleeve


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
box(bm, (0, -1.25, 0.02), (0.56, 0.35, 0.5), "steel")                # the breech block
cyl(bm, (0, 1.7, 0), (0, 7.0, 0), 0.19, 16, "steel", 0.15)          # the tube, tapering
cyl(bm, (0, 7.0, 0), (0, 7.55, 0), 0.22, 16, "steel")               # the muzzle brake's two baffles
cyl(bm, (0, 7.16, 0), (0, 7.36, 0), 0.24, 16, "black")
raised(bm)
obj("barrel_mesh", bm, barrel)
m = Vector((0, 7.55 * math.cos(ELEV), 7.55 * math.sin(ELEV)))
print("muzzle", tuple(round(c, 3) for c in (Vector(PIVOT) + m)))

bpy.ops.object.select_all(action="SELECT")
pts = [o.matrix_world @ Vector(c) for o in col.objects if o.type == "MESH" for c in o.bound_box]
print("extent y", round(min(p.y for p in pts), 3), round(max(p.y for p in pts), 3), "z", round(max(p.z for p in pts), 3))
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_animations=False)
print("written", OUT)
