"""In the strike video game: the operations room's props (P5 of the ops-room main screen; art-direction/planning-room/
build-plan.md), built in Blender, headless, each a node the room's code places (src/ui/room), on the props atlas
(ops-props_*.png, props_atlas.py) and two plain materials the code draws on:

    blender -b --factory-startup -P assets/room/tools/gen_ops_props.py -- <absolute path of assets/room>

Writes ops-props.glb and ops-props.blend there.

- **Frame of every prop** (glTF +Y up): x across, +Z its front (toward the room), its origin as each one's line says.
- **Props** (the look from R5-york-room and the York photos, york-ref-1/2):
  - `roller_screen`: the pull-down screen's case (a grey steel tube with end caps and wall brackets), its origin on the
    roller's axis; `roller_screen_fabric`, the fabric hanging 1.9 m from the roller, 2.2 m wide (its top edge at its origin, UV 0..1
    over it, material `screen`: the code projects onto it and rolls it up by its y scale); `roller_screen_bar`, the
    bottom slat with its pull cord and ring (its top at its origin: the code keeps it at the fabric's foot);
  - `whiteboard`: an aluminium-framed board with its pen tray (origin: its foot's middle on the wall's face);
    `whiteboard_face`, its writing face (UV 0..1, material `whiteboard`: whiteboard.ts draws on it);
  - `plotting_board`: the dark perspex plotting board (the plot drawn on the atlas) in its cream steel frame (origin:
    its foot's middle on the wall's face);
  - `chair_orange`: a moulded shell chair on four steel legs; `chair_green`: an office chair, green cloth on a
    five-star base (origins on the floor under the seat's middle, facing +Z);
  - `wall_phone` (origin: its back's middle on the wall), `desk_phone` (its foot's middle), `papers` (three typed forms
    lying on a surface, their foot at the origin);
  - `bin`: a black plastic waste bin (its foot's middle);
  - `gallery_railing`: 3 m of the gallery's rail, two rails and three posts (origin: its start, on the deck; runs +X);
  - `display_plate_e`, `display_plate_t`: the red DISPLAY plates (origin: their back's middle);
  - the York round's (the owner, 2026-12-18; the York photo in the lead's notes, planning-room/york/): `cabinet`, a low
    wooden cabinet, two doors (origin: on the floor at its back's middle); `clipboards`, a cream panel with four
    clipboards in two rows, pink and white state sheets on them (origin: its foot's middle on the wall);
    `fluorescent_trough`, a cream ceiling trough on two rods, and `fluorescent_trough_diffuser`, its opal prism cover hanging below it (material
    `lamp`; origin: the rods' tops, on the ceiling); `york_board`, the see-through plotting map's cream steel frame, its
    one clear pane (no mullion, no transom), its wide right-hand stile for the phone and a wooden ledge rail, and `york_board_map`, its perspex (material `yorkmap`, UV 0..1 over the
    whole board: york-map.png, paint_york_map.py; origin: the frame's foot's middle on the wall).
- **Materials:** `props` (the atlas), `screen` and `whiteboard` (plain, their faces UV 0..1), `yorkmap` (the map,
  lit from behind: the code draws it unlit), `lamp` (a trough's lit cover).
- **UV2 (`lightmap`):** every prop laid out alone in 0..1, no overlaps (P6's bake).
"""
import bpy, bmesh, math, os, random, sys, json, struct
from mathutils import Vector, Matrix

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
A = 2048                                                   # the atlas's size, px
# The atlas's cells (props_atlas.py CELLS): (x, y, w, h) px from its top left.
CELL = {
    "orange": (0, 0, 256, 256), "green": (256, 0, 256, 256), "beige": (512, 0, 256, 256), "black": (768, 0, 256, 256),
    "screen": (0, 256, 256, 256), "board": (256, 256, 256, 256), "steel": (512, 256, 256, 256), "metal": (768, 256, 256, 256),
    "plot": (0, 512, 512, 512), "plate_e": (512, 512, 256, 128), "plate_t": (512, 640, 256, 128), "keypad": (768, 512, 256, 256),
    "paper_a": (512, 768, 256, 256), "paper_b": (768, 768, 256, 256),
    "wood": (1024, 0, 512, 512), "form_pink": (1536, 0, 256, 256), "form_white": (1792, 0, 256, 256),
    "diffuser": (1536, 256, 256, 256),
}
CELLS = list(CELL)
INSET = 6                                                  # px kept clear inside a cell's edge (filtering, mips)
BEVEL = {"offset": 0.003, "segments": 2}

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = {}


