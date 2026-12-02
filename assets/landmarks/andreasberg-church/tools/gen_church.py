"""The Martini-Kirche of Sankt Andreasberg (1811) and its bell tower on the Glockenberg (1792), the strike video game's
landmark for the Harz mission SILVER: built in Blender from OpenStreetMap's footprints (the church: way 88280807; the
tower: way 205222951) and the photos in the notes (graphics-quality/models/andreasberg-church: refs/). No download.

    blender -b --factory-startup -P gen_church.py -- <absolute out dir>

It reads church_albedo.png, church_normal.png, church_orm.png and church_atlas.json (tools/paint_atlas.py, run first) and writes church.glb.

File frame (glTF): metres, +X east, +Y up, +Z south. Each structure is its own node under the root `martinikirche`, one
mesh, one material (`martinikirche`, on a 1024 atlas): one draw each. The origin is the church's middle on the ground;
each node's extras.at (east, north) gives its place from there; the root's extras.lat, lon are that point and
extras.bearing the church's long axis. Built for the battle camera at 300 to 1,500 m.

The church: a hall of 33.6 x 17.8 m, pale yellow weatherboarding on a stone plinth, two rows of tall white sash windows
(seven bays a long side), slate-hung ends, a half-hipped roof of orange-red clay tiles, an octagonal slate roof turret with an open lantern,
a bell-shaped cap and a vane over the western part of the ridge; the gabled porch in the middle of the north side; low
annexes at both ends. The bell tower: a square tower of yellow boards with a clock on each face and a slate helm
curving to a spire and vane.

@module
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
ATL = json.load(open(os.path.join(OUT, "church_atlas.json")))["regions"]
TEXTURED = ("boards", "tiles", "slate", "plinth")
WHOLE = ("window", "door", "clock")                                   # one picture on the whole face

# ---------------------------------------------------------------- the measures (OSM way 88280807, its first node's frame)
LAT0, LON0 = 51.7094531, 10.518949
U = Vector((0.977, -0.212, 0.0)).normalized()                         # along the hall, west to east (bearing 102.2)
NN = Vector((0.212, 0.977, 0.0)).normalized()                         # across it, south to north
L, D = 33.6, 17.8
MID = U * (L / 2) + NN * (D / 2)                                      # the hall's middle in the footprint's frame
PLINTH, EAVE, PITCH = 0.9, 10.0, math.radians(33)
RISE = D / 2 * math.tan(PITCH)
TOWER_AT = Vector((-349.0, -263.8, 0.0))                              # the bell tower's middle (OSM way 205222951)

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = bpy.data.materials.new("martinikirche"); MAT.use_nodes = True
ROOT = bpy.data.objects.new("martinikirche", None); col.objects.link(ROOT)
BM = None; UVL = None


def to_world(u, n, z=0.0):
    """(u along the hall, n across it, from its middle) to (east, north, up) from its middle."""
    p = U * u + NN * n
    return Vector((p.x, p.y, z))


def begin():
    global BM, UVL
    BM = bmesh.new(); UVL = BM.loops.layers.uv.new("UVMap")


def finish(name, at, extras=None):
    me = bpy.data.meshes.new(name); BM.to_mesh(me); BM.free(); me.materials.append(MAT)
    for v in me.vertices:
        v.co -= Vector((at[0], at[1], 0))
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = ROOT
    o.location = (at[0], at[1], 0)
    o["at"] = [round(float(at[0]), 2), round(float(at[1]), 2)]
    for k, v in (extras or {}).items():
        o[k] = v
    print(name, "triangles", sum(len(p.vertices) - 2 for p in me.polygons))


def frame_of(n):
    """A face's two directions on its region, by its normal `n`: a top's east and north; a wall's or a roof's level run
    and up it."""
    if abs(n.z) > 0.8:
        return Vector((1, 0, 0)), Vector((0, 1, 0))
    h_ = Vector((-n.y, n.x, 0.0)).normalized() if Vector((n.x, n.y, 0)).length > 1e-6 else Vector((1, 0, 0))
    return h_, n.cross(h_).normalized()


def cut_periods(t, mw, mh):
    """Mesh `t`'s faces cut at every `mw` along their run and `mh` up them, where the region's picture repeats: the atlas
    cannot wrap, and a face across a repeat was held at the region's edge and smeared (the roof's diagonal bands)."""
    t.faces.ensure_lookup_table()
    groups = {}
    for f in t.faces:
        f.normal_update(); groups.setdefault(tuple(round(c, 3) for c in f.normal), []).append(f)
    for key, fs in groups.items():
        a_, b_ = frame_of(Vector(key))
        for axis, step in ((a_, mw), (b_, mh)):
            fs = [f for f in t.faces if f.is_valid and tuple(round(c, 3) for c in f.normal) == key]
            vs = {v for f in fs for v in f.verts}
            if not vs:
                continue
            lo = min(v.co.dot(axis) for v in vs); hi = max(v.co.dot(axis) for v in vs)
            for k in range(math.floor(lo / step) + 1, math.ceil(hi / step)):
                fs = [f for f in t.faces if f.is_valid and tuple(round(c, 3) for c in f.normal) == key]
                geom = list({v for f in fs for v in f.verts}) + list({e for f in fs for e in f.edges}) + fs
                bmesh.ops.bisect_plane(t, geom=geom, plane_co=axis * (k * step), plane_no=axis)
                for f in t.faces:
                    f.normal_update()


def add(tmp, kind):
    """Mesh `tmp` into the node, its faces on `kind`'s region: a flat cell's middle; a picture whole; a surface by
    metres (tops by east and north, walls along their level run and up), cut where the region repeats."""
    if kind in TEXTURED:
        cut_periods(tmp, *ATL[kind]["metres"])
    me = bpy.data.meshes.new("t"); tmp.to_mesh(me); tmp.free()
    n0 = len(BM.faces); BM.from_mesh(me); bpy.data.meshes.remove(me); BM.faces.ensure_lookup_table()
    u0, v0, u1, v1 = ATL[kind]["uv"]; mw, mh = ATL[kind]["metres"]
    e = 1.5 / 1024; u0, v0, u1, v1 = u0 + e, v0 + e, u1 - e, v1 - e
    for f in BM.faces[n0:]:
        f.smooth = False; f.normal_update()
        if kind in WHOLE:
            lo = [min(l.vert.co[i] for l in f.loops) for i in range(3)]; hi = [max(l.vert.co[i] for l in f.loops) for i in range(3)]
            h_ = Vector((-f.normal.y, f.normal.x, 0)).normalized()
            s_ = [l.vert.co.dot(h_) for l in f.loops]; smin, smax = min(s_), max(s_)
            for l, sv in zip(f.loops, s_):
                l[UVL].uv = (u0 + (sv - smin) / max(1e-6, smax - smin) * (u1 - u0),
                             v0 + (l.vert.co.z - lo[2]) / max(1e-6, hi[2] - lo[2]) * (v1 - v0))
            continue
        if kind not in TEXTURED:
            for l in f.loops:
                l[UVL].uv = ((u0 + u1) / 2, (v0 + v1) / 2)
            continue
        h_, up = frame_of(f.normal)                                   # (a roof's slope runs up it)
        cs = [(l.vert.co.dot(h_), l.vert.co.dot(up)) for l in f.loops]
        mid = f.calc_center_median()                                  # the repeat the face lies in (cut_periods)
        ba = math.floor(mid.dot(h_) / mw) * mw; bb = math.floor(mid.dot(up) / mh) * mh
        for l, (a_, b_) in zip(f.loops, cs):
            l[UVL].uv = (u0 + min(max((a_ - ba) / mw, 0.0), 1.0) * (u1 - u0), v0 + min(max((b_ - bb) / mh, 0.0), 1.0) * (v1 - v0))


def prism(kind, outline, z0, z1, caps=True):
    t = bmesh.new()
    bot = [t.verts.new((p.x, p.y, z0)) for p in outline]; top = [t.verts.new((p.x, p.y, z1)) for p in outline]
    if caps:
        t.faces.new(list(reversed(bot))); t.faces.new(top)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        t.faces.new([bot[i], bot[j], top[j], top[i]])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    add(t, kind)


def rect(u0, u1, n0, n1):
    return [to_world(u0, n0), to_world(u1, n0), to_world(u1, n1), to_world(u0, n1)]


def hip_roof(kind, u0, u1, n0, n1, z, pitch, over=0.5):
    """A hipped roof over the rectangle u0..u1, n0..n1 at eave height z, overhanging `over`."""
    u0 -= over; u1 += over; n0 -= over; n1 += over
    half = (n1 - n0) / 2; rise = half * math.tan(pitch); z -= over * math.tan(pitch)
    r0, r1 = u0 + half, u1 - half
    t = bmesh.new()
    c = [t.verts.new(to_world(u, n, z)) for u, n in ((u0, n0), (u1, n0), (u1, n1), (u0, n1))]
    if r1 > r0:
        a_ = t.verts.new(to_world(r0, (n0 + n1) / 2, z + rise)); b_ = t.verts.new(to_world(r1, (n0 + n1) / 2, z + rise))
        t.faces.new([c[0], c[1], b_, a_]); t.faces.new([c[2], c[3], a_, b_]); t.faces.new([c[1], c[2], b_]); t.faces.new([c[3], c[0], a_])
    else:
        a_ = t.verts.new(to_world((u0 + u1) / 2, (n0 + n1) / 2, z + rise))
        for i in range(4):
            t.faces.new([c[i], c[(i + 1) % 4], a_])
    t.faces.new(list(reversed(c)))
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    add(t, kind)
    return z + rise


def half_hip_roof(kind, u0, u1, n0, n1, z, pitch, knee=0.62, over=0.5):
    """A half-hipped roof over u0..u1, n0..n1 (the church's): the ends rise as gables to `knee` of the rise, a small
    hip above; with the gables' walls (slate) from the eave to the knee."""
    hu0, hu1, hn = u0, u1, (n1 - n0) / 2
    u0 -= over; u1 += over; n0 -= over; n1 += over
    half = (n1 - n0) / 2; rise = half * math.tan(pitch); z0 = z - over * math.tan(pitch)
    zk = z0 + rise * knee; nk = half * (1 - knee); dh = (rise * (1 - knee)) / math.tan(pitch)
    mid = (n0 + n1) / 2
    t = bmesh.new(); V = lambda u, n, zz: t.verts.new(to_world(u, n, zz))
    c0, c1, c2, c3 = V(u0, n0, z0), V(u1, n0, z0), V(u1, n1, z0), V(u0, n1, z0)
    k0s, k1s, k1n, k0n = V(u0, mid - nk, zk), V(u1, mid - nk, zk), V(u1, mid + nk, zk), V(u0, mid + nk, zk)
    a_, b_ = V(u0 + dh, mid, z0 + rise), V(u1 - dh, mid, z0 + rise)
    t.faces.new([c0, c1, k1s, b_, a_, k0s]); t.faces.new([c2, c3, k0n, a_, b_, k1n])
    t.faces.new([k0s, a_, k0n]); t.faces.new([k1n, b_, k1s])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    add(t, kind)
    for u in (hu0, hu1):                                              # the gables' walls, slate, eave to knee
        t = bmesh.new()
        nkw = hn - (zk - z) / math.tan(pitch) if (zk - z) / math.tan(pitch) < hn else 0.3
        q = [t.verts.new(to_world(u, n_, zz)) for n_, zz in ((-hn, z), (hn, z), (nkw, zk), (-nkw, zk))]
        t.faces.new(q); bmesh.ops.recalc_face_normals(t, faces=t.faces); add(t, "slate")
    return z0 + rise


def gable_roof(kind, u0, u1, n0, n1, z, pitch, over=0.3):
    """A gable roof over u0..u1, n0..n1, its ridge along n (the porch's), with its gable walls' triangles."""
    w = (u1 - u0) / 2; rise = w * math.tan(pitch)
    t = bmesh.new()
    p = lambda u, n, zz: t.verts.new(to_world(u, n, zz))
    a0, a1 = p(u0 - over, n0, z - over * math.tan(pitch)), p(u0 - over, n1 + over, z - over * math.tan(pitch))
    b0, b1 = p(u1 + over, n0, z - over * math.tan(pitch)), p(u1 + over, n1 + over, z - over * math.tan(pitch))
    r0, r1 = p((u0 + u1) / 2, n0, z + rise), p((u0 + u1) / 2, n1 + over, z + rise)
    t.faces.new([a0, a1, r1, r0]); t.faces.new([b1, b0, r0, r1]); t.faces.new([a0, r0, b0]); t.faces.new([a1, b1, r1])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    add(t, kind)
    t = bmesh.new()                                                   # the gable's boarded triangle
    q = [t.verts.new(to_world(u, n1, zz)) for u, zz in ((u0, z), (u1, z), ((u0 + u1) / 2, z + rise))]
    t.faces.new(q); bmesh.ops.recalc_face_normals(t, faces=t.faces); add(t, "boards")


def picture(kind, u, n, z, w, h, out_u=0.0, out_n=0.0):
    """A picture (window, door, clock) `w` by `h` on a wall, its middle at (u, n), from z, 3 cm proud."""
    if out_n:
        a = to_world(u - w / 2, n + out_n * 0.03, z); b = to_world(u + w / 2, n + out_n * 0.03, z)
    else:
        a = to_world(u + out_u * 0.03, n - w / 2, z); b = to_world(u + out_u * 0.03, n + w / 2, z)
    t = bmesh.new()
    vs = [t.verts.new(v) for v in (a, b, b + Vector((0, 0, h)), a + Vector((0, 0, h)))]
    f = t.faces.new(vs); f.normal_update()
    want = to_world(out_u, out_n, 0) - to_world(0, 0, 0)
    if f.normal.dot(want) < 0:
        f.normal_flip()
    add(t, kind)


# ---------------------------------------------------------------- 1. the church
begin()
hu, hn = L / 2, D / 2
prism("plinth", rect(-hu, hu, -hn, hn), -0.5, PLINTH, caps=False)
for (a0, b0), kind in ((((-hu, -hn), (hu, -hn)), "boards"), (((hu, hn), (-hu, hn)), "boards"),
                       (((hu, -hn), (hu, hn)), "slate"), (((-hu, hn), (-hu, -hn)), "slate")):   # long sides boarded, ends slate-hung
    t = bmesh.new()
    q = [t.verts.new(to_world(u_, n_, zz)) for (u_, n_), zz in ((a0, PLINTH), (b0, PLINTH), (b0, EAVE), (a0, EAVE))]
    t.faces.new(q); t.normal_update(); add(t, kind)
for k in range(7):                                                    # seven bays a long side, two rows
    u = -hu + (k + 0.5) * L / 7
    for z in (2.0, 5.9):
        for side in (-1, 1):
            if side == 1 and k == 3 and z < 3:
                continue                                              # the porch's door in the middle of the north side
            picture("window", u, side * hn, z, 1.3, 2.6, out_n=side)
for k in range(3):                                                    # the ends: three bays, two rows
    n = -hn + (k + 0.5) * D / 3
    for z in (2.0, 5.9):
        for side in (-1, 1):
            picture("window", side * hu, n, z, 1.3, 2.6, out_u=side)
ridge = half_hip_roof("tiles", -hu, hu, -hn, hn, EAVE, PITCH)
# the porch: the middle of the north side, 4.4 x 2.7 m, its gable to the north, the door
pu0, pu1, pn0, pn1 = -2.2, 2.2, hn, hn + 2.7
prism("plinth", rect(pu0, pu1, pn0, pn1), -0.5, 0.5, caps=False)
prism("boards", rect(pu0, pu1, pn0, pn1), 0.5, 3.6)
gable_roof("tiles", pu0, pu1, pn0, pn1, 3.6, math.radians(45))
picture("door", 0.0, pn1, 0.5, 1.8, 2.8, out_n=1)
# the annexes at the ends: the east one 4.5 x 2.1 m in the middle, the west one 6.8 x 2.8 m to the north
for (u0, u1, n0, n1) in ((hu, hu + 2.1, -2.25 + 0.05, 2.25 + 0.05), (-hu - 2.75, -hu, -2.25, 4.5)):
    prism("plinth", rect(u0, u1, n0, n1), -0.5, 0.6, caps=False)
    prism("boards", rect(u0, u1, n0, n1), 0.6, 3.8)
    hip_roof("tiles", u0, u1, n0, n1, 3.8, math.radians(35), over=0.3)
    picture("door" if u0 < 0 else "window", u1 + 0.0 if u0 > 0 else u0, (n0 + n1) / 2, 0.6 if u0 < 0 else 1.2,
            1.6 if u0 < 0 else 1.3, 2.6, out_u=1 if u0 > 0 else -1)
# the roof turret over the ridge's western part: an octagon of slate, an open lantern, a bell cap, a spire, a vane
tu = -hu + D / 2 + 1.2                                                # just inside the ridge's western end
base = ridge - 0.6
oct_ = lambda r: [to_world(tu + r * math.cos(math.radians(22.5 + 45 * k)), r * math.sin(math.radians(22.5 + 45 * k))) for k in range(8)]
prism("slate", oct_(1.35), base, ridge + 2.4)
prism("white", oct_(1.4), ridge + 2.4, ridge + 2.6)
prism("dark", oct_(1.0), ridge + 2.6, ridge + 4.0)                    # the lantern's open dark
for k in range(8):                                                    # its white posts
    a = math.radians(22.5 + 45 * k)
    c = to_world(tu + 1.15 * math.cos(a), 1.15 * math.sin(a))
    t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
    for v in t.verts:
        v.co = Vector((c.x + v.co.x * 0.2, c.y + v.co.y * 0.2, ridge + 3.3 + v.co.z * 1.4))
    add(t, "white")
t = bmesh.new()                                                       # the bell-shaped cap: a curved octagonal helm
rings = []
for k, (r, dz) in enumerate(((1.45, 0.0), (1.4, 0.4), (1.1, 0.9), (0.6, 1.3), (0.25, 1.7), (0.08, 2.6))):
    rings.append([t.verts.new(p + Vector((0, 0, ridge + 4.0 + dz))) for p in oct_(r)])
for r0, r1 in zip(rings, rings[1:]):
    for i in range(8):
        t.faces.new([r0[i], r0[(i + 1) % 8], r1[(i + 1) % 8], r1[i]])
t.faces.new(rings[0][::-1]); t.faces.new(rings[-1])
bmesh.ops.recalc_face_normals(t, faces=t.faces); add(t, "slate")
t = bmesh.new(); bmesh.ops.create_cone(t, cap_ends=True, segments=6, radius1=0.04, radius2=0.04, depth=1.8)
add_at = to_world(tu, 0, ridge + 7.4)
bmesh.ops.translate(t, verts=t.verts, vec=add_at); add(t, "gold")
t = bmesh.new(); bmesh.ops.create_uvsphere(t, u_segments=8, v_segments=5, radius=0.18)
bmesh.ops.translate(t, verts=t.verts, vec=to_world(tu, 0, ridge + 7.0)); add(t, "gold")
c0 = to_world(0, 0)
finish("church", (c0.x, c0.y), {"about": "the Martini-Kirche (1811): a hall of 33.6 x 17.8 m of pale yellow weatherboarding "
       "on a stone plinth, two rows of white sash windows, a half-hipped clay roof (eave 10 m, ridge %.1f m), its ends slate-hung, its octagonal "
       "slate roof turret with an open lantern, a bell cap and a vane; the gabled north porch; the low end annexes" % ridge,
       "osm": 88280807, "length": L, "depth": D, "eave": EAVE, "ridge": round(ridge, 2)})

# ---------------------------------------------------------------- 2. the bell tower on the Glockenberg
begin()
tw = TOWER_AT - MID
T, TH = 6.0, 8.0                                                      # its side, its walls' height (the photos)
sq = [Vector((tw.x + T / 2 * sx, tw.y + T / 2 * sy, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
prism("plinth", sq, -0.5, 0.6, caps=False)
prism("boards", sq, 0.6, TH)
for k, (ox, oy) in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):    # a clock and a window on each face
    face_c = Vector((tw.x + ox * (T / 2 + 0.03), tw.y + oy * (T / 2 + 0.03), 0))
    for kind, w, h, z in (("clock", 1.6, 1.6, TH - 2.4), ("window", 1.0, 1.8, 3.0)):
        t = bmesh.new(); side = Vector((-oy, ox, 0)) * (w / 2)
        vs = [t.verts.new(face_c - side + Vector((0, 0, z))), t.verts.new(face_c + side + Vector((0, 0, z))),
              t.verts.new(face_c + side + Vector((0, 0, z + h))), t.verts.new(face_c - side + Vector((0, 0, z + h)))]
        f = t.faces.new(vs); f.normal_update()
        if f.normal.dot(Vector((ox, oy, 0))) < 0:
            f.normal_flip()
        add(t, kind)
t = bmesh.new()                                                       # the helm: a square eave, curving in and up to a spire
rings = []
for r, dz in ((T / 2 + 1.1, 0.0), (T / 2 + 0.2, 0.6), (T / 2 - 1.0, 1.7), (1.3, 3.6), (0.55, 5.5), (0.15, 7.2), (0.04, 8.6)):
    rings.append([t.verts.new((tw.x + r * sx, tw.y + r * sy, TH + dz)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
for r0, r1 in zip(rings, rings[1:]):
    for i in range(4):
        t.faces.new([r0[i], r0[(i + 1) % 4], r1[(i + 1) % 4], r1[i]])
t.faces.new(rings[0][::-1]); t.faces.new(rings[-1])
bmesh.ops.recalc_face_normals(t, faces=t.faces); add(t, "slate")
t = bmesh.new(); bmesh.ops.create_cone(t, cap_ends=True, segments=6, radius1=0.04, radius2=0.04, depth=1.6)
bmesh.ops.translate(t, verts=t.verts, vec=(tw.x, tw.y, TH + 9.2)); add(t, "gold")
finish("bell_tower", (tw.x, tw.y), {"about": "the Glockenturm on the Glockenberg (1792), some 440 m south-west of the "
       "church: a square tower of yellow boards, 6 m a side, a clock and a window on each face, a slate helm curving "
       "to a spire and vane (its top about 18 m). The house joined to it is the map's own", "osm": 205222951})

# ---------------------------------------------------------------- the root and out
lat_m = LAT0 + MID.y / 110540.0; lon_m = LON0 + MID.x / (111320.0 * math.cos(math.radians(LAT0)))
ROOT["lat"] = round(lat_m, 7); ROOT["lon"] = round(lon_m, 7); ROOT["bearing"] = round(math.degrees(math.atan2(U.x, U.y)), 1)
ROOT["about"] = ("The Martini-Kirche of Sankt Andreasberg and its bell tower (a video game landmark). Origin: the church's "
                 "middle on the ground (extras.lat, lon); nodes at extras.at (metres east, north) from it; +X east, +Y up, "
                 "+Z south; the church's long axis at extras.bearing. Photos and sources: "
                 "graphics-quality/models/andreasberg-church in the notes.")
im = bpy.data.images.load(os.path.join(OUT, "church_albedo.png"))
nt = MAT.node_tree; bsdf = nt.nodes["Principled BSDF"]; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im
nt.links.new(tx.outputs["Color"], bsdf.inputs["Base Color"])
# the relief and roughness sampled from the trim sheet's maps (paint_atlas.py), so the tiles catch the light as the houses' do
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = bpy.data.images.load(os.path.join(OUT, "church_normal.png")); tn.image.colorspace_settings.name = "Non-Color"
nm_ = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm_.inputs["Color"]); nt.links.new(nm_.outputs["Normal"], bsdf.inputs["Normal"])
to = nt.nodes.new("ShaderNodeTexImage"); to.image = bpy.data.images.load(os.path.join(OUT, "church_orm.png")); to.image.colorspace_settings.name = "Non-Color"
sp = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(to.outputs["Color"], sp.inputs["Color"])
nt.links.new(sp.outputs["Green"], bsdf.inputs["Roughness"]); nt.links.new(sp.outputs["Blue"], bsdf.inputs["Metallic"])
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "church.glb"), export_format="GLB", export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False)
print("wrote", os.path.join(OUT, "church.glb"), "ridge", round(ridge, 2))
