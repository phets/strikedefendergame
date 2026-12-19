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
    "diffuser": (1536, 256, 256, 256), "gloss_black": (1792, 256, 256, 256),
    "tote": (1024, 512, 512, 512), "roster": (1536, 512, 256, 256), "clock": (1792, 512, 256, 256), "sign": (1536, 768, 512, 128),
    "telex": (1024, 1024, 256, 512), "red": (1280, 1024, 256, 256), "coat": (1536, 1024, 256, 256), "ceramic": (1792, 1024, 256, 256),
    "galv": (1280, 1280, 256, 256), "felt": (0, 1280, 512, 256),
    "coffee": (512, 1280, 128, 128), "brushed": (640, 1280, 128, 128), "ash": (768, 1280, 128, 128),
    "brass": (896, 1280, 128, 128), "shade_green": (896, 1408, 128, 128), "cork": (1536, 1536, 512, 384),
    "deck_panel": (1536, 1920, 512, 128), "mon_strip": (0, 1880, 512, 64), "mon_plate": (512, 1880, 192, 48), "recess": (704, 1880, 32, 32),
}
# (The worn twins of the cells bevelled props are made of: a bevel's faces sample `<cell>_e`, chipped paint, worn
# varnish or scuffed plastic, painted by props_atlas.py from the cell itself: the AAA pass, 2026-12-19.)
WEAR = ("steel", "metal", "wood", "black", "green", "red", "beige", "orange", "galv", "brushed", "gloss_black", "ceramic")
CELL.update({f"{n}_e": (128 * k, 1536, 128, 128) for k, n in enumerate(WEAR)})
# (The labels' cells: real period text, painted by props_atlas.py, their places in prop_labels.json.)
CELL.update({k: tuple(v) for k, v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "prop_labels.json")))["cells"].items()})
CELLS = list(CELL)
INSET = 6                                                  # px kept clear inside a cell's edge (filtering, mips)
BEVEL = {"offset": 0.004, "segments": 2}                  # small props; furniture asks more (done round_): the AAA pass, 2026-12-19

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
material("phone_lamp", (0.45, 0.05, 0.04), 0.4, False); material("felt", (0.05, 0.08, 0.2), 1.0, False); material("tv_screen", (0.05, 0.06, 0.06), 0.12, False)
material("contact", (0, 0, 0), 1.0, False); material("lamp_bulb", (1.0, 0.85, 0.6), 0.4, False)


class Part:
    """Faces of one prop, each on an atlas cell (`cell` layer) and fitted to it whole (`fit`) or projected; the
    material slot per face (0 props, 1 screen, 2 whiteboard)."""

    def __init__(self):
        self.bm = bmesh.new()
        self.cell = self.bm.faces.layers.int.new("cell"); self.fit = self.bm.faces.layers.int.new("fit")
        self.square = self.bm.faces.layers.int.new("square")          # a quad sheet fitted by its own corners, any turn
        self.corner_st = {}
        self.flat = self.bm.faces.layers.int.new("flat")              # a lone face: its winding is its facing, kept
        self.edge = self.bm.faces.layers.int.new("edge")              # a bevel's face: its cell's worn twin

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

    def plane(self, corners, cell, slot=0, fit=True, toward=None, square=False):
        """A lone face (a picture, a sheet, the screen's fabric), counter-clockwise seen from where it shows; with
        `toward`, turned to face that direction whatever its corners' order. With `square` (a quad turned off the axes,
        a sheet on a turned clipboard), its corners take the cell's corners in order: bottom left, bottom right, top
        right, top left, so the drawing sits square on it."""
        vs = [self.bm.verts.new(p) for p in corners]
        f = self.bm.faces.new(vs)
        if square:
            f[self.square] = 1
            self.corner_st.update({v: st for v, st in zip(vs, ((0, 0), (1, 0), (1, 1), (0, 1)))})
        f.normal_update()
        if toward is not None and f.normal.dot(Vector(toward)) < 0:
            f.normal_flip()
        f[self.flat] = 1
        return self.tag([f], cell, fit=fit, slot=slot)

    def done(self, name, slots=("props",), bevel=True, round_=None, sharp=40):
        """The prop's mesh: its closed parts' normals made outward (its lone faces keep theirs), its hard edges rounded
        by `round_` (offset, segments; BEVEL's by default), its atlas UVs."""
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if not f[self.flat]])
        off, seg = round_ or (BEVEL["offset"], BEVEL["segments"])
        if bevel:
            edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(40)
                     and all(f[self.fit] == 0 for f in e.link_faces)]
            made = bmesh.ops.bevel(bm, geom=edges, offset=off, segments=seg, affect="EDGES", clamp_overlap=True)
            for f in made["faces"]:
                f[self.edge] = 1
        uv = bm.loops.layers.uv.new("UVMap")
        lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)]); hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
        ext = hi - lo
        for f in bm.faces:
            cn = CELLS[f[self.cell]]
            x, y, w, h = CELL[f"{cn}_e"] if f[self.edge] and f"{cn}_e" in CELL else CELL[cn]
            n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); u_ax, v_ax = [i for i in range(3) if i != ax]
            if ax == 2:
                u_ax, v_ax = 0, 1
            if f[self.fit]:
                # the face's own box in its plane onto the whole cell (a drawn picture), mirrored as its normal faces
                fl = [min(l.vert.co[i] for l in f.loops) for i in range(3)]; fh = [max(l.vert.co[i] for l in f.loops) for i in range(3)]
                flip = (n[ax] > 0) if ax == 1 else (n[ax] < 0)
                for l in f.loops:
                    s_ = (l.vert.co[u_ax] - fl[u_ax]) / max(1e-6, fh[u_ax] - fl[u_ax]); t_ = (l.vert.co[v_ax] - fl[v_ax]) / max(1e-6, fh[v_ax] - fl[v_ax])
                    if f[self.square]:
                        s_, t_ = self.corner_st[l.vert]
                    elif flip:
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
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(sharp))
        o = bpy.data.objects.new(name, me); col.objects.link(o)
        if bevel:
            # (Weighted normals: the flats stay flat, the bevels' rounding carries the shading, so an edge catches the
            # light from the gallery; applied at the export.)
            wn = o.modifiers.new("weighted", "WEIGHTED_NORMAL"); wn.keep_sharp = True; wn.weight = 50
        return o


def loft(p, rings, cell, caps=True, closed=False):
    """A skin through `rings` (each a list of points, all the same length, in order round): quads between each ring and
    the next (and the last and the first, `closed`), its ends capped (`caps`)."""
    R = [[p.bm.verts.new(q) for q in r] for r in rings]; n = len(R[0]); fs = []
    for a, b in list(zip(R, R[1:])) + ([(R[-1], R[0])] if closed else []):
        fs += [p.bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]]) for i in range(n)]
    if caps and not closed:
        fs += [p.bm.faces.new(R[0][::-1]), p.bm.faces.new(R[-1])]
    return p.tag(fs, cell)


def slab(p, top, off, cell):
    """A closed slab: the grid `top` (rows of points) and the same grid moved by `off`, joined round its border."""
    T = [[p.bm.verts.new(q) for q in r] for r in top]
    B = [[p.bm.verts.new((q[0] + off[0], q[1] + off[1], q[2] + off[2])) for q in r] for r in top]
    R, C = len(top), len(top[0]); fs = []
    for G in (T, B):
        fs += [p.bm.faces.new([G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]]) for j in range(R - 1) for i in range(C - 1)]
    rim = [T[0][i] for i in range(C)] + [T[j][-1] for j in range(1, R)] + [T[-1][i] for i in range(C - 2, -1, -1)] + [T[j][0] for j in range(R - 2, 0, -1)]
    rimB = [B[0][i] for i in range(C)] + [B[j][-1] for j in range(1, R)] + [B[-1][i] for i in range(C - 2, -1, -1)] + [B[j][0] for j in range(R - 2, 0, -1)]
    fs += [p.bm.faces.new([rim[i], rim[(i + 1) % len(rim)], rimB[(i + 1) % len(rim)], rimB[i]]) for i in range(len(rim))]
    return p.tag(fs, cell)


def lin(a, b, n):
    return [a + (b - a) * k / (n - 1) for k in range(n)]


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
PROPS.append(p.done("chair_orange", round_=(0.008, 3)))

# ---------------------------------------------------------------- the green office chair (the "AAA" polish, 2026-12-19:
# a dished seat with a rolled front, a curved backrest with a lumbar swell on a black shell, T-arms, twin-wheel castors)
p = Part()
p.cyl((0, 0, 0.05), (0, 0, 0.1), 0.045, "black", n=14)                                                 # the base's hub
for k in range(5):                                                                                     # the five-star base
    a_ = 2 * math.pi * k / 5
    end = (0.3 * math.sin(a_), 0.3 * math.cos(a_), 0.06)
    p.box((end[0] / 2, end[1] / 2, 0.07), (0.045, 0.3, 0.03), "black", rz=-a_, rx=0.0)
    p.box((end[0], end[1], 0.058), (0.05, 0.05, 0.02), "black", rz=-a_)                                # its castor's hood
    for d_ in (-0.013, 0.013):                                                                          # its twin wheels
        p.cyl((end[0] + d_ - 0.006, end[1], 0.024), (end[0] + d_ + 0.006, end[1], 0.024), 0.024, "black", n=10)
p.cyl((0, 0, 0.1), (0, 0, 0.3), 0.032, "black", n=12)                                                 # the column's shroud
p.cyl((0, 0, 0.3), (0, 0, 0.40), 0.022, "metal", n=12)                                                # the gas column
p.box((0, 0, 0.405), (0.22, 0.22, 0.04), "black")                                                      # the tilt mechanism
p.box((0.13, -0.05, 0.4), (0.1, 0.015, 0.015), "black")                                               # its lever
W2, D2 = 0.235, 0.23                                                                                    # the seat: dished, its front rolled down
slab(p, [[(x, y, 0.49 - 0.012 * (1 - (x / W2) ** 2) * (1 - (y / D2) ** 2) - (0.028 if j == 0 else 0.008 if j == 1 else 0))
          for x in lin(-W2, W2, 7)] for j, y in enumerate(lin(-D2, D2, 7))], (0, 0, -0.065), "green")