def material(name, colour=(1, 1, 1), rough=0.8, textured=True):
    """A material for the .blend's renders (the atlas, or a plain colour); the glTF's are written after the export."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    b = N["Principled BSDF"]; b.inputs["Roughness"].default_value = rough; b.inputs["Base Color"].default_value = (*colour, 1)
    if textured:
        def img(kind, c):
            t = N.new("ShaderNodeTexImage"); p = os.path.join(OUT, f"ops-props_{kind}.png")
            if os.path.exists(p):
                t.image = bpy.data.images.load(p, check_existing=True); t.image.colorspace_settings.name = "sRGB" if c else "Non-Color"
            return t
        a, o, n = img("albedo", True), img("orm", False), img("normal", False)
        L(a.outputs["Color"], b.inputs["Base Color"])
        sep = N.new("ShaderNodeSeparateColor"); L(o.outputs["Color"], sep.inputs["Color"]); L(sep.outputs["Green"], b.inputs["Roughness"])
        nm = N.new("ShaderNodeNormalMap"); L(n.outputs["Color"], nm.inputs["Color"]); L(nm.outputs["Normal"], b.inputs["Normal"])
    MAT[name] = m
    return m


material("props"); material("screen", (0.80, 0.79, 0.75), 0.95, False); material("whiteboard", (0.86, 0.86, 0.84), 0.15, False)
material("yorkmap", (0.08, 0.12, 0.22), 0.2, False); material("lamp", (0.95, 0.94, 0.9), 0.6, False)


class Part:
    """Faces of one prop, each on an atlas cell (`cell` layer) and fitted to it whole (`fit`) or projected; the
    material slot per face (0 props, 1 screen, 2 whiteboard)."""

    def __init__(self):
        self.bm = bmesh.new()
        self.cell = self.bm.faces.layers.int.new("cell"); self.fit = self.bm.faces.layers.int.new("fit")
        self.flat = self.bm.faces.layers.int.new("flat")              # a lone face: its winding is its facing, kept

    def tag(self, faces, cell, fit=False, slot=0):
        for f in faces:
            f[self.cell] = CELLS.index(cell); f[self.fit] = 1 if fit else 0; f.material_index = slot
        return faces

    def box(self, c, s, cell, fit_front=None, rx=0.0, rz=0.0):
        """A box at `c`, size `s`, turned `rx` about X then `rz` about Z; with `fit_front` its +Z (glTF front: Blender
        -Y) face fitted whole to that cell."""
        r = bmesh.ops.create_cube(self.bm, size=1.0)
        vs = r["verts"]
        bmesh.ops.scale(self.bm, vec=s, verts=vs)
        bmesh.ops.rotate(self.bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rx, 3, "X"), verts=vs)
        bmesh.ops.rotate(self.bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rz, 3, "Z"), verts=vs)
        bmesh.ops.translate(self.bm, vec=c, verts=vs)
        faces = list({f for v in vs for f in v.link_faces})
        self.tag(faces, cell)
        if fit_front:
            front = min(faces, key=lambda f: f.calc_center_median().y)
            self.tag([front], fit_front, fit=True)
        return faces

    def cyl(self, a, b, r, cell, n=12, r2=None, caps=True):
        """A cylinder (or cone, `r2` at `b`) from point `a` to `b`, `n` sides."""
        a, b = Vector(a), Vector(b); d = b - a
        res = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
        vs = res["verts"]
        rot = d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.transform(self.bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=vs)
        return self.tag(list({f for v in vs for f in v.link_faces}), cell)

    def torus(self, c, R, r, cell, n=16, m=6, axis="Y"):
        vs = []; ring = []
        for i in range(n):
            a_ = 2 * math.pi * i / n
            ring.append([self.bm.verts.new((c[0] + (R + r * math.cos(2 * math.pi * j / m)) * math.cos(a_),
                                             c[1], c[2] + (R + r * math.cos(2 * math.pi * j / m)) * math.sin(a_) + 0 * r * math.sin(2 * math.pi * j / m)))
                         for j in range(m)])
        # (A ring standing in the XZ plane; its tube's cross-section offset along Y.)
        for i in range(n):
            for j in range(m):
                ring[i][j].co.y = c[1] + r * math.sin(2 * math.pi * j / m)
        faces = []
        for i in range(n):
            for j in range(m):
                faces.append(self.bm.faces.new([ring[i][j], ring[(i + 1) % n][j], ring[(i + 1) % n][(j + 1) % m], ring[i][(j + 1) % m]]))
        return self.tag(faces, cell)

    def plane(self, corners, cell, slot=0, fit=True, toward=None):
        """A lone face (a picture, a sheet, the screen's fabric), counter-clockwise seen from where it shows; with
        `toward`, turned to face that direction whatever its corners' order."""
        f = self.bm.faces.new([self.bm.verts.new(p) for p in corners])
        f.normal_update()
        if toward is not None and f.normal.dot(Vector(toward)) < 0:
            f.normal_flip()
        f[self.flat] = 1
        return self.tag([f], cell, fit=fit, slot=slot)

    def done(self, name, slots=("props",), bevel=True, round_=None):
        """The prop's mesh: its closed parts' normals made outward (its lone faces keep theirs), its hard edges rounded
        by `round_` (offset, segments; BEVEL's by default), its atlas UVs."""
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if not f[self.flat]])
        off, seg = round_ or (BEVEL["offset"], BEVEL["segments"])
        if bevel:
            edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(40)
                     and all(f[self.fit] == 0 for f in e.link_faces)]
            bmesh.ops.bevel(bm, geom=edges, offset=off, segments=seg, affect="EDGES", clamp_overlap=True)
        uv = bm.loops.layers.uv.new("UVMap")
        lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)]); hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
        ext = hi - lo
        for f in bm.faces:
            x, y, w, h = CELL[CELLS[f[self.cell]]]
            n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); u_ax, v_ax = [i for i in range(3) if i != ax]
            if ax == 2:
                u_ax, v_ax = 0, 1
            if f[self.fit]:
                # the face's own box in its plane onto the whole cell (a drawn picture), mirrored as its normal faces
                fl = [min(l.vert.co[i] for l in f.loops) for i in range(3)]; fh = [max(l.vert.co[i] for l in f.loops) for i in range(3)]
                flip = (n[ax] > 0) if ax == 1 else (n[ax] < 0)
                for l in f.loops:
                    s_ = (l.vert.co[u_ax] - fl[u_ax]) / max(1e-6, fh[u_ax] - fl[u_ax]); t_ = (l.vert.co[v_ax] - fl[v_ax]) / max(1e-6, fh[v_ax] - fl[v_ax])
                    if flip:
                        s_ = 1 - s_
                    if f.material_index:
                        l[uv].uv = (s_, t_)                # (the screen's and the whiteboard's faces: 0..1 for the code)
                    else:
                        l[uv].uv = ((x + 2 + s_ * (w - 4)) / A, 1 - (y + h - 2 - t_ * (h - 4)) / A)
            else:
                for l in f.loops:
                    s_ = (l.vert.co[u_ax] - lo[u_ax]) / max(1e-6, ext[u_ax]); t_ = (l.vert.co[v_ax] - lo[v_ax]) / max(1e-6, ext[v_ax])
                    l[uv].uv = ((x + INSET + s_ * (w - 2 * INSET)) / A, 1 - (y + h - INSET - t_ * (h - 2 * INSET)) / A)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        for s in slots:
            me.materials.append(MAT[s])
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40))
        o = bpy.data.objects.new(name, me); col.objects.link(o)
        return o


