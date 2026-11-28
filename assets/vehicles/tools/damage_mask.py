"""A ground model's damage mask (a video game asset), the aircraft's rule (assets/aircraft/tools/adopt_aircraft.py): each
channel's value is the damage level beyond which that texel shows, 1 never; R holes in clusters at levels 1, 2 or 3,
G soot spreading round them, B scorch, the burnt core. Baked by emission onto the model's own UVs, level by level (each
level has its own region of the set), so it lies on the same layout as the model's albedo.

Blender, headless, every path absolute:
  blender -b --factory-startup --python damage_mask.py -- <model.glb> <out.png> <size> [zone scale]
"""
import bpy, sys
import numpy as np

a = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT, SIZE = a[0], a[1], int(a[2])
ZONE = float(a[3]) if len(a) > 3 else 0.55          # the damaged zones' noise scale, per metre (the aircraft's 0.55)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
LEVELS = {}
for o in bpy.data.objects:
    top = o
    while top.parent is not None and top.parent.name.split(".")[0] not in ("near", "middle", "far"):
        top = top.parent
    lvl = top.parent.name.split(".")[0] if top.parent is not None else None
    if o.type == "MESH" and lvl:
        LEVELS.setdefault(lvl, []).append(o)

m = bpy.data.materials.new("damage"); m.use_nodes = True
N, L = m.node_tree.nodes, m.node_tree.links.new


def nd(t, **kw):
    x = N.new(t)
    for k, v in kw.items():
        setattr(x, k, v)
    return x


def mth(op, x, y=None):
    n_ = nd("ShaderNodeMath", operation=op)
    for i, v in enumerate((x, y)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n_.inputs[i].default_value = v
        else:
            L(v, n_.inputs[i])
    return n_.outputs[0]


def ramp(x, a_, b_):
    r = nd("ShaderNodeMapRange", clamp=True); L(x, r.inputs[0]); r.inputs[1].default_value = a_; r.inputs[2].default_value = b_
    return r.outputs[0]


geo = nd("ShaderNodeNewGeometry")


def noise(scale, detail_=4.0, offset=(0, 0, 0)):
    mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Location"].default_value = offset
    n_ = nd("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = scale; n_.inputs["Detail"].default_value = detail_
    L(mp.outputs[0], n_.inputs["Vector"])
    return n_.outputs["Fac"]


# the aircraft's graph, its zones' scale given
vor = nd("ShaderNodeTexVoronoi"); vor.inputs["Scale"].default_value = 3.0 * ZONE / 0.55; L(geo.outputs["Position"], vor.inputs["Vector"])
zone = noise(ZONE, detail_=2.0, offset=(5.5, 2.2, 8.8))
lvl_ = mth("ADD", 0.30, mth("MULTIPLY", mth("ROUND", mth("MULTIPLY", ramp(noise(0.9 * ZONE / 0.55, offset=(1, 9, 4)), 0.3, 0.7), 2.0)), 0.335))
hole = mth("MULTIPLY", ramp(vor.outputs["Distance"], 0.10, 0.08), ramp(zone, 0.58, 0.61))
holes = mth("SUBTRACT", 1.0, mth("MULTIPLY", hole, mth("SUBTRACT", 1.0, lvl_)))
soot_d = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(zone, 0.58, 0.80), 0.70))
scorch = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(zone, 0.64, 0.78), 0.70))
comb = nd("ShaderNodeCombineColor")
for i, v in enumerate((holes, soot_d, scorch)):
    L(v, comb.inputs[i])
em = nd("ShaderNodeEmission"); L(comb.outputs[0], em.inputs["Color"])
L(em.outputs[0], N["Material Output"].inputs["Surface"])
im = bpy.data.images.new("damage", SIZE, SIZE, alpha=False, float_buffer=True); im.colorspace_settings.name = "Non-Color"
tgt = nd("ShaderNodeTexImage"); tgt.image = im; N.active = tgt
for objs in LEVELS.values():
    for o in objs:
        o.data.materials.clear(); o.data.materials.append(m)

sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 4; sc.cycles.device = "CPU"
first = True
for lvl, objs in LEVELS.items():
    for l2, o2 in LEVELS.items():
        for o in o2:
            o.hide_render = l2 != lvl
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="EMIT", margin=6, use_clear=first)
    first = False
    print("baked", lvl, len(objs))
# untouched texels (between the regions) never show: 1 in every channel
px = np.array(im.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)
blank = px[..., :3].sum(-1) == 0
px[blank, :3] = 1.0; px[..., 3] = 1.0
out = bpy.data.images.new("out", SIZE, SIZE, alpha=False); out.colorspace_settings.name = "Non-Color"
out.pixels[:] = px.ravel(); out.filepath_raw = OUT; out.file_format = "PNG"; out.save()
print("saved", OUT, "showing at level 3: holes %.3f soot %.3f scorch %.3f" % tuple((px[~blank, i] < 1.0).mean() for i in range(3)))
