"""Review renders of the fence kit (a video game asset): plots fenced beside a house, from treetop height and from 300 m.
Blender, headless; the house of the trim sheet for scale (its GLB and textures in <house dir>).

    blender -b --factory-startup -P assets/fences/tools/render_kit.py -- assets/fences <house dir> <out dir>
"""
import bpy, sys, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
KIT, HOUSE, OUT = a[0], a[1], a[2]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, "kit.glb"))
K = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
LEN = {"fence_picket": 2.0, "fence_wire": 2.5, "fence_board": 2.0, "fence_rail": 3.0, "wall_garden": 2.0,
       "gate_garden": 1.0, "gate_drive": 3.0, "post": 0.0}
col = bpy.context.scene.collection
for o in K.values():
    o.hide_render = True


def place(kind, p, heading):
    o = K[kind].copy(); col.objects.link(o); o.hide_render = False
    o.rotation_mode = "XYZ"; o.location = (p[0], p[1], 0); o.rotation_euler = (0, 0, heading)   # glTF +X along the run
    return o


def run(points, kinds, close_post=True):
    """Segments laid along a polyline (Blender x, y on the ground): `kinds` a list repeated; a post at the end."""
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        h = math.atan2(y1 - y0, x1 - x0); L = math.hypot(x1 - x0, y1 - y0); s = 0.0; k = 0
        while True:
            kind = kinds[k % len(kinds)]
            if s + LEN[kind] > L + 1e-6:
                break
            place(kind, (x0 + math.cos(h) * s, y0 + math.sin(h) * s), h); s += LEN[kind]; k += 1
    if close_post:
        place("post", points[-1], 0.0)


# a house on its plot; the front garden with pickets and a wicket, the side with wire mesh, the back with boards
bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))
for o in bpy.context.selected_objects:
    o.location = (0, 6, 0)
run([(-8, -2), (-2, -2)], ["fence_picket"]); place("gate_garden", (-2, -2), 0.0); run([(-1, -2), (9, -2)], ["fence_picket"])
run([(9, -2), (9, 16)], ["fence_wire"])
run([(9, 16), (-8, 16)], ["fence_board"], True)
run([(-8, 16), (-8, -2)], ["fence_wire"])
# a neighbour behind a garden wall with a drive gate; a pasture beyond with a two-rail fence
run([(12, -2), (20, -2)], ["wall_garden"]); place("gate_drive", (20, -2), 0.0); run([(23, -2), (31, -2)], ["wall_garden"])
run([(31, -2), (31, 16)], ["wall_garden"])
run([(-12, -6), (-12, 30), (36, 30)], ["fence_rail"])
bpy.ops.mesh.primitive_plane_add(size=600); g = bpy.context.object
mg = bpy.data.materials.new("g"); mg.use_nodes = True; mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.15, 0.07, 1)
g.data.materials.append(mg)
sun = bpy.data.lights.new("s", "SUN"); sun.energy = 4.5; so = bpy.data.objects.new("s", sun); col.objects.link(so)
so.rotation_euler = (math.radians(50), 0, math.radians(-140))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 0.75, 1)
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
cam = bpy.data.cameras.new("c"); cam.clip_end = 3000; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co


def shot(n, p, t, lens):
    co.location = p; cam.lens = lens; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, n + ".png"); bpy.ops.render.render(write_still=True)


shot("kit_close", (4, -14, 2.2), (6, 2, 0.8), 30)
shot("kit_treetop", (-14, -30, 22), (10, 8, 0), 35)
shot("kit_300m", (10, -300, 300), (10, 8, 0), 50)
