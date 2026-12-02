"""The strike video game's prop kits (garden, farm, village, border, forest), their far level (the LOD plan: ~300-600 m, 8-30 px on screen): each piece's
`<piece>_card`, two crossed upright quads (one along X, one along Z) and a flat one at half its height, carrying the
piece's own render from the front, the side and above (the game's cameras look 35-52 degrees down), on a card atlas of its own (`<kit>_cards.png`, alpha-tested); a wreck gets its own card. Blender, headless:

    blender -b --factory-startup -P cards.py -- <kit>_kit.glb <out dir>      (writes <kit>_cards.png, cards.glb, and <kit>_kit.glb:
                                                                         the kit with its cards)

Each view is rendered orthographic and flat-lit from the side the card faces, the piece filling its tile; the tile's
background transparent. The cards stand on the ground at the piece's origin, as wide and tall as the piece.
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
KIT, OUT = a[0], a[1]
NAME = os.path.basename(KIT).replace("_kit.glb", "")                    # garden, farm, village, border, forest
os.makedirs(OUT, exist_ok=True)
TILE, GRID = 128, 8                                                    # 8 x 8 tiles of 128 = a 1024 atlas (3 a piece)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=KIT)
sc = bpy.context.scene
pieces = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.endswith(("_lod1", "_card"))]
for o in bpy.data.objects:
    o.hide_render = True
for m in bpy.data.materials:                                          # (the trim sheet's alpha: the cut-out leaves)
    if hasattr(m, "blend_method"):
        m.blend_method = "CLIP"
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"
sun = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); sun.data.energy = 4.5; sc.collection.objects.link(sun)
wd = bpy.data.worlds.new("w"); sc.world = wd; wd.use_nodes = True
wd.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.78, 0.82, 1); wd.node_tree.nodes["Background"].inputs[1].default_value = 1.1
sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = TILE
sc.render.film_transparent = True; sc.render.image_settings.color_mode = "RGBA"; sc.view_settings.view_transform = "Standard"
atlas = np.zeros((GRID * TILE, GRID * TILE, 4), np.float32)
tiles, k = {}, 0
assert 3 * len(pieces) <= GRID * GRID, f"{len(pieces)} pieces: more cards than the {GRID} x {GRID} atlas holds"
for ob in pieces:
    ob.hide_render = False
    bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    lo = Vector((min(p.x for p in bb), min(p.y for p in bb), min(p.z for p in bb)))
    hi = Vector((max(p.x for p in bb), max(p.y for p in bb), max(p.z for p in bb)))
    mid = (lo + hi) / 2
    for view, look in (("front", Vector((0, -1, 0))), ("side", Vector((1, 0, 0))), ("top", Vector((0, 0, -1)))):
        w = (hi.x - lo.x) if view != "side" else (hi.y - lo.y)
        h = (hi.z - lo.z) if view != "top" else (hi.y - lo.y); s = max(w, h)
        cam.data.ortho_scale = s * 1.02
        cam.location = mid - look * 30; cam.rotation_euler = look.to_track_quat("-Z", "Y" if view == "top" else "Z").to_euler()
        sun.rotation_euler = (look * -1 + Vector((0.3, 0.2, -0.9))).normalized().to_track_quat("-Z", "Z").to_euler()
        f = os.path.join(OUT, "_tile.png"); sc.render.filepath = f; bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(f, check_existing=False)
        px = np.array(img.pixels[:], np.float32).reshape(TILE, TILE, 4); bpy.data.images.remove(img)
        col, row = k % GRID, k // GRID; atlas[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE] = px
        # the tile's uv rectangle round the piece (the render is square: the piece fills s x s, centred)
        fu, fv = w / s / 1.02, h / s / 1.02
        u0 = (col + 0.5 - fu / 2) / GRID; u1 = (col + 0.5 + fu / 2) / GRID
        v0 = (row + 0.5 - fv / 2) / GRID; v1 = (row + 0.5 + fv / 2) / GRID
        tiles[(ob.name, view)] = (u0, v0, u1, v1, w, h, lo, hi)
        k += 1
    ob.hide_render = True
img = bpy.data.images.new(NAME + "_cards", GRID * TILE, GRID * TILE, alpha=True)
img.pixels[:] = atlas.ravel(); img.filepath_raw = os.path.join(OUT, NAME + "_cards.png"); img.file_format = "PNG"; img.save()
mat = bpy.data.materials.new(NAME + "_card"); mat.use_nodes = True; nt = mat.node_tree; b = nt.nodes["Principled BSDF"]
t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
nt.links.new(t.outputs["Color"], b.inputs["Base Color"]); nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
b.inputs["Roughness"].default_value = 0.9
cards = []
for ob in pieces:
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    for view in ("front", "side", "top"):
        u0, v0, u1, v1, w, h, lo, hi = tiles[(ob.name, view)]
        cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
        if view == "front":
            ps = [(cx - w / 2, cy, lo.z), (cx + w / 2, cy, lo.z), (cx + w / 2, cy, hi.z), (cx - w / 2, cy, hi.z)]
        elif view == "side":
            ps = [(cx, cy - w / 2, lo.z), (cx, cy + w / 2, lo.z), (cx, cy + w / 2, hi.z), (cx, cy - w / 2, hi.z)]
        else:                                                          # the top view, flat at half the piece's height
            zt = lo.z + 0.5 * (hi.z - lo.z)
            ps = [(cx - w / 2, cy - h / 2, zt), (cx + w / 2, cy - h / 2, zt), (cx + w / 2, cy + h / 2, zt), (cx - w / 2, cy + h / 2, zt)]
        f = bm.faces.new([bm.verts.new(p) for p in ps])
        for l, (u, v) in zip(f.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
            l[uv].uv = (u, v)
    me = bpy.data.meshes.new(ob.name + "_card"); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    c = bpy.data.objects.new(ob.name + "_card", me); sc.collection.objects.link(c); c["of"] = ob.name; c["lod"] = 2
    cards.append(c)
for o in bpy.data.objects:
    o.select_set(o in cards)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "cards.glb"), export_format="GLB", use_selection=True, export_extras=True)
for o in bpy.data.objects:                                             # and the whole kit with its cards: every level
    o.hide_render = False                                              # in one file (<kit>_kit.glb)
    o.select_set(o.type == "MESH")
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, NAME + "_kit.glb"), export_format="GLB", use_selection=True, export_extras=True)
print("CARDS", len(cards), "tiles", k)