PROPS = []

# ---------------------------------------------------------------- the pull-down roller screen (Blender: -Y is its front)
SCR = {"w": 2.2, "h": 1.9, "r": 0.045}                         # the York round's big screen on the east wall (opsRoom.ts SCREEN)
p = Part()
p.cyl((-SCR["w"] / 2 - 0.07, 0, 0), (SCR["w"] / 2 + 0.07, 0, 0), SCR["r"], "metal", n=14)
for sx in (-1, 1):
    x = sx * (SCR["w"] / 2 + 0.07)
    p.cyl((x, 0, 0), (x + sx * 0.03, 0, 0), SCR["r"] + 0.012, "metal", n=14)                     # end caps
    p.box((x + sx * 0.015, 0.07, 0.0), (0.02, 0.11, 0.05), "metal")                                 # wall brackets
PROPS.append(p.done("roller_screen"))
p = Part()
p.plane([(-SCR["w"] / 2, -SCR["r"], -SCR["h"]), (SCR["w"] / 2, -SCR["r"], -SCR["h"]), (SCR["w"] / 2, -SCR["r"], 0), (-SCR["w"] / 2, -SCR["r"], 0)], "screen", slot=0, toward=(0, -1, 0))
PROPS.append(p.done("roller_screen_fabric", slots=("screen",), bevel=False))
p = Part()
p.box((0, -SCR["r"], -0.012), (SCR["w"] + 0.02, 0.02, 0.024), "metal")                                 # the bottom slat
p.cyl((0, -SCR["r"] - 0.012, -0.024), (0, -SCR["r"] - 0.012, -0.36), 0.0028, "beige", n=6)          # the pull cord
p.torus((0, -SCR["r"] - 0.012, -0.39), 0.028, 0.005, "beige")                                        # its ring
PROPS.append(p.done("roller_screen_bar", bevel=False))

# ---------------------------------------------------------------- the whiteboard (its foot's middle on the wall's face)
WB = {"w": 2.6, "h": 1.3, "t": 0.03, "bar": 0.025}
p = Part()
for (cx, cz, sx, sz) in ((0, WB["bar"] / 2, WB["w"], WB["bar"]), (0, WB["h"] - WB["bar"] / 2, WB["w"], WB["bar"]),
                         (-WB["w"] / 2 + WB["bar"] / 2, WB["h"] / 2, WB["bar"], WB["h"]), (WB["w"] / 2 - WB["bar"] / 2, WB["h"] / 2, WB["bar"], WB["h"])):
    p.box((cx, -WB["t"] / 2, cz), (sx, WB["t"], sz), "metal")
