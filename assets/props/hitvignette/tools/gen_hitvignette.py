"""The hit vignette (a video game asset): the picked aircraft caught by flak beside the battle's "!" over a pass under
fire. The aircraft is not in the file: the game parents the picked unit's own packed model under `mount`.

- `vignette` (root)
  - `mount` (the aircraft's place: length 1, nose toward -Z; keyed roll, then pitch, then heading)
    - `damage_anchor` (the hit point: a tier's extra smoke or flame), `puff_anchor` (the game moves it to the model's
      smoke_1) › `puff_1`..`puff_3`
  - `burst_1`..`burst_3`: AAA flak, each a warm `flash_N` for a frame or two, a soft dark `cloud_N` that blooms and drifts
    and thins away, and `frag_N_1`..`frag_N_3` thrown out
  - `frame`: the camera the clips are framed for (Rendering's view: 20 degrees up, 30 off the tail, the nose to the
    right; 3:2), set by measure so the aircraft fills 80 % of the frame's width at the loop's widest bank and the flak
    stays inside it
- `hit`: a 1.2 s loop. `lost`: 1.6 s, once, rolled over and out of the frame.
- Pops, blooms and fades are scales (no opacity: glTF animates none without KHR_animation_pointer). Colour-neutral
  (the "!" carries amber or violet): greys, the flash's warm core the only hue.

Blender, headless, every path absolute:
  blender -b --factory-startup --python gen_hitvignette.py -- <out.glb>
"""
import bpy, bmesh, json, math, os, random, struct, sys
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

OUT = sys.argv[sys.argv.index("--") + 1:][0]
FPS, LOOP, LOST = 30, 1.2, 1.6
ASPECT, FILL = 1.5, 0.80                                          # the frame's width over its height; the aircraft's share of its width
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS; sc.frame_start = 0
sc.render.resolution_x, sc.render.resolution_y = 300, 200


def mat(name, rgb, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = 1.0
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1); b.inputs["Emission Strength"].default_value = emit
    return m


FLAK, SMOKE = mat("flak", (0.035, 0.034, 0.033)), mat("smoke", (0.16, 0.16, 0.16))
FLASH, FRAG = mat("flash", (1.0, 0.78, 0.48), 1.0), mat("frag", (0.03, 0.03, 0.03))


def obj(name, me=None, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    o.parent = parent; o.location = loc
    return o


def finish(bm, name, m, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth                                       # puffs soft, splinters hard
    return me


def ball(bm, at, r, rnd, rough, sub=1):
    """A jittered low-poly ball of radius `r` at `at`, added to `bm`."""
    g = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in g["verts"]:
        v.co = v.co * (1 + rnd.uniform(-rough, rough)) + Vector(at)


def lump(name, r, seed, m, rough=0.22, smooth=True):
    rnd = random.Random(seed); bm = bmesh.new(); ball(bm, (0, 0, 0), r, rnd, rough, sub=2 if smooth else 1)
    return finish(bm, name, m, smooth)


def cloud(name, r, seed):
    """A flak puff: four lumps of different sizes run together, flattened a little, irregular."""
    rnd = random.Random(seed); bm = bmesh.new()
    for k in range(4):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.6, 0.6))) * r * 0.55 if k else Vector()
        ball(bm, d, r * rnd.uniform(0.55, 0.8) if k else r * 0.85, rnd, 0.16, sub=2)
    for v in bm.verts:
        v.co.z *= 0.85
    return finish(bm, name, FLAK, smooth=True)


def shard(name, r, seed):
    """A fragment: a small irregular tetrahedron."""
    rnd = random.Random(seed); bm = bmesh.new()
    vs = [bm.verts.new(Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))).normalized() * r * rnd.uniform(0.6, 1.2)) for _ in range(4)]
    for f in ((0, 1, 2), (0, 3, 1), (1, 3, 2), (0, 2, 3)):
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return finish(bm, name, FRAG)


