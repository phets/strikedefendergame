"""The strike game's house details (a video game: 1985, the villages round Geisa and the Harz; round 2 of the village
look study): small instanced pieces the house generator (src/render/houses/houseShapes.ts) places where it knows the
openings, eaves, gables, corners and plinths, so a house is no longer a flat box with painted windows. On the trim
sheet and its material (`house`), so each house's tint, wear and grime carry over. Blender, headless:

    blender -b --factory-startup -P assets/houses/tools/house_detail.py -- <assets/houses dir> <out.glb>

The frame of every piece (glTF): +Z out of the wall, +Y up, metres; the generator scales X and Y, never Z, so a
piece's depth stays true:
- `window_surround`: a rendered surround standing 4 cm out of the wall round a 1 × 1 opening (its border 8 cm at 1 m,
  so it grows with the window), the lintel a little wider, a stone sill 10 cm out with a drip under it. Origin at the
  opening's centre on the wall's face; scale X and Y to the opening's width and height.
- `window_sill`: the sill alone (barns, sheds, the plainer houses).
- `door_surround`: the door's sides and lintel and a stone step 35 cm out, under a 1 × 1 opening; origin as a window's.
- `door_canopy`: a small felt-roofed canopy on two brackets over a 1 m wide door, 70 cm out; origin at the door's
  top middle on the wall's face; scale X with the door's width only.
- `gutter_run`: a half-round zinc gutter, 1 m along X; origin at the eaves board's lower front edge; scale X along the
  eaves.
- `downpipe`: a 1 m zinc downpipe 6 cm off the wall with its shoe turned out at the foot; origin at its foot on the
  wall's face; scale Y to the wall's height.
- `eaves_board`, `verge_board`: a fascia 20 cm deep and a bargeboard 24 cm deep, 2.5 cm thick, 1 m along X, hanging
  below the origin (the board's top back edge); scale X along the eaves or the gable's edge.
- `plinth_cap`: the sill course where the plinth meets the wall, 6 cm tall, 5 cm out; origin on the wall's face at the
  plinth's top; scale X along the wall.
"""
import bpy, bmesh, json, math, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
spec = json.load(open(os.path.join(DIR, "trim.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
bpy.ops.wm.read_factory_settings(use_empty=True)


class Piece:
    """A piece's faces (Blender frame: X along, Z up, out = -Y), each on a patch of a trim strip by metres."""

    def __init__(self):
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new("UVMap")

    def quad(self, pts, strip, w, h):
        """A face `pts` (anticlockwise seen from outside) on strip `strip`, a patch w × h metres of it (clamped to the
        strip's height), from the strip's start."""
        st = S[strip]
        du = min(w / st["tileWidthMetres"], 1.0) * (st["u1"] - st["u0"])
        dv = min(h / st["heightMetres"], 1.0) * (st["v1"] - st["v0"])
        u0, v1 = st["u0"], st["v1"]
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        for l, (u, v) in zip(f.loops, ((u0, v1), (u0 + du, v1), (u0 + du, v1 - dv), (u0, v1 - dv))):
            l[self.uv].uv = (u, 1 - v)

    def box(self, x0, x1, z0, z1, d0, d1, strip, faces="all"):
        """A box from x0..x1 along, z0..z1 up, d0..d1 out of the wall (d > 0 out), on `strip`; its back face (against
        the wall) left out."""
        y0, y1 = -d0, -d1                                                # (out is -Y in Blender)
        P = lambda x, y, z: (x, y, z)
        w, h, d = x1 - x0, z1 - z0, d1 - d0
        self.quad([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], strip, w, h)      # front
        self.quad([P(x0, y0, z1), P(x0, y1, z1), P(x1, y1, z1), P(x1, y0, z1)], strip, w, d)      # top
        self.quad([P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0)], strip, w, d)      # bottom
        self.quad([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], strip, d, h)      # left end
        self.quad([P(x1, y1, z0), P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1)], strip, d, h)      # right end

    def tube(self, x, z0, z1, d, r, n, strip):
        """An upright tube at x, from z0 to z1, its axis d out of the wall, radius r, n sides, on `strip`."""
        ring = [(x + r * math.cos(2 * math.pi * k / n), -(d + r * math.sin(2 * math.pi * k / n))) for k in range(n)]
        for k in range(n):
            (ax, ay), (bx, by) = ring[k], ring[(k + 1) % n]
            self.quad([(bx, by, z0), (ax, ay, z0), (ax, ay, z1), (bx, by, z1)], strip, 2 * math.pi * r / n, z1 - z0)

    def mesh(self, name):
        me = bpy.data.meshes.new(name); self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        return me


R, ST, ZN, WD, FE = "wall_roughcast_grey", "plinth_stone", "roof_corrugated", "wall_planks_rough", "roof_felt"
pieces = {}

# window_surround: sides, lintel, sill (a 1 x 1 opening round the origin)
p = Piece(); b = 0.08
p.box(-0.5 - b, -0.5, -0.5, 0.5, 0, 0.04, R); p.box(0.5, 0.5 + b, -0.5, 0.5, 0, 0.04, R)
p.box(-0.5 - b * 1.4, 0.5 + b * 1.4, 0.5, 0.5 + b * 1.2, 0, 0.05, R)                      # the lintel, wider
p.box(-0.5 - b * 1.6, 0.5 + b * 1.6, -0.5 - 0.06, -0.5, 0, 0.10, ST)                       # the sill
p.box(-0.5 - b * 1.6, 0.5 + b * 1.6, -0.5 - 0.075, -0.5 - 0.06, 0.06, 0.10, ST)           # its drip
pieces["window_surround"] = p.mesh("window_surround")
p = Piece()
p.box(-0.5 - 0.05, 0.5 + 0.05, -0.5 - 0.06, -0.5, 0, 0.10, ST); p.box(-0.55, 0.55, -0.575, -0.56, 0.06, 0.10, ST)
pieces["window_sill"] = p.mesh("window_sill")
# door_surround: sides and lintel, the step (its height scales with the door: 8 cm at 1 m, ~17 cm at 2.1 m)
p = Piece()
p.box(-0.5 - b, -0.5, -0.5, 0.5, 0, 0.04, R); p.box(0.5, 0.5 + b, -0.5, 0.5, 0, 0.04, R)
p.box(-0.5 - b * 1.4, 0.5 + b * 1.4, 0.5, 0.5 + b * 1.0, 0, 0.05, R)
p.box(-0.75, 0.75, -0.5 - 0.08, -0.5, 0, 0.35, ST)
pieces["door_surround"] = p.mesh("door_surround")
# door_canopy: a felt-topped slab on two brackets over the door (origin at the door's top middle)
p = Piece()
p.box(-0.8, 0.8, 0.12, 0.18, 0, 0.7, FE)
p.box(-0.8, 0.8, 0.08, 0.12, 0.66, 0.7, WD)                                                  # its front board
for x in (-0.7, 0.62):
    p.box(x, x + 0.08, -0.15, 0.12, 0, 0.08, WD); p.box(x, x + 0.08, 0.04, 0.12, 0.08, 0.6, WD)   # the brackets
pieces["door_canopy"] = p.mesh("door_canopy")
# gutter_run: a half-round channel (five facets), hanging off the eaves board's lower front edge
p = Piece(); r = 0.065
prof = [(0.0 + r * (1 - math.cos(t)), -r * math.sin(t)) for t in [k * math.pi / 5 for k in range(6)]]   # (out, down)
for (d0, z0), (d1, z1) in zip(prof, prof[1:]):
    p.quad([(-0.5, -(0.01 + d0), z0 - 0.02), (0.5, -(0.01 + d0), z0 - 0.02), (0.5, -(0.01 + d1), z1 - 0.02), (-0.5, -(0.01 + d1), z1 - 0.02)], ZN, 1.0, 0.04)
pieces["gutter_run"] = p.mesh("gutter_run")
# downpipe: the pipe, its shoe at the foot turned out
p = Piece()
p.tube(0, 0.18, 1.0, 0.06, 0.04, 6, ZN)
p.box(-0.04, 0.04, 0.05, 0.18, 0.02, 0.22, ZN)                                               # the shoe
pieces["downpipe"] = p.mesh("downpipe")
# eaves_board, verge_board: boards hanging below the origin
for name, h in (("eaves_board", 0.20), ("verge_board", 0.24)):
    p = Piece(); p.box(-0.5, 0.5, -h, 0, 0, 0.025, WD); pieces[name] = p.mesh(name)
# plinth_cap: the sill course
p = Piece(); p.box(-0.5, 0.5, 0, 0.06, 0, 0.05, ST); pieces["plinth_cap"] = p.mesh("plinth_cap")

mat = bpy.data.materials.new("house"); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes["Principled BSDF"]


def img(f, colour):
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(DIR, f))
    t.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return t


ta = img("trim_albedo.png", True); nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
to = img("trim_orm.png", False); sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(to.outputs["Color"], sep.inputs["Color"])
nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
tn = img("trim_normal.png", False); nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
for name, me in pieces.items():
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob["triangles"] = sum(len(q.vertices) - 2 for q in me.polygons)
    print("PIECE", name, ob["triangles"])
for o in bpy.data.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_extras=True, export_image_format="NONE")
print("DETAIL", OUT)