p.box((0, -WB["t"] / 2 + 0.005, WB["h"] / 2), (WB["w"] - 0.02, WB["t"] - 0.01, WB["h"] - 0.02), "metal")     # its back panel
p.box((0, -WB["t"] - 0.03, 0.0), (WB["w"] * 0.6, 0.06, 0.012), "metal")                                     # the pen tray
p.box((0, -WB["t"] - 0.058, 0.012), (WB["w"] * 0.6, 0.004, 0.024), "metal")
PROPS.append(p.done("whiteboard"))
p = Part()
b_, t_ = WB["bar"], WB["t"]
p.plane([(-WB["w"] / 2 + b_, -t_ + 0.004, b_), (WB["w"] / 2 - b_, -t_ + 0.004, b_), (WB["w"] / 2 - b_, -t_ + 0.004, WB["h"] - b_), (-WB["w"] / 2 + b_, -t_ + 0.004, WB["h"] - b_)], "board", slot=0, toward=(0, -1, 0))
PROPS.append(p.done("whiteboard_face", slots=("whiteboard",), bevel=False))

# ---------------------------------------------------------------- the perspex plotting board in its cream steel frame
PB = {"w": 2.5, "h": 2.1, "bar": 0.07, "t": 0.06}
p = Part()
for (cx, cz, sx, sz) in ((0, PB["bar"] / 2, PB["w"], PB["bar"]), (0, PB["h"] - PB["bar"] / 2, PB["w"], PB["bar"]),
                         (-PB["w"] / 2 + PB["bar"] / 2, PB["h"] / 2, PB["bar"], PB["h"]), (PB["w"] / 2 - PB["bar"] / 2, PB["h"] / 2, PB["bar"], PB["h"]),
                         (0, PB["h"] / 2, 0.04, PB["h"] - 2 * PB["bar"])):                          # a middle mullion, as at York
    p.box((cx, -PB["t"] / 2, cz), (sx, PB["t"], sz), "steel")
for sx in (-1, 1):                                                                                   # the two perspex sheets
    w_ = (PB["w"] - 2 * PB["bar"] - 0.04) / 2
    cx = sx * (0.02 + w_ / 2)
    p.box((cx, -PB["t"] / 2, PB["h"] / 2), (w_, 0.012, PB["h"] - 2 * PB["bar"]), "plot", fit_front="plot")
PROPS.append(p.done("plotting_board"))

# ---------------------------------------------------------------- the orange shell chair (origin on the floor under the seat)
p = Part()
bm = p.bm
seat = bmesh.ops.create_grid(bm, x_segments=8, y_segments=8, size=0.23)["verts"]
for v in seat:
    v.co.z = 0.45 - 0.018 * (1 - (v.co.x / 0.23) ** 2) * (1 - ((v.co.y + 0.23) / 0.46) ** 2) * 4 * 0.25
s_faces = list({f for v in seat for f in v.link_faces})
ext = bmesh.ops.extrude_face_region(bm, geom=s_faces)
ev = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
bmesh.ops.translate(bm, vec=(0, 0, -0.012), verts=ev)
p.tag(list({f for v in seat + ev for f in v.link_faces}), "orange")
back = []
for i in range(9):
    a_ = math.radians(-35 + 70 * i / 8)
    for j in range(5):
        z = 0.50 + 0.36 * j / 4
        back.append((0.36 * math.sin(a_), 0.20 + 0.36 * (1 - math.cos(a_)) * 0.5 + (z - 0.5) * 0.18, z))
grid = [[bm.verts.new(back[i * 5 + j]) for j in range(5)] for i in range(9)]
bf = [bm.faces.new([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]]) for i in range(8) for j in range(4)]
ext = bmesh.ops.extrude_face_region(bm, geom=bf)
ev = [g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)]
bmesh.ops.translate(bm, vec=(0, 0.012, 0), verts=ev)
p.tag(list({f for row in grid for v in row for f in v.link_faces} | {f for v in ev for f in v.link_faces}), "orange")
p.box((0, 0.19, 0.47), (0.12, 0.04, 0.06), "orange")                                                  # the spine joining seat and back
for sx in (-1, 1):
    for sy in (-1, 1):
        p.cyl((sx * 0.2, sy * 0.2, 0.0), (sx * 0.16, sy * 0.16, 0.438), 0.011, "metal", n=8)
    p.cyl((sx * 0.18, -0.18, 0.2), (sx * 0.18, 0.18, 0.2), 0.008, "metal", n=6)                     # side stretchers
PROPS.append(p.done("chair_orange", round_=(0.006, 3)))

# ---------------------------------------------------------------- the green office chair
p = Part()
for k in range(5):                                                                                     # the five-star base
    a_ = 2 * math.pi * k / 5
    end = (0.3 * math.sin(a_), 0.3 * math.cos(a_), 0.06)
    p.box((end[0] / 2, end[1] / 2, 0.075), (0.05, 0.3, 0.035), "black", rz=-a_)
    p.cyl((end[0], end[1], 0.025), (end[0], end[1], 0.06), 0.008, "black", n=6)
    p.cyl((end[0] - 0.02, end[1], 0.025), (end[0] + 0.02, end[1], 0.025), 0.025, "black", n=10)       # a castor
