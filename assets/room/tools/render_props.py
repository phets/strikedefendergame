"""In the strike video game: review renders of the operations room's props (P5) staged in a corner of the room's own
modules, under the light the game gives them: dark, one warm spot on the map table, fainter cool ones on the screens'
places (the build plan: only three projectors and their bounce). Blender, headless (EEVEE):

    blender -b --factory-startup -P assets/room/tools/render_props.py -- <assets/room> <out dir>

Pictures: the corner from the gallery's height (the R5 mock-up's view); close views of the screen and whiteboard, the
plotting board, the chairs, the phones and papers, the plates and a bin, the railing.
"""
import bpy, sys, os, math
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
ROOT, OUT = os.path.abspath(a[0]), os.path.abspath(a[1]); os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; col = sc.collection


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, name))
    return {o.name.split(".")[0]: o for o in bpy.data.objects if o not in before and o.type == "MESH"}


room, props = load("ops-room.glb"), load("ops-props.glb")
for o in list(room.values()) + list(props.values()):
    o.hide_render = True


def put(src, x, y, z, turn=0.0):
    """A copy of `src` at (x, y, z) (Blender: x east, y north, z up), turned `turn` rad about Z (0: its front south)."""
    o = src.copy(); col.objects.link(o); o.parent = None; o.hide_render = False
    o.location = (x, y, z); o.rotation_euler = (0, 0, turn); o.scale = (1, 1, 1)
    return o


# (The importer brings the nodes in Z-up already; a prop's front, glTF +Z, is Blender's -Y: south at turn 0, west at
# turn -90 deg.)
B, FLOOR = 2.3, -0.9
for i in range(-2, 2):
    for j in range(-2, 2):
        put(room["floor_tile"], i * B, (j + 1) * B, FLOOR)
for i in range(-2, 2):
    put(room["wall_bay"], i * B, 2.6, FLOOR)                                            # the back (west) wall, facing us
    put(room["bay"], i * B, 2.6, FLOOR)
for j in range(0, 2):
    put(room["wall_bay"], 2.3, 2.6 - j * B, FLOOR, turn=-math.pi / 2)                     # the side (north) wall
put(room["map_table"], 0.0, -0.6, 0.0)
put(room["map_table_bed"], 0.0, -0.6, -0.15)
# the props, as R5 has them
put(props["whiteboard"], -1.35, 2.58, FLOOR + 0.95); put(props["whiteboard_face"], -1.35, 2.58, FLOOR + 0.95)
put(props["display_plate_e"], -1.6, 2.53, FLOOR + 0.86)
for x in (-1.35, 1.35):
    put(props["roller_screen"], x, 2.25, FLOOR + 3.05); put(props["roller_screen_fabric"], x, 2.25, FLOOR + 3.05)
    put(props["roller_screen_bar"], x, 2.25, FLOOR + 3.05 - 1.6)
put(props["plotting_board"], 2.25, 0.6, FLOOR + 0.82, turn=-math.pi / 2)
put(props["display_plate_t"], 2.2, 1.2, FLOOR + 0.76, turn=-math.pi / 2)
put(props["wall_phone"], 2.25, 1.85, FLOOR + 1.45, turn=-math.pi / 2)
put(props["chair_orange"], -0.4, 1.0, FLOOR, turn=math.pi)
put(props["chair_green"], -1.9, -1.7, FLOOR, turn=-2.4)
put(props["desk_phone"], 1.25, -1.0, 0.012, turn=0.3); put(props["papers"], 1.15, -0.45, 0.012)
put(props["bin"], 0.8, 2.25, FLOOR); put(props["bin"], 2.0, 1.95, FLOOR)
put(props["gallery_railing"], -3.4, -3.0, FLOOR + 0.2, turn=-0.6)
# the map's stand-in
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -0.6, 0.0)); mp = bpy.context.object; mp.scale = (2.7885, 2.0735, 1)
mm = bpy.data.materials.new("map"); mm.use_nodes = True; mm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.3, 0.12, 1)
mp.data.materials.append(mm)


def spot(name, loc, at, energy, size_deg, colour):
    s = bpy.data.lights.new(name, "SPOT"); s.energy = energy; s.spot_size = math.radians(size_deg); s.spot_blend = 0.35; s.color = colour; s.shadow_soft_size = 0.05
    o = bpy.data.objects.new(name, s); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


spot("table", (0.0, -1.2, 3.9), (0, -0.6, 0), 900, 48, (1.0, 0.86, 0.66))
spot("left screen", (-1.35, 0.6, 3.6), (-1.35, 2.25, 1.4), 300, 38, (0.92, 0.94, 1.0))
spot("middle screen", (1.35, 0.6, 3.6), (1.35, 2.25, 1.4), 300, 38, (0.92, 0.94, 1.0))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.03, 0.035, 0.04, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"; sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
cam = bpy.data.cameras.new("cam"); cam.sensor_fit = "VERTICAL"; cam.clip_start = 0.02
co = bpy.data.objects.new("cam", cam); col.objects.link(co); sc.camera = co


def shot(name, pos, look, fov=42):
    cam.angle = math.radians(fov)
    co.location = pos; co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)


shot("corner", (-2.6, -4.6, 3.6), (0.3, 0.6, 0.2))
shot("close-screens", (-0.2, -0.6, 1.6), (-0.6, 2.4, 1.0), fov=55)
shot("close-plotting-board", (0.2, -0.2, 0.9), (2.25, 0.8, 0.4), fov=50)
shot("close-chairs", (-2.4, 0.0, 0.2), (-1.0, 0.4, -0.5), fov=55)
shot("close-phones-papers", (0.5, -1.9, 0.55), (1.2, -0.7, 0.0), fov=40)
shot("close-railing", (-4.2, -4.2, 1.4), (-2.5, -3.4, -0.4), fov=50)
