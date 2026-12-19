"""In the strike video game: the operations room's shell, its cream steel bays and its map table (P4 of the ops-room
main screen; art-direction/planning-room/build-plan.md), built in Blender, headless, as modules src/ui/room/opsRoom.ts
places round the map the chapter's sand table lays (the room's layout is the code's: walls and bays where it puts them).

    blender -b --factory-startup -P assets/room/tools/gen_ops_room.py -- <absolute path of assets/room>

Writes ops-room.glb and ops-room.blend there. The trim sheet (ops-room_{albedo,normal,orm}.png, 2048) is made by
trim_sheet.py from SINNON's tiles; this file only maps onto its rows (TRIM).

- **Modules** (each a node at the file's origin; glTF +Y up; MODULE gives their measures):
  - `wall_bay`: one bay's width of wall (x 0..bay) up to the ceiling, its face on z = 0 looking +Z (into the room), a
    cream steel skirting at its foot; walls are runs of it, turned by the code to face the room;
  - `bay`: one cream steel bay standing before a wall (x 0..bay, z 0.02..0.11 in front of it): the post at its left
    (x = 0), the top beam, the ledge rail with its wooden ledge, the apron panel under it; `bay_post`, the post that
    closes a run at its right end (x 0..post, as deep as the ledge so it stops flush against it);
  - `floor_tile`, `ceiling_tile`: a bay square of teal carpet (its top at y = 0) and of the dark ceiling (its face
    at y = 0 looking down), x and z 0..bay;
  - `map_table`: its origin the map's middle at the map's level, as the map lies (2.7885 x 2.0735 m well, a dark tub
    MAP_TABLE.well deep under the rim); `map_table_bed`, the well's floor (its top at its origin), which the code sets
    just under the relief's lowest ground.
- **Materials:** `room` (every module but the table) and `map_table` (its own, so the table projector's light can be
  kept to it, the plan's P2), both the trim sheet. The code merges the placed modules into one mesh a material: two
  draws for the whole shell.
- **UV1:** the trim sheet's rows (TRIM), each tiling along U; broad faces cut into strips a row's height wide, so they
  tile both ways (a box cut on every axis at once, its faces sharing their cuts, so its edges stay whole for the
  bevel). Every rounded steel edge is mapped onto the `edge` row (U along the edge: chips through the enamel); the
  bays' aprons and the skirting onto `apron` (its kick band at their foot); the wall's band over the ledge onto
  `wall_hand` (HAND); the floor a grid of GRID cells (roomModules.ts maps each carpet tile onto a cell of the carpet's atlas).
- **Vertex colour (COLOR_0):** dust at the steel's foot (GRIME, darker toward the floor); 1 elsewhere. roomModules.ts
  multiplies the floor's by the worn path it lays across the room.
- **UV2 (`lightmap`):** each module laid out alone in 0..1, no overlaps; the code gives each placed module its own cell
  of the lightmap (P6's baked bounce).
"""
import bpy, bmesh, math, os, sys, json
from mathutils import Vector, Matrix

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

# ---------------------------------------------------------------- measures (opsRoom.ts; the map's lid)
MAP = {"hx": 2.7885 / 2, "hy": 2.0735 / 2}                     # the map's half width (x) and half depth (y)
MAP_TABLE = {"high": 0.9, "rim": 0.12, "leg": 0.06, "frameH": 0.16, "well": 0.45}     # well: the tub's depth under the rim
# A bay's width, the ceiling's and the bays' heights, a post's side, the ledge's and the beam's heights, the skirting's.
MODULE = {"bay": 2.3, "ceil": 5.6, "high": 3.4, "post": 0.09, "ledge": 0.8, "beam": 3.0, "skirt": 0.1, "off": 0.02}
FLOOR = -MAP_TABLE["high"]

