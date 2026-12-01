"""The Oker dam (Okertalsperre) as it stood in 1985 (the strike video game's Harz landmark): the arch-gravity wall of
1954-56 across the Oker above Romkerhalle, built in Blender from the Harzwasserwerke's sections (75 m over the
foundation, 70 m on the dam's own plaque, the 8 m crest at 418.20 m NN, full supply 416.60 m NN, a foot of 26.5 to
28 m), OpenStreetMap's crest (way 24866840: the upstream face's line, curved, 260 m) and the photos in the notes
(graphics-quality/models/oker-dam: FACTS.md, refs/). The wall's depth along the crest comes from the game's own ground
(areas/harz-1985/patch-okerdam), so its foot meets the valley the game draws. No download.

Run headless: blender -b --factory-startup -P assets/landmarks/oker-dam-1956/tools/gen_oker.py -- <absolute out dir>
It reads oker_albedo.png and oker_atlas.json (tools/paint_atlas.py, run first) and writes oker.glb.

File frame (glTF): metres, +X east, +Y up, +Z south (the Brocken's). Each structure is its own node under the root
`okerdam`, one mesh, one material (`okerdam`, on a 1024 atlas): one draw each. The origin is the crest's middle (half
way along it) at the crest's height (418.20 m NN): extras.at (east, north) and extras.z (up) give each node's origin
from it, so the file previews as the whole dam; the root's extras.lat and extras.lon are that point. Built for the
battle camera at 300 to 1,500 m: the pale curved wall, its crest road, the siphon spillway's bay and chutes, the
intake racks, the stilling basin and the winch house on the east shore.

@module
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
REPO = os.path.abspath(os.path.join(OUT, "..", "..", ".."))
ATL = json.load(open(os.path.join(OUT, "oker_atlas.json")))["regions"]
TEXTURED = ("downstream", "downstream_low", "upstream", "crest", "walk", "rack", "render", "slate")

# ---------------------------------------------------------------- the measures
CREST_NN = 418.2                                                      # m NN (the sections)
WATER = 416.6 - CREST_NN                                              # full supply, from the crest
FOUND_NN = CREST_NN - 75.0                                            # the foundation at the deepest
HALF = 4.0                                                            # the crest: 8 m
FOOT = 22.0                                                           # the foot: 26 to 28 m (the sections), from the crest's downstream edge
PARAPET = 1.0                                                         # the parapets (the photos)
LAT0, LON0 = 51.8512895, 10.4595404                                   # the footprint's first node
# OpenStreetMap's footprint (way 24866840), metres east and north of its first node: the upstream face, west to east
# (the two notches of its intakes left out)
UPSTREAM = [(-193.1, -15.8), (-180.9, -14.6), (-168.9, -15.9), (-138.2, -19.3), (-122.3, -21.2), (-118.6, -22.4),
            (-115.1, -24.2), (-107.2, -30.5), (-99.3, -35.4), (-90.2, -39.8), (-79.9, -42.8), (-70.3, -44.5),
            (-61.6, -45.1), (-52.7, -44.5), (-38.0, -40.8), (-16.9, -35.0), (-10.9, -30.5), (-4.7, -24.6), (-0.2, -20.8),
            (5.5, -20.4), (10.3, -20.9), (15.5, -23.5), (22.5, -28.7), (25.9, -32.4), (29.3, -36.7), (31.8, -41.8),
            (32.9, -45.8)]
SIPHON_AT = (-28.0, -38.5)                                            # the intake's notch: the siphons and their bay
# the site plan (Harzwasserwerke's board, its 50 m scale): the winch house 63 m east and 63 m south of the spillway's
# chutes (here 15 m further west, on the game's shore), its intake running 48 m west-north-west into the lake; the
# stilling basin 22 m wide running north-north-west
WINCH_FROM_CHUTES = (48.0, -60.0)                                     # 15 m west of the plan's: the game's shore line
INTAKE_DIR, INTAKE_LEN = 155.0, 48.0
BASIN_DIR, BASIN_W, BASIN_LEN = 109.5, 22.0, 120.0
BASIN_NN = 353.0                                                      # the stilling basin's floor (the sections)


def resample(pts, step):
    """A polyline smoothed once and cut every `step` m from its start; the last point kept."""
    p = np.array(pts, float)
    p = np.vstack([p[0], (p[:-2] + 2 * p[1:-1] + p[2:]) / 4, p[-1]])
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1); acc = np.concatenate([[0], np.cumsum(seg)])
    ss = list(np.arange(0.0, acc[-1], step)) + [acc[-1]]
    return np.array([[np.interp(s, acc, p[:, 0]), np.interp(s, acc, p[:, 1])] for s in ss]), np.array(ss)


UP, _ = resample(UPSTREAM, 1.0)
tang = np.gradient(UP, axis=0); tang /= np.linalg.norm(tang, axis=1)[:, None]
CL, S = resample(UP + np.stack([-tang[:, 1], tang[:, 0]], 1) * HALF, 4.0)   # the crest's middle line, 4 m stations
L = float(S[-1])
T = np.gradient(CL, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]  # along, west to east
NL = np.stack([T[:, 1], -T[:, 0]], 1)                                 # toward the lake: to the right going east
MID_S = L / 2
MID = np.array([np.interp(MID_S, S, CL[:, 0]), np.interp(MID_S, S, CL[:, 1])])


def frame(s):
    """The crest's middle at station s and its lake normal."""
    p = np.array([np.interp(s, S, CL[:, 0]), np.interp(s, S, CL[:, 1])])
    t = np.array([np.interp(s, S, T[:, 0]), np.interp(s, S, T[:, 1])]); t /= np.linalg.norm(t)
    return p, np.array([t[1], -t[0]])


