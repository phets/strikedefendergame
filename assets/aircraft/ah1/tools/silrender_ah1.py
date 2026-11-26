"""Silhouettes of the Cobra's shape (a video game asset check): side and top, flat white, at the drawing's px a metre,
the main rotor's blades left out."""
import bpy, sys, math
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene
for o in sc.objects:
    if o.name.startswith("rotor_blades"):
        o.hide_render = True
sc.render.engine = "BLENDER_WORKBENCH"; sh = sc.display.shading; sh.light = "FLAT"; sh.color_type = "SINGLE"; sh.single_color = (1, 1, 1)
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0, 0, 0)
sc.view_settings.view_transform = "Standard"
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; KS = float(a[2]); KT = float(a[3])
for name, loc, rot, w, h in (("side", (30, 0, 1.8), (math.pi / 2, 0, math.pi / 2), 420, 130), ("top", (0, 0, 30), (0, 0, 0), 120, 420)):
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam.data.ortho_scale = max(w, h) / (KS if name == "side" else KT)
    cam.location = loc; cam.rotation_euler = rot
    sc.render.filepath = f"{a[1]}_{name}.png"; bpy.ops.render.render(write_still=True)
