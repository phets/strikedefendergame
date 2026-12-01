"""The Brocken summit as it stood in 1985 (the strike video game's Harz landmark): the closed Soviet and East German
listening post on the 1,141 m summit, built in Blender from the period's photos and the facts gathered in the notes
(graphics-quality/models/brocken: FACTS.md, refs/). No download.

Run headless: blender -b --factory-startup -P assets/landmarks/brocken-1985/tools/gen_brocken.py -- <absolute out dir>
It reads brocken_albedo.png and brocken_atlas.json (tools/paint_atlas.py, run first) and writes brocken.glb.

File frame (glTF): metres, +X east, +Y up, +Z south (the Geisa church's). Each structure is its own node under the root
`brocken`, its origin on the ground in the middle of its footprint, one mesh, one material (`brocken`, on a 1024 atlas of the photos' surfaces): one draw each.
The nodes stand at their 1985 places in metres from the summit stone (extras.at: east, north), so the file previews as
the whole summit; Rendering re-places the standing ones on OpenStreetMap's footprints. Every wall foot and building
base goes 1 m below its origin, for the slope. Built for the battle camera at 300 to 1,500 m: the silhouettes (the red
and white tube, the old tower's mast, the domes, the white wall), a few hundred to a few thousand triangles each.

@module
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
# The atlas (tools/paint_atlas.py writes it and its regions): each kind of surface maps onto its region by metres; the
# flat cells take their middle.
ATL = json.load(open(os.path.join(OUT, "brocken_atlas.json")))["regions"]
KIND = {"concrete": "galvanised", "timber": "timber", "granite": "granite", "roof": "roof", "dome": "dome", "wall": "wall",
        "hut": "hut", "plinth": "concrete"}                    # the rest are flat cells of their own name

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = bpy.data.materials.new("brocken"); MAT.use_nodes = True
ROOT = bpy.data.objects.new("brocken", None); col.objects.link(ROOT)
BM = None; UVL = None


def cell_uv(kind):
    u0, v0, u1, v1 = ATL[kind]["uv"]
    return ((u0 + u1) / 2, (v0 + v1) / 2)


def begin():
    global BM, UVL
    BM = bmesh.new(); UVL = BM.loops.layers.uv.new("UVMap")


def finish(name, at, extras=None):
    """The current mesh as node `name`, its origin at `at` (east, north) metres from the summit stone."""
    me = bpy.data.meshes.new(name); BM.to_mesh(me); BM.free(); me.materials.append(MAT)
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = ROOT
    o.location = (at[0], at[1], 0.0)
    o["at"] = [float(at[0]), float(at[1])]
    for k, v in (extras or {}).items():
        o[k] = v
    print(name, "triangles", sum(len(p.vertices) - 2 for p in me.polygons))
    return o


def add(tmp, kind, matrix=Matrix(), centre=None):
    """Mesh `tmp` into the node, transformed by `matrix`, its faces mapped onto `kind`'s region: a flat cell's middle; a
    textured surface by metres along the two axes its face turns least from (the region's size repeating, so boards
    and joints run on across faces); a dome round its `centre` (u round it, v up it)."""
    bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
    me = bpy.data.meshes.new("t"); tmp.to_mesh(me); tmp.free()
    n0 = len(BM.faces); BM.from_mesh(me); bpy.data.meshes.remove(me); BM.faces.ensure_lookup_table()
    reg = KIND.get(kind, kind); u0, v0, u1, v1 = ATL[reg]["uv"]; mw, mh = ATL[reg]["metres"]
    for f in BM.faces[n0:]:
        f.smooth = False
        f.normal_update()
        if reg not in KIND.values():
            for l in f.loops:
                l[UVL].uv = cell_uv(reg)
            continue
        if reg == "dome" and centre is not None:
            us = []
            for l in f.loops:
                p = l.vert.co - centre.xyz
                us.append(((math.atan2(p.y, p.x) / (2 * math.pi)) % 1.0, min(max(p.z / centre.w, 0.0), 1.0)))
            if max(u for u, _ in us) - min(u for u, _ in us) > 0.5:   # a face across the seam: keep it on one side
                us = [((u + 1.0) if u < 0.5 else u, v) for u, v in us]
            for l, (u, v) in zip(f.loops, us):
                l[UVL].uv = (u0 + (u % 1.0 if u <= 1.0 else 1.0) * (u1 - u0), v0 + v * (v1 - v0))
            continue
        n = f.normal
        ax = (0, 1) if abs(n.z) >= max(abs(n.x), abs(n.y)) else ((1, 2) if abs(n.x) >= abs(n.y) else (0, 2))
        cs = [(l.vert.co[ax[0]], l.vert.co[ax[1]]) for l in f.loops]
        ba = math.floor(min(c[0] for c in cs) / mw) * mw; bb = math.floor(min(c[1] for c in cs) / mh) * mh
        for l, (a_, b_) in zip(f.loops, cs):
            l[UVL].uv = (u0 + min((a_ - ba) / mw, 1.0) * (u1 - u0), v0 + min((b_ - bb) / mh, 1.0) * (v1 - v0))


def box(kind, size, at, rz=0.0, taper=1.0):
    """A box `size` centred `at`, turned `rz` degrees about Z; its top `taper` times its bottom."""
    t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
    for v in t.verts:
        k = taper if v.co.z > 0 else 1.0
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2]))
    add(t, kind, Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(rz), 4, "Z"))


def rod(kind, a, b, r, seg=8, r2=None, caps=True):
    a, b = Vector(a), Vector(b); d = b - a
    t = bmesh.new()
    bmesh.ops.create_cone(t, cap_ends=caps, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    add(t, kind, Matrix.Translation((a + b) / 2) @ d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4())


def disc(kind, z, r, h, seg=20):
    rod(kind, (0, 0, z), (0, 0, z + h), r, seg)


def dome(kind, at, r, cut=0.25, seg=16, rings=8):
    """A radome: a sphere of radius `r` cut `cut` of its radius below its centre, standing on `at`; its panels mapped
    round it."""
    t = bmesh.new(); bmesh.ops.create_uvsphere(t, u_segments=seg, v_segments=rings, radius=r)
    for v in [v for v in t.verts if v.co.z < -cut * r - 1e-3]:
        t.verts.remove(v)
    bmesh.ops.contextual_create(t, geom=[e for e in t.edges if e.is_boundary])
    base = Vector(at)
    add(t, kind, Matrix.Translation(base + Vector((0, 0, cut * r))), centre=Vector((base.x, base.y, base.z, (1 + cut) * r)))


def lattice(kind, h, w0, w1, step, z0=0.0, leg=0.12, bar=0.06):
    """A square lattice mast `h` tall, `w0` wide at its foot and `w1` at its top: four legs, rings and one diagonal a
    panel (enough for its silhouette at a distance)."""
    def corner(z, sx, sy):
        w = w0 + (w1 - w0) * (z - z0) / h
        return Vector((sx * w / 2, sy * w / 2, z))
    cs = [(1, 1), (-1, 1), (-1, -1), (1, -1)]
    for sx, sy in cs:
        rod(kind, corner(z0, sx, sy), corner(z0 + h, sx, sy), leg, seg=4)
    z = z0; k = 0
    while z < z0 + h - 1e-3:
        z1 = min(z + step, z0 + h)
        for i in range(4):
            a, b = cs[i], cs[(i + 1) % 4]
            rod(kind, corner(z1, *a), corner(z1, *b), bar, seg=3)
            if (i + k) % 2 == 0:
                rod(kind, corner(z, *a), corner(z1, *b), bar, seg=3)
        z = z1; k += 1


def windows(face_w, axis, side, xs, zs, w, h, depth):
    """Dark window panes on one face: `axis` 'x' (a face across x at y = side * depth) or 'y'."""
    for zc in zs:
        for xc in xs:
            if axis == "x":
                box("window", (w, 0.12, h), (xc, side * depth, zc))
            else:
                box("window", (0.12, w, h), (side * depth, xc, zc))


# ---------------------------------------------------------------- 1. the new transmitter tower, 1973-76 (123 m)
begin()
for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):                   # four splayed concrete legs
    rod("concrete", (sx * 9.5, sy * 9.5, -1.0), (sx * 1.6, sy * 1.6, 20.0), 1.3, seg=6, r2=1.0)
rod("concrete", (0, 0, 14.0), (0, 0, 53.0), 2.6, seg=12)              # the core up the platforms
for z, r, h in ((21.0, 7.0, 0.6), (27.5, 6.2, 0.6), (34.0, 6.6, 0.6)):  # three working decks with their railings
    disc("concrete", z, r, h)
    rod("steel", (0, 0, z + 0.6), (0, 0, z + 1.7), r, seg=20, caps=False)
    for k in range(6):                                                # dishes and panels on the decks
        a = k * math.pi / 3 + 0.4
        box("concrete", (1.6, 0.4, 2.0), (math.cos(a) * (r - 1.2), math.sin(a) * (r - 1.2), z + 1.6), rz=math.degrees(a) + 90)
disc("concrete", 43.0, 8.0, 0.9, seg=24)                              # the wide saucer of the top deck
rod("concrete", (0, 0, 43.9), (0, 0, 45.0), 4.0, seg=16)
# the steel tube, 1.6 m, in red and white bands up to 123 m, a gallery ring two thirds up and a small cap
z = 53.0; band = 0
while z < 121.5:
    z1 = min(z + 5.4, 121.5)
    rod("red" if band % 2 == 0 else "white", (0, 0, z), (0, 0, z1), 1.6 - 0.5 * (z - 53) / 68, seg=10)
    z = z1; band += 1
disc("red", 99.0, 3.2, 0.7, seg=14)
rod("white", (0, 0, 121.5), (0, 0, 123.0), 0.5, seg=8)
finish("newtower", (-81, 121), {"height": 123.0, "about": "the free-standing antenna carrier of 1973-76: four concrete legs, three working decks and the wide top saucer on a 53 m base, the red and white steel tube to 123 m"})

# ---------------------------------------------------------------- 2. the old TV tower of 1936/37, its 43 m mast and its annexes
begin()
box("granite", (17.5, 17.5, 4.5), (0, 0, 1.25))                       # the granite foot, 1 m into the ground
box("timber", (14.0, 14.0, 31.0), (0, 0, 18.5))                       # the boarded shaft
for side in (-1, 1):                                                  # small windows in rows, on the faces
    windows(14, "x", side, (-4.5, 0, 4.5), (8, 12, 16, 20, 24, 28), 1.0, 1.2, 7.05)
    windows(14, "y", side, (-4.5, 0, 4.5), (8, 12, 16, 20, 24, 28), 1.0, 1.2, 7.05)
box("timber", (14.0, 14.0, 2.0), (0, 0, 35.0), taper=1.36)            # the skirt flaring out to the top storey
box("timber", (19.5, 19.5, 3.6), (0, 0, 37.8))                        # the top storey
for side in (-1, 1):                                                  # its band of windows all round
    box("frame", (17.4, 0.10, 1.9), (0, side * 9.78, 38.0))
    box("frame", (0.10, 17.4, 1.9), (side * 9.78, 0, 38.0))
    for k in range(-6, 7):
        box("window", (1.0, 0.12, 1.3), (k * 1.3, side * 9.82, 38.0))
        box("window", (0.12, 1.0, 1.3), (side * 9.82, k * 1.3, 38.0))
box("roof", (20.5, 20.5, 0.5), (0, 0, 39.85))                         # the flat roof's rim
box("timber", (6.0, 6.0, 2.0), (0, 0, 41.0))                          # the mast's housing on the roof
rod("rust", (0, 0, 42.0), (0, 0, 82.0), 0.9, seg=8, r2=0.55)          # the 43 m roof mast, its spiky slot antenna
for zz in (52, 60, 68, 76):
    rod("rust", (0, 0, zz), (0, 0, zz + 0.4), 1.4, seg=8)
disc("rust", 66.0, 1.8, 0.5, seg=10)                                  # the small gallery under its top
rod("rust", (0, 0, 82.0), (0, 0, 84.0), 0.25, seg=6)
box("roof", (1.0, 3.2, 3.2), (8.0, -4.0, 14.0))                       # the plank reflector on the east face
rod("dome", (7.6, 3.0, 9.0), (8.4, 3.0, 9.0), 1.1, seg=10)            # a dish
# the long low annex east, its roof sloping from the tower down, and the two-storey technical block west
box("timber", (22.0, 12.0, 4.5), (19.0, 0, 1.25))
box("roof", (23.0, 13.0, 0.4), (19.5, 0, 4.2), rz=0)
t = bmesh.new()                                                        # the sloping roof: a wedge from 12 m at the tower to 4.5 m
vs = [Vector(p) for p in ((8, -6.5, 4.4), (31, -6.5, 4.4), (31, 6.5, 4.4), (8, 6.5, 4.4), (8, -6.5, 12.0), (8, 6.5, 12.0))]
bv = [t.verts.new(v) for v in vs]
for q in ((0, 1, 2, 3), (0, 4, 1), (3, 2, 5), (1, 4, 5, 2), (0, 3, 5, 4)):
    t.faces.new([bv[i] for i in q])
bmesh.ops.recalc_face_normals(t, faces=t.faces); add(t, "roof")
box("granite", (24.0, 15.0, 8.0), (-20.0, 0, 3.0))                    # the technical block, two storeys
box("roof", (24.6, 15.6, 0.5), (-20.0, 0, 7.25))
for side in (-1, 1):
    box("window", (20.0, 0.12, 1.1), (-20.0, side * 7.55, 2.2))
    box("window", (20.0, 0.12, 1.1), (-20.0, side * 7.55, 5.4))
finish("oldtower", (-6, 88), {"height": 84.0, "about": "the 1936/37 TV tower cut to 40 m in 1948: granite foot, dark boarded shaft, the flared top storey with its window band, the 43 m roof mast; the sloping annex east and the technical block west"})

# ---------------------------------------------------------------- 3. the Stasi "Moschee", 1983-86, shown finished
begin()
box("timber", (19.0, 13.0, 11.5), (0, 0, 4.75))
for side in (-1, 1):
    windows(19, "x", side, (-7.5, -5.4, -3.2, -1.1, 1.1, 3.2, 5.4, 7.5), (2.0, 5.2, 8.4), 0.9, 0.9, 6.55)
    windows(13, "y", side, (-4.0, -1.3, 1.3, 4.0), (2.0, 5.2, 8.4), 0.9, 0.9, 9.55)
box("roof", (19.4, 13.4, 0.4), (0, 0, 10.7))
dome("dome", (0.0, 0, 10.9), 6.8, cut=0.45, seg=20, rings=10)     # 13.6 m, as wide against the block as in the 1991 photo
finish("moschee", (3, 153), {"height": 19.0, "about": "the MfS radio intelligence building, built 1983-86 (shown finished): a dark boarded box with three rows of small windows and its radome of about 13.6 m, nearly as wide as the block"})

# ---------------------------------------------------------------- 4. the Soviet GRU station "Jenissej": two radomes, huts, masts
begin()
for (x, y) in ((0.0, 0.0), (-32.0, -6.0)):                            # two radomes on drums, about 14 m across
    rod("hut", (x, y, -1.0), (x, y, 4.0), 7.2, seg=16)
    dome("dome", (x, y, 4.0), 7.0, cut=0.25)
for (x, y, rz) in ((-70, -40, 10), (-95, -70, 15), (-60, -95, 5)):     # barracks huts, low-pitched roofs
    box("hut", (34.0, 11.0, 4.0), (x, y, 1.0), rz=rz)
    box("roof", (35.0, 12.0, 1.4), (x, y, 3.6), rz=rz, taper=0.55)
for (x, y, h) in ((-45.0, 15.0, 30.0), (-110.0, -20.0, 26.0)):         # two lattice masts
    t_h = h
    o = Vector((x, y, 0))
    n0 = len(BM.faces)
    lattice("steel", t_h, 2.4, 0.8, 4.0)
    BM.faces.ensure_lookup_table()
    bmesh.ops.translate(BM, vec=o, verts=list({v for f in BM.faces[n0:] for v in f.verts}))
finish("gru", (-85, 95), {"about": "the Soviet GRU station: two white radomes of about 14 m on drums (0 and 32 m west of the new tower's foot, as in the 1983 photo), three barracks huts west and south-west, two lattice masts. Its layout is estimated: no plan was found"})

# ---------------------------------------------------------------- 5. the MfS HV A lattice mast, dark green, about 40 m
begin()
lattice("green", 40.0, 3.6, 1.6, 2.5, leg=0.28, bar=0.12)        # dense enough to read solid, as in the 1983 photo
for k in range(4):                                                    # its battery of antennas facing west
    box("green", (0.3, 2.4, 1.6), (-1.0, 0, 24 + k * 4))
finish("hvamast", (90, 0), {"height": 40.0, "about": "the MfS HV A lattice mast, painted dark green, its antennas facing west"})

# ---------------------------------------------------------------- 6. the weather station, 1939
begin()
box("granite", (10.0, 10.0, 5.0), (0, 0, 1.5))
box("roof", (11.0, 11.0, 1.2), (0, 0, 4.6), taper=0.82)               # the low skirt roof over the ground storey
box("timber", (8.6, 8.6, 15.0), (0, 0, 12.5))
for side in (-1, 1):
    windows(8, "x", side, (0,), (7.5, 10.5, 13.5, 16.5), 0.9, 1.1, 4.35)
    windows(8, "y", side, (0,), (7.5, 10.5, 13.5, 16.5), 0.9, 1.1, 4.35)
box("copper", (10.0, 10.0, 1.0), (0, 0, 20.5))                        # the copper cornice and its railing
rod("steel", (0, 0, 21.0), (0, 0, 22.0), 4.9, seg=4, caps=False)
lattice("steel", 6.0, 1.2, 0.4, 2.0, z0=21.0)                         # the instrument mast
finish("weather", (182, -51), {"height": 27.0, "about": "the 1939 weather station: granite foot under a low skirt roof, dark boarded shaft, the copper cornice and the instrument mast"})

# ---------------------------------------------------------------- 7. the railway station of 1924, and the Post building
begin()
box("granite", (30.0, 14.0, 5.0), (0, 0, 1.5))
t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)                    # the steep hipped roof
for v in t.verts:
    v.co = Vector((v.co.x * (31.0 if v.co.z < 0 else 20.0), v.co.y * (15.0 if v.co.z < 0 else 0.6), (v.co.z + 0.5) * 5.0 + 4.0))
add(t, "roof")
for side in (-1, 1):
    windows(30, "x", side, (-11, -6, -1, 4, 9), (2.0,), 1.2, 1.6, 7.05)
    box("roof", (2.2, 1.6, 1.4), (-5 * side, side * 4.6, 6.4))         # dormers
finish("station", (157, 68), {"height": 9.0, "about": "the 1924 granite station with its steep dark hipped roof; the border troops' platoon lived in it"})
begin()
box("timber", (15.0, 8.0, 5.0), (0, 0, 1.5))
box("roof", (15.4, 8.4, 0.3), (0, 0, 4.15))
lattice("steel", 7.0, 3.0, 3.0, 3.5, z0=4.3)                          # the gantry
for k, sx in enumerate((-1, 1)):
    rod("dome", (sx * 1.0, 0, 9.5), (sx * 1.0, -4.0, 9.5), 0.3, seg=6, r2=1.6)   # two horn antennas facing north-west
finish("post", (186, 82), {"height": 12.0, "about": "the Deutsche Post building by the station, with its gantry and two horn antennas (demolished in the 1990s)"})

# ---------------------------------------------------------------- 8. the Wolkenhaeuschen, 1736
begin()
box("granite", (6.0, 6.0, 4.0), (0, 0, 1.0))
box("roof", (6.6, 6.6, 3.0), (0, 0, 4.5), taper=0.05)
finish("wolkenhaeuschen", (7, 104), {"height": 6.0})

# ---------------------------------------------------------------- 9. the wall: one element to set along its course, and the road gate
begin()
box("wall", (1.2, 0.18, 4.6), (0, 0, 1.3))                            # the UL 12.11: 3.6 m over the ground, plain top
box("wall", (1.2, 1.9, 0.3), (0, 0.85, -0.6))                         # its foot, inside, under the ground
finish("wall_element", (0, -150), {"width": 1.2, "height": 3.6, "about": "one Stuetzwandelement UL 12.11, 1.2 m wide and 3.6 m high, bare concrete with a plain top, its foot inward (+Z, south, in its own frame: turn it so the foot points into the summit). About 1,280 of them ring the summit"})
begin()
for sx in (-1, 1):
    box("wall", (0.5, 0.5, 5.0), (sx * 4.3, 0, 1.5))                   # the gate's posts
    box("steel", (3.8, 0.1, 3.2), (sx * 2.0, 0, 1.7))                  # its two steel-mesh leaves
box("steel", (8.0, 0.12, 0.15), (0, 0, 3.4))
finish("gate", (289, -62), {"width": 9.0, "about": "the road gate (Brockenstrasse): two steel-mesh leaves between concrete posts; the railway gate is the same, wider"})

# ---- the wall's course, inferred (today's Gipfelrundweg, about 1.5 km): an outline for Rendering to lay elements on
course = []
for k in range(36):
    a = 2 * math.pi * k / 36
    course.append([round(25 + 305 * math.cos(a), 1), round(27 + 178 * math.sin(a), 1)])
ROOT["wallCourse"] = course
ROOT["about"] = ("The Brocken summit in 1985 (a video game landmark). Nodes at extras.at: metres east and north of the "
                 "summit stone (51.7991 N, 10.6156 E); +X east, +Y up, +Z south. wallCourse: the wall's course, "
                 "inferred from today's Gipfelrundweg (east, north), to be replaced by that path from OSM. Facts and "
                 "sources: graphics-quality/models/brocken/FACTS.md in the notes.")

# ---- out
im = bpy.data.images.load(os.path.join(OUT, "brocken_albedo.png"))
nt = MAT.node_tree; bsdf = nt.nodes["Principled BSDF"]; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im
tx.interpolation = "Linear"; nt.links.new(tx.outputs["Color"], bsdf.inputs["Base Color"]); bsdf.inputs["Roughness"].default_value = 0.9
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "brocken.glb"), export_format="GLB", export_yup=True, export_apply=True,
                          export_extras=True, export_animations=False)
print("wrote", os.path.join(OUT, "brocken.glb"))
