"""Review renders of the street vehicles (a video game asset): parked along a village street beside a house, tinted
per vehicle and worn as Rendering's shader does, at eye height, treetop height and 300 m. Blender, headless.

    blender -b --factory-startup -P assets/streetcars/tools/render_streetcars.py -- assets/streetcars <house dir> <out dir>
"""
import bpy, sys, math, os, json
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
KIT, HOUSE, OUT = a[0], a[1], a[2]
os.makedirs(OUT, exist_ok=True)
SPEC = json.load(open(os.path.join(KIT, "streetcars_atlas.json"), encoding="utf-8"))
WX, PAL = SPEC["weathering"], SPEC["paint"]["palette1985"]
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, "streetcars.glb"))
K = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}


def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


def image(n, colour):
    im = bpy.data.images.load(os.path.join(KIT, n), check_existing=True); im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


m = bpy.data.materials.new("review"); m.use_nodes = True; N, L = m.node_tree.nodes, m.node_tree.links.new; bs = N["Principled BSDF"]
ta = N.new("ShaderNodeTexImage"); ta.image = image("streetcars_albedo.png", True)
to = N.new("ShaderNodeTexImage"); to.image = image("streetcars_orm.png", False)
tw = N.new("ShaderNodeTexImage"); tw.image = image("streetcars_weather.png", False)
tn = N.new("ShaderNodeTexImage"); tn.image = image("streetcars_normal.png", False)
so = N.new("ShaderNodeSeparateColor"); L(to.outputs["Color"], so.inputs[0]); sw = N.new("ShaderNodeSeparateColor"); L(tw.outputs["Color"], sw.inputs[0])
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


tint = N.new("ShaderNodeMix"); tint.data_type = "RGBA"; tint.blend_type = "MULTIPLY"; tint.inputs[0].default_value = 1.0
L(ta.outputs["Color"], tint.inputs[6]); L(oi.outputs["Color"], tint.inputs[7])
c = mix(ta.outputs["Color"], tint.outputs[2], so.outputs[2])
c = mix(c, lin(WX["grime"]["colour"]), mul(sw.outputs[0], 0.6 * WX["grime"]["strength"]))
c = mix(c, lin(WX["dust"]["colour"]), mul(sw.outputs[1], 0.6 * WX["dust"]["strength"]))
L(c, bs.inputs["Base Color"]); L(so.outputs[1], bs.inputs["Roughness"]); L(ta.outputs["Alpha"], bs.inputs["Alpha"])
nm = N.new("ShaderNodeNormalMap"); L(tn.outputs["Color"], nm.inputs["Color"]); L(nm.outputs[0], bs.inputs["Normal"])
for o in K.values():
    o.data.materials.clear(); o.data.materials.append(m); o.hide_render = True


def place(kind, x, y, rot, colour=(255, 255, 255)):
    o = K[kind].copy(); col.objects.link(o); o.hide_render = False
    o.rotation_mode = "XYZ"; o.location = (x, y, 0); o.rotation_euler = (0, 0, rot)
    o.color = tuple(v / 255 * 1.08 for v in colour) + (1,)                 # the tint relative to the neutral grey body


bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))
# parked along the street's kerb (Blender y = -7), facing along +x (glTF +Z, the front, is Blender -Y: turned 90 degrees)
R = math.radians(90)
place("trabant", -9.0, -7.0, R, PAL["trabant"][1]); place("wartburg", -3.5, -7.0, R, PAL["wartburg"][0])
place("barkas", 2.5, -7.1, R, PAL["barkas"][1]); place("trabant", 7.5, -7.0, R, PAL["trabant"][2])
place("moped_s51", -0.5, -5.2, R); place("bicycle_stand", 4.5, -4.8, 0.0)
place("tractor_zt300", 15.0, -9.6, -R, PAL["tractor"][0]); place("trailer_2axle", 20.5, -9.6, -R)
bpy.ops.mesh.primitive_plane_add(size=600); g = bpy.context.object
mg = bpy.data.materials.new("g"); mg.use_nodes = True; mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.15, 0.07, 1)
mg.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1.0; g.data.materials.append(mg)
bpy.ops.mesh.primitive_plane_add(size=1); road = bpy.context.object; road.scale = (70, 7, 1); road.location = (5, -9.5, 0.01)
mr = bpy.data.materials.new("road"); mr.use_nodes = True; mr.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.06, 0.06, 0.06, 1)
mr.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95; road.data.materials.append(mr)
sun = bpy.data.lights.new("s", "SUN"); sun.energy = 4.5; sob = bpy.data.objects.new("s", sun); col.objects.link(sob)
sob.rotation_euler = (math.radians(50), 0, math.radians(-150))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.6, 0.75, 1)
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"; sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
cam = bpy.data.cameras.new("c"); cam.clip_end = 3000; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co


def shot(n, p, t, lens):
    co.location = p; cam.lens = lens; co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, n + ".png"); bpy.ops.render.render(write_still=True)


shot("street_eye", (-14, -16, 1.6), (4, -6.5, 1.0), 30)
shot("street_treetop", (-6, -34, 22), (6, -6, 0.5), 35)
shot("street_300m", (5, -300, 300), (5, -7, 0), 50)