# ---------------------------------------------------------------- the parts (Blender: x right, y forward, z up)
root = obj("vignette")
mount = obj("mount", parent=root)
mount.rotation_mode = "YXZ"
anchor = obj("puff_anchor", parent=mount, loc=(0, -0.45, 0.02))  # a stand-in place: the game moves it to smoke_1
obj("damage_anchor", parent=mount, loc=(0.14, 0.04, 0.02))      # where burst 1 hits, the right wing's root
puffs = [obj(f"puff_{k}", lump(f"puff_{k}", 0.055, 5 + k, SMOKE, rough=0.2), parent=anchor) for k in (1, 2, 3)]
# The bursts: where (round the mount), the puff's radius, when it goes off (hit, lost), its drift over its life.
# Burst 1 between the camera and the right wingtip, so its bloom hides the tip for a frame or two.
BURSTS = [((0.36, -0.10, 0.05), 0.11, 0.00, 0.00, (0.02, -0.06, 0.05)),
          ((-0.18, 0.16, 0.06), 0.09, 0.18, 0.16, (0.01, -0.05, 0.04)),
          ((0.12, 0.26, -0.10), 0.085, 0.34, 0.34, (0.0, -0.05, 0.05))]
bursts = []
for k, (at, r, t_hit, t_lost, drift) in enumerate(BURSTS, 1):
    b = obj(f"burst_{k}", None, parent=root, loc=at)
    c = obj(f"cloud_{k}", cloud(f"cloud_{k}", r, 30 + k), parent=b)
    f = obj(f"flash_{k}", lump(f"flash_{k}", r * 0.6, 20 + k, FLASH, rough=0.12), parent=b)
    rnd = random.Random(40 + k)
    frags = []
    for j in range(1, 4):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.4, 1))).normalized()
        frags.append((obj(f"frag_{k}_{j}", shard(f"frag_{k}_{j}", 0.018, 50 + 10 * k + j), parent=b), d))
    bursts.append(dict(b=b, cloud=c, flash=f, frags=frags, t_hit=t_hit, t_lost=t_lost, drift=Vector(drift), r=r))


# ---------------------------------------------------------------- the clips
Z = (1e-4,) * 3


def key(o, path, t, v):
    setattr(o, path, v); o.keyframe_insert(data_path=path, frame=round(t * FPS))


def rad(*a):
    return tuple(math.radians(x) for x in a)


def flak(bu, t0, end):
    """One burst going off at t0: the flash for two frames, the puff blooming fast then slowly, drifting, thinning away
    by t0 + 0.8; the fragments thrown out and gone by t0 + 0.3. All at rest (0) at 0 and at `end`."""
    c, f = bu["cloud"], bu["flash"]
    for o in [c, f] + [x for x, _ in bu["frags"]]:
        key(o, "scale", 0, Z)
        if t0 > 0:
            key(o, "scale", t0 - 1 / FPS, Z)
        key(o, "scale", end, Z)
    key(f, "scale", t0, (1.0,) * 3); key(f, "scale", t0 + 1 / FPS, (1.35,) * 3); key(f, "scale", t0 + 3 / FPS, Z)
    for t, s_, w in ((t0, 0.35, 0.0), (t0 + 0.08, 0.85, 0.15), (t0 + 0.35, 1.15, 0.55), (t0 + 0.65, 1.30, 0.85), (t0 + 0.80, 1e-4, 1.0)):
        key(c, "scale", t, (s_,) * 3); key(c, "location", t, tuple(bu["drift"] * w))
    key(c, "location", 0, (0, 0, 0)); key(c, "location", end, (0, 0, 0))
    for o, d in bu["frags"]:
        key(o, "location", 0, (0, 0, 0)); key(o, "location", t0, (0, 0, 0))
        key(o, "scale", t0, (1.0,) * 3); key(o, "scale", t0 + 0.25, (0.7,) * 3); key(o, "scale", t0 + 0.30, Z)
        key(o, "location", t0 + 0.30, tuple(d * bu["r"] * 2.6)); key(o, "location", end, (0, 0, 0))
        o.rotation_mode = "XYZ"; key(o, "rotation_euler", t0, (0, 0, 0)); key(o, "rotation_euler", t0 + 0.30, (4.0, 2.5, 1.0))
        key(o, "rotation_euler", end, (0, 0, 0))