p.box((0, 0.17, 0.405), (0.06, 0.34, 0.02), "metal")                                                  # the back's arm under the seat
p.box((0, 0.345, 0.6), (0.06, 0.02, 0.36), "metal", rx=math.radians(-6))                              # and its stem
BW = 0.215                                                                                              # the backrest: curved round the sitter
back = [[(u * BW, 0.27 - 0.045 * u * u - 0.022 * math.exp(-((v - 0.3) / 0.22) ** 2) + 0.06 * v, 0.6 + v * 0.38)
         for u in lin(-1, 1, 7)] for v in lin(0, 1, 6)]
slab(p, back, (0, 0.05, 0), "green")
slab(p, [[(x * 0.96, y + 0.045, z) for (x, y, z) in r] for r in back], (0, 0.02, 0), "black")         # its black shell
for sx in (-1, 1):                                                                                      # the T-arms
    p.box((sx * 0.2, 0.04, 0.415), (0.12, 0.04, 0.02), "black")
    p.box((sx * 0.258, 0.04, 0.53), (0.022, 0.04, 0.24), "black")
    p.box((sx * 0.258, 0.02, 0.655), (0.06, 0.26, 0.028), "black")
PROPS.append(p.done("chair_green", round_=(0.008, 2), sharp=50))

# ---------------------------------------------------------------- the phones and the papers
# The owner's phone (2026-12-19; the lead's notes planning-room/york/phone-reference.png), modelled from the photo: a
# 1980s cream key-system desk phone (desk_phone) and the same phone on a wall bracket (wall_phone).
# - the body: a wedge on a dark plinth, thin at its front edge and rising steadily to its back, one sloped top, its
#   edges softly rounded; a slightly raised plateau on the slope at the back right, behind the keypad;
# - the handset: one long slab, its ends sloped and tapered, lying in a channel along the left side and following the
#   slope (its mouthpiece end flush with the front-left corner, the earpiece high at the back), a dark gap between it and
#   the body;
# - the keypad: a dark panel at the front right with 6 x 5 keys: the left three columns dark function keys
#   (L1, L2, L3, ICM, TRF), a column of red lamps, a column of dark keys (blank, the bell, CONF), the right three the cream 1-9, *, 0, #, and M, - and
#   R dark along the front; their tops carry the atlas's keypad cell by their place on the panel (PH_PANEL);
# - the cord: a thick round black coil, swept along a smooth line: off the left side in a loose loop on the desk, or
#   hanging in a loop under the wall phone.
PH = {"w": 0.21, "d": 0.27, "plinth": 0.008, "front": 0.018, "back": 0.069, "brk": (0.045, 0.066), "chan": 0.072, "drop": 0.0, "gap": 0.004}
PH_PANEL = {"x0": -0.034, "x1": 0.088, "y0": -0.098, "y1": 0.008, "cols": 6, "rows": 5, "key": 0.0155, "lamp": 0.0065, "up": 0.0012}
PH_HANDSET = {"w": 0.062, "t": 0.032, "black": 0.01, "lift": 0.006, "taper": (0.036, 0.045), "inset": (0.012, 0.016), "chamfer": 0.022}
PH_CORD = {"coil": 0.0072, "wire": 0.0026, "pitch": 0.0062, "sides": 6, "segs": 9}


def ph_top(y):
    """The body's top's height at depth `y` (its front -d/2 to its back +d/2): the side's profile a pentagon (the
    owner, 2026-12-19): the front lip, a gentle slope over the keypad to its break (PH brk), a flatter rise over the
    raised back to the back face."""
    hd, (yb, zb) = PH["d"] / 2, PH["brk"]
    if y <= yb:
        return PH["front"] + (y + hd) / (yb + hd) * (zb - PH["front"])
    return zb + (y - yb) / (hd - yb) * (PH["back"] - zb)


def ph_wedge(p, x0, x1, lower, cell="beige"):
    """The body from x0 to x1: its side's pentagon (the base, the front lip, the slope to the break, the raised back,
    the back face) extruded across, its top `lower` under the profile, on the plinth."""
    bm, hd, z0, yb = p.bm, PH["d"] / 2, PH["plinth"], PH["brk"][0]
    prof = [(-hd, z0), (-hd, ph_top(-hd) - lower), (yb, ph_top(yb) - lower), (hd, ph_top(hd) - lower), (hd, z0)]
    L = [bm.verts.new((x0, y, z)) for (y, z) in prof]; R = [bm.verts.new((x1, y, z)) for (y, z) in prof]
    fs = [bm.faces.new(L[::-1]), bm.faces.new(R)]
    for i in range(5):
        j = (i + 1) % 5
        fs.append(bm.faces.new([L[i], L[j], R[j], R[i]]))
    return p.tag(fs, cell)


def ph_slab_on_slope(p, x0, x1, y0, y1, lift, thick, cell, keys_cell=None):
    """A box lying on the slope: x0..x1 across, y0..y1 along, its foot `lift` over the slope, `thick` high."""
    bm = p.bm
    lo = [(x0, y0, ph_top(y0) + lift), (x1, y0, ph_top(y0) + lift), (x1, y1, ph_top(y1) + lift), (x0, y1, ph_top(y1) + lift)]
    hi = [(x, y, z + thick) for (x, y, z) in lo]
    vs = [bm.verts.new(q) for q in lo + hi]
    fs = [bm.faces.new([vs[i] for i in q]) for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))]
    p.tag(fs, cell)
    if keys_cell:
        p.tag([fs[1]], keys_cell)                                    # its top: the keypad's cell, by its place (ph_keypad_uv)
    return fs


def ph_body(p):
    """The phone's body, plateau, keypad and handset into part `p` (desk frame: its foot at z 0, its front -y)."""
    hw, hd = PH["w"] / 2, PH["d"] / 2
    p.box((0, 0, PH["plinth"] / 2), (PH["w"] - 0.008, PH["d"] - 0.008, PH["plinth"]), "black")         # the dark plinth
    ph_wedge(p, -hw, hw, 0.0)                                                                          # the body
    K = PH_PANEL                                                                                       # the keypad's panel
    ph_slab_on_slope(p, K["x0"], K["x1"], K["y0"], K["y1"], -0.0015, 0.0025, "gloss_black", keys_cell="keypad")
    # (Six columns, as on the owner's phone: the line keys, a column of red lamps, a column of dark keys (blank, the
    # bell, CONF), and the three of the cream digits; rows from the front: TRF, lamp, CONF, M, -, R first.)
    px, py = (K["x1"] - K["x0"]) / K["cols"], (K["y1"] - K["y0"]) / K["rows"]
    for col in range(K["cols"]):
        for row in range(K["rows"]):
            cream = col >= 3 and row >= 1
            size = K["lamp"] if col == 1 else K["key"]                   # (the lamps: small windows, not keys)
            cx, cy = K["x0"] + (col + 0.5) * px, K["y0"] + (row + 0.5) * py
            ph_slab_on_slope(p, cx - size / 2, cx + size / 2, cy - size * 0.42, cy + size * 0.42, 0.001, K["up"] * (0.5 if col == 1 else 1),
                             "beige" if cream else "gloss_black", keys_cell="keypad")
    H = PH_HANDSET                                                                                     # the handset
    # (Its own piece, standing a little proud of the body (the owner, 2026-12-19): bent at the body's break with the same
    # angle, so it follows the steep slope and then the flat back at an even height over them; its shell two halves,
    # the cream one outside on top, the black one underneath, seen as a dark band along its side.)
    bm, x0, x1 = p.bm, -hw + 0.003, -hw + 0.003 + H["w"]
    y0, y1, a, b = -hd + H["inset"][0], hd - H["inset"][1], H["taper"][0], H["taper"][1]                  # (inside the body's footprint)
    yb = PH["brk"][0]
    base = lambda y: ph_top(y) + H["lift"]                                                             # its underside: the top's own bend
    hb, t = H["black"], H["t"]
    end = lambda z: (y0 + a * z / t, y1 - b * z / t)                                                    # its tapered ends at height z
    for (lo, hi, cell) in ((0.0, hb, "gloss_black"), (hb, t, "beige")):                                 # (its black half near-black)
        (f0, b0), (f1, b1) = end(lo), end(hi)
        prof = [(f0, lo), (yb, lo), (b0, lo), (b1, hi), (yb, hi), (f1, hi)]                             # its side: bent at the break
        # (Its inner top edge, toward the keypad, cut away in a broad slanted face (the owner's outline, 2026-12-19): the
        # cream half's inner side leans in by H chamfer at its top.)
        cut = lambda z: H["chamfer"] * max(0.0, z - hb) / (t - hb)
        L = [bm.verts.new((x0, y, base(y) + z)) for (y, z) in prof]; R = [bm.verts.new((x1 - cut(z), y, base(y) + z)) for (y, z) in prof]
        fs = [bm.faces.new(L[::-1]), bm.faces.new(R)] + [bm.faces.new([L[i], L[(i + 1) % 6], R[(i + 1) % 6], R[i]]) for i in range(6)]
        p.tag(fs, cell)
        p.tag([fs[2 + 2], fs[2 + 5]], "beige")                           # (its end caps cream: the black half shows only along its sides)
    return (x0 + x1) / 2, y0 + 0.01, base(y0) + H["black"] * 0.6                                        # the handset's front end


