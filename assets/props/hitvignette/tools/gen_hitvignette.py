"""The hit vignette (a video game asset): the picked aircraft caught by flak, as a 1.2 s loop beside the battle's "!"
over a pass under fire. The aircraft is not in the file: the game parents the picked unit's own packed model under
`mount`. The file holds the flak bursts, the smoke puff and one clip, `hit`, that animates them and the mount.

- `vignette` (root) › `mount` (the aircraft's place: length 1, nose toward -Z) › `puff_anchor` (moved by the game to the
  model's smoke_1) › `puff`; `burst_1`..`burst_3` around the mount, each a dark core with spikes and its `flash_N`.
- The clip: burst 1 by the nose's right at 0.00 s, the jolt and the bank at 0.08 s, the puff from the exhaust at
  0.12 s, bursts 2 and 3 at 0.30 and 0.55 s; everything back at rest by 1.2 s, so it loops without a seam.
  Scale only for the pops and fades (no opacity: glTF animates none without KHR_animation_pointer).
- Colour-neutral (the "!" beside it carries amber or violet): greys, the flash white.

Blender, headless, every path absolute:
  blender -b --factory-startup --python gen_hitvignette.py -- <out.glb>
"""
import bpy, bmesh, json, math, os, random, struct, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
FPS, LOOP = 30, 1.2
END = round(FPS * LOOP)                                              # 36
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = FPS; sc.frame_start = 0; sc.frame_end = END


def mat(name, rgb, emit=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Roughness"].default_value = 1.0
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1); b.inputs["Emission Strength"].default_value = emit
    return m


FLAK, SMOKE, FLASH = mat("flak", (0.035, 0.035, 0.035)), mat("smoke", (0.20, 0.20, 0.20)), mat("flash", (1, 1, 1), 1.0)


