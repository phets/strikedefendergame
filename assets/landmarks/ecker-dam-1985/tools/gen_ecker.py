"""The Ecker dam (Eckertalsperre) as it stood in 1985 (the strike video game's Harz landmark, mission DAM): the concrete
gravity wall of 1939-43 across the Ecker, cut by the inner German border, built in Blender from the Harzwasserwerke's
section (65 m high over its foundation, 235 m long, a 2 m crest at 559.00 m NN, a 45 m base, a vertical upstream face),
OpenStreetMap's footprint (way 32790672: the crest's line and the downstream toe, so the wall's height along it) and
the photos in the notes (graphics-quality/models/ecker-dam: FACTS.md, refs/). No download.

Run headless: blender -b --factory-startup -P assets/landmarks/ecker-dam-1985/tools/gen_ecker.py -- <absolute out dir>
It reads ecker_albedo.png and ecker_atlas.json (tools/paint_atlas.py, run first) and writes ecker.glb.

File frame (glTF): metres, +X east, +Y up, +Z south (the Brocken's). Each structure is its own node under the root
`eckerdam`, one mesh, one material (`eckerdam`, on a 1024 atlas): one draw each. The origin is the crest's middle at the
crest's height (559.00 m NN): extras.at (east, north) and extras.z (up) give each node's origin from it, so the file
previews as the whole dam; Rendering places the root on OpenStreetMap's dam (the crest's middle there) and turns it by
extras.bearing. Built for the battle camera at 300 to 1,500 m: the long pale wall, the two ribs of the overflow's
chute, the posts along the crest, the white valve house, the brick wall across the crest.

@module
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
ATL = json.load(open(os.path.join(OUT, "ecker_atlas.json")))["regions"]
TEXTURED = ("downstream", "downstream_low", "chute", "upstream", "crest", "walk", "brick", "render", "slate")

# ---------------------------------------------------------------- the measures
CREST_LEN = 235.0                                                     # m (Harzwasserwerke)
HEIGHT = 65.0                                                         # over the foundation, at the deepest
CREST_W = 2.0                                                         # the crest (the section's 2 m)
BASE_W = 45.0
SLOPE = (BASE_W - CREST_W) / HEIGHT                                   # the downstream face: 0.66 m out a metre down
PARAPET_UP, PARAPET_DOWN = 1.1, 1.5                                   # over the walk: the lake side lower (the photos)
# OpenStreetMap's footprint (way 32790672), metres east and north of its first node: the upstream face (the crest's line,
# straight) and the downstream toe, which bends where the valley's flanks rise
UPSTREAM = [(-13.0, -10.5), (21.6, 25.9), (47.8, 56.9), (75.5, 89.5), (100.3, 118.6), (128.4, 152.8), (134.3, 158.9)]
TOE = [(-9.2, -5.5), (2.8, 18.9), (14.9, 58.3), (44.9, 114.9), (57.6, 128.5), (105.2, 150.3), (119.4, 157.0), (132.2, 161.3)]
VALVE_BULGE = (86.0, 92.0)                                            # the footprint's bulge into the lake: the valve house

up = np.array(UPSTREAM); a0, a1 = up[0], up[-1]
AXIS = (a1 - a0) / np.linalg.norm(a1 - a0)                            # along the crest, west to east (bearing about 40)
MID = (a0 + a1) / 2
LAKE = np.array([AXIS[1], -AXIS[0]])                                  # the upstream side: south-east, into the lake
BEARING = math.degrees(math.atan2(AXIS[0], AXIS[1]))


def local(p):
    """A footprint point to (s along the crest from its middle, u toward the lake)."""
    d = np.array(p) - MID
    return float(d @ AXIS), float(d @ LAKE)


def toe_width(s):
    """The footprint's width at station s: from the upstream face to the toe line (the base's width there)."""
    pts = [local(p) for p in TOE]
    best = None
    for (s0, u0), (s1, u1) in zip(pts, pts[1:]):
        if min(s0, s1) - 1e-6 <= s <= max(s0, s1) + 1e-6 and abs(s1 - s0) > 1e-6:
            u = u0 + (u1 - u0) * (s - s0) / (s1 - s0)
            best = -u if best is None else max(best, -u)
    return best


STATIONS = np.linspace(-CREST_LEN / 2, CREST_LEN / 2, 48)


def height(s):
    """The wall's height at station s: from the footprint's width (the section's slope), to 0 at the abutments."""
    w = toe_width(s)
    h = 0.0 if w is None else max(0.0, (w - CREST_W) / SLOPE)
    edge = CREST_LEN / 2 - abs(s)
    return float(min(h, HEIGHT, edge * 1.6 + 2.0))                    # the flanks: into the slope at the ends


H = np.array([height(s) for s in STATIONS])
H = np.convolve(np.pad(H, 2, mode="edge"), np.ones(5) / 5, mode="valid")   # the rock line, smoothed
S_RIVER = float(STATIONS[int(np.argmax(H))])                          # the deepest: the Ecker's old bed
S_BORDER = -CREST_LEN / 2 + CREST_LEN * 2 / 3                         # the 1985 border: the West had two thirds
S_VALVE, U_VALVE = local(VALVE_BULGE)

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = bpy.data.materials.new("eckerdam"); MAT.use_nodes = True
ROOT = bpy.data.objects.new("eckerdam", None); col.objects.link(ROOT)
BM = None; UVL = None


def to_world(s, u, z):
    """(s along the crest, u toward the lake, z up from the crest) to (east, north, up)."""
    p = MID - MID + AXIS * s + LAKE * u
    return Vector((float(p[0]), float(p[1]), z))


def begin():
    global BM, UVL
    BM = bmesh.new(); UVL = BM.loops.layers.uv.new("UVMap")


def finish(name, at, z=0.0, extras=None):
    """The current mesh as node `name`, its origin at `at` (east, north) and `z` (up) from the crest's middle."""
    me = bpy.data.meshes.new(name); BM.to_mesh(me); BM.free(); me.materials.append(MAT)
    for v in me.vertices:
        v.co -= Vector((at[0], at[1], z))
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = ROOT
    o.location = (at[0], at[1], z)
    o["at"] = [round(float(at[0]), 2), round(float(at[1]), 2)]; o["z"] = round(float(z), 2)
    for k, v in (extras or {}).items():
        o[k] = v
    print(name, "triangles", sum(len(p.vertices) - 2 for p in me.polygons))
    return o


def add(tmp, kind, matrix=Matrix(), along=None):
    """Mesh `tmp` into the node, transformed by `matrix`, its faces mapped onto `kind`'s region: a flat cell's middle; a
    textured surface by metres, (along the crest or the face's level run, up), so lifts and joints run on across faces."""
    bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
    me = bpy.data.meshes.new("t"); tmp.to_mesh(me); tmp.free()
    n0 = len(BM.faces); BM.from_mesh(me); bpy.data.meshes.remove(me); BM.faces.ensure_lookup_table()
    u0, v0, u1, v1 = ATL[kind]["uv"]; mw, mh = ATL[kind]["metres"]
    e_ = 1.5 / 1024                                                   # 1.5 px inside the region: no bleeding over its
    u0, v0, u1, v1 = u0 + e_, v0 + e_, u1 - e_, v1 - e_               # edge, nor wrapping round the atlas's
    run = Vector((float(AXIS[0]), float(AXIS[1]), 0.0)) if along is None else along
    for f in BM.faces[n0:]:
        f.smooth = False; f.normal_update()
        if kind not in TEXTURED:
            for l in f.loops:
                l[UVL].uv = ((u0 + u1) / 2, (v0 + v1) / 2)
            continue
        n = f.normal
        if abs(n.z) > 0.8:                                            # tops: along the crest and across it
            side = Vector((-run.y, run.x, 0.0))
            cs = [(l.vert.co.dot(run), l.vert.co.dot(side)) for l in f.loops]
        else:                                                         # faces: along their level run, and up
            h_ = Vector((-n.y, n.x, 0.0)).normalized() if Vector((n.x, n.y, 0)).length > 1e-6 else run
            cs = [(l.vert.co.dot(h_), l.vert.co.z) for l in f.loops]
        ba = math.floor(min(c[0] for c in cs) / mw) * mw; bb = math.floor(min(c[1] for c in cs) / mh) * mh
        for l, (a_, b_) in zip(f.loops, cs):
            l[UVL].uv = (u0 + min((a_ - ba) / mw, 1.0) * (u1 - u0), v0 + min((b_ - bb) / mh, 1.0) * (v1 - v0))


def poly_prism(kind, outline, z0, z1):
    """A prism: `outline` (east, north points, counter-clockwise) from z0 to z1."""
    t = bmesh.new()
    bot = [t.verts.new((x, y, z0)) for x, y in outline]; top = [t.verts.new((x, y, z1)) for x, y in outline]
    t.faces.new(list(reversed(bot))); t.faces.new(top)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        t.faces.new([bot[i], bot[j], top[j], top[i]])
    add(t, kind)


def block(kind, s0, s1, u0, u1, z0, z1):
    """A box in the dam's frame: s0..s1 along the crest, u0..u1 toward the lake, z0..z1 up."""
    c = [to_world(s0, u0, 0), to_world(s1, u0, 0), to_world(s1, u1, 0), to_world(s0, u1, 0)]
    out = [(p.x, p.y) for p in c]
    if (out[1][0] - out[0][0]) * (out[2][1] - out[0][1]) - (out[1][1] - out[0][1]) * (out[2][0] - out[0][0]) < 0:
        out.reverse()
    poly_prism(kind, out, z0, z1)


def box(kind, size, at, rz=0.0, taper=1.0):
    """A box `size` centred `at` (east, north, up), turned `rz` degrees about Z; its top `taper` times its bottom."""
    t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
    for v in t.verts:
        k = taper if v.co.z > 0 else 1.0
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2]))
    add(t, kind, Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rz), 4, "Z"))