def ph_cord(p, line):
    """A thick coiled cord in part `p` round the smooth line through `line` (points): a swept round tube."""
    C, pts = PH_CORD, [Vector(q) for q in line]
    # (The line smoothed: Catmull-Rom through its points, then walked at even steps.)
    sm = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
        for k in range(12):
            t = k / 12
            sm.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    sm.append(pts[-1])
    length = sum((b - a).length for a, b in zip(sm, sm[1:]))
    n = max(2, int(length / C["pitch"] * C["segs"]))
    def at(s):
        """The smoothed line's point and direction `s` of its length along."""
        left = s * length
        for a, b in zip(sm, sm[1:]):
            l = (b - a).length
            if left <= l or b is sm[-1]:
                return a + (b - a) * (left / max(l, 1e-9)), (b - a).normalized()
            left -= l
    bm, rings, side = p.bm, [], None
    for i in range(n + 1):
        c, tng = at(i / n)
        side = (tng.cross(Vector((0, 0, 1))) if side is None else side - tng * side.dot(tng)).normalized() if tng.length > 0 else side
        if side.length < 1e-6:
            side = tng.cross(Vector((1, 0, 0))).normalized()
        up = tng.cross(side)
        ang = i / C["segs"] * 2 * math.pi
        cc = c + (side * math.cos(ang) + up * math.sin(ang)) * C["coil"]                                # the coil's wire's middle
        # (The wire's ring: round the wire's own direction, the coil's tangent.)
        wd = (tng * (C["pitch"] / (2 * math.pi)) + (-side * math.sin(ang) + up * math.cos(ang)) * C["coil"]).normalized()
        u_ = (cc - c).normalized(); v_ = wd.cross(u_)
        rings.append([bm.verts.new(cc + (u_ * math.cos(j / C["sides"] * 2 * math.pi) + v_ * math.sin(j / C["sides"] * 2 * math.pi)) * C["wire"]) for j in range(C["sides"])])
    fs = []
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(C["sides"]):
            fs.append(bm.faces.new([r0[j], r0[(j + 1) % C["sides"]], r1[(j + 1) % C["sides"]], r1[j]]))
    p.tag(fs, "gloss_black", fit=True)                               # (fit: kept out of the rounding, a glossy black)


def ph_lamp(o, from_desk=lambda co: Vector(co), turn=Matrix.Identity(3)):
    """The phone `o`'s top red line-lamp window as a child node `phone_lamp` of its own (its own small mesh and its own
    material, `phone_lamp`), for the code to blink (the ALIVE round, 2026-12-19): the lamp column's back row, just
    over its key's top (`from_desk`: a desk-frame place to the phone's own frame, `turn` its turn)."""
    K = PH_PANEL
    px, py = (K["x1"] - K["x0"]) / K["cols"], (K["y1"] - K["y0"]) / K["rows"]
    cx, cy = K["x0"] + 1.5 * px, K["y0"] + (K["rows"] - 0.5) * py
    at = (cx, cy, ph_top(cy) + 0.001 + K["up"] * 0.5 + 0.0004)
    q = Part()
    q.box((0, 0, 0), (K["lamp"], K["lamp"] * 0.84, 0.0008), "red")
    lo = q.done("phone_lamp", slots=("phone_lamp",), bevel=False)
    bmesh_turn = turn.to_4x4()
    lo.data.transform(bmesh_turn)                                                                     # (its face toward the phone's front)
    lo.parent = o; lo.location = from_desk(at)
    return lo


def ph_keypad_uv(o, to_desk=lambda co: co):
    """The keypad's faces (tagged with its cell) given the cell by their place on the panel: the panel's and the keys'
    tops show the drawn keys and lamps where they stand (`to_desk`: a vertex's place back in the desk frame)."""
    x, y, w, h = CELL["keypad"]
    u0, u1, v0, v1 = x / A, (x + w) / A, 1 - (y + h) / A, 1 - y / A
    K, uv = PH_PANEL, o.data.uv_layers["UVMap"].data
    for poly in o.data.polygons:
        us = [uv[li].uv for li in poly.loop_indices]
        if not all(u0 - 1e-4 <= q.x <= u1 + 1e-4 and v0 - 1e-4 <= q.y <= v1 + 1e-4 for q in us):
            continue
        for li in poly.loop_indices:
            co = to_desk(o.data.vertices[o.data.loops[li].vertex_index].co)
            s_ = min(1, max(0, (co.x - K["x0"]) / (K["x1"] - K["x0"]))); t_ = min(1, max(0, (co.y - K["y0"]) / (K["y1"] - K["y0"])))
            uv[li].uv = (u0 + (x * 0 + 2 + s_ * (w - 4)) / A, v0 + (2 + t_ * (h - 4)) / A)


p = Part()                                                                                              # desk phone
hx_, hy_, hz_ = ph_body(p)
hw_, hd_ = PH["w"] / 2, PH["d"] / 2
# (Off the handset's front end, down to the desk in front of the phone's left, a loose loop toward the front and
# round to the left, back in under the phone's left side.)
ph_cord(p, [(hx_, hy_ + 0.004, hz_), (hx_ - 0.006, hy_ - 0.03, 0.03), (hx_ - 0.02, hy_ - 0.07, 0.012), (hx_ - 0.07, hy_ - 0.13, 0.012),
            (hx_ - 0.14, hy_ - 0.11, 0.012), (hx_ - 0.16, hy_ - 0.03, 0.012), (hx_ - 0.12, hy_ + 0.04, 0.012), (-hw_ - 0.02, hy_ + 0.07, 0.012),
            (-hw_ + 0.004, hy_ + 0.08, 0.014)])
o_ = p.done("desk_phone", round_=(0.003, 2), sharp=10)                                                  # (its profile's break kept crisp)
ph_keypad_uv(o_)
PROPS.append(o_)
ph_lamp(o_)
p = Part()                                                                                              # wall phone, on its bracket
hx_, hy_, hz_ = ph_body(p)
# (In the desk frame the wall's down is -y and the room is +z: the cord hangs from the handset's lower end in a loop
# and comes back up into the base's lower edge.)
ph_cord(p, [(hx_, hy_ + 0.004, hz_), (hx_ - 0.004, hy_ - 0.04, hz_ + 0.012), (hx_ - 0.01, hy_ - 0.19, hz_ + 0.03), (hx_ - 0.03, hy_ - 0.32, hz_ + 0.03),
            (hx_ - 0.06, hy_ - 0.33, hz_ + 0.02), (-hw_ + 0.03, hy_ - 0.2, 0.025), (-hw_ + 0.035, hy_ - 0.05, 0.016), (-hw_ + 0.035, hy_ - 0.002, 0.012)])
# (Turned so its foot lies on the wall: its top toward the room (-y), its front edge down; the bracket between.)
TURN, SHIFT = Matrix.Rotation(math.radians(90), 3, "X"), Vector((0, -0.016, 0))
bmesh.ops.rotate(p.bm, cent=(0, 0, 0), matrix=TURN, verts=p.bm.verts)
bmesh.ops.translate(p.bm, vec=SHIFT, verts=p.bm.verts)
p.box((0, -0.008, 0.0), (PH["w"] * 0.6, 0.016, PH["d"] * 0.6), "metal")                                 # the bracket
o_ = p.done("wall_phone", round_=(0.003, 2), sharp=10)
ph_keypad_uv(o_, lambda co: TURN.inverted() @ (Vector(co) - SHIFT))
PROPS.append(o_)
ph_lamp(o_, lambda co: TURN @ Vector(co) + SHIFT, TURN)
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


def crumpled(p, c, r, seed):
    """A ball of crumpled paper at `c`, about `r` across its middle: a sphere's rings each dented at random."""
    rb = random.Random(seed); rings = []
    for j in range(1, 6):
        a = math.pi * j / 6; z_ = -math.cos(a) * r; rr = math.sin(a) * r
        rings.append([(c[0] + rr * (0.75 + 0.5 * rb.random()) * math.cos(2 * math.pi * k / 7 + j), c[1] + rr * (0.75 + 0.5 * rb.random()) * math.sin(2 * math.pi * k / 7 + j),
                       c[2] + r + z_ * (0.8 + 0.3 * rb.random())) for k in range(7)])
    loft(p, rings, "form_white")


# (The AAA pass, gap 8: the bin overflowing a little, two balls of paper missed it and lie by it on the floor.)
for k, (x_, y_, z_, r_) in enumerate(((0.02, 0.01, 0.33, 0.045), (-0.05, 0.03, 0.31, 0.04), (0.24, -0.08, 0, 0.04), (-0.2, -0.16, 0, 0.035))):
    crumpled(p, (x_, y_, z_), r_, 7 + k)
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
PROPS.append(p.done("desk", round_=(0.012, 3)))                                                       # (its edges' highlight a few px wide from the gallery)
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
PROPS.append(p.done("shelving", round_=(0.004, 2)))

# ---------------------------------------------------------------- the York round: cabinets, clipboards, troughs, the board
CB = {"w": 0.9, "d": 0.5, "h": 0.8, "plinth": 0.08}
p = Part()                                                                                              # cabinet
p.box((0, -CB["d"] / 2 + 0.03, CB["plinth"] / 2), (CB["w"] - 0.04, CB["d"] - 0.06, CB["plinth"]), "black")      # its recessed plinth
p.box((0, -CB["d"] / 2, CB["plinth"] + (CB["h"] - CB["plinth"]) / 2), (CB["w"], CB["d"], CB["h"] - CB["plinth"] - 0.025), "wood")
p.box((0, -CB["d"] / 2 - 0.01, CB["h"] - 0.0125), (CB["w"] + 0.02, CB["d"] + 0.02, 0.025), "wood")             # its top
for sx in (-1, 1):                                                                                      # two doors and their handles
    p.box((sx * CB["w"] / 4, -CB["d"] - 0.009, CB["plinth"] + (CB["h"] - CB["plinth"] - 0.03) / 2), (CB["w"] / 2 - 0.008, 0.018, CB["h"] - CB["plinth"] - 0.05), "wood")
    p.box((sx * 0.05, -CB["d"] - 0.03, CB["h"] - 0.17), (0.014, 0.02, 0.09), "metal")
PROPS.append(p.done("cabinet", round_=(0.008, 3)))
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
YB = {"w": 4.1, "h": 2.06, "bar": 0.08, "t": 0.1, "stile": 0.16, "foot": 0.95}  # (the glass shortened from the foot: the owner, 2026-12-19, "shrink the glass vertically raising the bottom"; its top kept)   # stile: the right-hand one, wide enough for its phone (opsRoom.ts)
p = Part()                                                                                              # the York board's frame
# (One clear pane, no middle mullion and no transom: the owner, 2026-12-18. The right-hand stile wider: the phone hangs
# on it, as at York.)
for (cx, cz, sx, sz) in ((0, YB["bar"] / 2, YB["w"], YB["bar"]), (0, YB["h"] - YB["bar"] / 2, YB["w"], YB["bar"]),
                         (-YB["w"] / 2 + YB["bar"] / 2, YB["h"] / 2, YB["bar"], YB["h"]), (YB["w"] / 2 - YB["stile"] / 2, YB["h"] / 2, YB["stile"], YB["h"])):
    p.box((cx, -YB["t"] / 2, cz), (sx, YB["t"], sz), "steel")