p.cyl((0, 0, 0.09), (0, 0, 0.40), 0.026, "metal", n=12)                                              # the gas column
p.box((0, 0, 0.41), (0.36, 0.36, 0.03), "black")                                                       # the seat pan
p.box((0, 0, 0.455), (0.47, 0.46, 0.07), "green")                                                      # the seat cushion
p.box((0, 0.26, 0.55), (0.06, 0.03, 0.22), "metal", rx=math.radians(-8))                              # the back's stem
p.box((0, 0.28, 0.80), (0.43, 0.065, 0.36), "green", rx=math.radians(-8))                              # the backrest
PROPS.append(p.done("chair_green", round_=(0.012, 3)))

# ---------------------------------------------------------------- the phones and the papers
# The owner's phone (2026-12-19, the lead's notes planning-room/york/phone-reference.png): a 1980s cream key-system desk
# phone. A low wedge body, the handset lying lengthwise along its left side in a raised cradle, a recessed dark keypad
# panel at the front right (the atlas's keypad: twelve cream keys and a column of dark line keys with red lamps), a flat
# slope behind it, a black coiled cord from the handset's front end. The wall phone is the same body turned onto a
# small bracket, its keypad facing the room.
PH = {"w": 0.24, "d": 0.22, "front": 0.035, "back": 0.072, "plinth": 0.006}


def slope(y):
    """The body's top's height at depth `y` (front -d/2 to back +d/2)."""
    return PH["front"] + (y + PH["d"] / 2) / PH["d"] * (PH["back"] - PH["front"])


def phone(p, cord):
    """The phone's body, keypad, cradle and handset into part `p` (desk frame: its foot at z 0, its front -y), and its
    coiled cord along `cord` (points; none: no cord)."""
    bm, hw, hd = p.bm, PH["w"] / 2, PH["d"] / 2
    p.box((0, 0, PH["plinth"] / 2), (PH["w"] - 0.01, PH["d"] - 0.01, PH["plinth"]), "black")           # its dark foot
    z0 = PH["plinth"]
    pts = [(-hw, -hd, z0), (hw, -hd, z0), (hw, hd, z0), (-hw, hd, z0), (-hw, -hd, slope(-hd)), (hw, -hd, slope(-hd)), (hw, hd, slope(hd)), (-hw, hd, slope(hd))]
    vs = [bm.verts.new(q) for q in pts]
    p.tag([bm.faces.new([vs[i] for i in q]) for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))], "beige")
    k0, k1, y0, y1 = -0.035, hw - 0.012, -hd + 0.012, 0.012                                              # the keypad, recessed
    p.plane([(k0, y0, slope(y0) + 0.0012), (k1, y0, slope(y0) + 0.0012), (k1, y1, slope(y1) + 0.0012), (k0, y1, slope(y1) + 0.0012)], "keypad", toward=(0, -0.18, 1))
    cx = -hw + 0.034                                                                                   # the cradle and the handset
    p.box((cx, 0.0, (z0 + slope(hd)) / 2 + 0.006), (0.064, PH["d"] - 0.008, slope(hd) - z0 + 0.012), "beige")
    top = slope(hd) + 0.012
    p.box((cx, 0.0, top + 0.016), (0.054, 0.2, 0.026), "beige")                                          # its grip
    for sy in (-1, 1):                                                                                  # its ear and mouth pieces
        p.box((cx, sy * 0.085, top + 0.02), (0.06, 0.05, 0.04), "beige")
    for a_, b_ in zip(cord, cord[1:]):
        p.cyl(a_, b_, 0.0032, "black", n=5, caps=False)


def coil(a, b, turns, r):
    """A coiled cord's points from `a` to `b`, `turns` loops of radius `r` round the line between."""
    a, b = Vector(a), Vector(b); d = (b - a); u = d.normalized()
    side = u.cross(Vector((0, 0, 1))) if abs(u.z) < 0.9 else u.cross(Vector((1, 0, 0))); side.normalize(); up = u.cross(side)
    n = turns * 8
    return [tuple(a + d * (k / n) + (side * math.cos(k * math.pi / 4) + up * math.sin(k * math.pi / 4)) * r) for k in range(n + 1)]


p = Part()                                                                                              # desk phone
cx = -PH["w"] / 2 + 0.034
phone(p, coil((cx, -PH["d"] / 2 - 0.004, slope(-PH["d"] / 2) + 0.03), (cx - 0.09, -PH["d"] / 2 - 0.07, 0.008), 14, 0.008))
PROPS.append(p.done("desk_phone", round_=(0.005, 2)))
p = Part()                                                                                              # wall phone, on its bracket
phone(p, [])
# (Turned so its foot lies on the wall: its top toward the room (-y), its front down; the bracket between.)
bmesh.ops.rotate(p.bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, "X"), verts=p.bm.verts)
bmesh.ops.translate(p.bm, vec=(0, -0.016, 0), verts=p.bm.verts)
p.box((0, -0.008, 0.0), (PH["w"] * 0.6, 0.016, PH["d"] * 0.6), "metal")                                 # the bracket
end = Vector((cx, -0.016 - (slope(-PH["d"] / 2) + 0.03), -PH["d"] / 2 - 0.004))                     # the handset's lower end
for a_, b_ in zip(*(lambda c: (c, c[1:]))(coil(tuple(end), tuple(end + Vector((0.01, -0.03, -0.2))), 12, 0.009))):
    p.cyl(a_, b_, 0.0032, "black", n=5, caps=False)
