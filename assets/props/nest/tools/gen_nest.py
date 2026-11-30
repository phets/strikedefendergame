"""The nest team (the strike video game's BMP-2 dismounted SAM team, type id 'nest'): three 1985 Soviet motor-rifle
soldiers, a gunner with a 9K32 Strela-2 (SA-7) launcher, his assistant with the spare round's tube on his back and a
rifleman with an AK-74, built here in Blender (no download).

Run headless: blender -b --factory-startup -P assets/props/nest/tools/gen_nest.py -- <absolute out dir>
It writes nest.glb and nest_albedo.png (one 64 px palette atlas, painted flat).

File frame (glTF): metres at life size (the game scales units 1.5 x), Y up, the team facing +Z. One mesh, `nest_team`, rigidly skinned (each part to one bone) to one
armature, `nest`: each soldier's bones are prefixed `gunner_`, `loader_`, `rifle_`; his `<who>_root` bone stands on
the ground under his hips, so Rendering can place each one apart. Three animations key every bone:
- `run`: the run-in from the carrier, a loop of two strides (0.64 s), in place (Rendering moves the roots);
- `kneel`: 0.8 s, once, from the run's first frame to the firing position (the gunner's tube up on his right shoulder);
- `aim`: 2 s, a loop: held in the firing position, a slight sway.
Built for the battle camera: the silhouette reads (the helmet's dome, the tube on the shoulder), not the detail; the
tube 10 % fatter than the real 72 mm so it holds a pixel.

@module
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Matrix, Vector, Euler, Quaternion

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
FPS = 24
ATLAS, CELL = 64, 16
# The palette (1985 Soviet field kit, sRGB): its cells, column and row from the atlas's bottom left.
PALETTE = {
    "uniform": ((0, 0), (98, 92, 62)),      # M69 field uniform, olive khaki
    "webbing": ((1, 0), (74, 66, 44)),      # belt, pouches, the case
    "helmet": ((2, 0), (58, 66, 46)),       # SSh-68, green
    "boots": ((3, 0), (30, 28, 26)),
    "skin": ((0, 1), (170, 126, 98)),
    "tube": ((1, 1), (62, 72, 50)),         # the launcher's tube, green
    "metal": ((2, 1), (40, 40, 38)),        # the grip, the rifle's metal
    "wood": ((3, 1), (96, 54, 34)),         # the AK-74's furniture
}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
col = scene.collection
MAT = bpy.data.materials.new("nest"); MAT.use_nodes = True


def paint_atlas(path):
    img = np.zeros((ATLAS, ATLAS, 4), np.float32); img[..., 3] = 1
    for (cx, cy), rgb in PALETTE.values():
        img[cy * CELL:(cy + 1) * CELL, cx * CELL:(cx + 1) * CELL, :3] = np.array(rgb) / 255.0
    im = bpy.data.images.new("nest_albedo", ATLAS, ATLAS)
    im.pixels.foreach_set(img.ravel())                  # Blender's rows run bottom up, as the cells do
    im.filepath_raw = path; im.file_format = "PNG"; im.save()
    return im


def material(im):
    nt = MAT.node_tree; bsdf = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = im; t.interpolation = "Closest"
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.85


def uv_cell(me, kind):
    (cx, cy), _ = PALETTE[kind]
    u, v = (cx + 0.5) * CELL / ATLAS, (cy + 0.5) * CELL / ATLAS
    uv = me.uv_layers.new(name="UVMap")
    for l in uv.data:
        l.uv = (u, v)


# ---- the parts' shapes (Blender frame: Z up, the soldier facing -Y) ----

def mesh_from(bm, name, kind):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = False
    uv_cell(me, kind); me.materials.append(MAT)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return o


def box(name, kind, size, at, taper=1.0):
    """A box `size` (x, y, z) centred `at`; its top `taper` times its bottom's width."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        k = taper if v.co.z > 0 else 1.0
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * (1 + (k - 1) * 0.5), v.co.z * size[2])) + Vector(at)
    return mesh_from(bm, name, kind)


def rod(name, kind, a, b, r, seg=6, r2=None):
    """A cylinder from point `a` to point `b`, radius `r` (at `b`: `r2`)."""
    a, b = Vector(a), Vector(b); d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    rot = d.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=bm.verts)
    return mesh_from(bm, name, kind)


