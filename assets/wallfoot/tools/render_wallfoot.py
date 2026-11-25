"""Review renders of the wall-foot kit (a video game asset) at a house's front: steps at the door, shrubs and weeds
along the wall, ivy and a vine on it, and Rendering's own gravel strip, pavement and kerb drawn here from the atlas's
tiling regions, at eye height and from treetop height. Blender, headless.

    blender -b --factory-startup -P assets/wallfoot/tools/render_wallfoot.py -- assets/wallfoot <house dir> <out dir>
"""
import bpy, sys, math, os, json
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
KIT, HOUSE, OUT = a[0], a[1], a[2]
os.makedirs(OUT, exist_ok=True)
REG = json.load(open(os.path.join(KIT, "wallfoot_atlas.json"), encoding="utf-8"))["regions"]
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, "wallfoot_kit.glb"))
K = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
for o in K.values():
    o.hide_render = True
bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))
FRONT = -4.0                                                           # the sample house's front wall (Blender y)


def place(kind, x, y=FRONT - 0.035, rot=0.0, s=1.0):
    o = K[kind].copy(); col.objects.link(o); o.hide_render = False
    o.rotation_mode = "XYZ"; o.location = (x, y, 0); o.rotation_euler = (0, 0, rot); o.scale = (s, s, s)


# the door's two steps (its sill is 0.6 m up: the two-step piece on a one-step), shrubs, weeds; ivy and a vine
place("step_2", 0.0); place("step_1", 0.0, FRONT - 0.035 - 0.6)
for x, k, s in ((-2.3, "shrub_lilac", 1.0), (-1.15, "shrub_box", 0.9), (1.4, "shrub_box", 0.9), (3.4, "shrub_privet", 1.0)):
    place(k, x, s=s)
place("climber_ivy", -4.0); place("climber_vine", 2.6)
import random
random.seed(5)
for i in range(26):
    x = random.uniform(-4.9, 4.9)
    if abs(x) < 0.9:
        continue
    place(random.choice(["weed_grass", "weed_grass", "weed_moss", "weed_dandelion", "weed_nettle"]), x,
          FRONT - 0.04 - random.uniform(0, 0.3), random.uniform(0, 3.1), random.uniform(0.6, 1.1))


# Rendering's ground: a gravel strip at the wall, slabs, a kerb (its tiling regions, cropped here into tiled images)
atlas = bpy.data.images.load(os.path.join(KIT, "wallfoot_albedo.png"))
W = atlas.size[0]
import numpy as np
px = np.array(atlas.pixels[:], np.float32).reshape(W, W, 4)[::-1]


def tiled(name, region, x0, x1, y0, y1, z, metres):
    r = REG[region]["rect"]; crop = px[r[1]:r[1] + r[3], r[0]:r[0] + r[2]][::-1].copy()
    im = bpy.data.images.new(name, r[2], r[3]); im.pixels = crop.ravel()
    m = bpy.data.materials.new(name); m.use_nodes = True; N = m.node_tree.nodes
    t = N.new("ShaderNodeTexImage"); t.image = im; m.node_tree.links.new(t.outputs[0], N["Principled BSDF"].inputs["Base Color"])
    N["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(); su, sv = (x1 - x0) / metres[0], abs(y1 - y0) / metres[1]
    for li, (u, v) in zip(range(4), [(0, 0), (su, 0), (su, sv), (0, sv)]):
        uv.data[li].uv = (u, v)
    me.materials.append(m); o = bpy.data.objects.new(name, me); col.objects.link(o)


tiled("gravel", "gravel", -5.2, 5.2, FRONT - 0.035, FRONT - 0.4, 0.01, [1.0, 1.0])
tiled("slabs", "slabs", -9, 9, FRONT - 1.25, FRONT - 2.75, 0.12, [1.2, 1.2])
tiled("kerb", "kerb", -9, 9, FRONT - 2.75, FRONT - 2.9, 0.12, [2.0, 0.15])
bpy.ops.mesh.primitive_plane_add(size=400); g = bpy.context.object
mg = bpy.data.materials.new("g"); mg.use_nodes = True; mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.15, 0.07, 1)
g.data.materials.append(mg)
bpy.ops.mesh.primitive_plane_add(size=1); road = bpy.context.object; road.scale = (18, 5, 1); road.location = (0, FRONT - 5.4, 0.005)
mr = bpy.data.materials.new("road"); mr.use_nodes = True; mr.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.05, 0.05, 0.05, 1)
road.data.materials.append(mr)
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


shot("wallfoot_eye", (3.5, -13.5, 1.7), (-0.5, -4, 1.2), 30)
shot("wallfoot_treetop", (8, -26, 20), (0, -3, 1.5), 35)
