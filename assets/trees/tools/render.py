"""Scratch: a tree GLB's levels rendered with EEVEE, headless.

blender -b --factory-startup -P render_tree.py -- <tree.glb> <out dir> <name>

Shots: `side` (near and middle side by side at eye height, 60 m off), `treetop` (a stand of near trees from 30 m up,
the worst case the brief names), `above` (straight down), `mid_far` (near and middle at 300 m, as the middle level is
seen).
"""
import bpy, sys, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT, NAME = a[0], a[1], a[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
src = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
# the vertex colour holds the wind's weights, not a tint: the importer multiplies it into the base colour (glTF's
# rule for COLOR_0), so take it out of every material
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    for n in list(m.node_tree.nodes):
        if n.type == "VERTEX_COLOR":
            for l in list(n.outputs[0].links) + list(n.outputs[1].links if len(n.outputs) > 1 else []):
                sock = l.to_socket
                m.node_tree.links.remove(l)
                try:
                    sock.default_value = (1, 1, 1, 1) if len(sock.default_value) == 4 else 1.0
                except TypeError:
                    sock.default_value = 1.0
            m.node_tree.nodes.remove(n)
col = bpy.context.scene.collection
for o in src.values():
    o.hide_render = True


def place(name, x, y, rot=0.0, s=1.0):
    o = src[name].copy(); o.hide_render = False; o.location = (x, y, 0); o.rotation_euler = (math.pi / 2, 0, rot)
    o.scale = (s, s, s); col.objects.link(o); return o


# the glTF importer turns +Y up into Blender's +Z by rotating the node; the copies keep the mesh, set it again
for o in src.values():
    o.rotation_euler = (0, 0, 0)


def place(name, x, y, rot=0.0, s=1.0):                    # noqa: F811 (the importer bakes the axis into the mesh)
    o = src[name].copy(); o.hide_render = False; o.location = (x, y, 0); o.rotation_euler = (0, 0, rot)
    o.scale = (s, s, s); col.objects.link(o); return o


bpy.ops.mesh.primitive_plane_add(size=2000, location=(0, 0, 0))
g = bpy.context.object; mg = bpy.data.materials.new("grass"); mg.use_nodes = True
mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.10, 0.16, 0.05, 1)
mg.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
g.data.materials.append(mg)
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 4.0; sun.angle = math.radians(2)
so = bpy.data.objects.new("sun", sun); col.objects.link(so); so.rotation_euler = (math.radians(45), 0, math.radians(-35))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.65, 0.8, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x, sc.render.resolution_y = 1400, 900
sc.view_settings.view_transform = "AgX"
cam = bpy.data.cameras.new("c"); cam.clip_end = 5000; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co


def shot(name, p, t, lens):
    co.location = p; cam.lens = lens
    co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, f"{NAME}_{name}.png")
    bpy.ops.render.render(write_still=True)


def clear():
    for o in list(col.objects):
        if o.type == "MESH" and o.name not in src and o is not g and o is not man:
            bpy.data.objects.remove(o)


# near and middle side by side; a 1.8 m man between them
SWAP = os.environ.get("SWAP") == "1"          # the lead's blind test: which side is which is not shown
place("near", 9 if SWAP else -9, 0); place("middle", -9 if SWAP else 9, 0)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.9)); bpy.context.object.scale = (0.45, 0.3, 1.8)
man = bpy.context.object
shot("side", (0, -62, 9), (0, 0, 13), 35)
shot("mid_far", (0, -330, 30), (0, 0, 12), 60)
man.hide_render = True; clear()
# a stand of near trees, seen from treetop height and from above
import random
random.seed(7)
for i in range(18):
    place("near", random.uniform(-30, 30), random.uniform(0, 60), random.uniform(0, 6.28), random.uniform(0.75, 1.15))
shot("treetop", (-45, -40, 30), (0, 25, 14), 32)
shot("above", (0, 25, 160), (0, 25.01, 0), 30)
