"""The strike video game's landmarks, their far levels (the LOD plan: about 30% of a structure's triangles): each mesh
structure of a landmark model welded, decimated (collapse) and its normals split again by angle, so the flat faces stay
flat; at the lowest ratio of RATIOS whose silhouette (orthographic, 256 px) agrees with the near level's by at least
KEEP from the game's camera (40 degrees down) and the side, the front and above. A structure under SMALL triangles, or
that no ratio keeps, gets none (its one level is already cheap, or its thin parts, a lattice, a railing, are what it
is). Each far level written as `<structure>_far` in its structure's own frame (far_levels.mjs then hangs it under its
structure in the model); a sheet of each kept structure's views, near | far | difference in red. Blender, headless:

    blender -b --factory-startup -P far_levels.py -- <model.glb> <out far.glb> <sheet.png> [skip,names]
"""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
SRC, OUT, SHEET = a[0], a[1], a[2]
SKIP = set(a[3].split(",")) if len(a) > 3 and a[3] else set()
RATIOS = (0.3, 0.4, 0.5, 0.65)
KEEP = {"game": 0.95, "side": 0.92, "front": 0.92, "top": 0.90}
SMALL = 100
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene; S = 256
src = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.endswith("_far") and o.name not in SKIP]
sc.render.engine = "BLENDER_WORKBENCH"; sc.render.resolution_x = sc.render.resolution_y = S
sc.display.shading.light = "FLAT"; sc.display.shading.color_type = "SINGLE"; sc.render.film_transparent = True
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = "ORTHO"
VIEWS = {"game": Vector((0.55, 0.55, -0.64)).normalized(), "side": Vector((1, 0, 0)), "front": Vector((0, -1, 0)), "top": Vector((0, 0, -1))}
TMP = os.path.join(os.path.dirname(OUT), "_mask.png")

def mask(ob, look, mid, size):
    for o in bpy.data.objects: o.hide_render = o is not ob
    cam.data.ortho_scale = size; cam.location = mid - look * 500
    cam.rotation_euler = look.to_track_quat("-Z", "Y" if abs(look.z) > 0.99 else "Z").to_euler()
    sc.render.filepath = TMP; bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(TMP, check_existing=False); px = np.array(img.pixels[:]).reshape(S, S, 4)[:, :, 3] > 0.5; bpy.data.images.remove(img)
    return px

def tris(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)

def far_of(o, ratio):
    f = bpy.data.objects.new(o.name + "_far", o.data.copy()); sc.collection.objects.link(f)
    f.matrix_world = o.matrix_world.copy()
    bpy.context.view_layer.objects.active = f
    for x in bpy.data.objects: x.select_set(x == f)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.remove_doubles(threshold=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")
    d = f.modifiers.new("d", "DECIMATE"); d.decimate_type = "COLLAPSE"; d.ratio = ratio; d.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="d")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(30))
    for m in list(f.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    return f

kept, report, rows = [], {}, []
for o in src:
    n = tris(o.data)
    if n < SMALL: report[o.name] = {"near": n, "far": None, "why": "small"}; continue
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector([min(p[i] for p in bb) for i in range(3)]); hi = Vector([max(p[i] for p in bb) for i in range(3)])
    mid, size = (lo + hi) / 2, max(hi - lo) * 1.1
    near = {v: mask(o, look, mid, size) for v, look in VIEWS.items()}
    chosen = None
    for r in RATIOS:
        f = far_of(o, r)
        masks = {v: mask(f, look, mid, size) for v, look in VIEWS.items()}
        iou = {v: float((near[v] & masks[v]).sum() / max(1, (near[v] | masks[v]).sum())) for v in VIEWS}
        if all(iou[v] >= KEEP[v] for v in VIEWS):
            chosen = (r, f, iou, masks); break
        bpy.data.objects.remove(f)
    if not chosen: report[o.name] = {"near": n, "far": None, "why": "no ratio keeps its silhouette"}; continue
    r, f, iou, masks = chosen
    report[o.name] = {"near": n, "far": tris(f.data), "ratio": r, "agreement": {k: round(v, 3) for k, v in iou.items()}}
    rows.append((o.name, near, masks)); kept.append(f)
    f.matrix_world.identity()                                              # written in its structure's own frame
print("REPORT " + json.dumps(report))
for x in bpy.data.objects: x.select_set(x in kept)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True)
if rows:
    H = S // 2; sheet = np.zeros((len(rows) * H, len(VIEWS) * 3 * H, 3))
    for i, (name, near, masks) in enumerate(rows):
        for j, v in enumerate(VIEWS):
            for k, img in enumerate((np.dstack([near[v]] * 3), np.dstack([masks[v]] * 3), np.dstack([near[v] ^ masks[v], 0 * near[v], 0 * near[v]]))):
                sheet[i * H:(i + 1) * H, (j * 3 + k) * H:(j * 3 + k + 1) * H] = img[::2, ::2]
    im = bpy.data.images.new("sheet", sheet.shape[1], sheet.shape[0])
    im.pixels[:] = np.dstack([sheet, np.ones(sheet.shape[:2])])[::-1].ravel(); im.filepath_raw = SHEET; im.file_format = "PNG"; im.save()