def to_world(s, u, z):
    """(s along the crest from its west end, u toward the lake, z up from the crest) to (east, north, up) from the
    crest's middle."""
    p, n = frame(s)
    q = p + n * u - MID
    return Vector((float(q[0]), float(q[1]), float(z)))


def station(p):
    """The station nearest a footprint point."""
    return float(S[int(np.argmin(np.linalg.norm(CL - np.array(p), axis=1)))])


# ---- the game's ground (areas/harz-1985: the patch's 4 m heights, metres NN), for the wall's foot
GJ = json.load(open(os.path.join(REPO, "areas", "harz-1985", "ground.json")))["frame"]
PJ = json.load(open(os.path.join(REPO, "areas", "harz-1985", "patch-okerdam", "patch.json")))
GN = PJ["heights"]["n"]; GST = PJ["heights"]["step"]; BOX = PJ["box"]
GH = np.fromfile(os.path.join(REPO, "areas", "harz-1985", "patch-okerdam", "heights.bin"), dtype="<f4")[-GN * GN:].reshape(GN, GN)
GX0 = (LON0 - GJ["centre"]["lon"]) * GJ["kx"]; GY0 = (LAT0 - GJ["centre"]["lat"]) * GJ["ky"]
KX = GJ["kx"] / (111320.0 * math.cos(math.radians(LAT0))); KY = GJ["ky"] / 110540.0


def ground(e, n):
    """The game's ground (m NN) at footprint metres (east, north)."""
    i = (GY0 + n * KY - BOX["y0"]) / GST; j = (GX0 + e * KX - BOX["x0"]) / GST
    i0, j0 = int(i), int(j); fi, fj = i - i0, j - j0
    g = GH[i0:i0 + 2, j0:j0 + 2]
    return float(g[0, 0] * (1 - fi) * (1 - fj) + g[0, 1] * (1 - fi) * fj + g[1, 0] * fi * (1 - fj) + g[1, 1] * fi * fj)


def foot(s):
    """The wall's foot at station s (from the crest, negative): the lowest ground within 32 m downstream, 3 m into it,
    never below the foundation."""
    p, n = frame(s)
    g = min(ground(*(p - n * d)) for d in (0.0, 8.0, 16.0, 24.0, 32.0))
    return max(FOUND_NN, min(g - 3.0, CREST_NN - 2.0)) - CREST_NN


