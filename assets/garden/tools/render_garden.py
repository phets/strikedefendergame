"""Review renders of the garden kit (a video game asset): plots fenced beside a house, from eye height, treetop height
and 300 m, with the weathering at a typical 1985 wear and the paint tinted per piece as Rendering's shader does
(garden_atlas.json's formulas, here in Blender's nodes). Blender, headless; the house of the trim sheet for scale.

    blender -b --factory-startup -P assets/garden/tools/render_garden.py -- assets/garden <house dir> <out dir>
"""
import bpy, sys, math, os, json
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
KIT, HOUSE, OUT = a[0], a[1], a[2]
os.makedirs(OUT, exist_ok=True)
SPEC = json.load(open(os.path.join(KIT, "garden_atlas.json"), encoding="utf-8"))["weathering"]
WEAR = 0.6
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, "garden_kit.glb"))
K = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
col = bpy.context.scene.collection


def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


def image(name, colour):
    im = bpy.data.images.load(os.path.join(KIT, name), check_existing=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


# the material: albedo, the paint tint (the object's colour where ORM.B is 1), the weathering, alpha clip
m = bpy.data.materials.new("garden_review"); m.use_nodes = True
N, L = m.node_tree.nodes, m.node_tree.links.new
bsdf = N["Principled BSDF"]
ta = N.new("ShaderNodeTexImage"); ta.image = image("garden_albedo.png", True)
to = N.new("ShaderNodeTexImage"); to.image = image("garden_orm.png", False)
tw = N.new("ShaderNodeTexImage"); tw.image = image("garden_weather.png", False)
tn = N.new("ShaderNodeTexImage"); tn.image = image("garden_normal.png", False)
so = N.new("ShaderNodeSeparateColor"); L(to.outputs["Color"], so.inputs[0])
sw = N.new("ShaderNodeSeparateColor"); L(tw.outputs["Color"], sw.inputs[0])
oi = N.new("ShaderNodeObjectInfo")


def mix(c1, c2, f, blend="MIX"):
    n = N.new("ShaderNodeMix"); n.data_type = "RGBA"; n.blend_type = blend
    for s, v in ((n.inputs[6], c1), (n.inputs[7], c2), (n.inputs[0], f)):
        if isinstance(v, (tuple, float, int)):
            s.default_value = v
        else:
            L(v, s)
    return n.outputs[2]


def mul(x, k):
    n = N.new("ShaderNodeMath"); n.operation = "MULTIPLY"; L(x, n.inputs[0]); n.inputs[1].default_value = k
    return n.outputs[0]


c = mix(ta.outputs["Color"], mix(ta.outputs["Color"], oi.outputs["Color"], 1.0, "MULTIPLY"), so.outputs[2])   # the paint
c = mix(c, lin(SPEC["grime"]["colour"]), mul(sw.outputs[0], WEAR * SPEC["grime"]["strength"]))
c = mix(c, lin(SPEC["moss"]["colour"]), mul(sw.outputs[2], WEAR * SPEC["moss"]["strength"]))
L(c, bsdf.inputs["Base Color"]); L(so.outputs[1], bsdf.inputs["Roughness"]); bsdf.inputs["Metallic"].default_value = 0.0
L(ta.outputs["Alpha"], bsdf.inputs["Alpha"])
nm = N.new("ShaderNodeNormalMap"); L(tn.outputs["Color"], nm.inputs["Color"]); L(nm.outputs[0], bsdf.inputs["Normal"])
for o in K.values():
    o.hide_render = True; o.data.materials.clear(); o.data.materials.append(m)

PAINT = {"white": (0.95, 0.95, 0.93, 1), "green": (0.30, 0.48, 0.32, 1), "brown": (0.42, 0.30, 0.20, 1)}
LEN = {k: (o["length"] if "length" in o.keys() else 0.0) for k, o in K.items()}


def place(kind, p, heading, paint="white"):
    o = K[kind].copy(); col.objects.link(o); o.hide_render = False
    o.rotation_mode = "XYZ"; o.location = (p[0], p[1], 0); o.rotation_euler = (0, 0, heading)
    o.color = PAINT[paint]
    return o


def run(t, a_, b_, paint="white", end=True):
    """Segments of type t from a_ to b_ (Blender x, y), an end post at b_ when asked."""
    h = math.atan2(b_[1] - a_[1], b_[0] - a_[0]); Lr = math.hypot(b_[0] - a_[0], b_[1] - a_[1]); seg = LEN[t + "_segment"]
    s = 0.0
    while s + seg <= Lr + 1e-6:
        place(t + "_segment", (a_[0] + math.cos(h) * s, a_[1] + math.sin(h) * s), h, paint); s += seg
    if end:
        place(t + "_end", b_, h, paint)


bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))
for o in bpy.context.selected_objects:
    o.location = (0, 7, 0)
# the house's plot: white pickets at the front with a wicket, wire on concrete posts along the sides, a corner at each turn
place("picket_corner", (-8, -2), 0, "white"); run("picket", (-8, -2), (-2, -2), "white")
place("picket_gate", (-2, -2), 0, "white"); run("picket", (-1, -2), (9, -2), "white", end=False)
place("wire_corner", (9, -2), 0); run("wire", (9, -2), (9, 18), end=False); place("wire_corner", (9, 18), 0)
run("wire", (9, 18), (-8, 18), end=False); place("wire_corner", (-8, 18), 0); run("wire", (-8, 18), (-8, -2), end=False)
# the neighbour's: a low wall with corner piers and a board door; green pickets beyond
place("wall_corner", (12, -2), 0); run("wall", (12, -2), (18, -2)); place("wall_gate", (18, -2), 0); place("wall_end", (19, -2), 0)
run("wall", (19, -2), (25, -2), end=False); place("wall_corner", (25, -2), 0); run("wall", (25, -2), (25, 10), end=False); place("wall_corner", (25, 10), 0)
run("picket", (12, 10), (24, 10), "green")
# a pasture: post-and-rail with a field gate
place("rail_corner", (-14, -8), 0); run("rail", (-14, -8), (-14, 27), end=False); place("rail_corner", (-14, 27), 0)
run("rail", (-14, 27), (16, 27)); place("rail_gate", (16, 27), 0); place("rail_end", (19, 27), 0); run("rail", (19, 27), (34, 27))
bpy.ops.mesh.primitive_plane_add(size=800); g = bpy.context.object
mg = bpy.data.materials.new("g"); mg.use_nodes = True; mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.15, 0.07, 1)
g.data.materials.append(mg)
sun = bpy.data.lights.new("s", "SUN"); sun.energy = 4.5; sob = bpy.data.objects.new("s", sun); col.objects.link(sob)
sob.rotation_euler = (math.radians(50), 0, math.radians(-140))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 0.75, 1)
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
cam = bpy.data.cameras.new("c"); cam.clip_end = 3000; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co


def shot(n, p, t, lens):
    co.location = p; cam.lens = lens; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, n + ".png"); bpy.ops.render.render(write_still=True)


shot("garden_close", (6, -14, 1.8), (8, 2, 0.6), 30)
shot("garden_treetop", (-16, -32, 22), (8, 8, 0), 35)
shot("garden_300m", (8, -300, 300), (8, 8, 0), 50)