# ---------------------------------------------------------------- the trim sheet's rows (v from the image's bottom, as Blender's UVs)
# Each row: its v range and the metres one image width (U 0..1) and the row's height cover.
TRIM = {                                       # rows of 544, 192, 416, 320, 160, 96, 160 and 160 px (trim_sheet.py ROWS)
    "carpet":    {"v": (1504 / 2048, 1.0), "mu": 9.2, "mv": 2.3},           # carpet tiles 0.575 m (a quarter bay), 16 x 4
    "wall":      {"v": (1312 / 2048, 1504 / 2048), "mu": 4.0, "mv": 0.3125},  # matt emulsion on plaster
    "wall_hand": {"v": (896 / 2048, 1312 / 2048), "mu": 4.0, "mv": 0.75},   # the plaster at hand height (HAND)
    "steel":     {"v": (576 / 2048, 896 / 2048), "mu": 2.0, "mv": 0.28125}, # cream stove enamel
    "apron":     {"v": (416 / 2048, 576 / 2048), "mu": 2.3, "mv": 0.64},    # the bays' apron, its kick band at its foot
    "edge":      {"v": (320 / 2048, 416 / 2048), "mu": 2.0, "mv": 1.0},     # the steel's rounded edges (V across the bevel)
    "wood":      {"v": (160 / 2048, 320 / 2048), "mu": 2.0, "mv": 0.25},    # varnished hardwood (ledges, the table's rim)
    "dark":      {"v": (0.0, 160 / 2048), "mu": 2.0, "mv": 0.25},           # the dark ceiling, the legs' dark steel
}
# The wall's band at hand height, m over the floor: from the bays' ledge up one `wall_hand` row (its smudges, the
# chair-back scuffs just over the ledge).
HAND = (0.8, 1.55)
# The floor's grid cell, m (half a carpet tile): fine enough for the worn path roomModules.ts lays in its vertex colour,
# and each tile whole in its cells, so roomModules.ts can map each tile onto its own cell of the carpet's atlas.
GRID = 0.2875
# The dust at the steel's foot (vertex colour): its height, m, and the darkening at the floor.
GRIME = {"high": 0.35, "dark": 0.22}

# The rounding of the steel's and the dark steel's hard edges, m, and its segments: 8 mm (the AAA round, 2026-12-19),
# wide enough that its highlight and its chips (the `edge` row) read from the gallery, a pixel there some 5 mm.
BEVEL = {"offset": 0.008, "segments": 3}
# The wood's rounding (the table's rim, the ledges): wider, so its highlight is a few pixels wide from the gallery (a
# pixel there is some 5 mm; the 4 mm rounding's highlight crawled along the rim as a fine sawtooth under live light).
BEVEL_WOOD = {"offset": 0.012, "segments": 3}

# The px at each row's top and bottom the trim sheet fills with the row's own content wrapped (trim_sheet.py PAD):
# the faces map onto the row's inner part only.
TRIM_PAD = 16

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