FOOTZ = np.array([foot(s) for s in S])
FOOTZ = np.convolve(np.pad(FOOTZ, 2, mode="edge"), np.ones(5) / 5, mode="valid")
S_SIPHON = station(SIPHON_AT)
# the wall goes down to the stilling basin's floor (the sections) all along: a thin curved slab whose ends the
# hillsides bury, never a bowl hanging over a lower ground; the game's ground (FOOTZ above) is kept for the record
GROUND_FOOT = FOOTZ.copy()
FOOTZ = np.full_like(FOOTZ, BASIN_NN - 1.0 - CREST_NN)

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = bpy.data.materials.new("okerdam"); MAT.use_nodes = True
ROOT = bpy.data.objects.new("okerdam", None); col.objects.link(ROOT)
BM = None; UVL = None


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


def add(tmp, kind, matrix=Matrix()):
    """Mesh `tmp` into the node, transformed by `matrix`, its faces mapped onto `kind`'s region: a flat cell's middle; a
    textured surface by metres (tops by east and north; faces along their level run, and up), so lifts run on level."""
    bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
    me = bpy.data.meshes.new("t"); tmp.to_mesh(me); tmp.free()
    n0 = len(BM.faces); BM.from_mesh(me); bpy.data.meshes.remove(me); BM.faces.ensure_lookup_table()
    u0, v0, u1, v1 = ATL[kind]["uv"]; mw, mh = ATL[kind]["metres"]
    e_ = 1.5 / 1024                                                   # 1.5 px inside the region: no bleeding over its
    u0, v0, u1, v1 = u0 + e_, v0 + e_, u1 - e_, v1 - e_               # edge, nor wrapping round the atlas's
    for f in BM.faces[n0:]:
        f.smooth = False; f.normal_update()
        if kind not in TEXTURED:
            for l in f.loops:
                l[UVL].uv = ((u0 + u1) / 2, (v0 + v1) / 2)
            continue
        n = f.normal
        if abs(n.z) > 0.8:
            cs = [(l.vert.co.x, l.vert.co.y) for l in f.loops]
        else:
            h_ = Vector((-n.y, n.x, 0.0)).normalized() if Vector((n.x, n.y, 0)).length > 1e-6 else Vector((1, 0, 0))
            cs = [(l.vert.co.dot(h_), l.vert.co.z) for l in f.loops]
        ba = math.floor(min(c[0] for c in cs) / mw) * mw; bb = math.floor(min(c[1] for c in cs) / mh) * mh
        for l, (a_, b_) in zip(f.loops, cs):
            l[UVL].uv = (u0 + min((a_ - ba) / mw, 1.0) * (u1 - u0), v0 + min((b_ - bb) / mh, 1.0) * (v1 - v0))


def cut(t, step=32.0):
    """Cut a mesh at every texture tile's edge up (the faces' tiles are 32 m), so no face crosses one."""
    for z in np.arange(0.0, -80.0, -step):
        bmesh.ops.bisect_plane(t, geom=list(t.verts) + list(t.edges) + list(t.faces), plane_co=(0, 0, float(z)), plane_no=(0, 0, 1))


def sweep(prof, s0, s1, closed=True):
    """A closed (u, z) profile swept along the crest from station s0 to s1 (its points may be functions of s), with
    end caps: a new bmesh."""
    ss = [s0] + [s for s in S if s0 < s < s1] + [s1]
    t = bmesh.new(); rings = []
    for s in ss:
        rings.append([t.verts.new(to_world(s, *(p(s) if callable(p) else p))) for p in prof])
    for r0, r1 in zip(rings, rings[1:]):
        for i in range(len(r0) if closed else len(r0) - 1):
            j = (i + 1) % len(r0)
            t.faces.new([r0[i], r0[j], r1[j], r1[i]])
    if closed:
        t.faces.new(list(reversed(rings[0]))); t.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(t, faces=t.faces)
    return t


