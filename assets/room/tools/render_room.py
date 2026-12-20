"""In the strike video game: review renders of the operations room's models (P4) under the light the game will give
them: dark, one warm spot on the map table (the table projector), a fainter cool one on each screen's place, nothing
else (the build plan: the room is lit only by its three projectors and their bounce). A green slab stands in for the
map. Blender, headless (EEVEE):

    blender -b --factory-startup -P assets/room/tools/render_room.py -- <assets/room/ops-room.blend> <out dir>

Pictures: the gallery shot (src/ui/room/opsRoom.ts GALLERY: SW, 35 deg down, fov 42), and close views of a bay and its
ledge, the table's rim and a leg, the carpet at a post's foot.
"""
import bpy, sys, os, math
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(a[0]))
OUT = os.path.abspath(a[1]); os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene; col = sc.collection
# the modules laid out as src/ui/room/opsRoom.ts layoutOf does today (Blender: x east, y north, z up; the map's middle
# at the origin, its level z = 0): the floor and ceiling squares, the north and east walls with their bays
B, CEIL, FLOOR, HX, HY = 2.3, 5.6, -0.9, 2.7885 / 2, 2.0735 / 2
NORTH, EAST, WEST, SOUTH = HY + 2.3, HX + 2.4, -HX - 5.0, -HY - 5.0
src = {o.name: o for o in bpy.data.objects if o.type == "MESH"}


def put(name, x, y, z, turn=0.0):
    o = src[name].copy(); col.objects.link(o); o.parent = None; o.hide_render = False
    o.location = (x, y, z); o.rotation_euler = (0, 0, turn)
    return o


for name in ("wall_bay", "bay", "bay_post", "floor_tile", "ceiling_tile"):
    src[name].hide_render = True
x = WEST
while x < EAST:
    y = NORTH
    while y > SOUTH:
        put("floor_tile", x, y, FLOOR); put("ceiling_tile", x, y, FLOOR + CEIL); y -= B
    x += B
for (ax, ay, bx, by, bays) in ((WEST, NORTH, EAST, NORTH, True), (EAST, NORTH, EAST, SOUTH, True),
                               (WEST, SOUTH, WEST, NORTH, False), (EAST, SOUTH, WEST, SOUTH, False)):
    dx, dy = bx - ax, by - ay; ln = math.hypot(dx, dy); ux, uy = dx / ln, dy / ln; turn = math.atan2(uy, ux)
    k = 0
    while k * B < ln:
        put("wall_bay", ax + ux * k * B, ay + uy * k * B, FLOOR, turn); k += 1
    if bays:
        whole = int(ln // B)
        for k in range(whole):
            put("bay", ax + ux * k * B, ay + uy * k * B, FLOOR, turn)
        put("bay_post", ax + ux * whole * B, ay + uy * whole * B, FLOOR, turn)
src["map_table"].hide_render = False

# the map's stand-in, in the well, at the map's level
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0)); mp = bpy.context.object; mp.scale = (2.7885, 2.0735, 1)
mm = bpy.data.materials.new("map"); mm.use_nodes = True; mm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.30, 0.12, 1)
mm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9; mp.data.materials.append(mm)


def spot(name, loc, at, energy, size_deg, colour):
    s = bpy.data.lights.new(name, "SPOT"); s.energy = energy; s.spot_size = math.radians(size_deg); s.spot_blend = 0.35
    s.color = colour; s.shadow_soft_size = 0.05
    o = bpy.data.objects.new(name, s); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


# the table projector over the table, the two screens' projectors (out of frame, before the north wall)
spot("table", (0.0, -0.6, 3.9), (0, 0, 0), 900, 48, (1.0, 0.86, 0.66))
spot("left screen", (-1.35, 1.2, 3.6), (-1.35, 3.0, 1.35), 260, 40, (0.92, 0.94, 1.0))
spot("middle screen", (1.35, 1.2, 3.6), (1.35, 3.0, 1.35), 260, 40, (0.92, 0.94, 1.0))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.0, 0.0, 0.0, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0
sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "AgX"
sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
cam = bpy.data.cameras.new("cam"); cam.sensor_fit = "VERTICAL"; cam.clip_start = 0.05; cam.clip_end = 100
co = bpy.data.objects.new("cam", cam); col.objects.link(co); sc.camera = co


def shot(name, pos, look, fov=42):
    cam.angle = math.radians(fov)
    co.location = pos; co.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)


# the gallery shot (opsRoom.ts: look 0.15 E, 0.45 N, 0.30 up; 5.9 m back along 35 deg yaw from south toward... west, 35 deg down)
look = Vector((0.15, 0.45, 0.30)); p, y = math.radians(35), math.radians(35)
back = Vector((-math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
shot("gallery", look + back * 5.9, look)
shot("close-bay", (-0.4, 1.3, 0.4), (0.4, 3.2, -0.2), fov=40)
shot("close-rim", (1.9, -1.7, 0.55), (1.2, -0.9, -0.35), fov=40)
shot("close-east-bays", (1.2, -2.2, 0.9), (3.6, 0.2, 0.1), fov=50)