def puff_keys(t_first, every, life, end, big=1.7):
    """The smoke from the exhaust: three small puffs out one after another, each drifting back and up as it grows."""
    for k, p in enumerate(puffs):
        t0 = t_first + every * k
        for t, sc_, loc in ((0.0, 1e-4, (0, 0, 0)), (t0 - 0.01, 1e-4, (0, 0, 0)), (t0 + 0.06, 1.0, (0, -0.05, 0.0)),
                            (t0 + life * 0.55, big, (0, -0.30, 0.05)), (min(t0 + life, end - 0.05), 1e-4, (0, -0.42, 0.08)), (end, 1e-4, (0, 0, 0))):
            key(p, "scale", t, (sc_,) * 3); key(p, "location", t, loc)


def hit():
    """The loop: burst 1 by the right wingtip, the jolt and a 40 degree bank, bursts 2 and 3, settled by 1.0 s."""
    for bu in bursts:
        flak(bu, bu["t_hit"], LOOP)
    for t, loc, rot in ((0.00, (0, 0, 0), (0, 0, 0)), (0.05, (0, 0, 0), (0, 0, 0)),
                        (0.09, (-0.05, 0, 0.05), rad(-8, -20, 0)), (0.28, (-0.03, 0, 0.02), rad(-6, -40, 5)),
                        (0.34, (-0.035, 0, 0.025), rad(-7, -34, 4)),                    # burst 2's shudder
                        (0.62, (-0.02, 0, 0.0), rad(-3, -22, 2)), (1.00, (0, 0, 0), (0, 0, 0)), (LOOP, (0, 0, 0), (0, 0, 0))):
        key(mount, "location", t, loc); key(mount, "rotation_euler", t, rot)
    puff_keys(0.12, 0.12, 0.8, LOOP)
    return LOOP


def lost():
    """Once: the bursts and the jolt, then it rolls over the hit wing and falls, nose down, out of the frame."""
    for bu in bursts:
        flak(bu, bu["t_lost"], LOST)
    for t, loc, rot in ((0.00, (0, 0, 0), (0, 0, 0)), (0.05, (0, 0, 0), (0, 0, 0)),
                        (0.10, (-0.05, 0, 0.06), rad(-6, -30, 0)), (0.45, (0.02, 0.05, -0.10), rad(-25, -110, 10)),
                        (0.90, (0.10, 0.15, -0.65), rad(-50, -190, 20)), (1.30, (0.18, 0.22, -1.55), rad(-65, -250, 25)),
                        (LOST, (0.22, 0.25, -2.40), rad(-75, -290, 30))):
        key(mount, "location", t, loc); key(mount, "rotation_euler", t, rot)
    puff_keys(0.10, 0.10, 0.7, LOST, big=2.2)
    return LOST


def clear():
    for o in sc.objects:
        o.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    mount.location = (0, 0, 0); mount.rotation_euler = (0, 0, 0)
    for bu in bursts:
        bu["cloud"].location = (0, 0, 0)
        for o, _ in bu["frags"]:
            o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0)


# ---------------------------------------------------------------- the frame
# The aircraft as a stand-in at the mount: a cross of its length and span (1 each, the widest a shelf model is drawn)
# and a little height.
PROXY = [Vector(p) for p in ((0.5, 0, 0), (-0.5, 0, 0), (0, 0.5, 0), (0, -0.5, 0), (0, 0, 0.12), (0, 0, -0.08))]
cam_data = bpy.data.cameras.new("frame"); cam_data.lens_unit = "FOV"; cam_data.sensor_fit = "HORIZONTAL"
cam = obj("frame", cam_data, parent=root)
UP, OFF = math.radians(20), math.radians(30)
VIEW = Vector((math.sin(OFF) * math.cos(UP), -math.cos(OFF) * math.cos(UP), math.sin(UP)))   # from the root toward the camera
AIM = Vector((0.0, 0.0, -0.02))


def place(d, fov):
    cam_data.angle = fov
    cam.location = AIM + VIEW * d
    cam.rotation_euler = (-VIEW).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()


def spread(end):
    """The widest the aircraft stand-in is across the frame over the loop (a share of the frame's width), and the
    flak's farthest reach from the frame's middle (a share of its half width and half height, at the puffs' peak)."""
    wide, out = 0.0, [0.0] * len(bursts)
    for fr in range(0, round(end * FPS) + 1):
        sc.frame_set(fr)
        xs = [world_to_camera_view(sc, cam, mount.matrix_world @ p).x for p in PROXY]
        wide = max(wide, max(xs) - min(xs))
        for k, bu in enumerate(bursts):
            s_ = bu["cloud"].matrix_world.to_scale().x
            if s_ > 0.05:
                c_ = bu["cloud"].matrix_world.translation; rr = bu["r"] * s_ * 1.2
                for dx, dz in ((rr, 0), (-rr, 0), (0, rr), (0, -rr)):
                    v = world_to_camera_view(sc, cam, c_ + cam.matrix_world.to_3x3() @ Vector((dx, dz, 0)))
                    out[k] = max(out[k], abs(v.x - 0.5) * 2, abs(v.y - 0.5) * 2)
    return wide, out