def obj(name, me=None, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    o.parent = parent; o.location = loc
    return o


def lump(name, r, seed, m, spikes=0, rough=0.22):
    """A jittered low-poly ball of radius `r` (subdivided once), with `spikes` cones out of it."""
    rnd = random.Random(seed); bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
    for v in bm.verts:
        v.co *= 1 + rnd.uniform(-rough, rough)
    for k in range(spikes):                                         # the burst's splinters: thin tetrahedra out of the core
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
        side = d.orthogonal().normalized(); up = d.cross(side)
        base = [d * r * 0.6 + (side * math.cos(a) + up * math.sin(a)) * r * 0.16 for a in (0, 2.1, 4.2)]
        tip = d * r * rnd.uniform(1.7, 2.2)
        vs = [bm.verts.new(p) for p in base] + [bm.verts.new(tip)]
        for f in ((0, 1, 3), (1, 2, 3), (2, 0, 3), (2, 1, 0)):
            bm.faces.new([vs[i] for i in f])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = False
    return me


# ---------------------------------------------------------------- the parts (Blender: -Y is glTF +Z, i.e. the tail)
root = obj("vignette")
mount = obj("mount", parent=root)
mount.rotation_mode = "YXZ"                                       # roll about the body first, then the pitch, then the heading
anchor = obj("puff_anchor", parent=mount, loc=(0, -0.45, 0.02))  # a stand-in place: the game moves it to smoke_1
obj("damage_anchor", parent=mount, loc=(0.14, 0.04, 0.02))      # where burst 1 hits, the right wing root: the extra smoke or flame
puffs = [obj(f"puff_{k}", lump(f"puff_{k}", 0.055, 5 + k, SMOKE, rough=0.2), parent=anchor) for k in (1, 2, 3)]
BURSTS = [  # where (around the mount), its size, when it pops (s)
    ((0.38, 0.26, 0.18), 0.12, 0.00),
    ((-0.36, -0.08, 0.24), 0.10, 0.30),
    ((0.22, -0.34, -0.16), 0.085, 0.55),
]
bursts = []
for k, (at, r, t0) in enumerate(BURSTS, 1):
    b = obj(f"burst_{k}", lump(f"burst_{k}", r, 10 + k, FLAK, spikes=8), parent=root, loc=at)
    f = obj(f"flash_{k}", lump(f"flash_{k}", r * 0.55, 20 + k, FLASH, rough=0.1), parent=b)
    bursts.append((b, f, t0))


# ---------------------------------------------------------------- the clips
LOST = 1.6


def key(o, path, t, v):
    setattr(o, path, v); o.keyframe_insert(data_path=path, frame=round(t * FPS))


def pop(o, t0, grow, hold, shrink, end, peak=1.0):
    """Scale 0 until t0, up to `peak` by t0+grow, held, down to 0 by the end of `shrink`, 0 at `end`."""
    z = (1e-4,) * 3
    key(o, "scale", 0, z)
    if t0 > 0:
        key(o, "scale", t0 - 1 / FPS, z)
    key(o, "scale", t0 + grow, (peak,) * 3); key(o, "scale", t0 + grow + hold, (peak * 1.12,) * 3)
    key(o, "scale", t0 + grow + hold + shrink, z); key(o, "scale", end, z)


def puff_keys(t_first, every, life, end, big=1.7):
    """The smoke from the exhaust: three small puffs out one after another, each drifting back and up as it grows."""
    for k, p in enumerate(puffs):
        t0 = t_first + every * k
        for t, sc_, loc in ((0.0, 1e-4, (0, 0, 0)), (t0 - 0.01, 1e-4, (0, 0, 0)), (t0 + 0.06, 1.0, (0, -0.05, 0.0)),
                            (t0 + life * 0.55, big, (0, -0.30, 0.05)), (min(t0 + life, end - 0.05), 1e-4, (0, -0.42, 0.08)), (end, 1e-4, (0, 0, 0))):
            key(p, "scale", t, (sc_,) * 3); key(p, "location", t, loc)


def rad(*a):
    return tuple(math.radians(x) for x in a)


def hit():
    """The loop: burst 1 by the nose's right, the jolt and a 40 degree bank, bursts 2 and 3, settled by 1.0 s."""
    for b, f, t0 in bursts:
        pop(b, t0, 0.05, 0.14, 0.22, LOOP); pop(f, t0, 0.02, 0.02, 0.05, LOOP, 1.3)
    for t, loc, rot in ((0.00, (0, 0, 0), (0, 0, 0)), (0.07, (0, 0, 0), (0, 0, 0)),
                        (0.11, (-0.05, 0, 0.05), rad(-8, -20, 0)), (0.30, (-0.03, 0, 0.02), rad(-6, -40, 5)),
                        (0.36, (-0.035, 0, 0.025), rad(-7, -34, 4)),                    # burst 2's shudder
                        (0.62, (-0.02, 0, 0.0), rad(-3, -22, 2)), (1.00, (0, 0, 0), (0, 0, 0)), (LOOP, (0, 0, 0), (0, 0, 0))):
        key(mount, "location", t, loc); key(mount, "rotation_euler", t, rot)
    puff_keys(0.12, 0.12, 0.8, LOOP)
    return LOOP


def lost():
    """Once: burst 1 and the jolt, then it rolls over the hit wing and falls, nose down, out of the r 1.3 sphere."""
    for (b, f, t0), at in zip(bursts, (0.0, 0.18, 0.40)):
        pop(b, at, 0.05, 0.14, 0.22, LOST); pop(f, at, 0.02, 0.02, 0.05, LOST, 1.3)
    for t, loc, rot in ((0.00, (0, 0, 0), (0, 0, 0)), (0.07, (0, 0, 0), (0, 0, 0)),
                        (0.12, (-0.05, 0, 0.06), rad(-6, -30, 0)), (0.45, (0.02, 0.05, -0.10), rad(-25, -110, 10)),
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


def reach(end):
    """The farthest any part goes from the root over 0..end s, the aircraft taken as a 1 x 1 x 0.3 box on the mount."""
    proxy = [Vector((x, y, z)) for x in (-0.5, 0.5) for y in (-0.5, 0.5) for z in (-0.15, 0.15)]
    far = 0.0
    for fr in range(0, round(end * FPS) + 1):
        sc.frame_set(fr)
        pts = [mount.matrix_world @ p for p in proxy]
        for o in sc.objects:
            if o.type == "MESH" and min(o.matrix_world.to_scale()) > 1e-3:
                pts += [o.matrix_world @ v.co for v in o.data.vertices]
        far = max(far, max(p.length for p in pts))
    return far


def export(path, end):
    sc.frame_end = round(end * FPS)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_animations=True,
                              export_animation_mode="SCENE", export_frame_range=True, export_force_sampling=True,
                              export_apply=False, export_materials="EXPORT")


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
end_hit = hit(); far_hit = reach(end_hit); export(OUT, end_hit)
clear()
end_lost = lost(); far_lost = reach(0.30); export(tmp, end_lost)
sc.frame_set(round(end_lost * FPS)); mount_out = mount.matrix_world.translation.length
A, B = read(OUT), read(tmp)
A[0]["animations"] = [one_clip(A[0], "hit", end_hit)]
merge(A, B, one_clip(B[0], "lost", end_lost))
write(OUT, *A)
os.remove(tmp)
print("reach: hit %.2f, lost's first 0.3 s %.2f (sphere 1.3); lost ends with the mount %.2f from the root" % (far_hit, far_lost, mount_out))
print("triangles", sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"))