PROPS.append(p.done("wall_phone", round_=(0.005, 2)))
p = Part()
for k, (cx, cy, rz, cell) in enumerate(((0.0, 0.0, 0.05, "paper_a"), (0.17, 0.05, -0.12, "paper_b"), (0.08, -0.12, 0.22, "paper_a"))):
    c, s = math.cos(rz), math.sin(rz); z = 0.0006 * (k + 1)
    corners = [(cx + x * c - y * s, cy + x * s + y * c, z) for (x, y) in ((-0.105, -0.1485), (0.105, -0.1485), (0.105, 0.1485), (-0.105, 0.1485))]
    p.plane(corners, cell, toward=(0, 0, 1))
PROPS.append(p.done("papers", bevel=False))

# ---------------------------------------------------------------- the bin, the railing, the plates
p = Part()
p.cyl((0, 0, 0), (0, 0, 0.36), 0.12, "black", n=20, r2=0.15, caps=False)
p.cyl((0, 0, 0.01), (0, 0, 0.36), 0.115, "black", n=20, r2=0.145, caps=False)
p.cyl((0, 0, 0.0), (0, 0, 0.012), 0.12, "black", n=20)
PROPS.append(p.done("bin"))
p = Part()
p.cyl((0, 0, 1.0), (3.0, 0, 1.0), 0.024, "steel", n=12)
p.cyl((0, 0, 0.5), (3.0, 0, 0.5), 0.014, "steel", n=10)
for x in (0.02, 1.5, 2.98):
    p.cyl((x, 0, 0), (x, 0, 1.0), 0.02, "steel", n=10)
    p.cyl((x, 0, 0), (x, 0, 0.012), 0.045, "steel", n=12)                                            # its foot plate
PROPS.append(p.done("gallery_railing"))
for letter in ("e", "t"):
    p = Part()
    p.box((0, -0.004, 0), (0.45, 0.008, 0.10), "metal", fit_front=f"plate_{letter}")
    PROPS.append(p.done(f"display_plate_{letter}"))

# ---------------------------------------------------------------- the grey steel desk and the shelving
DK = {"w": 0.9, "d": 0.6, "h": 0.75}
p = Part()                                                                                              # desk: origin on the floor under its middle
p.box((0, 0, DK["h"] - 0.015), (DK["w"], DK["d"], 0.03), "metal")                                     # the top
p.box((DK["w"] / 2 - 0.2, 0.0, (DK["h"] - 0.03) / 2), (0.38, DK["d"] - 0.04, DK["h"] - 0.03), "metal")  # the drawers' pedestal
for k in range(3):                                                                                     # its drawers' handles
    p.box((DK["w"] / 2 - 0.2, -DK["d"] / 2 + 0.014, 0.16 + k * 0.2), (0.12, 0.012, 0.015), "black")
for sy in (-1, 1):
    p.box((-DK["w"] / 2 + 0.03, sy * (DK["d"] / 2 - 0.03), (DK["h"] - 0.03) / 2), (0.04, 0.04, DK["h"] - 0.03), "metal")
p.box((-DK["w"] / 2 + 0.03, 0, 0.12), (0.03, DK["d"] - 0.08, 0.03), "metal")
PROPS.append(p.done("desk", round_=(0.01, 3)))                                                       # (its edges' highlight a few px wide from the gallery)
SH = {"w": 0.9, "d": 0.4, "h": 1.8, "shelves": 5}
p = Part()                                                                                              # shelving: origin on the floor at its back's middle
for sx in (-1, 1):
    for back in (True, False):
        p.box((sx * (SH["w"] / 2 - 0.015), -0.015 if back else -SH["d"] + 0.015, SH["h"] / 2), (0.03, 0.03, SH["h"]), "metal")
for k in range(SH["shelves"]):
    p.box((0, -SH["d"] / 2, 0.08 + k * 0.42), (SH["w"] - 0.02, SH["d"] - 0.02, 0.02), "metal")
rng = random.Random(7)
for k in range(SH["shelves"] - 1):                                                                     # binders and boxes on the shelves
    z, x = 0.09 + k * 0.42, -SH["w"] / 2 + 0.05
    while x < SH["w"] / 2 - 0.12:
        if rng.random() < 0.15:
            x += 0.12; continue
        w_, h_ = rng.choice((0.05, 0.06, 0.075)), rng.uniform(0.25, 0.31)
        p.box((x + w_ / 2, -SH["d"] / 2 + 0.03, z + h_ / 2), (w_ - 0.004, 0.28, h_), rng.choice(("black", "black", "green", "beige", "steel")))
        x += w_
PROPS.append(p.done("shelving", bevel=False))

