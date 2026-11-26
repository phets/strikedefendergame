"""Review renders of the T-72 (a video game asset): its worst cases on purpose. Blender, headless; a house of the trim
sheet beside it for scale (its GLB and textures in <house dir>).

    blender -b --factory-startup -P assets/vehicles/t72/tools/render_t72.py -- <t72 dir> <house dir> <out dir>
"""
import bpy, sys, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
T72, HOUSE, OUT = a[0], a[1], a[2]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(T72, "t72.glb"))
O = {o.name: o for o in bpy.context.scene.objects}
bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))
house = [o for o in bpy.context.selected_objects if o.type == "MESH"]
for o in house:
    o.location = (16, 4, 0)
col = bpy.context.scene.collection
bpy.ops.mesh.primitive_plane_add(size=4000); g = bpy.context.object
mg = bpy.data.materials.new("ground"); mg.use_nodes = True
nt = mg.node_tree; bs = nt.nodes["Principled BSDF"]; bs.inputs["Roughness"].default_value = 1.0
noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 0.08
ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].color = (0.10, 0.13, 0.06, 1); ramp.color_ramp.elements[1].color = (0.16, 0.17, 0.08, 1)
nt.links.new(noise.outputs["Fac"], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bs.inputs["Base Color"]); g.data.materials.append(mg)
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 4.5; sun.angle = math.radians(1.5)
so = bpy.data.objects.new("sun", sun); col.objects.link(so); so.rotation_euler = (math.radians(50), 0, math.radians(-140))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.50, 0.60, 0.75, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.2
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
cam = bpy.data.cameras.new("cam"); cam.clip_end = 5000; cam.clip_start = 0.05
co = bpy.data.objects.new("cam", cam); col.objects.link(co); sc.camera = co


LEVEL = {}                                                             # each level's meshes, by their root
for o in bpy.context.scene.objects:
    p = o
    while p.parent and p.parent.name not in ("near", "middle", "far"):
        p = p.parent
    if o.type == "MESH" and p.parent:
        LEVEL.setdefault(p.parent.name, []).append(o)


def show(level):
    for lvl, objs in LEVEL.items():
        for o in objs:
            o.hide_render = lvl != level


def shot(name, pos, look, lens=35, res=(1600, 1000)):
    sc.render.resolution_x, sc.render.resolution_y = res
    co.location = pos; cam.lens = lens
    co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)


show("near")
# Blender's frame after import: forward is +Y (glTF -Z), right +X
shot("front34", (-9.5, 11.0, 2.2), (0, 1.0, 1.0), 35)
shot("side", (-16.0, 1.0, 1.4), (0, 1.0, 1.0), 40)
shot("rear34", (9.0, -10.0, 3.0), (0, -0.5, 1.0), 35)
shot("treetop", (-22.0, 34.0, 25.0), (0, 0.8, 1.0), 50)
shot("above_close", (0.0, 0.8, 40.0), (0, 0.8, 0), 35)
shot("above_300m", (8.0, 2.0, 300.0), (8.0, 2.0, 0), 50)
show("middle")
shot("middle_treetop", (-22.0, 34.0, 25.0), (0, 0.8, 1.0), 50)
shot("middle_300m", (8.0, 2.0, 300.0), (8.0, 2.0, 0), 50)
shot("middle_side", (-16.0, 1.0, 1.4), (0, 1.0, 1.0), 40)
show("far")
shot("far_treetop", (-22.0, 34.0, 25.0), (0, 0.8, 1.0), 50)
shot("far_300m", (8.0, 2.0, 300.0), (8.0, 2.0, 0), 50)

# ---- the game's view: 800 m up, tilted 45 degrees, the tank at its drawn size (the Architect: a body radius of 14 m,
# its box 1.75 x that long, so 24.5 m: 3.53 x life), one on the meadow and one on a road; the middle level, as the
# engine draws it at that range
GAME = 1.75 * 14.0 / 6.95
for o in house:
    o.hide_render = True
road = bpy.data.objects.new("road", bpy.data.meshes.new("road")); col.objects.link(road)
rm = road.data; rm.from_pydata([(30 - 3.5, -300, 0.25), (30 + 3.5, -300, 0.25), (30 + 3.5, 300, 0.25), (30 - 3.5, 300, 0.25)], [], [(0, 1, 2, 3)])
mr = bpy.data.materials.new("asphalt"); mr.use_nodes = True
mr.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.06, 0.06, 0.06, 1)
mr.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
rm.materials.append(mr); rm.update()
root = O["t72"]
root.rotation_mode = "XYZ"; root.scale = (GAME, GAME, GAME); root.location = (-30, 0, 0); root.rotation_euler = (0, 0, math.radians(20))
bpy.context.view_layer.update()
bpy.ops.object.select_all(action="DESELECT")


def select_tree(o):
    o.select_set(True)
    for c in o.children:
        select_tree(c)


select_tree(root)
bpy.context.view_layer.objects.active = root
bpy.ops.object.duplicate(linked=True)
copy = bpy.context.view_layer.objects.active
copy.rotation_mode = "XYZ"; copy.location = (30, 0, 0.25); copy.rotation_euler = (0, 0, 0); root.rotation_euler = (0, 0, math.radians(35))
bpy.context.view_layer.update()
LEVEL.clear()
for o in bpy.context.scene.objects:
    p = o
    while p.parent and p.parent.name.split(".")[0] not in ("near", "middle", "far"):
        p = p.parent
    if o.type == "MESH" and p.parent:
        LEVEL.setdefault(p.parent.name.split(".")[0], []).append(o)
show("middle")
d = 800.0
cam.clip_start = 2.0
shot("game_800m", (0.0, -d, d), (0.0, 0.0, 0.0), 35)