# (No ledge rail across the pane: the owner, 2026-12-19, "remove this wooden beam".)
# (On its own feet, the wall behind it moved back: the owner, 2026-12-19. Its outer stiles run down to the floor,
# YB foot under the frame (opsLayout.json board.foot), each on a splayed foot.)
for x_, sw in ((-YB["w"] / 2 + YB["bar"] / 2, YB["bar"]), (YB["w"] / 2 - YB["stile"] / 2, YB["stile"])):
    p.box((x_, -YB["t"] / 2, -YB["foot"] / 2), (min(sw, 0.1), YB["t"], YB["foot"]), "steel")
    p.box((x_, -YB["t"] / 2, -YB["foot"] + 0.02), (0.08, 0.62, 0.04), "metal")
# Its apron (the owner, 2026-12-19, the York photo: the glass stands on a closed cream panel): painted steel from the
# floor to the frame's foot between the outer stiles, flush with their front, so the gallery's look down through the
# pane's foot meets it, not the floor behind. (No wooden ledge on it: the owner removed that.)
x0_, x1_ = -YB["w"] / 2 + YB["bar"], YB["w"] / 2 - YB["stile"] / 2 - 0.05                            # (to the right leg, narrower than its stile)
p.box(((x0_ + x1_) / 2, -YB["t"] + 0.0125, -YB["foot"] / 2), (x1_ - x0_, 0.025, YB["foot"]), "steel")
PROPS.append(p.done("york_board", round_=(0.008, 3)))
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
# The blue felt behind the board (the owner, 2026-12-19: "it should actually be transparent and the blue should come
# from the wall behind ... The part of wall that sits behind the glass map has a blue felt cloth hanging"): a navy,
# matt felt curtain a little wider and taller than the board, hung by a flat hem from a rod on two wall brackets. It
# hangs almost flat (the owner, 2026-12-19: "more homogeneous, without the curls"): a few very shallow, soft, wide
# swells of no regular rhythm and a straight hem, so it reads as one even navy surface. On the wall, 1.2 m behind the
# board, for the depth seen through the glass (the owner, 2026-12-19, the York photo); its rod low enough to stay hidden
# behind the frame's top rail from the gallery (board.felt.top), its hem at the floor. Its even fill is its own uniform
# light (roomLights.ts feltFill). Its own material `felt` (the atlas's felt cell; the
# rod and brackets on their own cells of the same atlas). Origin: the rod's middle; its front -Y, the wall at +Y `wall`.
FELT = {"w": 5.2, "h": 2.86, "deep": 0.018, "hem": 0.07, "nx": 168, "nz": 12, "wall": 0.45, "rod": 0.014}
SWELLS = ((1.37, 0.0, 0.5), (0.83, 1.9, 0.3), (2.29, 4.1, 0.2))  # (wavelength m, phase, share): wide, out of step
p = Part()
grid = []
for j in range(FELT["nz"] + 1):
    # (Its rows: the hem's band at the top, then the drop; the swells ease out of the hem.)
    z_ = -0.02 - (FELT["hem"] if j else 0) - (FELT["h"] - FELT["hem"]) * max(0, j - 1) / (FELT["nz"] - 1)
    full = 0.3 if j == 0 else min(1.0, 0.6 + 0.4 * (j - 1) / 4)
    row = []
    for i in range(FELT["nx"] + 1):
        x_ = FELT["w"] * (i / FELT["nx"] - 0.5)
        swell = sum(k * 0.5 * (1 + math.sin(2 * math.pi * x_ / wl + ph)) for wl, ph, k in SWELLS)
        row.append(p.bm.verts.new((x_, -0.02 - FELT["deep"] * full * swell, z_)))
    grid.append(row)
fs = [p.bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]) for j in range(FELT["nz"]) for i in range(FELT["nx"])]
for f in fs:
    f.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
    f[p.flat] = 1
p.tag(fs, "felt")
r = FELT["rod"]
p.cyl((-FELT["w"] / 2 - 0.08, -0.03, 0), (FELT["w"] / 2 + 0.08, -0.03, 0), r, "wood", n=10)              # the rod
for sx in (-1, 1):
    p.cyl((sx * (FELT["w"] / 2 + 0.08), -0.03, 0), (sx * (FELT["w"] / 2 + 0.11), -0.03, 0), r * 1.6, "wood", n=10)  # its finials
    p.box((sx * (FELT["w"] / 2 + 0.03), (FELT["wall"] - 0.03) / 2, 0.0), (0.02, FELT["wall"] + 0.03, 0.025), "metal")  # its brackets
    p.box((sx * (FELT["w"] / 2 + 0.03), FELT["wall"] - 0.005, 0.0), (0.06, 0.01, 0.08), "metal")              # their wall plates
p.box((0, (FELT["wall"] - 0.03) / 2, 0.0), (0.02, FELT["wall"] + 0.03, 0.025), "metal")
PROPS.append(p.done("board_felt", slots=("felt",), bevel=False, sharp=89))

# ---------------------------------------------------------------- the dressing: the room staffed and in use
# (The owner's "denser, alive, AAA" round, 2026-12-19; the lead's notes planning-room/york/dressing-plan.md.) The props
# the builder animates are node trees: their moving parts are child nodes named as the code expects (the clock's
# hands, each pivoting at the clock's centre; the monitor's glass `tv_screen`; the steaming
# mug's `steam_origin`, empties), placed whole by roomProps.ts (a "live" spot), not merged.


def child(parent, o, at=(0, 0, 0)):
    """`o` (a done prop's object, its geometry about its own origin) made a child of `parent`, its origin at `at`."""
    o.parent = parent; o.location = at
    return o


def empty(parent, name, at):
    """An empty node `name` under `parent` at `at` (a place the code reads: smoke, steam)."""
    e = bpy.data.objects.new(name, None); col.objects.link(e); e.parent = parent; e.location = at; e.empty_display_size = 0.02
    return e


def disc(p, c, r, y, cell, n=32, fit=True):
    """A flat disc facing -y (the room) at depth `y`, centre `c` (x, z), radius `r`."""
    return p.plane([(c[0] + r * math.cos(2 * math.pi * k / n), y, c[1] + r * math.sin(2 * math.pi * k / n)) for k in range(n)], cell, fit=fit, toward=(0, -1, 0))


p = Part()                                                                                              # the wall clock (Zulu)
p.cyl((0, 0, 0), (0, -0.045, 0), 0.178, "steel", n=32)                                                 # its cream rim
disc(p, (0, 0), 0.158, -0.0455, "clock")                                                                # its dial
clock_o = p.done("wall_clock")
PROPS.append(clock_o)
for name, length, width, y, cell in (("clock_hand_hour", 0.085, 0.012, -0.049, "black"), ("clock_hand_minute", 0.13, 0.008, -0.052, "black"),
                                     ("clock_hand_second", 0.14, 0.003, -0.055, "red")):
    h = Part()                                                                                          # (pointing at 12, about the centre)
    h.box((0, y, length / 2 - 0.018), (width, 0.002, length + 0.036), cell)
    if name == "clock_hand_second":
        h.cyl((0, y - 0.002, 0), (0, y + 0.002, 0), 0.007, "red", n=10)
    child(clock_o, h.done(name, bevel=False))

# The status board as a framed slate blackboard (the owner's AAA notes, 2026-12-19): an oak frame, the slate (the
# atlas's tote cell: chalked columns and rows, the ghosts of old erasures), a chalk tray along its foot with a front lip,
# chalk sticks (white, one yellow, one worn to a stub) and a felt duster. Origin: the frame's foot's middle, on the wall.
TB = {"w": 1.5, "h": 1.3, "bar": 0.05, "t": 0.035}
p = Part()
for (cx, cz, sx, sz) in ((0, TB["bar"] / 2, TB["w"], TB["bar"]), (0, TB["h"] - TB["bar"] / 2, TB["w"], TB["bar"]),
                         (-TB["w"] / 2 + TB["bar"] / 2, TB["h"] / 2, TB["bar"], TB["h"]), (TB["w"] / 2 - TB["bar"] / 2, TB["h"] / 2, TB["bar"], TB["h"])):
    p.box((cx, -TB["t"] / 2, cz), (sx, TB["t"], sz), "wood")                                           # its oak frame
p.box((0, -0.008, TB["h"] / 2), (TB["w"] - 0.06, 0.016, TB["h"] - 0.06), "black")                       # the slate's back
p.plane([(-TB["w"] / 2 + TB["bar"], -0.0165, TB["bar"]), (TB["w"] / 2 - TB["bar"], -0.0165, TB["bar"]),
         (TB["w"] / 2 - TB["bar"], -0.0165, TB["h"] - TB["bar"]), (-TB["w"] / 2 + TB["bar"], -0.0165, TB["h"] - TB["bar"])], "tote", toward=(0, -1, 0))
p.box((0, -TB["t"] - 0.035, 0.0), (TB["w"] - 0.02, 0.07, 0.012), "wood")                              # its chalk tray
p.box((0, -TB["t"] - 0.068, 0.012), (TB["w"] - 0.02, 0.008, 0.02), "wood")                             # and its front lip
for x_, ln, cell in ((-0.42, 0.075, "ceramic"), (-0.38, 0.07, "ceramic"), (-0.33, 0.06, "beige"), (0.12, 0.025, "ceramic")):
    p.cyl((x_ - ln / 2, -TB["t"] - 0.04, 0.0115), (x_ + ln / 2, -TB["t"] - 0.038, 0.0115), 0.0055, cell, n=8)  # chalk sticks
p.box((0.36, -TB["t"] - 0.035, 0.022), (0.13, 0.05, 0.02), "wood")                                     # the duster's back
p.box((0.36, -TB["t"] - 0.035, 0.009), (0.13, 0.05, 0.008), "ash")                                     # and its chalky felt
PROPS.append(p.done("tote_board", round_=(0.005, 3)))
p = Part()                                                                                              # the sign
p.box((0, -0.003, 0), (0.6, 0.006, 0.15), "steel", fit_front="sign")
PROPS.append(p.done("sign_smoking", bevel=False))
p = Part()                                                                                              # the duty roster
p.box((0, -0.004, 0), (0.42, 0.008, 0.56), "wood")
p.plane([(-0.19, -0.0085, -0.26), (0.19, -0.0085, -0.26), (0.19, -0.0085, 0.24), (-0.19, -0.0085, 0.24)], "roster", toward=(0, -1, 0))
p.box((0, -0.012, 0.25), (0.1, 0.01, 0.035), "metal")                                                  # its clip
PROPS.append(p.done("duty_roster", bevel=False))