# ---------------------------------------------------------------- the York round: cabinets, clipboards, troughs, the board
CB = {"w": 0.9, "d": 0.5, "h": 0.8, "plinth": 0.08}
p = Part()                                                                                              # cabinet
p.box((0, -CB["d"] / 2 + 0.03, CB["plinth"] / 2), (CB["w"] - 0.04, CB["d"] - 0.06, CB["plinth"]), "black")      # its recessed plinth
p.box((0, -CB["d"] / 2, CB["plinth"] + (CB["h"] - CB["plinth"]) / 2), (CB["w"], CB["d"], CB["h"] - CB["plinth"] - 0.025), "wood")
p.box((0, -CB["d"] / 2 - 0.01, CB["h"] - 0.0125), (CB["w"] + 0.02, CB["d"] + 0.02, 0.025), "wood")             # its top
for sx in (-1, 1):                                                                                      # two doors and their handles
    p.box((sx * CB["w"] / 4, -CB["d"] - 0.009, CB["plinth"] + (CB["h"] - CB["plinth"] - 0.03) / 2), (CB["w"] / 2 - 0.008, 0.018, CB["h"] - CB["plinth"] - 0.05), "wood")
    p.box((sx * 0.05, -CB["d"] - 0.03, CB["h"] - 0.17), (0.014, 0.02, 0.09), "metal")
PROPS.append(p.done("cabinet"))
CL = {"w": 0.9, "h": 0.86, "board": (0.25, 0.34)}
p = Part()                                                                                              # clipboards on their panel
p.box((0, -0.006, CL["h"] / 2), (CL["w"], 0.012, CL["h"]), "steel")
for row in range(2):
    for k, sx in enumerate((-1, 1)):
        bw, bh = CL["board"]; cx, cz = sx * 0.215, 0.04 + bh / 2 + row * (bh + 0.07)
        p.box((cx, -0.016, cz), (bw, 0.006, bh), "wood")                                                 # the hardboard
        p.plane([(cx - bw / 2 + 0.012, -0.0195, cz - bh / 2 + 0.012), (cx + bw / 2 - 0.012, -0.0195, cz - bh / 2 + 0.012),
                 (cx + bw / 2 - 0.012, -0.0195, cz + bh / 2 - 0.05), (cx - bw / 2 + 0.012, -0.0195, cz + bh / 2 - 0.05)],
                ("form_pink", "form_white")[(row + k) % 2], toward=(0, -1, 0))
        p.box((cx, -0.024, cz + bh / 2 - 0.03), (0.11, 0.014, 0.04), "metal")                           # the clip
PROPS.append(p.done("clipboards", bevel=False))
TR = {"l": 1.5, "w": 0.3, "d": 0.12, "drop": 1.3}              # hung 1.3 m under the models' 5.6 m ceiling: over the gallery's view of the screen
p = Part()                                                                                              # the trough's body and rods
z0 = -TR["drop"]
p.box((0, 0, z0 - 0.01), (TR["l"], TR["w"], 0.02), "steel")                                           # its top
for sy in (-1, 1):
    p.box((0, sy * (TR["w"] / 2 - 0.01), z0 - TR["d"] / 2), (TR["l"], 0.02, TR["d"]), "steel", rx=sy * math.radians(8))
for sx in (-1, 1):
    p.box((sx * (TR["l"] / 2 - 0.01), 0, z0 - TR["d"] / 2), (0.02, TR["w"], TR["d"]), "steel")
    p.cyl((sx * TR["l"] * 0.35, 0, 0), (sx * TR["l"] * 0.35, 0, z0), 0.008, "metal", n=6)
    p.cyl((sx * TR["l"] * 0.35, 0, -0.005), (sx * TR["l"] * 0.35, 0, 0), 0.035, "metal", n=10)          # its ceiling rose
PROPS.append(p.done("fluorescent_trough"))
p = Part()                                                                                              # its opal prism cover
# (Hanging below the body, its sloped sides lit: the gallery, above and beside the troughs, sees them glow, not only a
# flat cover facing the floor. Its bottom face first: the bake and the live light read its first normal as its facing.)
bm = p.bm
zt, zb, xt, xb, yt, yb = z0 - TR["d"] + 0.004, z0 - TR["d"] - 0.085, TR["l"] / 2 - 0.02, TR["l"] / 2 - 0.05, TR["w"] / 2 - 0.02, 0.07
V = [bm.verts.new(q) for q in ((-xb, -yb, zb), (xb, -yb, zb), (xb, yb, zb), (-xb, yb, zb), (-xt, -yt, zt), (xt, -yt, zt), (xt, yt, zt), (-xt, yt, zt))]
F = [bm.faces.new([V[i] for i in q]) for q in ((0, 3, 2, 1), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7), (4, 5, 6, 7))]
p.tag(F, "diffuser")
PROPS.append(p.done("fluorescent_trough_diffuser", slots=("lamp",), bevel=False))
YB = {"w": 4.1, "h": 2.56, "bar": 0.08, "t": 0.1, "stile": 0.16}   # stile: the right-hand one, wide enough for its phone (opsRoom.ts)
p = Part()                                                                                              # the York board's frame
# (One clear pane, no middle mullion and no transom: the owner, 2026-12-18. The right-hand stile wider: the phone hangs
# on it, as at York.)
for (cx, cz, sx, sz) in ((0, YB["bar"] / 2, YB["w"], YB["bar"]), (0, YB["h"] - YB["bar"] / 2, YB["w"], YB["bar"]),
                         (-YB["w"] / 2 + YB["bar"] / 2, YB["h"] / 2, YB["bar"], YB["h"]), (YB["w"] / 2 - YB["stile"] / 2, YB["h"] / 2, YB["stile"], YB["h"])):
    p.box((cx, -YB["t"] / 2, cz), (sx, YB["t"], sz), "steel")
