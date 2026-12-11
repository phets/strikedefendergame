"""Turnaround pictures of the chapter screen's transport case (a video game prop), rendered headless in Blender from
zarges.glb: closed three-quarter, open flat three-quarter (latches open, handles lifted), the lid's top from above, a
latch close up. A blue-grey table under a warm overhead light, as the opening's projector.

  blender -b --factory-startup --python render_zarges.py -- <zarges.glb> <out folder> [WxH]
"""
import bpy, math, os, sys
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = ARGS[0], ARGS[1]
W, H = (int(x) for x in (ARGS[2] if len(ARGS) > 2 else "1366x768").split("x"))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=GLB)
ob = bpy.data.objects
for o in ob:
    o.rotation_mode = "XYZ"

# The table: bare blue-grey laminate.
bpy.ops.mesh.primitive_plane_add(size=8)
table = bpy.context.active_object
m = bpy.data.materials.new("table"); m.use_nodes = True
b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (0.10, 0.12, 0.14, 1); b.inputs["Roughness"].default_value = 0.55
table.data.materials.append(m)

w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.03, 0.032, 0.036, 1)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0


def light(kind, loc, energy, size, colour, target=(0, 0, 0.2)):
    d = bpy.data.lights.new(kind, kind); d.energy = energy; d.color = colour
    if kind == "SPOT":
        d.spot_size = math.radians(60); d.spot_blend = 0.6; d.shadow_soft_size = size
    else:
        d.size = size
    o = bpy.data.objects.new(kind, d); sc.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


light("SPOT", (0.3, -0.9, 2.4), 900, 0.25, (1.0, 0.93, 0.80))           # the projector's pool, warm
light("AREA", (-1.6, -0.6, 1.2), 90, 1.5, (0.80, 0.86, 1.0))            # a cool bounce off unseen walls
light("AREA", (1.2, 1.4, 1.0), 50, 1.5, (0.85, 0.88, 1.0))

cam_d = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_d); sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = "CYCLES"; sc.cycles.samples = 96; sc.cycles.use_denoising = True
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind; prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == kind
        sc.cycles.device = "GPU"; break
    except Exception:
        continue
sc.render.resolution_x, sc.render.resolution_y = W, H
sc.view_settings.view_transform = "AgX"; sc.view_settings.look = "AgX - Medium High Contrast"


def pose(open_):
    ob["lid"].rotation_euler.x = -math.pi if open_ else 0.0
    for k in (1, 2, 3):
        ob[f"latch_{k}"].rotation_euler.x = 1.9 if open_ else 0.0
    # handle_l / handle_r: glTF rotation.z -PI/2 / +PI/2 is Blender rotation about Y of +PI/2 / -PI/2.
    ob["handle_l"].rotation_euler.y = math.pi / 2 * 0.95 if open_ else 0.0
    ob["handle_r"].rotation_euler.y = -math.pi / 2 * 0.95 if open_ else 0.0


def shot(name, loc, target, lens=45, ortho=None):
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam_d.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam_d.ortho_scale = ortho
    cam_d.lens = lens
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("rendered", name, flush=True)


pose(False)
shot("zarges-closed-34", (1.25, -1.45, 1.0), (0, 0, 0.17), 45)
shot("zarges-lid-top", (0, 0, 2.5), (0, 0, 0.38), ortho=0.95)
shot("zarges-latch", (0.16, -0.62, 0.36), (0.0, -0.31, 0.27), 50)
pose(True)
shot("zarges-open-34", (1.45, -1.55, 1.45), (0, 0.22, 0.12), 40)
shot("zarges-open-latch", (0.22, -0.60, 0.42), (0.0, -0.31, 0.26), 50)