class Part:
    """Faces of one mesh, each with its trim row; UV1 set as faces are made."""

    def __init__(self):
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.row = self.bm.faces.layers.int.new("row")

    def quad(self, pts, row, u0=0.0, v0=0.0):
        """A face `pts` (counter-clockwise seen from outside) mapped on `row`: U along its first edge in metres (from
        `u0`, in U), V up its second edge (from `v0` m), held in the row's height (a face taller than the row must be
        cut first: strips)."""
        t = TRIM[row]
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        f[self.row] = list(TRIM).index(row)
        o = Vector(pts[0]); eu = (Vector(pts[1]) - o); lu = eu.length or 1.0; eu /= lu
        ev = (Vector(pts[-1]) - o); ev = ev - eu * ev.dot(eu); lv = ev.length or 1.0; ev /= lv
        for lp in f.loops:
            d = lp.vert.co - o
            u = d.dot(eu) / t["mu"] + u0
            v = min(1.0, max(0.0, (d.dot(ev) + v0) / t["mv"]))
            pad = TRIM_PAD / 2048
            lp[self.uv].uv = (u, t["v"][0] + pad + v * (t["v"][1] - t["v"][0] - 2 * pad))
        return f

    def plane(self, origin, eu, ev, lu, lv, row):
        """A rectangle from `origin` spanning `lu` along unit `eu` and `lv` along unit `ev`, cut into strips the row's
        height along `ev` so it tiles both ways."""
        step = TRIM[row]["mv"]; n = max(1, math.ceil(lv / step - 1e-6))
        o, eu, ev = Vector(origin), Vector(eu), Vector(ev)
        for k in range(n):
            a = k * step; b = min(lv, (k + 1) * step)
            p0 = o + ev * a; self.quad([p0, p0 + eu * lu, p0 + eu * lu + ev * (b - a), p0 + ev * (b - a)], row)

    def box(self, x0, x1, y0, y1, z0, z1, row, skip=()):
        """A box's faces, each on `row`, U along its longest side; `skip` names faces left out ('-z', '+y', ...). Every
        axis longer than the row's height is cut at the row's height from the box's low end, all faces sharing the
        cuts (so the edges between faces stay single edges, whole for the bevel); each cell's V runs up its strip."""
        mv, lo = TRIM[row]["mv"], (x0, y0, z0)
        span = ((x0, x1), (y0, y1), (z0, z1))
        cuts = [sorted({a, b, *[a + k * mv for k in range(1, math.ceil((b - a) / mv - 1e-6))]}) for a, b in span]
        P = lambda x, y, z: Vector((x, y, z))
        faces = {
            "-z": [P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)],
            "+z": [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)],
            "-y": [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)],
            "+y": [P(x1, y1, z0), P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1)],
            "-x": [P(x0, y1, z0), P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1)],
            "+x": [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)],
        }
        axis = lambda v: max(range(3), key=lambda k: abs(v[k]))
        for k, pts in faces.items():
            if k in skip:
                continue
            A, B = pts[1] - pts[0], pts[3] - pts[0]
            ia, ib = axis(A), axis(B)
            # (U along the face's longer side: a post's ribs run up it, a beam's along it.)
            iu, iv = (ia, ib) if A.length >= B.length else (ib, ia)
            # The face's cells: its two axes' cuts, in the order its corners run (keeping its winding).
            sa = [(c - pts[0][ia]) / A[ia] for c in cuts[ia]]; sa.sort()
            sb = [(c - pts[0][ib]) / B[ib] for c in cuts[ib]]; sb.sort()
            for i in range(len(sa) - 1):
                for j in range(len(sb) - 1):
                    q = [pts[0] + A * sa[i] + B * sb[j], pts[0] + A * sa[i + 1] + B * sb[j],
                         pts[0] + A * sa[i + 1] + B * sb[j + 1], pts[0] + A * sa[i] + B * sb[j + 1]]
                    self.cell(q, row, iu, iv, lo, cuts[iv])

    def cell(self, pts, row, iu, iv, lo, vcuts):
        """A box's cell `pts` mapped on `row`: U the metres along axis `iu` from the box's low end `lo`, V the metres
        along axis `iv` up from the strip's foot (the cut `vcuts` under the cell)."""
        t, pad = TRIM[row], TRIM_PAD / 2048
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        f[self.row] = list(TRIM).index(row)
        foot = max(c for c in vcuts if c <= min(p[iv] for p in pts) + 1e-6)
        for lp in f.loops:
            u = (lp.vert.co[iu] - lo[iu]) / t["mu"]
            v = min(1.0, max(0.0, (lp.vert.co[iv] - foot) / t["mv"]))
            lp[self.uv].uv = (u, t["v"][0] + pad + v * (t["v"][1] - t["v"][0] - 2 * pad))

    def grid(self, x0, y0, lu, lv, cell, row):
        """A flat floor (z = 0, looking up) from (x0, y0), `lu` along +x and `lv` along +y, in `cell` m squares, U and
        V running on across the cells (V wrapped at the row's height: the cells must fit the strips)."""
        mv = TRIM[row]["mv"]
        for i in range(round(lu / cell)):
            for j in range(round(lv / cell)):
                o = Vector((x0 + i * cell, y0 + j * cell, 0))
                vb = (j * cell) % mv
                if vb > mv - 1e-6: vb = 0.0
                self.quad([o, o + Vector((cell, 0, 0)), o + Vector((cell, cell, 0)), o + Vector((0, cell, 0))], row,
                          u0=i * cell / TRIM[row]["mu"], v0=vb)

    def edge_uv(self, f):
        """Rounded steel face `f` mapped on the `edge` row: U the metres along its longest side (the edge it rounds:
        the same chip at the same place on each of its segments), V across it 0..1."""
        t, pad = TRIM["edge"], TRIM_PAD / 2048
        f[self.row] = list(TRIM).index("edge")
        f.normal_update()
        e = max(f.edges, key=lambda e: e.calc_length())
        d = (e.verts[1].co - e.verts[0].co).normalized()
        across = f.normal.cross(d)
        c = f.calc_center_median()
        p = [(lp.vert.co - c).dot(across) for lp in f.loops]
        p0, p1 = min(p), max(p)
        for lp, q in zip(f.loops, p):
            u = lp.vert.co.dot(d) / t["mu"]
            v = (q - p0) / ((p1 - p0) or 1.0)
            lp[self.uv].uv = (u, t["v"][0] + pad + v * (t["v"][1] - t["v"][0] - 2 * pad))

    def done(self, name, material):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        # Every hard edge of the steel, the wood and the dark steel rounded over (BEVEL): under one dim spot the light
        # catching those edges is what tells pressed steel and a sanded rim from grey boxes. The carpet's, the walls'
        # and the ceiling's strips are flat, their joins left sharp.
        # The rounded faces shaded smooth among themselves, their borders with the flat faces kept sharp (so the flats
        # stay flat and the rounding carries the highlight); the steel's mapped onto the `edge` row (edge_uv).
        rounded = set()
        for rows, bev in ((("wood",), BEVEL_WOOD), (("steel", "apron", "dark"), BEVEL)):
            small = {list(TRIM).index(k) for k in rows}
            edges = [e for e in self.bm.edges if len(e.link_faces) == 2 and all(f[self.row] in small for f in e.link_faces)
                     and e.calc_face_angle(0) > math.radians(30)]
            out = bmesh.ops.bevel(self.bm, geom=edges, offset=bev["offset"], segments=bev["segments"], affect="EDGES", clamp_overlap=True)
            for f in out["faces"]:
                rounded.add(f)
                if f[self.row] in {list(TRIM).index(k) for k in ("steel", "apron")}:
                    self.edge_uv(f)
        for f in self.bm.faces:
            f.smooth = f in rounded
        for e in self.bm.edges:
            e.smooth = all(f in rounded for f in e.link_faces)
        me = bpy.data.meshes.new(name); self.bm.to_mesh(me); self.bm.free()
        grime(me)
        me.materials.append(material)
        o = bpy.data.objects.new(name, me); col.objects.link(o)
        return o