rail = YB["w"] - 0.4                                                                                    # the wooden ledge rail, on brackets
p.box((0, -YB["t"] - 0.07, 0.32), (rail, 0.05, 0.045), "wood")
for bx in (-0.375, -0.125, 0.125, 0.375):
    p.box((bx * rail, -YB["t"] - 0.035, 0.32), (0.02, 0.07, 0.03), "metal")
PROPS.append(p.done("york_board"))
p = Part()
yb, x0, x1 = -YB["t"] / 2, -YB["w"] / 2 + YB["bar"], YB["w"] / 2 - YB["stile"]                     # the pane between the stiles
p.plane([(x0, yb, YB["bar"]), (x1, yb, YB["bar"]), (x1, yb, YB["h"] - YB["bar"]), (x0, yb, YB["h"] - YB["bar"])], "plot", toward=(0, -1, 0))
o = p.done("york_board_map", slots=("yorkmap",), bevel=False)
uvl = o.data.uv_layers["UVMap"].data
for poly in o.data.polygons:                                                                            # UV 0..1 over the whole board
    for li in poly.loop_indices:
        co = o.data.vertices[o.data.loops[li].vertex_index].co
        uvl[li].uv = ((co.x - x0) / (x1 - x0), (co.z - YB["bar"]) / (YB["h"] - 2 * YB["bar"]))
PROPS.append(o)

# ---------------------------------------------------------------- the frame turned to glTF's (front +Z), UV2, export
# (Each prop was built with its front toward Blender's -Y, glTF's +Z: the exporter's Y-up turn does the rest.)
for o in PROPS:
    me = o.data
    # the bin's inner wall and the screens' fabric seen from inside / behind: their faces kept single-sided as they are
    me.uv_layers.new(name="lightmap")
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    me.uv_layers.active = me.uv_layers["lightmap"]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.006, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    me.uv_layers.active = me.uv_layers["UVMap"]; me.uv_layers["UVMap"].active_render = True
    o["about"] = "ops room P5 prop (assets/room/README.md): UV1 the props atlas ops-props_*, UV2 `lightmap` alone in 0..1"
tris = {o.name: sum(len(p_.vertices) - 2 for p_ in o.data.polygons) for o in PROPS}
root = bpy.data.objects.new("ops_props", None); col.objects.link(root)
for o in PROPS:
    o.parent = root
GLB = os.path.join(OUT, "ops-props.glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="PLACEHOLDER", export_texcoords=True, export_normals=True, export_extras=True,
                          export_animations=False)


def finish(path):
    """The materials: `props` on the atlas beside the file, `screen` and `whiteboard` plain; each primitive on its own."""
    b = open(path, "rb").read(); jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": f"ops-props_{k}.png"} for k in ("albedo", "normal", "orm")] + [{"uri": "york-map.png"}]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(4)]
    g["materials"] = [
        {"name": "props", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 1.0, "metallicRoughnessTexture": {"index": 2}},
         "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}},
        {"name": "screen", "pbrMetallicRoughness": {"baseColorFactor": [0.80, 0.79, 0.75, 1], "metallicFactor": 0.0, "roughnessFactor": 0.95}},
        {"name": "whiteboard", "pbrMetallicRoughness": {"baseColorFactor": [0.86, 0.86, 0.84, 1], "metallicFactor": 0.0, "roughnessFactor": 0.15}},
        {"name": "yorkmap", "pbrMetallicRoughness": {"baseColorTexture": {"index": 3}, "metallicFactor": 0.0, "roughnessFactor": 0.2},
         "emissiveTexture": {"index": 3}, "emissiveFactor": [1, 1, 1]},
        {"name": "lamp", "pbrMetallicRoughness": {"baseColorFactor": [0.95, 0.94, 0.9, 1], "metallicFactor": 0.0, "roughnessFactor": 0.6},
         "emissiveFactor": [1, 0.97, 0.9]},
    ]
    for me in g["meshes"]:
        for p_ in me["primitives"]:
            n_ = me["name"]
            p_["material"] = (1 if n_.startswith("roller_screen_fabric") else 2 if n_.startswith("whiteboard_face") else 3 if n_.startswith("york_board_map")
                              else 4 if n_.startswith("fluorescent_trough_diffuser") else 0)
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "ops-props.blend"), compress=True, relative_remap=True)
print("written", GLB, json.dumps(tris), "total", sum(tris.values()))
