"""The strike video game's village props, AAA study: SINNON's generated props made into one kit file.

    blender -b --factory-startup -P kit.py -- <gen dir> <out.glb> <sheet.png>

Each piece (PIECES: its file stem, its real largest size in metres, its triangle budget): the generated model's meshes
joined, decimated to the budget, scaled evenly to its real size, its origin on the ground at its footprint's middle,
its textures cut to TEX texels; and its wrecked state `<piece>_wrecked`: the same mesh knocked over and crumpled, its
material blackened (`<material>_burnt`). Every piece is laid out in a row for the sheet, then put back at the origin
for the export.
"""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index("--") + 1:]
GEN, OUT, SHEET = a[0], a[1], a[2]
TEX = int(os.environ.get("TEX", "512"))

# name: (largest size m, triangles, wreck: "tip" knocked over / "crush" flattened)
PIECES = {
    "wheelbarrow": (1.5, 1500, "tip"), "picket_fence": (2.5, 400, "crush"), "garden_gate": (1.4, 500, "crush"),
    "wire_fence": (3.0, 400, "crush"), "mailbox_post": (1.3, 500, "tip"), "postbox_wall": (1.5, 600, "tip"),
    "washing_line": (4.0, 2000, "crush"), "dustbins": (1.3, 1200, "tip"), "firewood_stack": (2.2, 1500, "crush"),
    "bicycle": (1.8, 2500, "tip"), "garden_bench": (1.6, 1200, "crush"), "rabbit_hutch": (1.6, 1500, "crush"),
    "compost_heap": (1.4, 1500, "crush"), "flower_tubs": (1.2, 3000, "crush"), "hand_cart": (2.2, 1800, "tip"),
    "rain_barrel": (1.2, 900, "tip"),
    "hedge_hornbeam": (5.0, 1500, "crush"), "hedge_privet": (5.0, 1500, "crush"),
}

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
rng = random.Random(1985)
made = []
lods = []


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def burnt(m):
    """Material `m` blackened for the wreck: its base colour darkened toward soot, rougher."""
    b = m.copy(); b.name = m.name + "_burnt"
    bsdf = next((n for n in b.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if b.use_nodes else None
    if bsdf:
        mix = b.node_tree.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0; mix.inputs["B"].default_value = (0.16, 0.14, 0.12, 1)
        src = [l for l in b.node_tree.links if l.to_socket == bsdf.inputs["Base Color"]]
        if src:
            b.node_tree.links.new(src[0].from_socket, mix.inputs["A"]); b.node_tree.links.remove(src[0])
        else:
            mix.inputs["A"].default_value = bsdf.inputs["Base Color"].default_value
        b.node_tree.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.95
    return b


ATLAS = 1024                                                           # one shared atlas, a square tile a material
GRID = int(os.environ.get("GRID", "5")); TS = ATLAS // GRID             # (5 x 5: 25 tiles of 204 texels)
import numpy as np
SHEETS = {kind: np.zeros((ATLAS, ATLAS, 4), np.float32) for kind in ("basecolor", "normal", "orm")}
SHEETS["normal"][..., :] = (0.5, 0.5, 1.0, 1.0); SHEETS["orm"][..., :] = (1.0, 0.8, 0.0, 1.0)
TILE = [0]                                                             # the next free tile


def image_of(m, kind):
    for n in (m.node_tree.nodes if m and m.use_nodes else []):
        if n.type == "TEX_IMAGE" and n.image and kind in n.image.name.lower():
            return n.image
    return None


def atlas_piece(ob):
    """Piece `ob`'s materials each into a tile of the shared atlas (their textures cut to the tile), and each face's uvs
    into its material's tile (its own 0..1 squeezed in, a few texels in from the edge)."""
    tiles = {}
    for mi, m in enumerate(ob.data.materials):
        k = TILE[0]; TILE[0] += 1
        if k >= GRID * GRID:
            raise SystemExit("atlas full: raise GRID")
        col, row = k % GRID, k // GRID; tiles[mi] = (col, row)
        for kind in SHEETS:
            img = image_of(m, kind)
            if img is None:                                            # (no texture: the material's own colour fills the tile)
                b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if m and m.use_nodes else None
                if kind == "basecolor" and b is not None:
                    SHEETS[kind][row * TS:(row + 1) * TS, col * TS:(col + 1) * TS] = list(b.inputs["Base Color"].default_value)
                elif kind == "orm" and b is not None:
                    SHEETS[kind][row * TS:(row + 1) * TS, col * TS:(col + 1) * TS] = (1.0, b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value, 1.0)
                continue
            im = img.copy(); im.scale(TS, TS)
            px = np.array(im.pixels[:], np.float32).reshape(TS, TS, 4)
            SHEETS[kind][row * TS:(row + 1) * TS, col * TS:(col + 1) * TS] = px
            bpy.data.images.remove(im)
    pad = 3.0 / TS
    for layer in ob.data.uv_layers:
        for poly in ob.data.polygons:
            col, row = tiles.get(poly.material_index, (0, 0))
            for li in poly.loop_indices:
                d = layer.data[li]; u, v = d.uv
                u = min(max(u - math.floor(u) if (u < 0 or u > 1) else u, 0.0), 1.0)
                v = min(max(v - math.floor(v) if (v < 0 or v > 1) else v, 0.0), 1.0)
                d.uv = ((col + pad + u * (1 - 2 * pad)) * TS / ATLAS, (row + pad + v * (1 - 2 * pad)) * TS / ATLAS)


for k, (name, (size, budget, wreck)) in enumerate(PIECES.items()):
    src = os.path.join(GEN, name + ".glb")
    if not os.path.exists(src):
        print("MISSING", name); continue
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=src)
    new = [o for o in bpy.data.objects if o not in before]
    names = [o.name for o in new]
    for o in [o for o in new if o.type == "MESH" and o.name.split(".")[0].lower() in ("soil", "ground", "base", "plinth")]:
        bpy.data.objects.remove(o)                                     # (a generated hedge's soil plate: the game has ground)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == "MESH"]
    for o in new:
        o.select_set(o in meshes)
    bpy.context.view_layer.objects.active = meshes[0]
    for o in meshes:                                                   # (free of their empties' transforms first)
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for n in names:                                                    # (the empties left over from the import)
        o = bpy.data.objects.get(n)
        if o is not None and o != ob:
            bpy.data.objects.remove(o)
    t0 = tris(ob)
    if t0 > budget:
        d = ob.modifiers.new("d", "DECIMATE"); d.ratio = budget / t0
        bpy.ops.object.modifier_apply(modifier="d")
    # evenly to its real largest size; origin on the ground at the footprint's middle
    bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    s = size / max(hi - lo)
    ob.data.transform(Matrix.Translation(-Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))))
    ob.data.transform(Matrix.Scale(s, 4))
    ob.location = (0, 0, 0); ob.name = name; ob.data.name = name
    dims = (hi - lo) * s
    atlas_piece(ob)
    while len(ob.data.uv_layers) > 1:
        ob.data.uv_layers.remove(ob.data.uv_layers[-1])
    ob["footprint"] = [round(dims.x, 2), round(dims.y, 2)]; ob["height"] = round(dims.z, 2)
    ob["triangles"] = tris(ob); ob["wrecked"] = name + "_wrecked"; ob["source"] = "SINNON strike-village-aaa"
    # the wreck: knocked over (tip) or flattened (crush), crumpled, blackened
    w = ob.copy(); w.data = ob.data.copy(); sc.collection.objects.link(w)
    w.name = name + "_wrecked"; w.data.name = w.name
    bm = bmesh.new(); bm.from_mesh(w.data)
    for v in bm.verts:
        v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * 0.025 * size
    if wreck == "tip":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(80), 3, "X"))
    else:
        for v in bm.verts:
            v.co.z *= 0.3; v.co.x += v.co.z * 0.6
    zmin = min(v.co.z for v in bm.verts)
    for v in bm.verts:
        v.co.z -= zmin
    bm.to_mesh(w.data); bm.free()
    for key in ("wrecked",):
        if key in w:
            del w[key]
    w["of"] = name; w["triangles"] = tris(w)
    # the mid level, `<piece>_lod1`: the same piece at a quarter of its triangles (the LOD plan: 30-120 px on screen)
    l1 = ob.copy(); l1.data = ob.data.copy(); sc.collection.objects.link(l1)
    l1.name = name + "_lod1"; l1.data.name = l1.name
    if tris(ob) > 60:
        bpy.context.view_layer.objects.active = l1
        d = l1.modifiers.new("d", "DECIMATE"); d.ratio = 0.25
        for o in bpy.context.view_layer.objects:
            o.select_set(o == l1)
        bpy.ops.object.modifier_apply(modifier="d")
    for key in ("wrecked", "source"):
        if key in l1:
            del l1[key]
    l1["of"] = name; l1["lod"] = 1; l1["triangles"] = tris(l1)
    lods.append(l1)
    made.append((ob, w))
    print("PIECE", name, t0, "->", tris(ob), "lod1", tris(l1), "size", [round(x, 2) for x in dims])