p = Part()                                                                                              # a cable tray: 2.3 m (stretched along x)
for y_ in (-0.05, -0.33):                                                                               # (origin: the wall at its start, its foot)
    p.box((1.15, y_, 0.03), (2.3, 0.012, 0.06), "metal")
for k in range(8):
    p.box((0.15 + k * 0.29, -0.19, 0.004), (0.03, 0.29, 0.008), "metal")
for x_ in (0.3, 1.45):                                                                                  # its wall brackets
    p.box((x_, -0.17, -0.015), (0.03, 0.34, 0.03), "metal")
for k, (y_, z_, r_) in enumerate(((-0.1, 0.025, 0.018), (-0.15, 0.022, 0.015), (-0.2, 0.028, 0.02), (-0.26, 0.02, 0.013), (-0.13, 0.055, 0.014))):
    p.cyl((0, y_, z_), (2.3, y_, z_), r_, "black" if k % 2 == 0 else "gloss_black", n=8, caps=False)  # its cables
PROPS.append(p.done("cable_tray", bevel=False))
p = Part()                                                                                              # a duct: 2.3 m (stretched along x)
p.box((1.15, 0, 0), (2.3, 0.5, 0.35), "galv")                                                          # (origin: its start, its middle)
for x_ in (0.15, 2.15):                                                                                 # its joints' flanges
    p.box((x_, 0, 0), (0.03, 0.54, 0.39), "galv")
for x_ in (0.65, 1.65):                                                                                 # two vent grilles underneath
    p.box((x_, 0, -0.176), (0.4, 0.3, 0.004), "black")
    for k in range(7):
        p.box((x_ - 0.18 + k * 0.06, 0, -0.18), (0.012, 0.28, 0.012), "galv")
for x_ in (0.6, 1.7):                                                                                   # its hangers
    p.cyl((x_, 0, 0.175), (x_, 0, 0.7), 0.006, "metal", n=6)
PROPS.append(p.done("duct", bevel=False))

# The reconnaissance monitor on its stand (the owner, 2026-12-19: "a TV set showing aerial reconnaissance images", in
# place of the teleprinter): a 1985 studio monitor, a grey steel cabinet with a black bezel, a curved 4:3 tube, a
# control strip with knobs, a vent grille on top and the tube's housing behind; a U-matic deck and tapes on the low
# shelf. Its glass is the child node `tv_screen` (its own material, UVs 0..1 over the visible glass) for the code to
# play the images on. Origin: the floor under the stand's middle; its front -Y (glTF +Z).
TV = {"top": 0.68, "w": 0.54, "h": 0.44, "d": 0.3, "y0": -0.17, "glass": (0.38, 0.285), "gz": 0.93, "bulge": 0.012,
      "back": (0.4, 0.32, 0.17)}
p = Part()
for sx in (-1, 1):
    for sy in (-1, 1):
        p.box((sx * 0.27, sy * 0.2, 0.33), (0.03, 0.03, 0.66), "metal")
p.box((0, 0, 0.18), (0.56, 0.42, 0.02), "metal")                                                      # its low shelf
p.box((0, 0, 0.67), (0.6, 0.46, 0.02), "metal")                                                       # its top
# The video deck on the low shelf (the owner's AAA notes, 2026-12-19): a top-loading cassette recorder, its dark body
# on four feet, its cassette lid on top with a finger grip, a brushed faceplate (the atlas's deck_panel: maker's plate,
# VU meters, counter, the keys' legends) with seven transport keys standing under their legends, a tracking knob, a
# power switch, a cable off its back.
DECK = {"face": 0.44, "z": 0.245, "fz": 0.07}
p.box((0, -0.0, 0.243), (0.48, 0.34, 0.094), "metal")                                                 # its body
for sx in (-1, 1):
    for sy in (-1, 1):
        p.cyl((sx * 0.2, sy * 0.13, 0.19), (sx * 0.2, sy * 0.13, 0.197), 0.012, "black", n=10)          # its feet
p.box((-0.08, 0.0, 0.2945), (0.25, 0.2, 0.009), "black")                                              # its cassette lid
p.box((-0.08, -0.095, 0.2985), (0.08, 0.012, 0.004), "brushed")                                       # and its grip
p.box((0, -0.175, DECK["z"]), (DECK["face"] + 0.02, 0.012, DECK["fz"] + 0.012), "brushed", fit_front="deck_panel")  # its faceplate
for k in range(7):                                                                                     # its keys, under their legends
    x_ = (( 734 + k * 44) / 1024 - 0.5) * (DECK["face"] + 0.02)
    p.box((x_, -0.186, DECK["z"] - 0.004), (0.016, 0.014, 0.014), "red" if k == 6 else "black")
p.cyl((-0.19, -0.181, DECK["z"] - 0.022), (-0.19, -0.193, DECK["z"] - 0.022), 0.009, "brushed", n=12)  # its tracking knob
p.box((-0.12, -0.183, DECK["z"] - 0.022), (0.03, 0.006, 0.012), "black")                              # its power switch
for a_, b_ in zip(*[[(0.15, 0.17, 0.22), (0.18, 0.21, 0.2), (0.2, 0.22, 0.192), (0.22, 0.3, 0.012), (0.24, 0.5, 0.006)][k:] for k in (0, 1)]):
    p.cyl(a_, b_, 0.004, "black", n=6)                                                                 # its cable
for k, (dx, dz) in enumerate(((-0.14, 0.0), (0.02, 0.0), (0.16, 0.0))):                              # tapes on the deck
    p.box((dx, 0.04, 0.29 + 0.016), (0.15, 0.24, 0.032), "black" if k != 1 else "beige", rz=math.radians(4 * (k - 1)))
y0, w_, h_, d_, top = TV["y0"], TV["w"], TV["h"], TV["d"], TV["top"]
gw, gh = TV["glass"]; gz = TV["gz"]
# The monitor (the owner's AAA notes, 2026-12-19): a shallow front shell and a rounded tube housing tapering back (loft
# of rounded rectangles), vent slots on top; a black bezel with its four screws and the maker's plate; the control
# strip's printed legends (the atlas's mon_strip) over a power button and its lamp, two toggle switches and four knobs
# (a skirt, a cap and its white line each).
MON = {"shell": 0.14, "back": 0.3}
p.box((0, y0 + MON["shell"] / 2, top + h_ / 2), (w_, MON["shell"], h_), "metal")                       # its front shell


def rrect(w, h, y, zc, n=28, e=4.0):
    """A rounded rectangle w x h (a superellipse), in the plane y, its middle at height zc."""
    return [(w / 2 * math.copysign(abs(math.cos(a)) ** (2 / e), math.cos(a)), y, zc + h / 2 * math.copysign(abs(math.sin(a)) ** (2 / e), math.sin(a)))
            for a in [2 * math.pi * k / n for k in range(n)]]


yb = y0 + MON["shell"]
loft(p, [rrect(w_ - 0.02, h_ - 0.02, yb, top + h_ / 2), rrect(w_ - 0.05, h_ - 0.05, yb + 0.06, top + h_ / 2 - 0.005),
         rrect(0.4, 0.33, yb + 0.16, top + h_ / 2 - 0.015), rrect(0.3, 0.25, yb + 0.25, top + h_ / 2 - 0.025),
         rrect(0.22, 0.18, yb + MON["back"], top + h_ / 2 - 0.03)], "metal")                          # its tube housing
for k in range(13):                                                                                    # its vent slots
    p.box((-0.18 + k * 0.03, y0 + MON["shell"] / 2, top + h_ + 0.0015), (0.01, 0.09, 0.003), "black")
fy, ft = y0 - 0.02, 0.02                                                                                # the bezel: front and depth
side = (w_ - gw) / 2 - 0.01; above = top + h_ - (gz + gh / 2); below = gz - gh / 2 - top
p.box((0, fy + ft / 2, top + h_ - above / 2), (w_ - 0.02, ft, above), "black")                          # its top bar
p.box((0, fy + ft / 2, top + below / 2), (w_ - 0.02, ft, below), "black")                                # its control strip
for sx in (-1, 1):
    p.box((sx * (gw / 2 + side / 2), fy + ft / 2, gz), (side, ft, gh), "black")                           # its sides
    for zz in (top + 0.022, top + h_ - 0.022):
        p.cyl((sx * (w_ / 2 - 0.028), fy, zz), (sx * (w_ / 2 - 0.028), fy - 0.003, zz), 0.0045, "brushed", n=10)  # its screws
p.box((-0.15, fy - 0.0015, top + h_ - above / 2), (0.11, 0.003, 0.028), "brushed", fit_front="mon_plate")  # its maker's plate
sw = w_ - 0.02
p.plane([(-sw / 2, fy - 0.0004, top + 0.004), (sw / 2, fy - 0.0004, top + 0.004), (sw / 2, fy - 0.0004, top + below - 0.004),
         (-sw / 2, fy - 0.0004, top + below - 0.004)], "mon_strip", toward=(0, -1, 0))               # its legends
cz = top + below * 0.4
px = lambda x: (x / 1024 - 0.5) * sw                                                                  # (a legend's place on the strip)
p.box((px(70), fy - 0.005, cz), (0.022, 0.01, 0.016), "metal")                                         # the power button
p.cyl((px(70) + 0.022, fy, cz), (px(70) + 0.022, fy - 0.003, cz), 0.003, "red", n=8)                   # and its lamp
for x in (250, 380):                                                                                   # two toggle switches
    p.box((px(x), fy - 0.0015, cz), (0.016, 0.003, 0.022), "brushed")
    p.cyl((px(x), fy - 0.003, cz), (px(x), fy - 0.02, cz + 0.008), 0.0025, "brushed", n=8)
for x in (560, 660, 760, 880):                                                                         # four knobs
    p.cyl((px(x), fy, cz), (px(x), fy - 0.006, cz), 0.013, "black", n=16)
    p.cyl((px(x), fy - 0.006, cz), (px(x), fy - 0.018, cz), 0.0095, "brushed", n=16)
    p.box((px(x), fy - 0.0185, cz + 0.005), (0.0015, 0.001, 0.007), "ceramic")