def band(kind, s0, s1, u0, u1, z0, z1):
    """A box swept along the crest: s0..s1, u0..u1 toward the lake, z0..z1 up (on the downstream face, its lower
    32 m tile darker)."""
    t = sweep([(u0, z0), (u1, z0), (u1, z1), (u0, z1)], s0, s1)
    if kind != "downstream":
        add(t, kind); return
    cut(t); add_by(t, lambda f: "downstream_low" if f.calc_center_median().z < -32.0 else "downstream")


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


def rod(kind, a, b, r, seg=4):
    """A rod from a to b (east, north, up from the crest's middle)."""
    a, b = Vector(a), Vector(b); d = b - a
    t = bmesh.new(); bmesh.ops.create_cone(t, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    add(t, kind, Matrix.Translation((a + b) / 2) @ d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4())


def box(kind, size, at, rz=0.0):
    """A box `size` centred `at` (east, north, up from the crest's middle), turned `rz` degrees about Z."""
    t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
    for v in t.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    add(t, kind, Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rz), 4, "Z"))


def fz(s):
    return float(np.interp(s, S, FOOTZ))


# ---------------------------------------------------------------- 1. the wall: the arch-gravity section along the crest
begin()


def flare(k):
    """The downstream face's k-th point from the foot up: plumb, then the foot's short concave sweep out (the sections:
    the 26-28 m foot is on the foundation, mostly under the rock; above the ground only its last metres show)."""
    def p(s):
        zb = fz(s); h = min(8.0, 0.12 * -zb)
        if k == 4:
            return (-HALF, zb + h + 0.45 * (-1.0 - zb - h))
        tt = (0.0, 0.2, 0.45, 1.0)[k]
        return (-HALF - min(6.0, 0.1 * -zb) * (1 - tt) ** 2, zb + h * tt)
    return p


prof = [(HALF, 0.0), (-HALF, 0.0), (-HALF, -1.0), flare(4), flare(3), flare(2), flare(1), flare(0),
        lambda s: (HALF, fz(s)), lambda s: (HALF, 0.5 * fz(s))]
t = sweep(prof, 0.0, L)
cut(t)


def kind_of(f):
    """A wall face's region: the crest's walk, the upstream face, the downstream face (its lower 32 m tile darker)."""
    n = f.normal; c = f.calc_center_median()
    k_ = int(np.argmin(np.linalg.norm(CL - MID - np.array([c.x, c.y]), axis=1)))
    if n.z > 0.9:
        return "walk"
    if n.x * NL[k_][0] + n.y * NL[k_][1] > 0.3:
        return "upstream"
    return "downstream_low" if c.z < -32.0 else "downstream"


add_by(t, kind_of)
# the crest road between its parapets: plain concrete walls 1 m high, the downstream one with a footway's kerb
band("crest", 0.0, L, HALF - 0.45, HALF, 0.0, PARAPET)
band("crest", 0.0, L, -HALF, -HALF + 0.45, 0.0, PARAPET + 0.1)
band("crest", 0.0, L, -HALF + 0.45, -HALF + 1.8, 0.0, 0.15)
# the safety nets along the arch under the downstream parapet (the photos): steel arms every 9.4 m reaching out and
# down, the net's edge hanging between their tips
tips = []
for s_ in np.arange(70.0, 205.0, 9.4):
    if abs(s_ - S_SIPHON) < 10.0:
        tips.append(None); continue
    a_ = to_world(s_, -HALF, -0.6); b_ = to_world(s_, -HALF - 5.0, -3.2)
    rod("steel", a_, b_, 0.09); tips.append(b_)
for a_, b_ in zip(tips, tips[1:]):
    if a_ is not None and b_ is not None:
        m_ = (a_ + b_) / 2 + Vector((0, 0, -1.2))
        rod("fence", a_, m_, 0.05); rod("fence", m_, b_, 0.05)
finish("wall", (0.0, 0.0), 0.0, {"length": round(L, 1), "height": 75.0, "crestNN": CREST_NN,
       "about": "the arch-gravity wall of 1954-56: the 8 m crest at 418.20 m NN between 1 m parapets, a vertical "
                "upstream face, the downstream face plumb then its foot's short sweep out; down to the stilling "
                "basin's 353 m all along, its ends buried by the hillsides"})