def fit():
    """The camera's distance set so the aircraft fills FILL of the frame's width at the loop's widest bank."""
    fov, d = math.radians(24), 3.0
    for _ in range(4):
        place(d, fov); wide, _o = spread(LOOP)
        d *= wide / FILL
    place(d, fov); return d, *spread(LOOP)


# ---------------------------------------------------------------- the file
def export(path, end):
    sc.frame_end = round(end * FPS)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_animations=True,
                              export_animation_mode="SCENE", export_frame_range=True, export_force_sampling=True,
                              export_apply=False, export_materials="EXPORT", export_cameras=True)


def read(path):
    raw = open(path, "rb").read()
    n = struct.unpack_from("<I", raw, 12)[0]; g = json.loads(raw[20:20 + n])
    m = struct.unpack_from("<I", raw, 20 + n)[0]
    return g, bytearray(raw[28 + n:28 + n + m])


def pad(b, fill):
    b.extend(fill * ((4 - len(b) % 4) % 4))


def write(path, g, bin_):
    pad(bin_, b"\0"); g["buffers"][0]["byteLength"] = len(bin_)
    js = bytearray(json.dumps(g, separators=(",", ":")).encode()); pad(js, b" ")
    body = struct.pack("<I", len(js)) + b"JSON" + bytes(js) + struct.pack("<I", len(bin_)) + b"BIN\0" + bytes(bin_)
    open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body)


def one_clip(g, name, end):
    """The exporter's animations (one per object's action) merged into the one clip `name`."""
    clip = {"name": name, "channels": [], "samplers": [], "extras": {"length": end, "fps": FPS, "loop": name == "hit"}}
    for a in g.get("animations", []):
        base = len(clip["samplers"]); clip["samplers"] += a["samplers"]
        clip["channels"] += [dict(c, sampler=c["sampler"] + base) for c in a["channels"]]
    return clip


def merge(into, frm, clip):
    """Clip `clip` of file `frm` (the same nodes, in the same order) added to file `into`, its keyframes' data copied."""
    g, b = into; g2, b2 = frm
    done = {}
    for smp in clip["samplers"]:
        for k_ in ("input", "output"):
            i = smp[k_]
            if i not in done:
                a = dict(g2["accessors"][i]); bv = dict(g2["bufferViews"][a["bufferView"]])
                pad(b, b"\0"); o0 = bv.get("byteOffset", 0)
                bv["byteOffset"] = len(b); b.extend(b2[o0:o0 + bv["byteLength"]])
                g["bufferViews"].append(bv); a["bufferView"] = len(g["bufferViews"]) - 1
                g["accessors"].append(a); done[i] = len(g["accessors"]) - 1
            smp[k_] = done[i]
    g["animations"].append(clip)


tmp = OUT + ".lost.glb"
end_hit = hit()
dist, wide, flak_out = fit()
export(OUT, end_hit)
clear()
end_lost = lost(); export(tmp, end_lost)
A, B = read(OUT), read(tmp)
A[0]["animations"] = [one_clip(A[0], "hit", end_hit)]
merge(A, B, one_clip(B[0], "lost", end_lost))
for c_ in A[0].get("cameras", []):                                 # the frame's shape, for whoever draws it
    c_["perspective"]["aspectRatio"] = ASPECT
    c_["extras"] = {"fill": FILL, "about": "the hit vignette's frame: aircraft 80 % of the width at the widest bank, the flak inside"}
write(OUT, *A)
os.remove(tmp)
print("frame: distance %.2f, fov %.1f deg (3:2), the aircraft %.0f %% of the width at its widest; the bursts out to %s of the half frame"
      % (dist, math.degrees(cam_data.angle), wide * 100, ", ".join("%.0f %%" % (o * 100) for o in flak_out)))
print("triangles", sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"))