pts = [(0.06, y0 + MON["shell"] + MON["back"] - 0.01, TV["top"] + 0.12), (0.09, 0.34, TV["top"] - 0.04), (0.2, 0.3, 0.35), (0.22, 0.3, 0.01),
       (0.24, 0.55, 0.006), (0.3, 0.75, 0.006)]                                                       # its cable, down the stand to the wall
for a_, b_ in zip(pts, pts[1:]):
    p.cyl(a_, b_, 0.005, "black", n=6)
tv_o = p.done("recon_tv", round_=(0.006, 3))
PROPS.append(tv_o)
q = Part()                                                                                              # the tube's glass: a 12 x 9 grid, bulging out
NX, NZ = 12, 9
gy = y0 - 0.004                                                                                        # (its rim just in the bezel's opening)
grid = [[q.bm.verts.new((gw * (i / NX - 0.5), gy - TV["bulge"] * (1 - (2 * i / NX - 1) ** 2) * (1 - (2 * j / NZ - 1) ** 2), gh * (j / NZ - 0.5)))
         for i in range(NX + 1)] for j in range(NZ + 1)]
fs = [q.bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]) for j in range(NZ) for i in range(NX)]
for f in fs:
    f.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
    f[q.flat] = 1
q.tag(fs, "black", slot=0)
so = q.done("tv_screen", slots=("tv_screen",), bevel=False, sharp=80)
uvl = so.data.uv_layers["UVMap"].data
for poly in so.data.polygons:                                                                          # (UVs 0..1 over the glass: u east, v up)
    for li in poly.loop_indices:
        co = so.data.vertices[so.data.loops[li].vertex_index].co
        uvl[li].uv = (co.x / gw + 0.5, co.z / gh + 0.5)
child(tv_o, so, (0, 0, gz))                                                                            # (its origin the glass's middle)

FC = {"w": 0.47, "d": 0.62, "h": 1.32}


def filing_cabinet(name, tag):
    """A filing cabinet `name` (origin: the floor at its back; front -Y), its drawers labelled from the label cells
    `drawer_<tag>k` (the top drawer first). The owner's AAA notes (2026-12-19; ref4's cabinets): a carcass of sides, top
    and back, so its drawer gaps have depth (dark 6 cm in); steel rails between the drawers; a recessed plinth;
    pressed-steel drawer fronts, a raised rim round a recessed panel (a subtle dent in one); a chrome label holder above
    a chrome cup handle with its thumb latch; the third drawer pulled out on its rails, its hanging folders' tabs typed."""
    W, D, H, PL = FC["w"], FC["d"], FC["h"], 0.07
    T, FT, REV = 0.012, 0.018, 0.003                                                                  # sheet, front, reveal (m)
    yf = -D - FT                                                                                        # the fronts' plane: flush with the carcass's edges
    p = Part()
    for sx in (-1, 1):
        p.box((sx * (W / 2 - T / 2), (yf + 0) / 2, H / 2), (T, -yf, H), "metal")                         # its sides, round the drawers
    p.box((0, yf / 2, H - T / 2), (W, -yf, T), "metal")                                                 # its top, over them
    p.box((0, -T / 2, H / 2), (W - 2 * T, T, H), "metal")                                               # its back
    p.box((0, -D / 2 + 0.02, PL / 2), (W - 0.05, D - 0.07, PL), "black")                                # its recessed plinth
    p.box((0, yf / 2, PL + T / 2), (W - 2 * T, -yf, T), "metal")                                        # its floor, to the fronts' plane
    p.box((0, -D + 0.06, (H + PL) / 2), (W - 2 * T, 0.01, H - PL - 0.03), "black")                      # the dark 6 cm behind the reveals
    iw, z0, z1 = W - 2 * T, PL + T, H - T                                                               # the opening the fronts fill
    fw, fh = iw - 2 * REV, (z1 - z0 - 5 * REV) / 4
    for k in range(4):
        ajar = 0.24 if k == 2 else 0.0                                                                 # (the third drawer pulled out)
        z_ = z0 + REV + fh / 2 + k * (fh + REV)
        cy = yf + FT / 2 - ajar                                                                         # the front's middle
        rim = 0.022
        for dz in (-1, 1):                                                                              # its pressed rim
            p.box((0, cy, z_ + dz * (fh / 2 - rim / 2)), (fw, FT, rim), "metal")
        for dx in (-1, 1):
            p.box((dx * (fw / 2 - rim / 2), cy, z_), (rim, FT, fh - 2 * rim), "metal")
        pw, ph = fw - 2 * rim, fh - 2 * rim                                                            # its recessed panel, 4 mm back
        dent = (k == 1 and tag == "a") or (k == 3 and tag == "b")
        grid = [[(x_, cy - FT / 2 + 0.004 + (0.0025 if dent and (i, j) in ((3, 1), (4, 1), (3, 2)) else 0), z_ - ph / 2 + ph * j / 4)
                 for i, x_ in enumerate(lin(-pw / 2, pw / 2, 7))] for j in range(5)]
        slab(p, grid, (0, FT - 0.004, 0), "metal")
        fy = cy - FT / 2                                                                                # the front's face
        lz, hz = z_ + 0.085, z_ + 0.03
        p.box((0, fy + 0.0025, lz), (0.088, 0.002, 0.036), "paper_a", fit_front=f"drawer_{tag}{3 - k}")  # its label (top drawer first)
        for dz in (-0.0205, 0.0205):                                                                    # in its chrome holder
            p.box((0, fy + 0.0005, lz + dz), (0.098, 0.004, 0.005), "brushed")
        for dx in (-0.0465, 0.0465):
            p.box((dx, fy + 0.0005, lz), (0.005, 0.004, 0.046), "brushed")
        p.box((0, fy - 0.007, hz + 0.013), (0.13, 0.016, 0.006), "brushed")                            # its cup handle: the lip
        p.box((0, fy - 0.015, hz + 0.0), (0.13, 0.004, 0.024), "brushed")                              # its front
        p.box((0, fy + 0.003, hz), (0.12, 0.002, 0.024), "black")                                       # its dark cup
        for dx in (-0.066, 0.066):
            p.box((dx, fy - 0.006, hz), (0.006, 0.02, 0.03), "brushed")                                 # its ends
        p.box((0, fy - 0.002, hz - 0.004), (0.024, 0.008, 0.01), "brushed")                            # its thumb latch
        if ajar:
            # (Its box running back into the carcass on telescopic rails: side walls, a floor; the rails in the gaps
            # between its sides and the carcass's, the outer member fixed, the inner one out with the drawer.)
            back = -D + 0.3
            sx_ = iw / 2 - 0.022
            for sx in (-1, 1):
                p.box((sx * sx_, (cy + FT / 2 + back) / 2, z_ - 0.02), (0.01, back - cy - FT / 2, 0.24), "metal")   # its side walls
                p.box((sx * (iw / 2 - 0.009), (yf + back) / 2, z_ + 0.02), (0.012, back - yf, 0.03), "brushed")       # the fixed rail
                p.box((sx * (iw / 2 - 0.0155), (cy + FT / 2 + yf + 0.12) / 2, z_ + 0.02), (0.004, yf + 0.12 - cy - FT / 2, 0.022), "brushed")  # the running rail
            p.box((0, (cy + FT / 2 + back) / 2, z_ - 0.135), (2 * sx_, back - cy - FT / 2, 0.01), "metal")    # its floor
            cells = ("green", "beige", "green", "form_white", "green", "paper_a", "green", "beige", "green")
            for i, c in enumerate(cells):                                                               # its hanging folders
                y_ = cy + FT / 2 + 0.025 + i * 0.03
                hgt = 0.2 + 0.015 * ((i * 7) % 3)
                p.box((0, y_, z_ - 0.12 + hgt / 2), (2 * sx_ - 0.03, 0.005, hgt), c, rx=math.radians(((i * 5) % 7) - 3))
                p.box((-0.13 + 0.065 * (i % 5), y_, z_ - 0.12 + hgt + 0.012), (0.05, 0.004, 0.022), "form_white", fit_front=f"tab{i}")  # its tab
    PROPS.append(p.done(name, round_=(0.005, 3)))


filing_cabinet("filing_cabinet", "a"); filing_cabinet("filing_cabinet_b", "b")

p = Part()                                                                                              # binders and a stack of papers (origin: on the desk)
# (The "AAA" polish: lever-arch binders, uneven, each spine with its label and finger hole; one lying on the papers.)
for k, (x_, h_, cell) in enumerate(((-0.13, 0.315, "black"), (-0.066, 0.3, "green"), (-0.004, 0.315, "red"), (0.06, 0.29, "black"))):
    p.box((x_, 0.08, h_ / 2), (0.058, 0.28, h_), cell)
    p.box((x_, -0.061, h_ * 0.66), (0.042, 0.002, 0.1), "paper_a", fit_front=f"spine{k}")            # its spine's label
    p.cyl((x_, -0.06, h_ * 0.25), (x_, -0.064, h_ * 0.25), 0.014, "black", n=12)                      # its finger hole
    p.cyl((x_, -0.063, h_ * 0.25), (x_, -0.0645, h_ * 0.25), 0.017, "metal", n=12)                    # its ring
# (The papers and the binder lying on them beside the upright ones, 2 cm clear of the last (its right side x 0.089):
# the binder turned so its spine faces west, as the upright ones' face the gallery; the owner, 2026-12-19, "the yellow
# block is clipping through the blue folder".)
FLAT = {"x": 0.11 + 0.14, "y": -0.02}
p.box((FLAT["x"], FLAT["y"], 0.03), (0.21, 0.3, 0.06), "paper_b", fit_front="paper_b")
p.box((FLAT["x"], FLAT["y"], 0.0905), (0.28, 0.31, 0.058), "green")                                    # a binder lying flat (green: not the phone's cream)
p.plane([(FLAT["x"] - 0.1405, FLAT["y"] + 0.06, 0.074), (FLAT["x"] - 0.1405, FLAT["y"] - 0.06, 0.074),
         (FLAT["x"] - 0.1405, FLAT["y"] - 0.06, 0.106), (FLAT["x"] - 0.1405, FLAT["y"] + 0.06, 0.106)], "spine_flat", toward=(-1, 0, 0))  # its label