# ---------------------------------------------------------------- 2. the siphon spillway: the bay down the downstream face,
# its chutes and ski jump, and the intake racks under their hood on the upstream face
begin()
s0, s1 = S_SIPHON - 8.0, S_SIPHON + 8.0
zb = fz(S_SIPHON)
for s_ in (s0, s1):                                                   # the bay's two cheeks, standing proud of the face
    band("downstream", s_ - 0.6, s_ + 0.6, -HALF - 0.9, -HALF, zb + 6.0, -0.4)
band("recess", s0 + 0.6, s1 - 0.6, -HALF - 0.05, -HALF + 0.02, 0.42 * zb, -3.2)   # the bay's dark upper panel
band("downstream", s0 - 0.6, s1 + 0.6, -HALF - 1.6, -HALF, -3.2, -0.4)   # its head over the siphons' outlets
band("dark", s0 + 0.6, s1 - 0.6, -HALF - 0.4, -HALF + 0.02, -3.2, -2.0)  # the outlets
for k in range(1, 4):                                                 # the dividers between the four chutes
    s_ = s0 + 0.6 + k * (s1 - s0 - 1.2) / 4
    band("downstream", s_ - 0.2, s_ + 0.2, -HALF - 0.6, -HALF, zb + 6.0, -3.2)
# the ski jump at the foot: a lip curving up
lip = [(-HALF, zb + 6.0), (-HALF - 4.0, zb + 2.0), (-HALF - 9.0, zb + 1.0), (-HALF - 12.0, zb + 2.6),
       (-HALF - 12.0, zb), (-HALF, zb)]
add(sweep(lip, s0 - 0.6, s1 + 0.6), "downstream_low")
band("upstream", s0 - 2.0, s1 + 2.0, HALF, HALF + 2.6, -0.7, 0.0)     # the intake's hood over the lake
band("rack", s0 - 1.6, s1 + 1.6, HALF + 2.2, HALF + 2.4, -5.0, -0.7)  # the racks
for s_ in (s0 - 2.0, s1 + 1.6):
    band("upstream", s_, s_ + 0.4, HALF, HALF + 2.6, -5.0, -0.7)
sc = to_world(S_SIPHON, 0.0, 0.0)
finish("spillway", (sc.x, sc.y), 0.0, {"about": "the siphon spillway (Heberüberlauf): the bay down the downstream face "
       "between its cheeks, four chutes to the ski jump at the foot; the intake racks under their hood on the lake side"})

# ---------------------------------------------------------------- 3. the stilling basin below the ski jump
begin()
p0, n0 = frame(S_SIPHON)
dn = np.array([math.cos(math.radians(BASIN_DIR)), math.sin(math.radians(BASIN_DIR))])
bx = p0 - n0 * (HALF + 12.0) - MID                                    # its head at the ski jump
fl = BASIN_NN - CREST_NN
c = bx + dn * BASIN_LEN / 2
box("downstream", (BASIN_LEN, BASIN_W + 2.0, 1.0), (c[0], c[1], fl - 0.5), BASIN_DIR)   # its floor
box("water", (BASIN_LEN, BASIN_W, 0.4), (c[0], c[1], fl + 1.2), BASIN_DIR)              # its water
for side in (-1, 1):                                                  # its walls
    q = c + np.array([-dn[1], dn[0]]) * side * (BASIN_W / 2 + 0.5)
    box("downstream", (BASIN_LEN, 1.0, 6.0), (q[0], q[1], fl + 2.5), BASIN_DIR)
for k in (0.55, 0.62):                                                # its two weirs
    q = bx + dn * BASIN_LEN * k
    box("downstream", (2.0, BASIN_W, 2.6), (q[0], q[1], fl + 1.3), BASIN_DIR)
hq = bx + dn * 6.0 + np.array([-dn[1], dn[0]]) * (BASIN_W / 2 + 7.0)  # the outlet house beside the head (site plan)
box("render", (9.0, 8.0, 6.0), (hq[0], hq[1], fl + 3.0), BASIN_DIR)
box("slate", (10.0, 9.0, 0.5), (hq[0], hq[1], fl + 6.25), BASIN_DIR)
finish("basin", (c[0], c[1]), fl, {"about": "the stilling basin (Tosbecken) below the spillway's ski jump at 353 m NN: "
       "22 m wide, 120 m of it running north-north-west down the valley with its two weirs, the outlet house beside "
       "its head"})