def rod(kind, a, b, r, seg=6):
    a, b = Vector(a), Vector(b); d = b - a
    t = bmesh.new(); bmesh.ops.create_cone(t, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    add(t, kind, Matrix.Translation((a + b) / 2) @ d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4())


ROT = -BEARING + 90.0                                                 # a box's x along the crest


def cut(t):
    """Cut a big mesh every 8 m up and every 8 m along the crest: no face then crosses a texture tile's edge (the atlas
    regions are 32 m), so lift lines and joints run on straight from face to face."""
    for z in np.arange(0.0, -72.0, -8.0):
        bmesh.ops.bisect_plane(t, geom=list(t.verts) + list(t.edges) + list(t.faces), plane_co=(0, 0, float(z)), plane_no=(0, 0, 1))
    for s_ in np.arange(-120.0, 121.0, 8.0):
        bmesh.ops.bisect_plane(t, geom=list(t.verts) + list(t.edges) + list(t.faces), plane_co=to_world(float(s_), 0, 0),
                               plane_no=(float(AXIS[0]), float(AXIS[1]), 0.0))

def add_by(t, choose):
    """Mesh `t` into the node, each face mapped onto the region `choose(face)` names."""
    me = bpy.data.meshes.new("w"); t.to_mesh(me); t.free()
    probe = bmesh.new(); probe.from_mesh(me); probe.normal_update()
    kinds = [choose(f) for f in probe.faces]; probe.free()
    for k in sorted(set(kinds)):
        b_ = bmesh.new(); b_.from_mesh(me); b_.faces.ensure_lookup_table()
        bmesh.ops.delete(b_, geom=[f for f, k_ in zip(b_.faces, kinds) if k_ != k], context="FACES")
        add(b_, k)
    bpy.data.meshes.remove(me)


# ---------------------------------------------------------------- 1. the wall: the gravity section along the crest
begin()
SPILL = (S_RIVER - 12.5, S_RIVER + 12.5)                              # the overflow bay over the old bed, 25 m


def section(s, h):
    """The section at station s (u toward the lake, z up): the vertical upstream face, the crest, the downstream face's
    slope from the crest's downstream edge to the base, 2 m into the rock."""
    foot = -h - 2.0
    return [(0.0, foot), (0.0, 0.0), (-CREST_W, 0.0), (-CREST_W, -1.0), (-CREST_W - SLOPE * (h - 1.0), foot)]


t = bmesh.new(); rings = []
for s, h in zip(STATIONS, H):
    rings.append([t.verts.new(to_world(s, u, z)) for u, z in section(s, max(h, 0.5))])
for r0, r1 in zip(rings, rings[1:]):
    for i in range(len(r0)):
        j = (i + 1) % len(r0)
        t.faces.new([r0[i], r0[j], r1[j], r1[i]])
t.faces.new(list(reversed(rings[0]))); t.faces.new(rings[-1])
bmesh.ops.recalc_face_normals(t, faces=t.faces)
cut(t)
# the faces' own kinds: the upstream face; the downstream face, its lower 32 m tile darker and its chute between the
# ribs stepped; the crest's walk
lake_ = Vector((float(LAKE[0]), float(LAKE[1]), 0.0))


def kind_of(f, chute=True):
    n = f.normal; c = f.calc_center_median()
    if n.z > 0.9:
        return "walk"
    if n.dot(lake_) > 0.9:
        return "upstream"
    s_ = c.x * float(AXIS[0]) + c.y * float(AXIS[1])
    if chute and SPILL[0] + 0.8 < s_ < SPILL[1] - 0.8:
        return "chute"
    return "downstream_low" if c.z < -32.0 else "downstream"


add_by(t, kind_of)
# the parapets along the crest. The lake side's lower wall with its coping and square pier blocks at intervals. The
# downstream side's signature cornice: a heavy band standing out over the face, carried on corbels (the scalloped
# shadow line under it in every photo), divided into long panels by square pilasters every 13 m standing proud of it
# and above it. The spillway bay's lake side open over the overflow (its dark roller under a deck on piers)
for s0, s1 in ((-CREST_LEN / 2, SPILL[0]), (SPILL[1], CREST_LEN / 2)):
    block("crest", s0, s1, -0.45, 0.0, 0.0, PARAPET_UP)
    block("crest", s0, s1, -0.55, 0.15, PARAPET_UP, PARAPET_UP + 0.15)  # the coping
for s_ in np.arange(-CREST_LEN / 2 + 4.7, CREST_LEN / 2, 9.4):         # the lake side's pier blocks
    if not SPILL[0] - 0.6 < s_ < SPILL[1] + 0.6:
        block("crest", s_ - 0.35, s_ + 0.35, -0.55, 0.15, 0.0, PARAPET_UP + 0.5)
block("crest", SPILL[0], SPILL[1], -0.6, 0.3, PARAPET_UP, PARAPET_UP + 0.25)   # the deck over the overflow
for k in range(6):                                                    # its piers
    s_ = SPILL[0] + k * (SPILL[1] - SPILL[0]) / 5
    block("crest", s_ - 0.4, s_ + 0.4, -0.45, 0.0, -1.6, PARAPET_UP)
rod("dark", to_world(SPILL[0], 0.15, -0.9), to_world(SPILL[1], 0.15, -0.9), 0.55, seg=8)   # the overflow's rollers
CORNICE_OUT, CORNICE_LOW = 0.8, -1.5                                  # how far the band stands out, its foot
block("crest", -CREST_LEN / 2, CREST_LEN / 2, -CREST_W - CORNICE_OUT, -CREST_W + 0.35, CORNICE_LOW, PARAPET_DOWN)
pil = list(np.arange(-CREST_LEN / 2 + 6.5, CREST_LEN / 2, 13.0))
for s_ in pil:                                                        # the pilasters
    block("crest", s_ - 0.7, s_ + 0.7, -CREST_W - CORNICE_OUT - 0.3, -CREST_W + 0.35, CORNICE_LOW - 1.6,
          PARAPET_DOWN + 0.45)
for s_ in np.arange(-CREST_LEN / 2 + 1.5, CREST_LEN / 2 - 1.0, 2.5):   # the corbels under the band
    if min(abs(s_ - p_) for p_ in pil) < 1.2:
        continue
    t = bmesh.new()                                                   # a wedge: deep under the band, back to the face
    a0 = [to_world(s_ + d, -CREST_W - CORNICE_OUT + 0.05, CORNICE_LOW) for d in (-0.3, 0.3)]
    a1 = [to_world(s_ + d, -CREST_W - SLOPE * 0.2, CORNICE_LOW) for d in (-0.3, 0.3)]
    a2 = [to_world(s_ + d, -CREST_W - SLOPE * 1.1, CORNICE_LOW - 1.1) for d in (-0.3, 0.3)]
    vs = [t.verts.new(v) for v in a0 + a1 + a2]
    t.faces.new([vs[0], vs[1], vs[5], vs[4]]); t.faces.new([vs[0], vs[4], vs[2]]); t.faces.new([vs[1], vs[3], vs[5]])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    add(t, "crest")
# the downstream face's two ribs flanking the overflow's chute (the photos show no others: the block joints are
# painted lines on the face)
for s_ in SPILL:
    h_ = float(np.interp(s_, STATIONS, H))
    if h_ < 4.0:
        continue
    ri, rw = 1.6, 1.4                                                 # how far proud, how wide
    t = bmesh.new()
    prof = [(0.0, 0.0), (0.0, -1.0), (-SLOPE * (h_ - 1.0), -h_ - 1.0)]
    vs = []
    for ds in (-rw / 2, rw / 2):
        for k, (du, z) in enumerate(prof):
            u = -CREST_W + du
            vs.append(t.verts.new(to_world(s_ + ds, u, z)))
            vs.append(t.verts.new(to_world(s_ + ds, u - ri, z)))
    bmesh.ops.convex_hull(t, input=t.verts)
    bmesh.ops.delete(t, geom=[g for g in t.verts if not g.link_faces], context="VERTS")
    cut(t); add_by(t, lambda f: kind_of(f, chute=False))
# the chute's foot: it curves out in a concave bucket into the stilling basin
zb_ = -float(np.interp(S_RIVER, STATIONS, H))


def face_u(z):
    return -CREST_W - SLOPE * max(0.0, -z - 1.0)


bk = [(face_u(zb_ + 9.0), zb_ + 9.0), (face_u(zb_ + 4.0) - 1.2, zb_ + 3.6), (face_u(zb_) - 4.0, zb_ + 1.0),
      (face_u(zb_) - 7.5, zb_ + 1.6), (face_u(zb_) - 8.0, zb_ + 2.4), (face_u(zb_) - 8.0, zb_), (face_u(zb_ + 9.0), zb_)]
t = bmesh.new()
rings = [[t.verts.new(to_world(s_, u, z)) for u, z in bk] for s_ in (SPILL[0] + 0.7, SPILL[1] - 0.7)]
for i_ in range(len(bk)):
    j_ = (i_ + 1) % len(bk)
    t.faces.new([rings[0][i_], rings[0][j_], rings[1][j_], rings[1][i_]])
t.faces.new(list(reversed(rings[0]))); t.faces.new(rings[1])
bmesh.ops.recalc_face_normals(t, faces=t.faces)
add(t, "downstream_low")
finish("wall", (0.0, 0.0), 0.0, {"length": CREST_LEN, "height": HEIGHT, "bearing": round(BEARING, 1),
       "about": "the concrete gravity wall of 1939-43: a vertical upstream face, the 2 m crest at 559.00 m NN between its "
                "parapets (the lake side lower, with pier blocks), the downstream cornice on its corbels with pilasters every "
                "13 m, the downstream face at 0.66, the stepped chute between two ribs ending in a bucket; the overflow bay, 25 m"})

# ---------------------------------------------------------------- 2. the valve house on its platform over the lake
begin()
vh = to_world(S_VALVE, 0.0, 0.0)
u_out = max(U_VALVE, 6.0)
block("crest", S_VALVE - 6.0, S_VALVE + 6.0, 0.0, u_out + 1.0, -1.2, 0.0)     # the platform at the crest's level
block("upstream", S_VALVE - 4.0, S_VALVE + 4.0, 0.5, u_out - 0.5, -14.0, -1.2)   # its pier into the lake
for k in (-1, 1):
    block("crest", S_VALVE + k * 5.0 - 0.3, S_VALVE + k * 5.0 + 0.3, 0.0, u_out + 1.0, -2.4, -1.2)   # its brackets
hc = to_world(S_VALVE, u_out / 2 + 0.5, 0.0)
box("render", (7.0, 7.0, 6.0), (hc.x, hc.y, 3.0), ROT)                 # the white house, two storeys
t = bmesh.new()
bmesh.ops.create_cone(t, cap_ends=True, segments=4, radius1=5.6, radius2=0.25, depth=3.2)   # its hipped roof
add(t, "slate", Matrix.Translation((hc.x, hc.y, 6.0 + 1.6)) @ Matrix.Rotation(math.radians(ROT + 45.0), 4, "Z"))
A_, L_ = Vector((float(AXIS[0]), float(AXIS[1]), 0)), Vector((float(LAKE[0]), float(LAKE[1]), 0))
for side in (-1, 1):                                                  # its one tall window in each wall's middle
    p = hc + L_ * side * 3.55
    box("window", (0.9, 0.12, 3.4), (p.x, p.y, 3.3), ROT)
    p = hc + A_ * side * 3.55
    box("window", (0.9, 0.12, 3.4), (p.x, p.y, 3.3), ROT + 90.0)
finish("valve_house", (hc.x, hc.y), 0.0, {"osm": 179218342, "about": "the valve house (Schieberhaus): a white "
       "two-storey house with a hipped dark-brown tile roof and a tall window on each face, on its platform at the crest's "
       "level, on a pier out into the lake. OSM's building 179218342 is this house and its platform: draw this, not a "
       "house of its own"})

# ---------------------------------------------------------------- 3. the stilling basin and the house at the foot
begin()
h_r = float(np.interp(S_RIVER, STATIONS, H))
toe_u = -CREST_W - SLOPE * (h_r - 1.0)
zb = -h_r
block("crest", S_RIVER - 13.0, S_RIVER + 13.0, toe_u - 26.0, toe_u, zb - 1.0, zb)   # the basin's floor
block("water", S_RIVER - 12.0, S_RIVER + 12.0, toe_u - 25.0, toe_u, zb, zb + 1.8)   # its water
for k in (-1, 1):
    block("crest", S_RIVER + k * 12.5 - 0.5, S_RIVER + k * 12.5 + 0.5, toe_u - 26.0, toe_u, zb, zb + 3.0)   # its walls
block("crest", S_RIVER - 13.0, S_RIVER + 13.0, toe_u - 26.5, toe_u - 25.5, zb, zb + 1.2)   # its sill
bc = to_world(S_RIVER, toe_u - 13.0, zb)
finish("basin", (bc.x, bc.y), zb, {"about": "the overflow's stilling basin at the foot under the bay"})


def house(c, length, width, walls, roof, ang, dormers=0):
    """A white house centred `c` (east, north from the crest's middle), on the ground at z 0 of its node: `walls` m high, a hipped dark-brown tile
    roof `roof` m high over 0.4 m eaves, its long side at `ang` degrees from east; `dormers` dormers a long side."""
    box("render", (length, width, walls), (c[0], c[1], walls / 2), ang)
    t = bmesh.new(); L2, W2 = length / 2 + 0.4, width / 2 + 0.4; r = max(0.0, (length - width) / 2)
    vs = [t.verts.new(v) for v in ((-L2, -W2, 0), (L2, -W2, 0), (L2, W2, 0), (-L2, W2, 0), (-r, 0, roof), (r, 0, roof))]
    t.faces.new(vs[:4][::-1]); t.faces.new([vs[0], vs[1], vs[5], vs[4]]); t.faces.new([vs[2], vs[3], vs[4], vs[5]])
    t.faces.new([vs[1], vs[2], vs[5]]); t.faces.new([vs[3], vs[0], vs[4]])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    add(t, "slate", Matrix.Translation((c[0], c[1], walls)) @ Matrix.Rotation(math.radians(ang), 4, "Z"))
    a = math.radians(ang); ax_ = Vector((math.cos(a), math.sin(a), 0)); sd = Vector((-math.sin(a), math.cos(a), 0))
    for k in range(dormers):
        for side in (-1, 1):
            p = Vector((c[0], c[1], 0)) + ax_ * ((k + 0.5) / dormers - 0.5) * (length - 6.0) + sd * side * (width / 2 - 1.6)
            box("render", (1.8, 1.6, 1.5), (p.x, p.y, walls + 0.9), ang)
            box("window", (1.0, 1.7, 0.8), (p.x, p.y, walls + 0.9), ang)
            box("slate", (2.3, 2.1, 0.25), (p.x, p.y, walls + 1.75), ang)


# ---------------------------------------------------------------- 3b. the houses at the foot, on OSM's footprints
begin()
house((-13.7, 48.1), 13.6, 7.7, 5.5, 3.2, 47.4)
for v in BM.verts:                                                    # on the valley floor
    v.co.z += zb
finish("foot_house", (-13.7, 48.1), zb, {"osm": 179218438, "about": "the white house with its dark hipped roof beside "
       "the stilling basin at the foot (OSM building 179218438): stand it on the ground there"})
begin()
house((-151.5, 173.2), 29.2, 15.5, 8.0, 5.5, 34.0, dormers=4)
for v in BM.verts:                                                    # on the valley floor
    v.co.z += zb
finish("waterworks", (-151.5, 173.2), zb, {"osm": 240276791, "about": "the waterworks (Wasserwerk) down the valley: a "
       "two-storey white block under a steep hipped dark-brown roof with dormers (OSM building 240276791): stand it on "
       "the ground there"})

# ---------------------------------------------------------------- 4. the 1985 border on the crest: the GDR's brick wall and post
begin()
bw = to_world(S_BORDER, -CREST_W / 2 + 0.2, 0.0)
block("brick", S_BORDER - 0.18, S_BORDER + 0.18, -CREST_W - 0.6, 0.9, 0.0, 3.0)   # across the walk and over the parapets
for k in range(6):                                                    # barbed wire on angle posts along its top
    u_ = -CREST_W - 0.5 + k * (CREST_W + 1.3) / 5
    rod("steel", to_world(S_BORDER, u_, 3.0), to_world(S_BORDER + 0.5, u_, 3.6), 0.03, seg=4)
for z in (3.25, 3.45):
    rod("steel", to_world(S_BORDER + 0.25, -CREST_W - 0.5, z), to_world(S_BORDER + 0.25, 0.8, z), 0.015, seg=3)
pp = to_world(S_BORDER + 6.0, -CREST_W + 0.5, 0.0)                    # the GDR's border post, east of the wall
for k, kind in enumerate(("black", "red", "gold", "black", "red", "gold", "black")):
    box(kind, (0.22, 0.22, 0.26), (pp.x, pp.y, 0.13 + k * 0.26), ROT)
box("white", (0.3, 0.06, 0.35), (pp.x, pp.y, 1.6), ROT)               # its emblem plate
finish("border", (bw.x, bw.y), 0.0, {"about": "the inner German border on the crest in 1985: the GDR's brick wall across the crest "
       "with barbed wire, two thirds along from the west, and the GDR's black-red-gold border post on its east side"})

# ---------------------------------------------------------------- 5. the GDR's fence east of the line: one panel, and its course
begin()
for k in range(2):
    box("fence", (0.12, 0.12, 3.4), (k * 2.5 - 1.25, 0.0, 1.5))       # concrete posts
box("fence", (2.5, 0.04, 3.0), (0.0, 0.0, 1.6))                       # the expanded-metal panel
fc = to_world(CREST_LEN / 2 - 20.0, -60.0, 0.0)
course = []
for k in range(13):                                                   # estimated: down the east flank, along the valley
    p = to_world(CREST_LEN / 2 - 20.0 - 0.0 * k, -12.0 - k * 25.0, 0.0)
    course.append([round(p.x, 1), round(p.y, 1)])
finish("gdr_fence", (fc.x, fc.y), 0.0, {"width": 2.5, "height": 3.2, "course": course,
       "about": "one panel of the GDR's border fence (GZ-I: expanded-metal panels 3.2 m high between concrete posts), "
                "to set along `course` (east, north from the crest's middle), estimated: down the dam's east flank and "
                "north along the valley's east side. Turn each panel along it"})

# ---------------------------------------------------------------- the root and out
ROOT["bearing"] = round(BEARING, 1)
ROOT["crestNN"] = 559.0
ROOT["about"] = ("The Ecker dam in 1985 (a video game landmark). Origin: the crest's middle at 559.00 m NN; nodes at "
                 "extras.at (metres east, north) and extras.z (up) from it; +X east, +Y up, +Z south. The crest runs "
                 "at extras.bearing (degrees from north, west end to east end). Facts and sources: "
                 "graphics-quality/models/ecker-dam/FACTS.md in the notes.")
im = bpy.data.images.load(os.path.join(OUT, "ecker_albedo.png"))
nt = MAT.node_tree; bsdf = nt.nodes["Principled BSDF"]; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im
tx.interpolation = "Linear"; nt.links.new(tx.outputs["Color"], bsdf.inputs["Base Color"]); bsdf.inputs["Roughness"].default_value = 0.9
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "ecker.glb"), export_format="GLB", export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False)
print("crest bearing", round(BEARING, 1), "river at s", round(S_RIVER, 1), "border at s", round(S_BORDER, 1),
      "valve at s", round(S_VALVE, 1), "u", round(U_VALVE, 1), "max height", round(float(H.max()), 1))
print("heights", [round(float(h), 1) for h in H])
print("wrote", os.path.join(OUT, "ecker.glb"))