PROPS.append(p.done("binders"))

# The side desk's phone (the owner, 2026-12-19: "swap the red telephone with another one of the good ones we made"):
# the desk phone again, its cord kept close along its left side (the desk beside the binders is narrow), its own
# line lamp for the code to blink.
p = Part()
hx_, hy_, hz_ = ph_body(p)
hw_ = PH["w"] / 2
ph_cord(p, [(hx_, hy_ + 0.004, hz_), (hx_ - 0.006, hy_ - 0.025, 0.03), (hx_ - 0.014, hy_ - 0.05, 0.012), (-hw_ - 0.012, hy_ - 0.035, 0.012),
            (-hw_ - 0.016, hy_ + 0.03, 0.012), (-hw_ + 0.004, hy_ + 0.08, 0.014)])
for a_, b_ in zip(*[[(0.03, 0.13, 0.012), (0.05, 0.22, 0.004), (0.06, 0.33, 0.003), (0.06, 0.345, -0.05), (0.07, 0.35, -0.74)][k:] for k in (0, 1)]):
    p.cyl(a_, b_, 0.0025, "beige", n=6)                                                                # its line cord, off the desk's back
o_ = p.done("desk_phone_side", round_=(0.003, 2), sharp=10)
ph_keypad_uv(o_)
PROPS.append(o_)
ph_lamp(o_)



MUG = {"rim": 0.095, "r": 0.042, "inner": 0.0365, "coffee": 0.07}   # the coffee an inch under the rim (the owner, 2026-12-19)


def ring(r, z, n, wob=None):
    """A horizontal circle of `n` points, radius `r` (or `wob(angle)` added to it) at height `z`."""
    return [(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), z if wob is None else z + wob(2 * math.pi * k / n)) for k in range(n)]


def mug(p):
    """A mug in part `p` (origin: its foot's middle): hollow, its coffee's surface MUG coffee up, a glossy dark brown."""
    M = MUG
    fs = loft(p, [ring(M["r"] - 0.003, 0, 20), ring(M["r"], 0.005, 20), ring(M["r"], M["rim"] - 0.002, 20), ring(M["r"] - 0.0025, M["rim"] + 0.001, 20),
                  ring(M["inner"], M["rim"] - 0.002, 20), ring(M["inner"], M["coffee"], 20)], "ceramic")
    p.tag([fs[-1]], "coffee")                                                                          # (its last cap: the coffee)
    p.torus((0.052, 0, 0.05), 0.022, 0.006, "ceramic", n=12, m=6)


p = Part(); mug(p)
PROPS.append(p.done("mug", bevel=False))
p = Part(); mug(p)
mug_o = p.done("mug_steaming", bevel=False)
PROPS.append(mug_o)
st = empty(mug_o, "steam_origin", (0, 0, MUG["coffee"]))                                         # (the coffee's middle, its radius
st["radius"] = MUG["inner"]                                                                             # for the steam: glTF extras, userData)
# The ashtray (the owner, 2026-12-19: "looks like a hockey puck. Make it look like a real ashtray"): a 1980s office
# ashtray in brushed steel, 13 cm across and 3.6 cm tall, flared, a thick rim with four rest notches, hollow; grey ash
# and three stubbed-out butts inside, one lying in a notch.
AT = {"notch": 0.011, "w": 0.16, "n": 72}


def at_notch(a):
    """How deep the rim is cut at angle `a` (0..1): four U-shaped notches, one every quarter turn."""
    d = min(abs((a - k * math.pi / 2 + math.pi) % (2 * math.pi) - math.pi) for k in range(4))
    return math.sqrt(max(0.0, 1 - (d / AT["w"]) ** 2))


cut = lambda a: -AT["notch"] * at_notch(a)
p = Part()
n = AT["n"]
fs = loft(p, [ring(0.05, 0, n), ring(0.055, 0.004, n), ring(0.065, 0.026, n), ring(0.0665, 0.031, n, cut), ring(0.059, 0.036, n, cut),
              ring(0.05, 0.033, n, cut), ring(0.043, 0.016, n), ring(0.039, 0.01, n)], "brushed")
for (x_, y_, r_) in ((-0.008, -0.01, 0.016), (0.014, 0.012, 0.011), (-0.018, 0.012, 0.009), (0.012, -0.016, 0.008)):  # its ash
    p.cyl((x_, y_, 0.0095), (x_, y_, 0.0125), r_, "ash", n=9, r2=r_ * 0.7)


def butt(p, a, b, bend, crush):
    """A stubbed-out butt from its filter's end `a` to its crushed end `b`, bent `bend` m up at its middle."""
    a, b = Vector(a), Vector(b); m = (a + b) / 2 + Vector((0, 0, bend)); f = a + (b - a) * 0.42
    p.cyl(a, f, 0.0041, "beige", n=8)                                                                  # its tan filter
    p.cyl(f, m, 0.004, "ceramic", n=8)
    p.cyl(m, b, 0.004, "ceramic", n=8, r2=crush)                                                       # its crushed paper
    p.cyl(b, b + (b - m).normalized() * 0.003, crush, "ash", n=6, r2=crush * 0.5)                     # its burnt end


butt(p, (0.078, 0, 0.03), (0.03, 0.004, 0.016), 0.002, 0.0028)                                          # in the notch, its filter out
butt(p, (-0.03, 0.004, 0.015), (-0.004, 0.026, 0.016), 0.003, 0.0022)
butt(p, (-0.03, -0.016, 0.015), (0.008, -0.022, 0.016), 0.002, 0.0025)
ash_o = p.done("ashtray", bevel=False, sharp=40)
PROPS.append(ash_o)

# The desk lamp (the AAA pass, 2026-12-19, gap 3: a practical in the frame, as ref4's): a green-shade banker's lamp on
# the side desk, its brass base, stem and arm, its green glass shade a half cylinder along its width, a pull chain; its
# bulb the child node `lamp_bulb` (its own material, lit from within) for the rendering lane's light and bloom.
# Origin: the base's middle on the desk; its front -Y.
LP = {"base": 0.07, "stem": (0.03, 0.30), "shade": (0.28, 0.075, 0.068), "at": (-0.065, 0.345)}
p = Part()
p.cyl((0, 0, 0), (0, 0, 0.018), LP["base"], "brass", n=28)                                               # its base
p.cyl((0, 0, 0.018), (0, 0, 0.032), LP["base"] * 0.62, "brass", n=24, r2=LP["base"] * 0.5)
sy, sh = LP["stem"]
p.cyl((0, sy, 0.03), (0, sy, sh), 0.008, "brass", n=10)                                                 # its stem
ay, az = LP["at"]
p.cyl((0, sy, sh), (0, ay + 0.03, az - 0.005), 0.007, "brass", n=10)                                    # its arm
L_, ro, ri = LP["shade"]
prof = [(ro * math.cos(a), ro * math.sin(a)) for a in [math.radians(-12 + 204 * k / 16) for k in range(17)]]
prof += [(ri * math.cos(a), ri * math.sin(a)) for a in [math.radians(192 - 204 * k / 16) for k in range(17)]]
loft(p, [[(x_, ay + y, az + z) for (y, z) in prof] for x_ in (-L_ / 2, L_ / 2)], "shade_green")         # its green glass shade
cap = [((ro + 0.003) * math.cos(a), (ro + 0.003) * math.sin(a)) for a in [math.radians(-12 + 204 * k / 16) for k in range(17)]]
for x_ in (-L_ / 2 - 0.004, L_ / 2 + 0.004):                                                            # and its brass end caps, half discs
    loft(p, [[(x_ + dx, ay + y, az + z) for (y, z) in cap] for dx in (-0.002, 0.002)], "brass")
p.cyl((0.04, ay - 0.02, az - 0.03), (0.04, ay - 0.02, az - 0.09), 0.0018, "brass", n=6)                 # its pull chain
p.cyl((0.04, ay - 0.02, az - 0.09), (0.04, ay - 0.02, az - 0.1), 0.004, "brass", n=8)
for a_, b_ in zip(*[[(0.0, 0.05, 0.004), (0.0, 0.085, 0.002), (0.0, 0.092, -0.02), (0.01, 0.1, -0.74)][k:] for k in (0, 1)]):
    p.cyl(a_, b_, 0.0025, "black", n=6)                                                                # its cable, off the desk's back
lamp_o = p.done("desk_lamp", round_=(0.002, 2))
PROPS.append(lamp_o)
q = Part()                                                                                              # its bulb, a long tube under the shade
loft(q, [[(x_, 0.016 * math.cos(2 * math.pi * k / 12), 0.016 * math.sin(2 * math.pi * k / 12)) for k in range(12)] for x_ in (-0.09, 0.09)], "black")
for f in q.bm.faces:
    f.material_index = 0
child(lamp_o, q.done("lamp_bulb", slots=("lamp_bulb",), bevel=False), (0, ay, az - 0.02))

# The corkboard (the AAA pass, gap 8; ref3): a wood-framed board of pinned sheets, photographs and notes (the atlas's
# cork cell). Origin: its middle, on the wall; its front -Y.
CK = {"w": 0.96, "h": 0.72, "frame": 0.03}
p = Part()
p.box((0, 0.0, 0), (CK["w"], 0.02, CK["h"]), "wood")
x0_, x1_, z0_, z1_ = -CK["w"] / 2 + CK["frame"], CK["w"] / 2 - CK["frame"], -CK["h"] / 2 + CK["frame"], CK["h"] / 2 - CK["frame"]
p.plane([(x0_, -0.0105, z0_), (x1_, -0.0105, z0_), (x1_, -0.0105, z1_), (x0_, -0.0105, z1_)], "cork", toward=(0, -1, 0))
PROPS.append(p.done("corkboard", round_=(0.004, 2)))