# ---------------------------------------------------------------- 4. the winch house on the east shore
begin()
ch = p0 - n0 * HALF
wx, wy = ch[0] + WINCH_FROM_CHUTES[0] - MID[0], ch[1] + WINCH_FROM_CHUTES[1] - MID[1]
gz = min(ground(wx + MID[0], wy + MID[1]) - CREST_NN - 1.0, -4.0)   # its foot into the shore
box("render", (6.0, 6.0, 1.5 - gz), (wx, wy, (gz + 1.5) / 2), 30.0)    # the tower from the shore to its window band
box("window", (6.1, 6.1, 1.4), (wx, wy, 2.2), 30.0)                    # the window band
box("render", (6.0, 6.0, 0.5), (wx, wy, 3.15), 30.0)
box("slate", (7.0, 7.0, 0.35), (wx, wy, 3.55), 30.0)                   # the flat roof's overhang
d_ = Vector((math.cos(math.radians(INTAKE_DIR)), math.sin(math.radians(INTAKE_DIR)), 0))   # into the lake
a_ = Vector((wx, wy, gz + 2.0)) + d_ * 3.0
b_ = a_ + d_ * INTAKE_LEN + Vector((0, 0, -20.0))
for side in (-1, 1):                                                   # the inclined intake's rails into the lake
    o_ = Vector((-d_.y, d_.x, 0)) * side * 1.0
    t = bmesh.new(); bmesh.ops.create_cone(t, cap_ends=True, segments=4, radius1=0.25, radius2=0.25, depth=(b_ - a_).length)
    add(t, "steel", Matrix.Translation((a_ + b_) / 2 + o_) @ (b_ - a_).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4())
finish("winch_house", (wx, wy), gz, {"about": "the winch house (Windenhaus) of the intake on the east shore: a pale "
       "concrete tower, its window band under a flat roof, the inclined intake's rails down into the lake. Its place "
       "is from the site plan's scale"})

# ---------------------------------------------------------------- the root and out
lat_m = LAT0 + MID[1] / 110540.0; lon_m = LON0 + MID[0] / (111320.0 * math.cos(math.radians(LAT0)))
ROOT["lat"] = round(lat_m, 7); ROOT["lon"] = round(lon_m, 7); ROOT["crestNN"] = CREST_NN
ends = [to_world(0.0, 0.0, 0.0), to_world(L, 0.0, 0.0)]
ROOT["chordBearing"] = round(math.degrees(math.atan2(ends[1].x - ends[0].x, ends[1].y - ends[0].y)), 1)
ROOT["about"] = ("The Oker dam in 1985 (a video game landmark). Origin: the crest's middle at 418.20 m NN (extras.lat, "
                 "lon); nodes at extras.at (metres east, north) and extras.z (up) from it; +X east, +Y up, +Z south. The "
                 "wall's foot follows the game's ground (areas/harz-1985/patch-okerdam). Facts and sources: "
                 "graphics-quality/models/oker-dam/FACTS.md in the notes.")
im = bpy.data.images.load(os.path.join(OUT, "oker_albedo.png"))
nt = MAT.node_tree; bsdf = nt.nodes["Principled BSDF"]; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im
tx.interpolation = "Linear"; nt.links.new(tx.outputs["Color"], bsdf.inputs["Base Color"]); bsdf.inputs["Roughness"].default_value = 0.9
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "oker.glb"), export_format="GLB", export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False)
print("crest length", round(L, 1), "siphon at s", round(S_SIPHON, 1), "deepest foot", round(float(FOOTZ.min()), 1),
      "chord bearing", ROOT["chordBearing"])
print("game ground at the foot", [round(float(z), 1) for z in GROUND_FOOT])
print("wrote", os.path.join(OUT, "oker.glb"))
