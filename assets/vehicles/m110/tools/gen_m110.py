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
ORDER = ["paint", "steel", "track", "black", "rubber"]
ELEV = math.radians(25)                                              # the gun's elevation in the pose
PIVOT = (0.0, -1.35 * 6.46 / 5.72, 2.42)                                            # the trunnions, over the rear of the hull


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


YS = 1.0                                                              # the hull's stretch along its length (set below)


def face(bm, vs, kind):
    f = bm.faces.new(vs); f.material_index = ORDER.index(kind); return f


def cyl(bm, p0, p1, r, n, kind, r1=None):
    p0, p1 = Vector((p0[0], p0[1] * YS, p0[2])), Vector((p1[0], p1[1] * YS, p1[2])); ax = (p1 - p0).normalized()
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    r1 = r if r1 is None else r1
    ts = [2 * math.pi * k / n for k in range(n)]
    A = [bm.verts.new(p0 + (u * math.cos(t) + v * math.sin(t)) * r) for t in ts]
    B = [bm.verts.new(p1 + (u * math.cos(t) + v * math.sin(t)) * r1) for t in ts]
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind)
    face(bm, A[::-1], kind); face(bm, B, kind)


def box(bm, c, s, kind):
    vs = [bm.verts.new((c[0] + sx * s[0] / 2, (c[1] + sy * s[1] / 2) * YS, c[2] + sz * s[2] / 2)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
        face(bm, [vs[i] for i in q], kind)


def prism(bm, poly, x0, x1, kind):
    """A polygon in (y, z) extruded across x from x0 to x1."""
    A = [bm.verts.new((x0, y * YS, z)) for y, z in poly]; B = [bm.verts.new((x1, y * YS, z)) for y, z in poly]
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
    loops = [[bm.verts.new((x, y * YS, z)) for y, z in pl] for x in (x0, x1) for pl in (poly, inner)]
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
for k, c in (("paint", (0.06, 0.08, 0.05)), ("steel", (0.2, 0.2, 0.2)), ("track", (0.03, 0.03, 0.03)), ("black", (0.01, 0.01, 0.01)), ("rubber", (0.02, 0.02, 0.02))):
    MATS[k].diffuse_color = c + (1,)

# ---------------------------------------------------------------- the hull: low and boxy, the engine and driver forward
YS = 6.46 / 5.72                                                      # the hull's published 6.46 m (the 1981 data book)
bm = bmesh.new()
HULL = [(2.78, 0.40), (2.9, 0.5), (2.98, 1.05), (2.45, 1.53), (-2.7, 1.53), (-2.86, 1.38), (-2.86, 0.55), (-2.6, 0.45), (2.55, 0.42)]
prism(bm, HULL, -1.11, 1.11, "paint")
for s in (-1, 1):
    box(bm, (s * 1.36, 0.0, 1.13), (0.52, 5.95, 0.05), "paint")       # the fenders over the tracks
    box(bm, (s * 1.345, -0.15, 1.315), (0.47, 5.0, 0.43), "paint")    # the sponson over the track, 1.10-1.53 m
    prism(bm, [(2.35, 1.10), (2.45, 1.53), (2.35, 1.53)], s * 1.11, s * 1.58, "paint")   # its front, into the glacis
    box(bm, (s * 1.6, -0.15, 1.535), (0.07, 5.0, 0.05), "paint")       # the sponson's top edge, a lip
    for k in range(10):                                               # the engine's round grilles on its side, forward
        y_ = -0.95 + k * 0.285
        cyl(bm, (s * 1.575, y_, 1.34), (s * 1.6, y_, 1.34), 0.13, 12, "black")
        cyl(bm, (s * 1.6, y_, 1.34), (s * 1.615, y_, 1.34), 0.14, 12, "steel", 0.12)
    box(bm, (s * 1.36, 2.98, 1.0), (0.5, 0.05, 0.24), "paint")       # their front mud flaps
box(bm, (-0.62, 2.05, 1.6), (0.7, 0.7, 0.2), "paint")                # the driver's hatch, front left
cyl(bm, (-0.62, 2.05, 1.7), (-0.62, 2.05, 1.78), 0.26, 12, "paint")
for k in range(5):                                                   # the engine's grilles, front right
    box(bm, (0.55, 1.2 + k * 0.22, 1.52), (0.95, 0.12, 0.05), "black")
box(bm, (0.55, 0.15, 1.56), (1.0, 0.6, 0.12), "paint")               # the exhaust's box
cyl(bm, (1.0, 0.2, 1.6), (1.18, 0.2, 1.75), 0.08, 8, "black")
box(bm, (-0.6, 0.9, 1.57), (0.9, 1.1, 0.14), "paint")                # the stowage box behind the driver
for x in (-0.8, 0.8):                                                # the travel lock, an A-frame folded down at the front
    cyl(bm, (x * 0.45, 2.3, 1.52), (x * 0.08, 2.92, 1.6), 0.05, 6, "steel")
cyl(bm, (-0.12, 2.92, 1.6), (0.12, 2.92, 1.6), 0.08, 8, "steel")       # its cradle for the tube
# the weld seams along the hull's edges and the glacis, raised a little (what reads as panel lines at a distance)
for y0, z0, y1, z1 in ((2.86, 0.55, 2.98, 0.95), (2.98, 0.95, 2.35, 1.5), (2.35, 1.5, -2.7, 1.5), (-2.7, 1.5, -2.86, 1.35)):
    for s_ in (-1, 1):
        cyl(bm, (s_ * 1.115, y0, z0), (s_ * 1.115, y1, z1), 0.022, 4, "steel")
cyl(bm, (-1.1, 2.35, 1.5), (1.1, 2.35, 1.5), 0.022, 4, "steel")
cyl(bm, (-1.1, 2.98, 0.95), (1.1, 2.98, 0.95), 0.022, 4, "steel")
for y in (1.35, 0.45, -0.6, -1.6):                                    # the deck's plate joints across
    box(bm, (0, y, 1.505), (2.2, 0.03, 0.012), "black")
for s_ in (-1, 1):
    # the headlight clusters on the glacis with their brush guards, the tow eyes and shackles
    hx = s_ * 1.25
    cyl(bm, (hx, 2.55, 1.53), (hx, 2.55, 1.66), 0.04, 6, "steel")      # the cluster's post on the sponson's front
    box(bm, (hx, 2.6, 1.74), (0.3, 0.16, 0.2), "steel")                 # the cluster: a headlight and the blackout lights
    cyl(bm, (hx - s_ * 0.06, 2.68, 1.75), (hx - s_ * 0.06, 2.71, 1.75), 0.075, 10, "black")
    cyl(bm, (hx + s_ * 0.09, 2.68, 1.72), (hx + s_ * 0.09, 2.71, 1.72), 0.035, 6, "black")
    for dx in (-0.19, 0.19):                                          # its hoop guard
        cyl(bm, (hx + dx, 2.5, 1.53), (hx + dx, 2.78, 1.88), 0.02, 4, "steel")
    cyl(bm, (hx - 0.19, 2.78, 1.88), (hx + 0.19, 2.78, 1.88), 0.02, 4, "steel")
    box(bm, (s_ * 0.6, 3.0, 0.6), (0.14, 0.14, 0.2), "steel")          # the tow hooks under the nose
    box(bm, (s_ * 0.6, 3.1, 0.52), (0.14, 0.08, 0.06), "steel")
    cyl(bm, (s_ * 0.75, -2.88, 0.7), (s_ * 0.75, -2.98, 0.7), 0.08, 8, "steel")   # the rear tow eyes
    box(bm, (s_ * 0.92, -2.9, 1.24), (0.2, 0.08, 0.18), "steel")       # the tail light clusters, high at the corners
    cyl(bm, (s_ * 0.92, -2.94, 1.24), (s_ * 0.92, -2.96, 1.24), 0.06, 8, "black")
    box(bm, (s_ * 0.45, -2.92, 0.82), (0.3, 0.12, 0.2), "paint")       # the boxes low on the plate
    # the fenders' stowage boxes and the tools: a shovel, a mattock, a crowbar, the tow cable
    box(bm, (s_ * 1.36, -0.6, 1.3), (0.46, 1.1, 0.32), "paint")
    box(bm, (s_ * 1.36, 0.85, 1.25), (0.46, 0.7, 0.22), "paint")
    cyl(bm, (s_ * 1.34, 1.5, 1.2), (s_ * 1.34, 2.5, 1.2), 0.02, 4, "steel")
    box(bm, (s_ * 1.34, 2.55, 1.2), (0.03, 0.2, 0.26), "steel")
    cyl(bm, (s_ * 1.42, -1.4, 1.2), (s_ * 1.42, -2.4, 1.2), 0.025, 4, "steel")
    cyl(bm, (s_ * 1.07, 2.0, 1.3), (s_ * 1.07, -1.4, 1.3), 0.03, 4, "black")
    box(bm, (s_ * 1.0, -1.2, 1.56), (0.1, 0.1, 0.12), "steel")        # lifting eyes
    box(bm, (s_ * 1.0, 1.9, 1.56), (0.1, 0.1, 0.12), "steel")
for k in range(3):                                                    # the driver's periscopes round his hatch
    box(bm, (-0.62 + (k - 1) * 0.22, 2.4, 1.68), (0.16, 0.09, 0.12), "black")
cyl(bm, (0.2, 0.55, 1.5), (0.2, 0.55, 1.62), 0.09, 8, "black")        # the fuel filler
cyl(bm, (0, -2.86, 0.82), (0, -2.9, 0.82), 0.18, 12, "steel")        # the rear plate's round access plate
for x_, w_ in ((-0.38, 0.66), (0.38, 0.34)):                          # the bumper codes' two flat plates
    box(bm, (x_, -2.87, 1.18), (w_, 0.025, 0.22), "paint")
# the open rear deck the crew stands on, its rails, and the hydraulic spade lowered behind
box(bm, (0, -2.25, 1.52), (2.2, 1.2, 0.06), "steel")
for s in (-1, 1):
    cyl(bm, (s * 1.08, -2.8, 1.52), (s * 1.08, -2.8, 2.15), 0.03, 6, "steel")
    cyl(bm, (s * 1.08, -1.7, 1.52), (s * 1.08, -1.7, 2.15), 0.03, 6, "steel")
    cyl(bm, (s * 1.08, -2.8, 2.15), (s * 1.08, -1.7, 2.15), 0.03, 6, "steel")
for s in (-1, 1):                                                    # its two arms from the hinges low on the hull's rear
    prism(bm, [(-2.85, 0.85), (-2.85, 0.6), (-3.75, 0.25), (-3.75, 0.55)], s * 1.05, s * 1.25, "paint")
prism(bm, [(-3.72, 0.0), (-3.84, 0.0), (-3.98, 0.62), (-3.86, 0.62)], -1.5, 1.5, "paint")   # the blade, full width, near upright
box(bm, (0, -3.97, 0.63), (3.04, 0.2, 0.05), "paint")                # its lip along the top
for k in range(9):                                                    # its teeth along the cutting edge
    box(bm, (-1.4 + k * 0.35, -3.74, -0.04), (0.12, 0.1, 0.1), "steel")
for s in (-1, 1):                                                    # its rams, from the rear plate's corners, rods bright
    cyl(bm, (s * 1.0, -2.92, 1.32), (s * 1.0, -3.4, 0.92), 0.1, 10, "paint")
    cyl(bm, (s * 1.0, -3.4, 0.92), (s * 1.0, -3.86, 0.6), 0.055, 8, "steel")
    cyl(bm, (s * 0.95, -2.9, 1.32), (s * 1.05, -2.9, 1.32), 0.07, 8, "steel")   # its clevis
for x in (-1.45, -0.75, 0.0, 0.75, 1.45):                             # the blade's ribs on its face: four segments
    prism(bm, [(-3.84, 0.03), (-3.93, 0.03), (-4.06, 0.61), (-3.98, 0.61)], x - 0.035, x + 0.035, "paint")
box(bm, (0, -3.76, 0.02), (3.0, 0.1, 0.06), "steel")                  # its worn cutting edge
# ---------------------------------------------------------------- the running gear: five dual road wheels, the sprocket forward
WHEELS = [1.85, 0.8, -0.25, -1.3, -2.35]                              # five a side, the last the idler (lowered to fire)
TRACK = [(2.45, 0.0), (2.95, 0.42), (2.9, 0.85), (2.55, 1.07), (-2.35, 1.02), (-2.85, 0.6), (-2.78, 0.2), (-2.35, 0.0)]
for s in (-1, 1):
    x0, x1 = s * 1.115, s * 1.575
    band(bm, TRACK, min(x0, x1), max(x0, x1), 0.05, "track")
    # the shoes: a grouser across the track every 0.155 m round its run
    cy_ = sum(p[0] for p in TRACK) / len(TRACK); cz_ = sum(p[1] for p in TRACK) / len(TRACK)
    for k_ in range(len(TRACK)):
        (ya, za), (yb, zb) = TRACK[k_], TRACK[(k_ + 1) % len(TRACK)]
        n_ = max(1, int(math.hypot(yb - ya, zb - za) / 0.155))
        for j in range(n_):
            t_ = (j + 0.5) / n_; y_, z_ = ya + (yb - ya) * t_, za + (zb - za) * t_
            d_ = math.hypot(y_ - cy_, z_ - cz_); oy, oz = (y_ - cy_) / d_ * 0.025, (z_ - cz_) / d_ * 0.025
            box(bm, (s * 1.345, y_ + oy, z_ + oz), (0.46, 0.04, 0.04), "track")
    for y in WHEELS:
        z = 0.45 + 0.05                                                # 0.9 m wheels (the photos)
        for xa, xb in ((1.15, 1.31), (1.38, 1.54)):                   # the two tyres of the dual wheel
            cyl(bm, (s * xa, y, z), (s * xb, y, z), 0.45, 18, "rubber")
        # the outer wheel's plain dished disc (the photos: no holes) and its hub, a ring of bolts round it
        cyl(bm, (s * 1.535, y, z), (s * 1.545, y, z), 0.37, 18, "paint")
        cyl(bm, (s * 1.545, y, z), (s * 1.52, y, z), 0.34, 18, "paint", 0.16)
        cyl(bm, (s * 1.52, y, z), (s * 1.58, y, z), 0.13, 10, "paint")                        # the hub
        for k in range(8):
            a_ = 2 * math.pi * k / 8
            cyl(bm, (s * 1.58, y + math.cos(a_) * 0.09 / YS, z + math.sin(a_) * 0.09), (s * 1.6, y + math.cos(a_) * 0.09 / YS, z + math.sin(a_) * 0.09), 0.014, 5, "steel")
        cyl(bm, (s * 1.09, y, z), (s * 1.15, y, z), 0.1, 8, "steel")                         # the road arm's end
        cyl(bm, (s * 1.11, y, z), (s * 1.11, y + 0.45, 0.85), 0.05, 6, "paint")              # the road arm
    # the drive sprocket forward with its teeth (no separate idler: the fifth road wheel is the idler)
    cyl(bm, (s * 1.15, 2.6, 0.72), (s * 1.54, 2.6, 0.72), 0.3, 14, "paint")
    for k in range(11):
        a_ = 2 * math.pi * k / 11
        box(bm, (s * 1.345, 2.6 + math.cos(a_) * 0.33 / YS, 0.72 + math.sin(a_) * 0.33), (0.36, 0.07 / YS, 0.07), "steel")
    cyl(bm, (s * 1.54, 2.6, 0.72), (s * 1.62, 2.6, 0.72), 0.16, 10, "steel")
body = obj("hull_mesh", bm)

YS = 1.0                                                              # (the mount and the gun keep their own sizes)
# ---------------------------------------------------------------- the mount: its own node, turning about +Z (traverse)
mount = empty("mount", (PIVOT[0], PIVOT[1], 1.5))
bm = bmesh.new()
box(bm, (0, 0, 0.12), (1.6, 1.6, 0.24), "paint")                     # the turntable on the deck
for s in (-1, 1):                                                    # the trunnion brackets
    prism(bm, [(-0.55, 0.2), (0.45, 0.2), (0.25, 1.0), (-0.3, 1.0)], s * 0.38, s * 0.6, "paint")
    box(bm, (s * 0.95, -0.25, 0.55), (0.5, 0.5, 0.08), "steel")      # the gun crew's seats either side
    box(bm, (s * 0.95, -0.5, 0.82), (0.5, 0.06, 0.5), "steel")
    box(bm, (s * 0.74, 0.05, 0.75), (0.08, 0.3, 0.3), "black")       # the laying handwheels' boxes
    cyl(bm, (s * 0.8, 0.05, 0.8), (s * 0.84, 0.05, 0.8), 0.17, 10, "steel")   # the handwheels
    cyl(bm, (s * 1.2, -0.9, 0.24), (s * 1.2, -0.9, 0.95), 0.025, 5, "steel")    # the crew's rails
    cyl(bm, (s * 1.2, 0.3, 0.24), (s * 1.2, 0.3, 0.95), 0.025, 5, "steel")
    cyl(bm, (s * 1.2, -0.9, 0.95), (s * 1.2, 0.3, 0.95), 0.025, 5, "steel")
for s in (-1, 1):                                                    # the carriage's two tall side frames, open
    box(bm, (s * 0.66, -0.25, 0.55), (0.06, 0.9, 0.5), "paint")       # a low shield plate
    box(bm, (s * 0.66, -0.25, 1.82), (0.1, 1.0, 0.08), "paint")       # the top bar
    for y_ in (-0.72, 0.22):                                          # the posts
        box(bm, (s * 0.66, y_, 1.05), (0.1, 0.1, 1.56), "paint")
    cyl(bm, (s * 0.66, -0.72, 0.8), (s * 0.66, 0.22, 1.78), 0.03, 6, "paint")   # a diagonal brace
box(bm, (0.82, 0.15, 1.12), (0.16, 0.3, 0.22), "black")               # the panoramic sight on the right
cyl(bm, (0.82, 0.15, 1.23), (0.82, 0.15, 1.36), 0.06, 8, "black")
# the loader-rammer on the left of the breech (the photos): its column and its boom with the tray, swung back to load
cyl(bm, (-0.72, -0.55, 0.24), (-0.72, -0.55, 1.05), 0.08, 8, "paint")
box(bm, (-0.72, -1.15, 1.0), (0.18, 1.3, 0.16), "paint")
box(bm, (-0.72, -1.55, 0.88), (0.34, 0.9, 0.08), "steel")
obj("mount_mesh", bm, mount)

# ---------------------------------------------------------------- the gun: elevates about +X at the trunnions
gun = empty("gun", (0, 0, PIVOT[2] - 1.5), mount)
bm = bmesh.new()
box(bm, (0, -0.5, 0), (0.7, 1.25, 0.62), "paint")                    # the cradle and the breech ring
cyl(bm, (0, -0.9, 0.36), (0, 1.75, 0.36), 0.17, 12, "paint")         # the big recuperator over the cradle
cyl(bm, (0, -0.9, -0.3), (0, 1.6, -0.3), 0.11, 10, "paint")          # the recoil cylinder under it
cyl(bm, (0, 0.1, 0), (0, 1.7, 0), 0.3, 16, "paint")                  # the cradle's sleeve
for s in (-1, 1):
    cyl(bm, (s * 0.42, -0.3, -0.55), (s * 0.42, 1.2, 0.05), 0.09, 8, "paint")   # the equilibrators
    prism(bm, [(-0.6, -0.3), (-0.2, -0.75), (0.3, -0.75), (0.2, -0.3)], s * 0.36, s * 0.4, "paint")   # the elevating arcs
    cyl(bm, (s * 0.4, -0.45, 0.0), (s * 0.62, -0.45, 0.0), 0.16, 10, "steel")   # the trunnion caps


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
cyl(bm, (0, -1.4, 0), (0, -1.0, 0), 0.36, 18, "paint")               # the breech ring, big and round
cyl(bm, (0, -1.43, 0), (0, -1.4, 0), 0.24, 14, "steel")              # the breech block's face
box(bm, (0.28, -1.46, -0.1), (0.06, 0.12, 0.06), "steel")             # the breech's operating handle
cyl(bm, (0, -1.05, 0), (0, 1.7, 0), 0.26, 16, "paint")               # the tube's thick rear, in the cradle
cyl(bm, (0, 1.7, 0), (0, 3.2, 0), 0.21, 16, "paint", 0.19)           # the tube, tapering
cyl(bm, (0, 3.2, 0), (0, 7.0, 0), 0.19, 16, "paint", 0.15)
cyl(bm, (0, 6.98, 0), (0, 7.06, 0), 0.2, 16, "steel")               # the brake's collar
for y0 in (7.06, 7.34):                                               # its two baffles, open at the sides
    box(bm, (0, y0 + 0.09, 0), (0.46, 0.18, 0.44), "paint")
for s in (-1, 1):
    box(bm, (0, 7.335, s * 0.2), (0.46, 0.56, 0.05), "paint")         # the cheeks top and bottom, the gas out sideways
cyl(bm, (0, 7.06, 0), (0, 7.53, 0), 0.12, 12, "black")              # the bore through it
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