# The table panel's clutter (the AAA pass, gap 8): a clipboard with its form right of the mug, three pens behind the
# phone. Origin: the panel's middle; its front -Y (south).
p = Part()
CB_TURN = 260                                                                                         # (its clip away from the gallery: the form reads from the viewer)
cb = Matrix.Rotation(math.radians(CB_TURN), 3, "Z")
cb_at = Vector((0.76, 0.1, 0.0))                                                                       # (right of the mug, in the gallery's view)
cbv = lambda x, y, z: tuple(cb @ Vector((x, y, z)) + cb_at)
p.box(cbv(0, 0, 0.003), (0.23, 0.32, 0.006), "wood", rz=math.radians(CB_TURN))                              # the clipboard
p.box(cbv(0, 0.135, 0.012), (0.1, 0.03, 0.012), "metal", rz=math.radians(CB_TURN))                         # its clip
p.plane([cbv(-0.105, -0.15, 0.0065), cbv(0.105, -0.15, 0.0065), cbv(0.105, 0.12, 0.0065), cbv(-0.105, 0.12, 0.0065)], "form_white", toward=(0, 0, 1), square=True)
for k, (cell, ang) in enumerate((("black", 12), ("red", 4), ("steel", 18))):                           # three pens, side by side
    a = math.radians(ang); c = Vector((0.36 + 0.012 * k, 0.13 + 0.03 * k, 0.0045))                     # (behind the phone)
    d = Vector((math.cos(a), math.sin(a), 0)) * 0.07
    p.cyl(c - d, c + d, 0.0045, cell, n=8)
    p.cyl(c + d, c + d * 1.12, 0.0045, "black", n=8, r2=0.0015)                                       # its tip
PROPS.append(p.done("panel_clutter", bevel=False))

# Schuko sockets (the owner, 2026-12-19: "There are no sockets along the walls. They should be Schuko sockets."):
# surface-mounted boxes of cream plastic, each socket a raised ring round a round recess with its two pin holes and its
# earthing clips top and bottom; single, double, and double with two Schuko plugs in, their cables dropping to the floor
# and running out into the room (to the desk and the monitor's cart, which stand off the wall); each with a galvanised
# conduit up the bays' apron to their ledge rail, behind which it runs on, saddle-clipped. Origin: the box's middle, on
# the apron's face (opsRoom.ts SOCKET_OFF); its front -Y.
SK = {"w": 0.074, "d": 0.036, "r": 0.0195, "rail": 0.44}   # rail: up to the bays' ledge rail's underside (0.74 m) from a socket at 0.3 m


def socket(name, n, plugs=False):
    p = Part()
    W = SK["w"] * n + 0.004 * (n - 1)
    p.box((0, -SK["d"] / 2, 0), (W, SK["d"], SK["w"]), "ceramic")                                       # its box
    for k in range(n):
        x_ = (k - (n - 1) / 2) * (SK["w"] + 0.004)
        p.cyl((x_, -SK["d"], 0), (x_, -SK["d"] - 0.003, 0), SK["r"] + 0.006, "ceramic", n=24)          # its raised ring
        p.cyl((x_, -SK["d"] - 0.0031, 0), (x_, -SK["d"] - 0.0033, 0), SK["r"], "recess", n=24)         # its recess
        for dx in (-0.0095, 0.0095):
            p.cyl((x_ + dx, -SK["d"] - 0.0034, 0), (x_ + dx, -SK["d"] - 0.0036, 0), 0.0028, "black", n=8)  # its pin holes
        for dz in (-1, 1):
            p.box((x_, -SK["d"] - 0.0035, dz * (SK["r"] - 0.002)), (0.008, 0.002, 0.004), "brushed")     # its earthing clips
        if plugs:
            p.cyl((x_, -SK["d"] - 0.003, 0), (x_, -SK["d"] - 0.04, 0), 0.019, "black", n=16, r2=0.017)   # a Schuko plug
            p.cyl((x_, -SK["d"] - 0.04, 0), (x_, -SK["d"] - 0.05, -0.012), 0.006, "black", n=8)          # its strain relief
            pts = [(x_, -SK["d"] - 0.05, -0.012), (x_ + 0.004, -SK["d"] - 0.055, -0.1), (x_ + 0.01, -0.07, -0.27), (x_ + 0.02, -0.12, -0.296),
                   (x_ * 3 + 0.05, -0.45, -0.296), (x_ * 6 + 0.08, -0.65, -0.296)]
            for a_, b_ in zip(pts, pts[1:]):
                p.cyl(a_, b_, 0.0035, "black", n=6)                                                    # its cable, out to the room
    p.cyl((0, -0.012, SK["w"] / 2), (0, -0.012, SK["rail"]), 0.009, "galv", n=8)                         # its conduit, up behind the ledge rail
    p.box((0, -0.012, SK["rail"] * 0.55), (0.03, 0.022, 0.012), "galv")                                # and its saddle clip
    PROPS.append(p.done(name, round_=(0.004, 2)))


socket("socket", 1); socket("socket_double", 2); socket("socket_double_plugged", 2, plugs=True)

p = Part()                                                                                              # the pencil cup
p.cyl((0, 0, 0), (0, 0, 0.1), 0.035, "black", n=14)
for k, (dx, dy, tilt) in enumerate(((0.01, 0.0, 0.1), (-0.012, 0.008, -0.12), (0.0, -0.012, 0.05), (0.014, 0.012, -0.05))):
    p.cyl((dx, dy, 0.02), (dx + tilt * 0.12, dy, 0.17), 0.0038, ("orange", "red", "beige", "orange")[k], n=6)
PROPS.append(p.done("pencil_cup", bevel=False))

# ---------------------------------------------------------------- the frame turned to glTF's (front +Z), UV2, export
# ---------------------------------------------------------------- contact shadows (the AAA pass, 2026-12-19: gap 2b)
# A card under each loose prop, on its floor or its table: a quad its own material `contact`, its UVs 0..1, drawn by the
# room as a soft dark falloff from its middle (roomLights.ts), so the prop stands on what it stands on. Its footprint
# in the prop's frame: middle (x, y), width, depth, m.
CARDS = {"mug": (0.008, 0, 0.15, 0.13), "mug_steaming": (0.008, 0, 0.15, 0.13), "ashtray": (0, 0, 0.19, 0.19),
         "pencil_cup": (0, 0, 0.1, 0.1), "desk_phone": (0, 0, 0.3, 0.36), "desk_phone_side": (0, 0, 0.3, 0.36),
         "binders": (0.115, 0.02, 0.62, 0.45), "recon_tv": (0, 0, 0.8, 0.62), "bin": (0, 0, 0.42, 0.42),
         "chair_green": (0, 0, 0.8, 0.8), "chair_orange": (0, 0, 0.62, 0.62), "filing_cabinet": (0, -0.31, 0.62, 0.78), "filing_cabinet_b": (0, -0.31, 0.62, 0.78),
         "desk": (0, 0, 1.08, 0.78), "cabinet": (0, -0.25, 1.05, 0.65), "desk_lamp": (0, 0, 0.2, 0.2),
         "panel_clutter": (0.76, 0.1, 0.42, 0.34)}
for o in PROPS:
    if o.name in CARDS:
        cx, cy, cw, cd = CARDS[o.name]
        q = Part()
        q.plane([(cx - cw / 2, cy - cd / 2, 0.0015), (cx + cw / 2, cy - cd / 2, 0.0015), (cx + cw / 2, cy + cd / 2, 0.0015), (cx - cw / 2, cy + cd / 2, 0.0015)],
                "black", slot=1, toward=(0, 0, 1))
        child(o, q.done(f"{o.name}_contact", slots=("props", "contact"), bevel=False))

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
        {"name": "props", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 1.0, "roughnessFactor": 1.0, "metallicRoughnessTexture": {"index": 2}},
         "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}},
        {"name": "screen", "pbrMetallicRoughness": {"baseColorFactor": [0.80, 0.79, 0.75, 1], "metallicFactor": 0.0, "roughnessFactor": 0.95}},
        {"name": "whiteboard", "pbrMetallicRoughness": {"baseColorFactor": [0.86, 0.86, 0.84, 1], "metallicFactor": 0.0, "roughnessFactor": 0.15}},
        {"name": "yorkmap", "pbrMetallicRoughness": {"baseColorTexture": {"index": 3}, "metallicFactor": 0.0, "roughnessFactor": 0.2},
         "emissiveTexture": {"index": 3}, "emissiveFactor": [1, 1, 1]},
        {"name": "lamp", "pbrMetallicRoughness": {"baseColorFactor": [0.95, 0.94, 0.9, 1], "metallicFactor": 0.0, "roughnessFactor": 0.6},
         "emissiveFactor": [1, 0.97, 0.9]},
        {"name": "phone_lamp", "pbrMetallicRoughness": {"baseColorFactor": [0.45, 0.05, 0.04, 1], "metallicFactor": 0.0, "roughnessFactor": 0.4},
         "emissiveFactor": [0, 0, 0]},
        {"name": "felt", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 1.0, "metallicRoughnessTexture": {"index": 2}},
         "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}},
        {"name": "contact", "pbrMetallicRoughness": {"baseColorFactor": [0, 0, 0, 1], "metallicFactor": 0.0, "roughnessFactor": 1.0},
         "alphaMode": "BLEND"},
        {"name": "lamp_bulb", "pbrMetallicRoughness": {"baseColorFactor": [1.0, 0.85, 0.6, 1], "metallicFactor": 0.0, "roughnessFactor": 0.4},
         "emissiveFactor": [1.0, 0.72, 0.4]},
        {"name": "tv_screen", "pbrMetallicRoughness": {"baseColorFactor": [0.05, 0.06, 0.06, 1], "metallicFactor": 0.0, "roughnessFactor": 0.12},
         "emissiveFactor": [0, 0, 0]},
    ]
    for me in g["meshes"]:
        for p_ in me["primitives"]:
            n_ = me["name"]
            p_["material"] = (1 if n_.startswith("roller_screen_fabric") else 2 if n_.startswith("whiteboard_face") else 3 if n_.startswith("york_board_map")
                              else 4 if n_.startswith("fluorescent_trough_diffuser") else 5 if n_.startswith("phone_lamp") else 9 if n_.startswith("tv_screen") else 6 if n_.startswith("board_felt")
                              else 7 if n_.endswith("_contact") else 8 if n_.startswith("lamp_bulb") else 0)
    for n in g["nodes"]:                                                                          # (each phone's lamp named alike: Blender's .001 dropped)
        if n.get("name", "").startswith("phone_lamp"):
            n["name"] = "phone_lamp"
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "ops-props.blend"), compress=True, relative_remap=True)
print("written", GLB, json.dumps(tris), "total", sum(tris.values()))
