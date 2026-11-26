"""Review renders of HOG, the game's A-10A (a video game asset). Blender, headless; the T-72 and a house of the trim
sheet beside it for scale (their GLBs and textures in <t72 dir> and <house dir>).

    blender -b --factory-startup -P assets/aircraft/a10/tools/render_a10.py -- <a10 dir> <t72 dir> <house dir> <out dir>

Shots: on the ground with the gear down at eye height and from a treetop; straight above at 300 m beside the house and
the tank; in flight, gear up, three-quarter from below with the load and close in the live view's frame; the moving
parts at their limits; the middle and far levels; the damage mask's three levels drawn as a stand-in shader would.
"""
import bpy, sys, math, os
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
A10, T72, HOUSE, OUT = a
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
bpy.ops.import_scene.gltf(filepath=os.path.join(T72, "t72.glb"))
tank = bpy.context.scene.objects["t72"]
TANK = set(bpy.context.selected_objects)
bpy.ops.import_scene.gltf(filepath=os.path.join(A10, "a10.glb"))
HOG = [o for o in bpy.context.scene.objects if o not in TANK]
root = next(o for o in HOG if o.name == "a10")
bpy.ops.import_scene.gltf(filepath=os.path.join(HOUSE, "sample_house.glb"))
house = [o for o in bpy.context.selected_objects if o.type == "MESH"]
for o in bpy.context.selected_objects:
    if o.parent is None:
        o.location = (22, 6, 0)
tank.rotation_mode = "XYZ"; tank.location = (12, -6, 0); tank.rotation_euler = (0, 0, math.radians(15))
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
cam = bpy.data.cameras.new("cam"); cam.clip_end = 5000; cam.clip_start = 0.05
co = bpy.data.objects.new("cam", cam); col.objects.link(co); sc.camera = co

LEVEL = {}
for o in HOG:
    p = o
    while p.parent and p.parent.name.split(".")[0] not in ("near", "middle", "far"):
        p = p.parent
    if o.type == "MESH" and p.parent:
        LEVEL.setdefault(p.parent.name.split(".")[0], []).append(o)
NODES = {}
for o in HOG:
    NODES.setdefault(o.name.split(".")[0], []).append(o)


def show(level):
    for lvl, objs in LEVEL.items():
        for o in objs:
            o.hide_render = lvl != level or o.name.startswith("muzzle_flash")


def pose(**deg):
    """Turn each named node (every level's copy) about its own +X to the given angle, degrees."""
    for nm, d in deg.items():
        for o in NODES.get(nm, []):
            o.rotation_mode = "QUATERNION"
            if "rest" not in o:
                o["rest"] = list(o.rotation_quaternion)
            from mathutils import Quaternion
            q0 = Quaternion(o["rest"])
            o.rotation_quaternion = q0 @ Quaternion((1, 0, 0), math.radians(d))


def gear(up):
    lim = lambda nm: (NODES[nm][0].get("hingeLimits") or [0, 0])[1]
    pose(**{nm: (lim(nm) if up else 0) for nm in ("gear_L", "gear_R", "gear_nose", "gear_L_door", "gear_R_door", "gear_nose_door")})


def shot(name, pos, look, lens=35, res=(1600, 1000)):
    sc.render.resolution_x, sc.render.resolution_y = res
    co.location = pos; cam.lens = lens
    co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)


# on the ground: the root lifted so the wheels stand on it (groundY), the gear down
root.rotation_mode = "XYZ"; root.location = (0, 0, -root["groundY"]); root.rotation_euler = (0, 0, 0)
show("near"); gear(False)
shot("ground_eye_front34", (-12, 13, 1.7), (0, 1.0, 1.8), 35)
shot("ground_eye_side", (-24, 0.5, 1.7), (0, 0.0, 1.8), 40)
shot("ground_treetop", (-26, 30, 24), (4, 0, 1.0), 40)
shot("above_300m", (8, 0, 300), (8, 0.01, 0), 50)
shot("above_close", (6, -1, 45), (6, -0.99, 0), 35)
# in flight: gear up, high over the field, seen from below with its load, and in the live view's close frame
root.location = (0, 0, 60); gear(True)
shot("air_below34", (-9, 11, 54.5), (0, 0.5, 60), 35)
shot("air_below_rear34", (8, -12, 55.5), (0, -0.5, 60), 35)
shot("air_live_view", (-11, 6, 63), (0, 0.5, 60), 30, (1200, 900))
# the moving parts at their limits: brakes open, flaps down, rudders over, elevators up
pose(aileron_L=-40, aileron_R=-40, airbrake_L=80, airbrake_R=80, flap_L=20, flap_R=20, flap_L_inner=20, flap_R_inner=20,
     rudder_L=30, rudder_R=30, elevator_L=-30, elevator_R=-30)
shot("air_surfaces_limits", (-10, -9, 64), (0, -1.0, 60), 35)
pose(aileron_L=0, aileron_R=0, airbrake_L=0, airbrake_R=0, flap_L=0, flap_R=0, flap_L_inner=0, flap_R_inner=0,
     rudder_L=0, rudder_R=0, elevator_L=0, elevator_R=0)
for o in NODES.get("muzzle_flash", []):
    o.hide_render = not any(o in v for k, v in LEVEL.items() if k == "near")
shot("air_gun_flash", (-5, 7, 59.2), (0, 7.4, 59.5), 40, (1200, 900))
for o in NODES.get("muzzle_flash", []):
    o.hide_render = True
show("middle"); shot("middle_below34", (-9, 11, 54.5), (0, 0.5, 60), 35)
show("far"); shot("far_below34", (-9, 11, 54.5), (0, 0.5, 60), 35)

# ---- the damage mask's three levels, drawn as a stand-in shader would: holes black, soot and scorch darkening the
# paint, each texel from the level its channel holds
show("near")
mat = next(m for m in bpy.data.materials if m.name.startswith("a10") and "flash" not in m.name)
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
base_link = bsdf.inputs["Base Color"].links[0]
src = base_link.from_socket
dmg = nt.nodes.new("ShaderNodeTexImage"); dmg.image = bpy.data.images.load(os.path.join(A10, "a10_damage.png")); dmg.image.colorspace_settings.name = "Non-Color"
sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(dmg.outputs["Color"], sep.inputs[0])
level = nt.nodes.new("ShaderNodeValue"); level.name = "damage_level"


def shown(ch):
    """1 where a channel's value is below the damage level (1 never shows)."""
    le = nt.nodes.new("ShaderNodeMath"); le.operation = "LESS_THAN"; nt.links.new(ch, le.inputs[0]); nt.links.new(level.outputs[0], le.inputs[1])
    return le.outputs[0]


col_ = src
for i, (ch, c, k) in enumerate(((2, (0.05, 0.035, 0.02, 1), 0.85), (1, (0.02, 0.02, 0.02, 1), 0.7), (0, (0.0, 0.0, 0.0, 1), 1.0))):
    mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"
    f = nt.nodes.new("ShaderNodeMath"); f.operation = "MULTIPLY"; nt.links.new(shown(sep.outputs[ch]), f.inputs[0]); f.inputs[1].default_value = k
    nt.links.new(f.outputs[0], mx.inputs[0]); nt.links.new(col_, mx.inputs[6]); mx.inputs[7].default_value = c
    col_ = mx.outputs[2]
nt.links.new(col_, bsdf.inputs["Base Color"])
for i, d in enumerate((0.33, 0.66, 1.0)):
    level.outputs[0].default_value = min(d, 0.999)
    shot(f"damage_{i + 1}", (-11, 6, 63), (0, 0.5, 60), 30, (1200, 900))