# the atlas written and put on every piece: `village_aaa`, and `village_aaa_burnt` on the wrecks (its base colour
# darkened after the export, tools: post.mjs)
def sheet(kind, srgb):
    img = bpy.data.images.new("garden_" + kind, ATLAS, ATLAS, alpha=True)
    img.pixels[:] = SHEETS[kind].ravel(); img.filepath_raw = os.path.join(os.path.dirname(OUT), "garden_%s.png" % kind)
    img.file_format = "PNG"; img.save()
    if not srgb:
        img.colorspace_settings.name = "Non-Color"
    return img


IM = {"basecolor": sheet("basecolor", True), "normal": sheet("normal", False), "orm": sheet("orm", False)}


def atlas_material(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = IM["basecolor"]
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
    n = nt.nodes.new("ShaderNodeTexImage"); n.image = IM["normal"]; nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(n.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    o = nt.nodes.new("ShaderNodeTexImage"); o.image = IM["orm"]; sp = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(o.outputs["Color"], sp.inputs["Color"]); nt.links.new(sp.outputs["Green"], b.inputs["Roughness"])
    nt.links.new(sp.outputs["Blue"], b.inputs["Metallic"])
    return m


MAT, BURNT = atlas_material("garden"), atlas_material("garden_burnt")
for l1 in lods:
    l1.data.materials.clear(); l1.data.materials.append(MAT); l1.hide_render = True
for ob, w in made:
    ob.data.materials.clear(); ob.data.materials.append(MAT)
    w.data.materials.clear(); w.data.materials.append(BURNT)

# the sheet: each piece framed alone, whole and wrecked side by side, a tile each (SHEET_<n>.png), then the export
bpy.ops.mesh.primitive_plane_add(size=200); g = bpy.context.object; g.name = "g"
gm = bpy.data.materials.new("g"); gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.30, 0.29, 0.25, 1); g.data.materials.append(gm)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 50
sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sun.data.energy = 4; sun.rotation_euler = (0.8, 0.2, -0.6)
sc.collection.objects.link(sun)
wd = bpy.data.worlds.new("w"); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.6, 0.68, 1)
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = 640; sc.render.resolution_y = 400; sc.view_settings.view_transform = "Standard"
tiles = []
for ob, w in made:
    size = max(ob.dimensions)
    for o in made:
        o[0].hide_render = o[0] != ob; o[1].hide_render = o[1] != w
    ob.location = (-0.75 * size, 0, 0); w.location = (0.75 * size, 0, 0)
    d = size * 4.2
    cam.location = (0.0, -d * 0.8, d * 0.62); cam.rotation_euler = (Vector((0, 0, size * 0.2)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    f = SHEET.replace(".png", "_%s.png" % ob.name); sc.render.filepath = f; bpy.ops.render.render(write_still=True); tiles.append(f)
print("TILES", ";".join(tiles))

# the export: every piece back at the origin, the sheet's ground, camera and sun left out
for ob, w in made:
    ob.location = (0, 0, 0); w.location = (0, 0, 0)
for o in list(bpy.data.objects):
    o.hide_render = False
    o.select_set(o.type == "MESH" and o.name != "g")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_extras=True, export_image_format="JPEG", export_apply=True)
print("KIT", OUT, len(made), "pieces")