def dome(name, kind, at, r, brim):
    """The SSh-68's shape: a low dome with a flared rim, `brim` wider than the dome."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r)
    for v in [v for v in bm.verts if v.co.z < -r * 0.05]:
        bm.verts.remove(v)
    rim = [v for v in bm.verts if abs(v.co.z) < r * 0.2]
    for v in rim:
        v.co.x *= brim; v.co.y *= brim; v.co.z = -r * 0.18
    bmesh.ops.contextual_create(bm, geom=[e for e in bm.edges if e.is_boundary])
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return mesh_from(bm, name, kind)


def sphere(name, kind, at, r):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    bmesh.ops.translate(bm, vec=Vector(at), verts=bm.verts)
    return mesh_from(bm, name, kind)


# ---- the armature ----
TEAM = {"gunner": (0.0, 0.0), "loader": (-1.2, 1.1), "rifle": (1.1, 0.6)}   # each one's place: x, y (behind: +y)
arm_data = bpy.data.armatures.new("nest"); ARM = bpy.data.objects.new("nest", arm_data); col.objects.link(ARM)
bpy.context.view_layer.objects.active = ARM
bpy.ops.object.mode_set(mode="EDIT")
BONES = {}   # name: (head, tail, parent)


def skeleton(who, x, y):
    P = lambda dx, dz: Vector((x + dx, y, dz))
    b = {
        "root": (P(0, 0), P(0, 0.2), None),
        "hips": (P(0, 0.95), P(0, 1.05), "root"),
        "spine": (P(0, 1.0), P(0, 1.42), "hips"),
        "head": (P(0, 1.45), P(0, 1.68), "spine"),
        "arm_L": (P(0.20, 1.40), P(0.22, 1.12), "spine"),
        "fore_L": (P(0.22, 1.12), P(0.23, 0.86), "arm_L"),
        "arm_R": (P(-0.20, 1.40), P(-0.22, 1.12), "spine"),
        "fore_R": (P(-0.22, 1.12), P(-0.23, 0.86), "arm_R"),
        "thigh_L": (P(0.10, 0.92), P(0.10, 0.50), "hips"),
        "shin_L": (P(0.10, 0.50), P(0.10, 0.09), "thigh_L"),
        "thigh_R": (P(-0.10, 0.92), P(-0.10, 0.50), "hips"),
        "shin_R": (P(-0.10, 0.50), P(-0.10, 0.09), "thigh_R"),
        "kit": (P(0, 1.30), P(0, 1.40), "spine"),          # what he carries: the tube, the rifle
    }
    for k, (h, t, p) in b.items():
        e = arm_data.edit_bones.new(f"{who}_{k}"); e.head, e.tail, e.roll = h, t, 0.0
        if p:
            e.parent = arm_data.edit_bones[f"{who}_{p}"]
        BONES[f"{who}_{k}"] = (h, t)


for who, (x, y) in TEAM.items():
    skeleton(who, x, y)
bpy.ops.object.mode_set(mode="OBJECT")


def attach(o, bone):
    """Part `o` (modelled in place, at rest) rides bone `bone`: all its vertices weighted 1 to it (rigid skinning, so the
    whole team is one skinned mesh, one draw)."""
    vg = o.vertex_groups.new(name=bone)
    vg.add(list(range(len(o.data.vertices))), 1.0, "REPLACE")


def soldier(who, x, y):
    P = lambda dx, dy, dz: (x + dx, y + dy, dz)
    parts = [
        (box(f"{who}_pelvis", "uniform", (0.34, 0.22, 0.20), P(0, 0, 0.92)), "hips"),
        (box(f"{who}_belt", "webbing", (0.36, 0.24, 0.06), P(0, 0, 1.03)), "hips"),
        (box(f"{who}_torso", "uniform", (0.36, 0.22, 0.42), P(0, 0, 1.24), taper=1.12), "spine"),
        (box(f"{who}_pouches", "webbing", (0.26, 0.06, 0.14), P(0, -0.13, 1.14)), "spine"),
        (rod(f"{who}_neck", "skin", P(0, 0, 1.42), P(0, 0, 1.50), 0.05), "head"),
        (sphere(f"{who}_face", "skin", P(0, -0.01, 1.56), 0.095), "head"),
        (dome(f"{who}_helmet", "helmet", P(0, 0.0, 1.60), 0.125, 1.18), "head"),
    ]
    for s, sx in (("L", 1), ("R", -1)):
        parts += [
            (rod(f"{who}_uarm_{s}", "uniform", P(0.20 * sx, 0, 1.42), P(0.22 * sx, 0, 1.12), 0.06, r2=0.052), f"arm_{s}"),
            (rod(f"{who}_farm_{s}", "uniform", P(0.22 * sx, 0, 1.12), P(0.23 * sx, 0, 0.90), 0.05, r2=0.045), f"fore_{s}"),
            (box(f"{who}_hand_{s}", "skin", (0.06, 0.08, 0.09), P(0.23 * sx, 0, 0.84)), f"fore_{s}"),
            (rod(f"{who}_thigh_{s}", "uniform", P(0.10 * sx, 0, 0.95), P(0.10 * sx, 0, 0.50), 0.085, r2=0.07), f"thigh_{s}"),
            (rod(f"{who}_shin_{s}", "boots", P(0.10 * sx, 0, 0.50), P(0.10 * sx, 0, 0.10), 0.068, r2=0.06), f"shin_{s}"),
            (box(f"{who}_boot_{s}", "boots", (0.11, 0.27, 0.10), P(0.10 * sx, -0.05, 0.05)), f"shin_{s}"),
        ]
    if who == "gunner":
        # The 9K32's launcher on the right shoulder, pointing ahead and a little up: the tube (1.47 m), the front cap,
        # the pistol grip with the thermal battery under it, the folding sight.
        sh = Vector(P(-0.17, 0, 1.47)); d = Vector((0, -math.cos(math.radians(12)), math.sin(math.radians(12))))
        a, b = sh - d * 0.62, sh + d * 0.85
        parts += [(rod("gunner_tube", "tube", a, b, 0.04, seg=8), "kit"),
                  (rod("gunner_tube_cap", "tube", b, b + d * 0.04, 0.046, seg=8), "kit"),
                  (rod("gunner_tube_tail", "tube", a - d * 0.03, a, 0.046, seg=8), "kit"),
                  (box("gunner_grip", "metal", (0.04, 0.06, 0.13), sh + d * 0.12 + Vector((0, 0, -0.10))), "kit"),
                  (rod("gunner_battery", "metal", sh + d * 0.30 + Vector((0, 0, -0.05)), sh + d * 0.30 + Vector((0, 0, -0.20)), 0.03), "kit"),
                  (box("gunner_sight", "metal", (0.02, 0.02, 0.07), sh + d * 0.55 + Vector((0.03, 0, 0.06))), "kit")]
    if who == "loader":
        # The spare round's tube in its case, slung across his back.
        parts += [(rod("loader_spare", "webbing", P(0.18, 0.16, 0.85), P(-0.22, 0.16, 1.80), 0.05, seg=8), "kit")]
    if who in ("loader", "rifle"):
        # The AK-74 held across the chest: barrel and receiver, the magazine's curve, the stock.
        g = Vector(P(-0.05, -0.22, 1.12)); d = Vector((0.55, -0.15, 0.45)).normalized()
        parts += [(rod(f"{who}_ak_barrel", "metal", g, g + d * 0.52, 0.016, seg=5), "kit"),
                  (box(f"{who}_ak_body", "metal", (0.05, 0.05, 0.08), g + d * 0.05), "kit"),
                  (rod(f"{who}_ak_mag", "metal", g + d * 0.08, g + d * 0.16 + Vector((0, -0.03, -0.20)), 0.022, seg=4), "kit"),
                  (rod(f"{who}_ak_stock", "wood", g, g - d * 0.30, 0.03, seg=4, r2=0.04), "kit"),
                  (rod(f"{who}_ak_guard", "wood", g + d * 0.10, g + d * 0.28, 0.025, seg=5), "kit")]
    for o, bone in parts:
        attach(o, f"{who}_{bone}")


for who, (x, y) in TEAM.items():
    soldier(who, x, y)

# The parts joined into one mesh, `nest_team`, skinned to the armature.
parts = [o for o in col.objects if o.type == "MESH"]
bpy.ops.object.select_all(action="DESELECT")
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
TEAM_MESH = bpy.context.view_layer.objects.active; TEAM_MESH.name = TEAM_MESH.data.name = "nest_team"
TEAM_MESH.parent = ARM
TEAM_MESH.modifiers.new("skin", "ARMATURE").object = ARM


# ---- the poses: each bone's bend as a rotation about the rest's world axes (the soldier faces -Y: a negative turn
# about X brings a limb forward), the root's move in metres ----

def world_rot(rx=0, ry=0, rz=0):
    return Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_quaternion()


def pose_key(pose, frame, who):
    """Key bone rotations `pose` {bone: (rx, ry, rz) deg, 'move': (x, y, z) m} of soldier `who` at `frame`."""
    for pb in ARM.pose.bones:
        if not pb.name.startswith(who + "_"):
            continue
        k = pb.name[len(who) + 1:]
        B = pb.bone.matrix_local.to_quaternion()
        R = world_rot(*pose.get(k, (0, 0, 0)))
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = B.inverted() @ R @ B
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if k == "root":
            pb.location = B.inverted() @ Vector(pose.get("move", (0, 0, 0)))
            pb.keyframe_insert("location", frame=frame)


def run_pose(phase, who):
    """The run at `phase` (0..1 over two strides): legs and arms swinging, leaning in."""
    s = math.sin(phase * 2 * math.pi); c = math.cos(phase * 2 * math.pi)
    p = {"spine": (14, 0, 0), "head": (-10, 0, 0),
         "thigh_L": (-35 * s - 5, 0, 0), "thigh_R": (35 * s - 5, 0, 0),
         "shin_L": (45 + 35 * max(c, 0) * (1 if s > 0 else 0.4), 0, 0), "shin_R": (45 + 35 * max(-c, 0) * (1 if s < 0 else 0.4), 0, 0),
         "move": (0, 0, -0.06 + 0.04 * abs(s))}
    if who == "gunner":   # both hands on the tube, carried low across him
        p.update({"arm_L": (-35, 0, 10), "fore_L": (-45, 0, 0), "arm_R": (-20, 0, -8), "fore_R": (-40, 0, 0),
                  "kit": (35, 0, 0), "_kitmove": None})
    else:                 # the rifle across the chest, arms bent
        p.update({"arm_L": (-25 + 8 * s, 0, 0), "fore_L": (-70, 0, 0), "arm_R": (-25 - 8 * s, 0, 0), "fore_R": (-75, 0, 0)})
    return p


def kneel_pose(who, sway=0.0):
    """The firing position: on the right knee, the left foot ahead; the gunner's tube up on his shoulder, the others
    with the rifle up, looking out to either side."""
    p = {"thigh_R": (0, 0, 0), "shin_R": (90, 0, 0), "thigh_L": (-80, 0, 4), "shin_L": (78, 0, 0),
         "spine": (8 + sway, 0, 0), "move": (0, 0, -0.38)}
    if who == "gunner":
        p.update({"head": (6, 0, -6), "arm_R": (-55, 0, -10), "fore_R": (-75, 0, 0), "arm_L": (-80, 0, 12), "fore_L": (-15, 0, 0),
                  "kit": (-8 - sway, 0, 0)})
    else:
        turn = 25 if who == "rifle" else -25
        p.update({"spine": (6 + sway, 0, turn), "head": (0, 0, turn * 0.4), "arm_L": (-60, 0, 0), "fore_L": (-50, 0, 0),
                  "arm_R": (-45, 0, 0), "fore_R": (-80, 0, 0), "kit": (-15, 0, 0)})
    return p


def action(name, keys):
    """Action `name` keyed for all three by `keys`: [(frame, fn(who) -> pose)], pushed down to its NLA track."""
    ARM.animation_data_create()
    act = bpy.data.actions.new(name); ARM.animation_data.action = act
    for frame, fn in keys:
        for who in TEAM:
            p = fn(who); p.pop("_kitmove", None)
            pose_key(p, frame, who)
    tr = ARM.animation_data.nla_tracks.new(); tr.name = name
    tr.strips.new(name, 1, act)
    ARM.animation_data.action = None
    return act


RUN_F = round(0.64 * FPS)
action("run", [(1 + round(i * RUN_F / 8), (lambda i: lambda who: run_pose(i / 8, who))(i)) for i in range(9)])
action("kneel", [(1, lambda who: run_pose(0, who)),
                 (1 + round(0.35 * FPS), lambda who: {**kneel_pose(who), "move": (0, 0, -0.30), "kit": (20, 0, 0) if who == "gunner" else (-15, 0, 0)}),
                 (1 + round(0.8 * FPS), lambda who: kneel_pose(who))])
action("aim", [(1 + f, (lambda f: lambda who: kneel_pose(who, sway=1.5 * math.sin(2 * math.pi * f / (2 * FPS))))(f)) for f in range(0, 2 * FPS + 1, 6)])
for a in bpy.data.actions:
    for fc in getattr(a, "fcurves", []):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"

im = paint_atlas(os.path.join(OUT, "nest_albedo.png")); material(im)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH")
print("triangles", tris)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "nest.glb"), export_format="GLB", export_yup=True,
                          export_animation_mode="NLA_TRACKS", export_force_sampling=True, export_image_format="AUTO",
                          export_def_bones=False, export_apply=False)
print("wrote", os.path.join(OUT, "nest.glb"))
