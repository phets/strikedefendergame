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
import bpy, bmesh, sys, math, random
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
anchor = obj("puff_anchor", parent=mount, loc=(0, -0.45, 0.02))  # a stand-in place: the game moves it to smoke_1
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


# ---------------------------------------------------------------- the clip
def key(o, path, t, v):
    setattr(o, path, v); o.keyframe_insert(data_path=path, frame=round(t * FPS))


def pop(o, t0, grow, hold, shrink, peak=1.0):
    """Scale 0 until t0, up to `peak` by t0+grow, held, down to 0 by the end of `shrink`."""
    z = (1e-4,) * 3
    key(o, "scale", 0, z); key(o, "scale", max(0, t0 - 1 / FPS), z) if t0 > 0 else None
    key(o, "scale", t0 + grow, (peak,) * 3); key(o, "scale", t0 + grow + hold, (peak * 1.12,) * 3)
    key(o, "scale", t0 + grow + hold + shrink, z); key(o, "scale", LOOP, z)


for b, f, t0 in bursts:
    pop(b, t0, 0.05, 0.14, 0.22)
    pop(f, t0, 0.02, 0.02, 0.05, 1.3)
# The jolt and the bank: knocked up and right by burst 1, rolled 30 degrees, the nose dropped; settled by 1.0 s.
for t, loc, rot in ((0.00, (0, 0, 0), (0, 0, 0)),
                    (0.07, (0, 0, 0), (0, 0, 0)),
                    (0.11, (-0.05, 0, 0.05), (math.radians(-8), math.radians(-20), 0)),
                    (0.30, (-0.03, 0, 0.02), (math.radians(-6), math.radians(-40), math.radians(5))),
                    (0.36, (-0.035, 0, 0.025), (math.radians(-7), math.radians(-34), math.radians(4))),   # burst 2's shudder
                    (0.62, (-0.02, 0, 0.0), (math.radians(-3), math.radians(-22), math.radians(2))),
                    (1.00, (0, 0, 0), (0, 0, 0)), (LOOP, (0, 0, 0), (0, 0, 0))):
    key(mount, "location", t, loc); key(mount, "rotation_euler", t, rot)
# The smoke from the exhaust: three small puffs out one after another from 0.12 s, each drifting back and up as it
# grows, the last gone by 1.15 s (a short trail, not a ball).
for k, p in enumerate(puffs):
    t0 = 0.12 + 0.12 * k
    for t, sc_, loc in ((0.0, 1e-4, (0, 0, 0)), (t0 - 0.01, 1e-4, (0, 0, 0)), (t0 + 0.06, 1.0, (0, -0.05, 0.0)),
                        (t0 + 0.45, 1.7, (0, -0.30, 0.05)), (min(t0 + 0.8, 1.15), 1e-4, (0, -0.42, 0.08)), (LOOP, 1e-4, (0, 0, 0))):
        key(p, "scale", t, (sc_,) * 3); key(p, "location", t, loc)
for o in [mount] + puffs + [x for b, f, _ in bursts for x in (b, f)]:
    for fc in o.animation_data.action.fcurves if hasattr(o.animation_data.action, "fcurves") else []:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_animations=True,
                          export_animation_mode="SCENE", export_frame_range=True, export_force_sampling=True,
                          export_apply=False, export_materials="EXPORT")


def one_clip(path):
    """The exporter's animations (one per object's action) merged into the one clip `hit`, by patching the GLB's JSON."""
    import json, struct
    raw = open(path, "rb").read()
    n = struct.unpack_from("<I", raw, 12)[0]; g = json.loads(raw[20:20 + n]); rest = raw[20 + n:]
    clip = {"name": "hit", "channels": [], "samplers": [], "extras": {"loop": LOOP, "fps": FPS}}
    for a in g.get("animations", []):
        base = len(clip["samplers"]); clip["samplers"] += a["samplers"]
        clip["channels"] += [dict(c, sampler=c["sampler"] + base) for c in a["channels"]]
    g["animations"] = [clip]
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    body = struct.pack("<I", len(js)) + b"JSON" + js + rest
    open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body)


one_clip(OUT)
print("triangles", sum(len(o.data.polygons) for o in sc.objects if o.type == "MESH"))
