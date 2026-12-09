"""In the strike video game: review renders of our M1 (a video game asset) beside the enemy's T-72, each at the size the
game draws it (every vehicle the rules' body long: src/render/units/lookUnits.ts scales a model by its `size.length`),
a house of the trim sheet behind them. Blender, headless (EEVEE):

    blender -b --factory-startup -P assets/vehicles/m1/tools/render_m1.py -- <m1.glb> <t72.glb> <house.glb> <out dir> [<old m1.glb>]

Pictures: the pair from the play camera's tilt and from low; the turret traversed and the gun raised and lowered, the
muzzle marked; the three levels side by side (and the old middle level, given the old file); the belt's links close.
"""
import bpy, sys, math, os
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index("--") + 1:]
M1, T72, HOUSE, OUT = a[:4]
OLD = a[4] if len(a) > 4 else None
os.makedirs(OUT, exist_ok=True)
DRAWN = 1.75 * 5.7                                                    # the drawn length, m (lookUnits.ts LENGTH_PER_BODY x the body)
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def load(path, at, heading=0.0):
    """A packed vehicle, scaled as the game draws it, its levels by name, standing at `at` facing `heading` (rad, from
    +Y, clockwise)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    root = next(o for o in new if o.parent is None and o.type == "EMPTY" and any(c.name.split(".")[0] in ("near", "middle", "far") for c in o.children))
    size = root.get("size") or {}
    real = size.get("length", 6.95)
    root.scale = (DRAWN / real,) * 3
    root.location = at; root.rotation_euler = (0, 0, -heading)
    levels = {c.name.split(".")[0]: c for c in root.children}
    nodes = {}
    for lvl, e in levels.items():
        for o in e.children_recursive:
            nodes[(lvl, o.name.split(".")[0])] = o
    return root, levels, nodes


def show(levels, which):
    for lvl, e in levels.items():
        for o in [e] + list(e.children_recursive):
            o.hide_render = lvl != which


m1, m1_lv, m1_n = load(M1, (-4.5, 0, 0))
t72, t72_lv, t72_n = load(T72, (4.5, 0, 0))
show(m1_lv, "near"); show(t72_lv, "near")
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=HOUSE)
house = [o for o in bpy.data.objects if o not in before and o.parent is None]
for o in house:
    o.location = (0, 22, 0)
bpy.ops.mesh.primitive_plane_add(size=4000); g = bpy.context.object
mg = bpy.data.materials.new("ground"); mg.use_nodes = True
nt = mg.node_tree; bs = nt.nodes["Principled BSDF"]; bs.inputs["Roughness"].default_value = 1.0
noise = nt.nodes.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 0.08
ramp = nt.nodes.new("ShaderNodeValToRGB"); ramp.color_ramp.elements[0].color = (0.13, 0.17, 0.06, 1); ramp.color_ramp.elements[1].color = (0.19, 0.21, 0.09, 1)
nt.links.new(noise.outputs["Fac"], ramp.inputs[0]); nt.links.new(ramp.outputs[0], bs.inputs["Base Color"]); g.data.materials.append(mg)
sun = bpy.data.lights.new("sun", "SUN"); sun.energy = 4.5; sun.angle = math.radians(1.5)
so = bpy.data.objects.new("sun", sun); col.objects.link(so); so.rotation_euler = (math.radians(50), 0, math.radians(-140))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.50, 0.60, 0.75, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.2
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
cam = bpy.data.cameras.new("cam"); cam.clip_end = 5000; cam.clip_start = 0.05
co = bpy.data.objects.new("cam", cam); col.objects.link(co); sc.camera = co


def shot(name, pos, look, lens=35, res=(1200, 750), ortho=None):
    sc.render.resolution_x, sc.render.resolution_y = res
    cam.type = "ORTHO" if ortho else "PERSP"
    if ortho:
        cam.ortho_scale = ortho
    cam.lens = lens
    co.location = pos
    co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


# 1. The pair at the play camera's tilt (45 degrees) and from low beside them, the house behind.
shot("pair_play", (-14, -26, 28), (0, 2, 1), lens=50)
shot("pair_low", (-16, -20, 3.2), (0, 1, 1.6), lens=35)
# 2. The turret and gun: traversed 40 degrees and raised 10, then traversed -60 and lowered 4; the muzzle marked.
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.12); mark = bpy.context.object
mm = bpy.data.materials.new("mark"); mm.use_nodes = True; mm.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1, 0.3, 0.05, 1)
mm.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 30; mark.data.materials.append(mm)
tu, gu = m1_n[("near", "turret")], m1_n[("near", "gun")]
for k, (trav, el) in enumerate(((40, 10), (-60, -4))):
    # (The importer keeps each node's frame Z up: the turret turns about its Z, the gun rises about its X.)
    tu.rotation_euler = (0, 0, math.radians(-trav)); gu.rotation_euler = (math.radians(el), 0, 0)
    bpy.context.view_layer.update()
    mark.location = m1_n[("near", "muzzle")].matrix_world.translation
    shot(f"aim_{k}", (-4.5 - 9, -11, 6.5), (-4.5, 0, 1.5), lens=40)
tu.rotation_euler = gu.rotation_euler = (0, 0, 0)
mark.hide_render = True
# 3. The levels side by side: near, middle, far (and the old middle), each its own copy, from the play camera's tilt.
t72.hide_render = True
for o in t72.children_recursive:
    o.hide_render = True
show(m1_lv, "near")
copies = [(m1, m1_lv)]
for k, lvl in enumerate(("middle", "far")):
    r, lv, n = load(M1, (-4.5 + 11 * (k + 1), 0, 0)); show(lv, lvl); copies.append((r, lv))
if OLD:
    r, lv, n = load(OLD, (-4.5 + 33, 0, 0)); show(lv, "middle")
shot("levels", (12, -30, 20), (12, 0, 1), lens=35, res=(1600, 700))
shot("levels_side", (12, -40, 2.0), (12, 0, 1.2), ortho=48, res=(1600, 500))
# 4. The belt's links close, on the near level.
shot("belt", (-4.5 - 5.5, -4.0, 0.8), (-4.5 - 1.8, 0.5, 0.4), lens=50)
# 5. The bumper codes, front and rear, square on (the markings must read the right way round).
for o in [m1] + list(m1.children_recursive):
    o.hide_render = False
show(m1_lv, "near")
shot("plates_front", (-4.5, 12, 1.0), (-4.5, 0, 0.8), lens=50, res=(1000, 500))
shot("plates_rear", (-4.5, -12, 1.0), (-4.5, 0, 0.8), lens=50, res=(1000, 500))
