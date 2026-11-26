"""Review renders of the yard kit (a video game asset): a yard beside a house, at eye height and from treetop height.
Blender, headless; the house of the trim sheet for scale.

    blender -b --factory-startup -P assets/yard/tools/render_yard.py -- assets/yard <house dir> <out dir>
"""
import bpy, sys, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
KIT, HOUSE, OUT = a[0], a[1], a[2]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, "yard_kit.glb"))
K = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
for o in K.values():
    o.hide_render = True
bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))


def place(kind, x, y, rot=0.0):
    o = K[kind].copy(); col.objects.link(o); o.hide_render = False
    o.rotation_mode = "XYZ"; o.location = (x, y, 0); o.rotation_euler = (0, 0, rot)


# the yard east of the house (its east wall at x = 5): the shed at the back, the woodpile against the house, the cart,
# the washing line across the yard, the hutch by the shed, the butt at the house's corner
place("shed", 10.5, 5.0, 0.0)
place("woodpile", 5.6, 1.5, math.radians(90))
place("hand_cart", 8.3, -1.0, math.radians(30))
place("washing_line", 9.5, 1.2, math.radians(8))
place("rabbit_hutch", 12.6, 2.6, math.radians(-90))
place("water_butt", 5.5, -3.6)
bpy.ops.mesh.primitive_plane_add(size=400); g = bpy.context.object
mg = bpy.data.materials.new("g"); mg.use_nodes = True; mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.15, 0.07, 1); mg.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1.0
g.data.materials.append(mg)
sun = bpy.data.lights.new("s", "SUN"); sun.energy = 4.5; so = bpy.data.objects.new("s", sun); col.objects.link(so)
so.rotation_euler = (math.radians(50), 0, math.radians(-150))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 0.75, 1)
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
cam = bpy.data.cameras.new("c"); cam.clip_end = 2000; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co


def shot(n, p, t, lens):
    co.location = p; cam.lens = lens; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, n + ".png"); bpy.ops.render.render(write_still=True)


shot("yard_eye", (14, -11, 1.7), (8, 2, 1.0), 28)
shot("yard_treetop", (22, -20, 20), (8, 1.5, 0.5), 35)