def grime(me):
    """Mesh `me`'s vertex colour `Col` (exported as COLOR_0): the dust at the foot of the shell's steel and walls
    (GRIME: darker toward the floor, z = 0 in the modules); 1 everywhere else (the floor's own: roomModules.ts's worn
    path; the table's, whose floor moves with its bed: 1)."""
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    shell = me.name in ("wall_bay", "bay", "bay_post")
    for v, c in zip(me.vertices, col.data):
        k = 1.0
        if shell:
            t = min(1.0, max(0.0, v.co.z / GRIME["high"]))
            k = 1.0 - GRIME["dark"] * (1 - t * t * (3 - 2 * t))
        c.color = (k, k, k, 1.0)
    me.color_attributes.active_color = col


def material(name):
    """A material on the trim sheet (its albedo, its ORM's roughness, its normal), for the .blend and its renders; the
    glTF's own materials are written after the export (finish)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    b = N["Principled BSDF"]
    def img(kind, colour):
        path = os.path.join(OUT, f"ops-room_{kind}.png")
        t = N.new("ShaderNodeTexImage")
        if os.path.exists(path):
            t.image = bpy.data.images.load(path, check_existing=True)
            t.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        return t
    a, o, n = img("albedo", True), img("orm", False), img("normal", False)
    L(a.outputs["Color"], b.inputs["Base Color"])
    sep = N.new("ShaderNodeSeparateColor"); L(o.outputs["Color"], sep.inputs["Color"]); L(sep.outputs["Green"], b.inputs["Roughness"])
    nm = N.new("ShaderNodeNormalMap"); L(n.outputs["Color"], nm.inputs["Color"]); L(nm.outputs["Normal"], b.inputs["Normal"])
    b.inputs["Metallic"].default_value = 0.0
    return m


ROOM_MAT, TABLE_MAT = material("room"), material("map_table")

# ---------------------------------------------------------------- the modules (Blender: x along the wall, -y into the room, z up)
B, P, H = MODULE["bay"], MODULE["post"], MODULE["high"]
OFF, SK = MODULE["off"], MODULE["skirt"]
mods = []

w = Part()                                                    # wall_bay: the wall's face (y = 0, looking -y), its skirting
w.plane((0, 0, 0), (1, 0, 0), (0, 0, 1), B, HAND[0], "wall")
w.plane((0, 0, HAND[0]), (1, 0, 0), (0, 0, 1), B, HAND[1] - HAND[0], "wall_hand")
w.plane((0, 0, HAND[1]), (1, 0, 0), (0, 0, 1), B, MODULE["ceil"] - HAND[1], "wall")
w.box(0, B, -0.015, 0, 0, SK, "apron", skip=("-z", "+y", "-x", "+x"))
mods.append(w.done("wall_bay", ROOM_MAT))

b = Part()                                                    # bay: before the wall, y from -OFF-P to -OFF
y0, y1 = -OFF - P, -OFF
b.box(0, P, y0, y1, 0, H, "steel", skip=("-z",))                                           # its post, at its left
b.box(P, B, y0, y1, MODULE["beam"], MODULE["beam"] + 1.5 * P, "steel")                     # the top beam
b.box(P, B, y0 + 0.01, y1, MODULE["ledge"] - 0.06, MODULE["ledge"], "steel")               # the ledge rail
# the wooden ledge: the bay's whole width, its back on the posts' front, so a run's ledges make one ledge passing in
# front of every post (each bay's butting the next's), ending flush against the run's closing post
b.box(0, B, y0 - 0.12, y0, MODULE["ledge"] - 0.03, MODULE["ledge"], "wood")
b.box(P, B, y1 - 0.01, y1, SK, MODULE["ledge"] - 0.06, "apron", skip=("-z", "+z", "+y", "-x", "+x"))   # the apron
mods.append(b.done("bay", ROOM_MAT))

c = Part()                                                    # bay_post: the run's closing post, just after its last bay
c.box(0, P, y0 - 0.12, y1, 0, H, "steel", skip=("-z",))
mods.append(c.done("bay_post", ROOM_MAT))

f = Part()                                                    # floor_tile: x 0..B, y 0..-B (glTF z 0..B), its top at 0
f.grid(0, -B, B, B, GRID, "carpet")
mods.append(f.done("floor_tile", ROOM_MAT))

e = Part()                                                    # ceiling_tile: its face at 0, looking down
e.plane((B, -B, 0), (-1, 0, 0), (0, 1, 0), B, B, "dark")
mods.append(e.done("ceiling_tile", ROOM_MAT))

# ---------------------------------------------------------------- the map table: York's (the owner, 2026-12-18)
# A cream painted steel table with a flat top the relief stands ON (no well, no rim above the terrain's foot): the
# whole table is `map_table_bed`, its top at its origin, which the code sets just under the relief's lowest ground
# (roomModules.ts bedUnder), so the terrain sits on its surface whatever the chapter's relief (`map_table` an empty
# node, the holder's). Built unturned, as the case's lid holds the map (x its long side); the room turns it
# (src/ui/table/mapTurn.ts: its +x end toward the gallery, the near end).
# - the top: a cream steel slab a margin round the map, a thin varnished-wood edge strip round it, and at the near (+x)
#   end, past the map, the phone section: a grey inset panel the desk phone and the papers lie on (opsRoom.ts);
# - under it: a thin cream apron, square-section legs (long enough to reach the floor at any of the bed's drops: their
#   foot goes under the carpet when the top stands higher), a lower stretcher frame.
hx, hy = MAP["hx"], MAP["hy"]
YT = {"margin": 0.05, "phone": 0.55, "slab": 0.03, "edge": 0.035, "proud": 0.006, "apron": 0.07, "leg": 0.05, "reach": 0.95, "stretch": 0.55}
x0, x1, y1 = -hx - YT["margin"], hx + YT["margin"] + YT["phone"], hy + YT["margin"]
bed = Part()
bed.box(x0, x1, -y1, y1, -YT["slab"], 0.0, "steel")                                                   # the top
e_ = YT["edge"]                                                                                         # its wood edge strip
for (a0, a1, b0, b1) in ((x0 - e_, x1 + e_, y1, y1 + e_), (x0 - e_, x1 + e_, -y1 - e_, -y1), (x0 - e_, x0, -y1, y1), (x1, x1 + e_, -y1, y1)):
    bed.box(a0, a1, b0, b1, -YT["slab"] - 0.008, YT["proud"], "wood")
p0 = hx + YT["margin"] + 0.03                                                                            # the phone section's grey panel
bed.box(p0, x1 - 0.03, -y1 + 0.03, y1 - 0.03, -0.004, 0.002, "wall")
ins = 0.06                                                                                              # the apron, inset under the top
for (a0, a1, b0, b1) in ((x0 + ins, x1 - ins, y1 - ins - 0.02, y1 - ins), (x0 + ins, x1 - ins, -y1 + ins, -y1 + ins + 0.02),
                         (x0 + ins, x0 + ins + 0.02, -y1 + ins, y1 - ins), (x1 - ins - 0.02, x1 - ins, -y1 + ins, y1 - ins)):
    bed.box(a0, a1, b0, b1, -YT["slab"] - YT["apron"], -YT["slab"], "steel")
L_ = YT["leg"]
for cx in (x0 + ins + L_ / 2, x1 - ins - L_ / 2):                                                       # the legs and the stretchers
    for cy in (-y1 + ins + L_ / 2, y1 - ins - L_ / 2):
        bed.box(cx - L_ / 2, cx + L_ / 2, cy - L_ / 2, cy + L_ / 2, -YT["reach"], -YT["slab"], "steel")
s_ = 0.025
for cy in (-y1 + ins + L_ / 2, y1 - ins - L_ / 2):
    bed.box(x0 + ins + L_, x1 - ins - L_, cy - s_ / 2, cy + s_ / 2, -YT["stretch"] - s_, -YT["stretch"], "steel")
for cx in (x0 + ins + L_ / 2, x1 - ins - L_ / 2):
    bed.box(cx - s_ / 2, cx + s_ / 2, -y1 + ins + L_, y1 - ins - L_, -YT["stretch"] - s_, -YT["stretch"], "steel")
bed_obj = bed.done("map_table_bed", TABLE_MAT)

# ---------------------------------------------------------------- UV2: each module alone in 0..1, no overlaps
ALL = mods + [bed_obj]
for o in ALL:
    o.data.uv_layers.new(name="lightmap")
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True); bpy.context.view_layer.objects.active = o
    o.data.uv_layers.active = o.data.uv_layers["lightmap"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    o.data.uv_layers["UVMap"].active_render = True

# ---------------------------------------------------------------- export (glTF Y-up), the .blend beside it
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in ALL}
for o in ALL:
    o["about"] = "ops room P4 module (assets/room/README.md): UV1 the trim sheet ops-room_*, UV2 `lightmap` alone in 0..1"
# (`map_table` an empty node now, the table's holder: the York table is all bed, roomModules.ts holds it.)
o = bpy.data.objects.new("map_table", None); col.objects.link(o); o["map"] = [MAP["hx"] * 2, MAP["hy"] * 2]; ALL_NODES = ALL + [o]
root = bpy.data.objects.new("ops_room", None); col.objects.link(root)
root["module"] = MODULE
for o in ALL_NODES:
    o.parent = root
GLB = os.path.join(OUT, "ops-room.glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="PLACEHOLDER", export_texcoords=True, export_normals=True, export_extras=True,
                          export_animations=False, export_vertex_color="ACTIVE")


def finish(path):
    """The two materials on the trim sheet beside the file (its PNGs by name: npm run pack:assets packs them), each
    mesh's primitives on its own: `room` and `map_table`."""
    import struct
    b = open(path, "rb").read(); jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": f"ops-room_{k}.png"} for k in ("albedo", "normal", "orm")]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(3)]
    mat = lambda name: {"name": name, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 1.0, "roughnessFactor": 1.0,
                                                              "metallicRoughnessTexture": {"index": 2}},
                        "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}
    g["materials"] = [mat("room"), mat("map_table")]
    # (ORM's blue is metal: only the `edge` row's bare steel has any, so metallicFactor 1 leaves the rest dielectric.)
    for me in g["meshes"]:
        for p in me["primitives"]:
            p["material"] = 1 if me["name"].startswith("map_table") else 0     # (the bed with the table)
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
bpy.context.preferences.filepaths.save_version = 0
bpy.context.preferences.filepaths.use_relative_paths = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "ops-room.blend"), compress=True, relative_remap=True)
print("written", GLB, json.dumps(tris), "total", sum(tris.values()))
