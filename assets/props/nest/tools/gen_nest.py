"""The nest's kit (the strike video game's BMP-2 SAM site on a roof, type id 'nest'): what the dismounted team leaves
set up, with no people (the owner's rule, as the paratroopers' houses): a 9K32 Strela-2 (SA-7) launcher propped on a
simple stand and aimed out and up, the spare round's tube on its transport crate, a folded tarp. Rendering adds the red
flag and the sandbags.

Run headless: blender -b --factory-startup -P assets/props/nest/tools/gen_nest.py -- <absolute out dir>
It writes nest.glb and nest_albedo.png (one 64 px palette atlas, painted flat).

File frame (glTF): metres at life size (the game scales units 1.5 x), Y up, the launcher aiming out along +Z; the
origin on the roof under the set's middle. One mesh, `nest_kit`, one material, `nest`: the set is one draw. Built for
the battle camera: the tube's long dark line over the pale crate is what reads; the tube 10 % fatter than the real
72 mm so it holds a pixel.

@module
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Matrix, Vector

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
ATLAS, CELL = 64, 16
# The palette (sRGB): its cells, column and row from the atlas's bottom left.
PALETTE = {
    "tube": ((0, 0), (58, 68, 46)),         # the launcher's and the spare's tubes, dark green
    "cap": ((1, 0), (110, 112, 104)),       # the front cover's grey
    "metal": ((2, 0), (36, 36, 34)),        # the grip, the battery, the sight
    "crate": ((3, 0), (112, 106, 70)),      # the transport crate, olive-painted wood, lighter
    "crate_dark": ((0, 1), (78, 74, 48)),   # its lid's battens, latches
    "tarp": ((1, 1), (74, 76, 52)),         # the folded rain cape / tarp
    "wood": ((2, 1), (104, 80, 54)),        # the stand's sticks
    "strap": ((3, 1), (52, 48, 36)),        # the sling, the cord
}

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = bpy.data.materials.new("nest"); MAT.use_nodes = True
BM = bmesh.new()                          # everything into one mesh
UVL = BM.loops.layers.uv.new("UVMap")


def cell_uv(kind):
    (cx, cy), _ = PALETTE[kind]
    return ((cx + 0.5) * CELL / ATLAS, (cy + 0.5) * CELL / ATLAS)


def add(tmp, kind, matrix=Matrix()):
    """Mesh `tmp` (a bmesh) into the set, transformed by `matrix`, painted `kind`."""
    bmesh.ops.transform(tmp, matrix=matrix, verts=tmp.verts)
    me = bpy.data.meshes.new("t"); tmp.to_mesh(me); tmp.free()
    n0 = len(BM.faces)
    BM.from_mesh(me); bpy.data.meshes.remove(me)
    BM.faces.ensure_lookup_table()
    uv = cell_uv(kind)
    for f in BM.faces[n0:]:
        f.smooth = False
        for l in f.loops:
            l[UVL].uv = uv


def box(kind, size, at, rot=Matrix()):
    t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
    bmesh.ops.scale(t, vec=Vector(size), verts=t.verts)
    add(t, kind, Matrix.Translation(Vector(at)) @ rot.to_4x4())


def rod(kind, a, b, r, seg=8, r2=None):
    a, b = Vector(a), Vector(b); d = b - a
    t = bmesh.new()
    bmesh.ops.create_cone(t, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    add(t, kind, Matrix.Translation((a + b) / 2) @ d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4())


# Blender frame: Z up, the aim along -Y (glTF +Z).
# ---- the transport crate, along X behind the launcher, with the spare round's tube on its lid
CR = Vector((0.0, 0.55, 0.0))
box("crate", (1.78, 0.46, 0.30), CR + Vector((0, 0, 0.15)))
for x in (-0.7, 0.0, 0.7):                                             # the lid's battens and the latches
    box("crate_dark", (0.06, 0.48, 0.32), CR + Vector((x, 0, 0.155)))
for s in (-1, 1):
    rod("strap", CR + Vector((s * 0.91, -0.08, 0.2)), CR + Vector((s * 0.91, 0.08, 0.2)), 0.02, seg=4)   # rope handles
rod("tube", CR + Vector((-0.74, -0.02, 0.36)), CR + Vector((0.73, -0.02, 0.36)), 0.045)               # the spare round
rod("cap", CR + Vector((0.73, -0.02, 0.36)), CR + Vector((0.78, -0.02, 0.36)), 0.05)
rod("cap", CR + Vector((-0.79, -0.02, 0.36)), CR + Vector((-0.74, -0.02, 0.36)), 0.05)

# ---- the launcher, propped: its tail on the roof, its forward half on a crossed-stick stand, aimed out and up
EL = math.radians(24)
d = Vector((0.0, -math.cos(EL), math.sin(EL)))
TAIL = Vector((0.25, 0.25, 0.08))
a, b = TAIL, TAIL + d * 1.47
rod("tube", a, b, 0.04)
rod("cap", b, b + d * 0.05, 0.047)                                     # the front cover
rod("tube", a - d * 0.03, a, 0.047)
up = Vector((0, math.sin(EL), math.cos(EL)))                           # the tube's own "up"
g = a + d * 0.55
box("metal", (0.04, 0.06, 0.14), g - up * 0.1, rot=d.to_track_quat("Y", "Z").to_matrix())            # the pistol grip
rod("metal", g + d * 0.18 - up * 0.05, g + d * 0.18 - up * 0.2, 0.03, seg=6)                           # the battery
box("metal", (0.02, 0.02, 0.08), g + d * 0.42 + up * 0.07 + Vector((0.04, 0, 0)))                      # the sight
rod("strap", a + d * 0.2 + up * 0.04, a + d * 1.2 + up * 0.04, 0.012, seg=4)                           # the sling
# the stand: two sticks crossed under the tube's forward third, lashed
S = a + d * 1.0
for s in (-1, 1):
    rod("wood", Vector((S.x + s * 0.32, S.y, 0.022)), S + Vector((-s * 0.06, 0, 0.05)), 0.022, seg=5)
rod("strap", S + Vector((-0.07, 0, 0.0)), S + Vector((0.07, 0, 0.0)), 0.026, seg=5)

# ---- the folded tarp (a rain cape), beside the crate
t = bmesh.new(); bmesh.ops.create_cube(t, size=1.0)
for v in t.verts:
    v.co = Vector((v.co.x * 0.62, v.co.y * 0.48, (v.co.z + 0.5) * 0.12))
    if v.co.z > 0.05:
        v.co.x *= 0.92; v.co.y *= 0.88
add(t, "tarp", Matrix.Translation((-1.25, 0.45, 0.0)) @ Matrix.Rotation(math.radians(12), 4, "Z"))
box("tarp", (0.5, 0.36, 0.05), (-1.24, 0.47, 0.145), rot=Matrix.Rotation(math.radians(20), 3, "Z"))   # its top fold

# ---- out
me = bpy.data.meshes.new("nest_kit"); BM.to_mesh(me); BM.free(); me.materials.append(MAT)
obj = bpy.data.objects.new("nest_kit", me); col.objects.link(obj)
img = np.zeros((ATLAS, ATLAS, 4), np.float32); img[..., 3] = 1
for (cx, cy), rgb in PALETTE.values():
    img[cy * CELL:(cy + 1) * CELL, cx * CELL:(cx + 1) * CELL, :3] = np.array(rgb) / 255.0
im = bpy.data.images.new("nest_albedo", ATLAS, ATLAS); im.pixels.foreach_set(img.ravel())
im.filepath_raw = os.path.join(OUT, "nest_albedo.png"); im.file_format = "PNG"; im.save()
nt = MAT.node_tree; bsdf = nt.nodes["Principled BSDF"]; tx = nt.nodes.new("ShaderNodeTexImage"); tx.image = im
tx.interpolation = "Closest"; nt.links.new(tx.outputs["Color"], bsdf.inputs["Base Color"]); bsdf.inputs["Roughness"].default_value = 0.85
print("triangles", sum(len(p.vertices) - 2 for p in me.polygons))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "nest.glb"), export_format="GLB", export_yup=True, export_apply=True,
                          export_animations=False)
print("wrote", os.path.join(OUT, "nest.glb"))
