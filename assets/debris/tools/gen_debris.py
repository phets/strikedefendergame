"""The strike game's wreck parts (video game assets) for the near-miss effect: a big piece of a destroyed vehicle thrown
past the camera for a fraction of a second, seen very large and very briefly. Three parts in the house low-poly style,
real size in metres, each its own node with its origin at its centre of mass:

- `plate`: a torn armour plate, about 1.5 x 1 m and 12 cm thick, torn on three sides and bent along two creases; one
  straight side is the plate's own cut edge;
- `wheel`: a T-72 road wheel (750 mm, the twin discs with the gap for the track's guide horns), its stub of axle sheared,
  six links of torn track still round it;
- `hatch`: the commander's hatch bent open past upright on its hinge, on a torn piece of the turret roof with its ring.

Painted in two steps. The faces first carry a tone in a vertex colour (scorched olive, sooted in patches and burnt
black toward the tears; the track's rusted steel; rubber) and a slot, `wreck` or `hot` (the faces of the tears, bare
steel). Then the three are unwrapped onto one 512 set and baked: `wreck_albedo.png` (the tone, rust, grain and the
tears' heat tint),
`wreck_normal.png` (blistered paint, pitted steel) and `wreck_orm.png` (occlusion, roughness, metalness). The GLB has
one material, `wreck`, naming the three PNGs beside it; each node carries `mass` (kg, a guess from its volume) and
`size` (m) in its extras, and each vertex `_HOT` (three.js names it `_hot`): 1 on the tears' faces, which have
vertices of their own, and 0 elsewhere, the mask for the renderer's glow. Blender, headless:

    blender -b --factory-startup -P assets/debris/tools/gen_debris.py -- <out .glb>

Blender's frame: +Z up, metres at 1:1; the export turns it to glTF's +Y up.
"""
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix, noise
import json, os, struct
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1:][0]
rnd = random.Random(1985)
OLIVE = (0.105, 0.118, 0.062)          # the T-72's protective green, linear, already dulled by the fire
STEEL = (0.2, 0.19, 0.18)              # bare steel in the tears
TRACK = (0.07, 0.055, 0.045)           # the track's cast steel, rusted
BLACK = (0.012, 0.011, 0.010)          # burnt
RUBBER = (0.02, 0.02, 0.02)
HOT, WRECK = 1, 0                      # the material slots


def lerp(a, b, t):
    t = max(0.0, min(1.0, t)); return tuple(x + (y - x) * t for x, y in zip(a, b))


def face(bm, vs, slot=WRECK, tone=None):
    f = bm.faces.new(vs); f.material_index = slot; f[TONE] = TONES.index(tone or ("steel" if slot == HOT else "paint")); return f


def cyl(bm, p0, p1, r, n, tone, slot=WRECK, end_slot=None, end_tone=None):
    """A cylinder from p0 to p1, each end a fan round its centre; `end_slot` for a sheared end at p1."""
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    ts = [2 * math.pi * k / n for k in range(n)]
    A = [bm.verts.new(p0 + (u * math.cos(t) + v * math.sin(t)) * r) for t in ts]
    B = [bm.verts.new(p1 + (u * math.cos(t) + v * math.sin(t)) * r) for t in ts]
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], slot, tone)
    for ring, c, s_, t_ in ((A[::-1], p0, slot, tone), (B, p1, end_slot if end_slot is not None else slot, end_tone or tone)):
        m_ = bm.verts.new(c)
        for k in range(n):
            face(bm, [ring[k], ring[(k + 1) % n], m_], s_, t_)


def box(bm, c, s, tone, rot=None, hot_face=None):
    vs = []
    for sz in (-1, 1):
        for sy in (-1, 1):
            for sx in (-1, 1):
                p = Vector((sx * s[0] / 2, sy * s[1] / 2, sz * s[2] / 2))
                vs.append(bm.verts.new(Vector(c) + (rot @ p if rot else p)))
    quads = ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5))
    for i, q in enumerate(quads):                                     # hot_face: 4 = its -x end, 5 = its +x end
        face(bm, [vs[j] for j in q], HOT if i == hot_face else WRECK, None if i == hot_face else tone)


def torn_slab(bm, outline, torn, t, inset):
    """A plate from an (x, y) outline, `t` thick: its top and bottom each an inset ring and a fan; its edge faces hot
    where `torn[k]` (the edge from point k to k+1) and its own cut edge otherwise."""
    n = len(outline)
    cx = sum(p[0] for p in outline) / n; cy = sum(p[1] for p in outline) / n
    inner = [(x + (cx - x) * inset, y + (cy - y) * inset) for x, y in outline]
    rings = {}
    for side, z in (("top", t / 2), ("bot", -t / 2)):
        rings[side] = ([bm.verts.new((x, y, z)) for x, y in outline], [bm.verts.new((x, y, z)) for x, y in inner], bm.verts.new((cx, cy, z)))
    for side, flip in (("top", False), ("bot", True)):
        O, I, C = rings[side]
        for k in range(n):
            j = (k + 1) % n
            q = [O[k], O[j], I[j], I[k]]; tr = [I[k], I[j], C]
            face(bm, q[::-1] if flip else q, WRECK, "edge" if torn[k] else "paint")
            face(bm, tr[::-1] if flip else tr)
    O, Ob = rings["top"][0], rings["bot"][0]
    for k in range(n):
        j = (k + 1) % n
        face(bm, [Ob[k], Ob[j], O[j], O[k]], HOT if torn[k] else WRECK, None if torn[k] else "paint")


def jag(a, b, splits, depth):
    """Points between a and b (not b), thrown in and out by up to `depth`: a torn edge."""
    a, b = Vector(a), Vector(b); d = b - a; nrm = Vector((-d.y, d.x)).normalized()
    pts = [tuple(a)]
    for s in range(1, splits + 1):
        p = a + d * (s / (splits + 1)) + nrm * rnd.uniform(-depth, depth) + d.normalized() * rnd.uniform(-0.02, 0.02)
        pts.append((p.x, p.y))
    return pts


def bend(bm, axis_x, deg, sign=1):
    """Bends every vertex past x = axis_x up about a crease along y, by `deg`."""
    a = math.radians(deg)
    for v in bm.verts:
        dx = (v.co.x - axis_x) * sign
        if dx > 0:
            x, z = dx, v.co.z
            v.co.x, v.co.z = axis_x + sign * (x * math.cos(a) - z * math.sin(a)), x * math.sin(a) + z * math.cos(a)


def tone_colours(o):
    """COLOR_0 by face corner: each face's tone, the paint darkened with soot by noise and burnt black near the tears."""
    me = o.data
    hot_pts = [o.data.vertices[i].co.copy() for p in me.polygons if p.material_index == HOT for i in p.vertices]
    ca = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    tone_layer = me.attributes["tone"].data
    for p in me.polygons:
        tone = TONES[tone_layer[p.index].value]
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            d = min(((co - h).length for h in hot_pts), default=9.0)
            soot = noise.noise(co * 3.1) * 0.5 + 0.5
            if tone == "steel":
                c = lerp(STEEL, BLACK, 0.35 * soot)
            elif tone == "rubber":
                c = lerp(RUBBER, BLACK, 0.5)
            elif tone == "track":
                c = lerp(TRACK, BLACK, 0.5 * soot)
            elif tone == "black":
                c = BLACK
            else:
                c = lerp(OLIVE, BLACK, 0.3 + 0.7 * soot * soot)            # scorched olive, sooted in patches
                c = lerp(c, BLACK, 1.0 - d / (0.4 if tone == "paint" else 0.16))    # burnt toward the tears
            ca.data[li].color = c + (1.0,)
    me.color_attributes.active_color = ca
    me.attributes.remove(me.attributes["tone"])


def obj(name, bm):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(MATS["wreck"]); me.materials.append(MATS["hot"])
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    tone_colours(o)
    for p in me.polygons:
        p.use_smooth = False
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.origin_set(type="ORIGIN_CENTER_OF_VOLUME", center="MEDIAN")
    o.select_set(False)
    o.location = (0, 0, 0)
    print(name, "triangles", sum(len(p.vertices) - 2 for p in me.polygons), "size", tuple(round(x, 2) for x in o.dimensions))
    return o


bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
TONES = ["paint", "edge", "steel", "rubber", "black", "track"]
MATS = {}
for name, rough, metal in (("wreck", 0.85, 0.0), ("hot", 0.45, 0.7)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    va = m.node_tree.nodes.new("ShaderNodeVertexColor"); va.layer_name = "Col"
    m.node_tree.links.new(va.outputs["Color"], b.inputs["Base Color"])
    MATS[name] = m


def new_bm():
    bm = bmesh.new()
    global TONE
    TONE = bm.faces.layers.int.new("tone")
    return bm


# ---------------------------------------------------------------- the plate: torn on three sides, bent along two creases
bm = new_bm()
corners = [(-0.76, -0.5), (0.74, -0.52), (0.78, 0.47), (-0.72, 0.53)]
outline, torn = [], []
for k in range(4):
    pts = [corners[k]] if k == 0 else jag(corners[k], corners[(k + 1) % 4], 6, 0.13)
    if k == 0:                                                       # the bottom: the plate's own cut edge, straight
        pts = [corners[0], (0.0, -0.51)]
    outline += pts; torn += [k != 0] * len(pts)
torn_slab(bm, outline, torn, 0.12, 0.14)
bisect_at = [0.18, 0.46]
for x in bisect_at:                                                  # the creases cut through, so the plate folds there
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(x, 0, 0), plane_no=(1, 0, 0))
bend(bm, 0.18, 14); bend(bm, 0.46 + 0.02, 18)
bm.verts.ensure_lookup_table()
for v in bm.verts:                                                   # a dent and a twist, so no face lies flat
    v.co.z += 0.05 * math.sin(v.co.y * 2.6) * max(0.0, -v.co.x)
for x, y in ((-0.55, -0.32), (-0.55, 0.3), (-0.2, -0.33), (-0.2, 0.32)):  # bolt heads on the outer face
    z = 0.06 + 0.05 * math.sin(y * 2.6) * max(0.0, -x)
    cyl(bm, (x, y, z - 0.01), (x, y, z + 0.035), 0.035, 6, "paint")
obj("plate", bm)

# ---------------------------------------------------------------- the wheel: the twin discs, rubber tyres, six links
bm = new_bm()
R = 0.375
for x0, x1 in ((-0.165, -0.04), (0.04, 0.165)):                     # each disc: its rubber tyre and dished face
    cyl(bm, (x0, 0, 0), (x1, 0, 0), R, 16, "rubber", end_tone="paint")
    out = x1 if x1 > 0 else x0
    s = 1 if out > 0 else -1
    cyl(bm, (out, 0, 0), (out + s * 0.03, 0, 0), 0.27, 12, "paint")  # the dished disc's raised ring
cyl(bm, (-0.04, 0, 0), (0.04, 0, 0), 0.2, 10, "black")              # the gap between the discs, for the guide horns
cyl(bm, (0.195, 0, 0), (0.25, 0, 0), 0.11, 8, "paint")               # the hub cap
cyl(bm, (-0.195, 0, 0), (-0.32, 0.01, 0.0), 0.06, 7, "steel", end_slot=HOT)   # the stub of axle, sheared
for k in range(6):                                                   # the track round the lower front, its end torn
    a = math.radians(205 + k * 21)
    c = (0.0, (R + 0.045) * math.cos(a), (R + 0.045) * math.sin(a))
    rot = Matrix.Rotation(a - math.pi / 2, 3, "X")
    box(bm, c, (0.58, 0.13, 0.06), "track", rot)
    box(bm, (0.0, (R - 0.005) * math.cos(a), (R - 0.005) * math.sin(a)), (0.05, 0.07, 0.09), "black", rot)  # the guide horn
end = math.radians(205 + 6 * 21 - 6)                                 # a last half link, torn across
box(bm, (0.12, (R + 0.05) * math.cos(end), (R + 0.05) * math.sin(end)), (0.3, 0.08, 0.06), "track",
    Matrix.Rotation(end - math.pi / 2, 3, "X"), hot_face=4)
obj("wheel", bm)

# ---------------------------------------------------------------- the hatch: open past upright on a torn piece of roof
bm = new_bm()
roof = []
rc = [(-0.6, -0.55), (0.62, -0.5), (0.58, 0.6), (-0.57, 0.56)]
for k in range(4):
    roof += jag(rc[k], rc[(k + 1) % 4], 3, 0.08)
torn_slab(bm, roof, [True] * len(roof), 0.06, 0.18)
for v in bm.verts:                                                   # the roof piece buckled
    v.co.z += 0.06 * (v.co.x * v.co.x - 0.5 * v.co.y * v.co.y)
cyl(bm, (0, 0, 0.0), (0, 0, 0.1), 0.36, 14, "paint", end_tone="black")   # the hatch ring, its opening black
HINGE = Vector((0.0, 0.36, 0.12))
open_ = Matrix.Rotation(math.radians(-115), 3, "X")                  # opened past upright, bent on its hinge
cyl(bm, HINGE + Vector((-0.16, 0, 0)), HINGE + Vector((0.16, 0, 0)), 0.045, 8, "steel")   # the hinge's knuckle
first = len(bm.verts)
cyl(bm, (0, -0.36, -0.03), (0, -0.36, 0.03), 0.34, 14, "paint")    # the lid, painted both sides
box(bm, (0, -0.2, 0.05), (0.2, 0.03, 0.03), "steel")                # the handle
box(bm, (0.12, -0.45, 0.07), (0.1, 0.1, 0.08), "black")             # the periscope's head
bm.verts.ensure_lookup_table()
twist = Matrix.Rotation(math.radians(7), 3, "Y")                     # the lid bent, not square to its hinge
for v in bm.verts[first:]:
    v.co = HINGE + open_ @ (twist @ v.co)
obj("hatch", bm)

# ---------------------------------------------------------------- the bake: one 512 set for the three parts
PARTS = [o for o in col.objects if o.type == "MESH"]
FILL = {"plate": 1.0, "wheel": 0.25, "hatch": 0.7}                   # the share of each shell that is solid steel
for o in PARTS:
    bm = bmesh.new(); bm.from_mesh(o.data)
    o["mass"] = round(abs(bm.calc_volume()) * 7850 * FILL[o.name], -1); bm.free()
    o["size"] = [round(x, 2) for x in (o.dimensions.x, o.dimensions.z, o.dimensions.y)]   # glTF x, y (up), z
bpy.ops.object.select_all(action="DESELECT")
for o in PARTS:
    o.select_set(True)
bpy.context.view_layer.objects.active = PARTS[0]
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.02, area_weight=0.0, scale_to_bounds=True)
bpy.ops.object.mode_set(mode="OBJECT")
SIZE = 512
sc = bpy.context.scene
sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.render.bake.margin = 6
try:
    pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "OPTIX"; pr.get_devices()
    for d_ in pr.devices:
        d_.use = True
    sc.cycles.device = "GPU"
except Exception:
    pass
IMG = {k: bpy.data.images.new(k, SIZE, SIZE, alpha=False, float_buffer=(k == "normal")) for k in ("albedo", "rough", "metal", "hot", "normal", "ao")}
for k in IMG:
    IMG[k].colorspace_settings.name = "sRGB" if k == "albedo" else "Non-Color"


def tree(m, what):
    """Material m's nodes for one pass: an emission of `what` (albedo, rough, metal, hot), or for the normal and the
    occlusion passes a shader whose normal carries the bump; an image node, active, to bake into."""
    nt = m.node_tree; nt.nodes.clear(); n_, L = nt.nodes.new, nt.links.new
    out = n_("ShaderNodeOutputMaterial"); hot = m.name == "hot"
    tc = n_("ShaderNodeTexCoord")

    def noi(scale, detail=4.0):
        t = n_("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = scale; t.inputs["Detail"].default_value = detail
        L(tc.outputs["Object"], t.inputs["Vector"]); return t.outputs["Fac"]

    def ramp(v, a, b):
        r = n_("ShaderNodeMapRange"); r.inputs[1].default_value = a; r.inputs[2].default_value = b; L(v, r.inputs[0]); return r.outputs[0]

    def put(sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        elif isinstance(v, tuple):
            sock.default_value = v + (1.0,) if len(v) == 3 else v
        else:
            L(v, sock)

    def mix(a, b, f):
        x = n_("ShaderNodeMix"); x.data_type = "RGBA"; put(x.inputs[6], a); put(x.inputs[7], b); put(x.inputs[0], f); return x.outputs[2]

    def mul(a, b):
        x = n_("ShaderNodeMath"); x.operation = "MULTIPLY"; put(x.inputs[0], a); put(x.inputs[1], b); return x.outputs[0]

    vc = n_("ShaderNodeVertexColor"); vc.layer_name = "Col"
    rust = ramp(noi(5.0, 6.0), 0.58, 0.7)                             # rust where the paint burnt through
    grain = ramp(noi(42.0, 2.0), 0.0, 1.0)
    if what in ("normal", "ao"):
        bump = n_("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.9 if hot else 0.7; bump.inputs["Distance"].default_value = 0.02
        L(noi(60.0 if hot else 24.0, 8.0), bump.inputs["Height"])
        bs = n_("ShaderNodeBsdfPrincipled"); L(bump.outputs["Normal"], bs.inputs["Normal"]); L(bs.outputs[0], out.inputs["Surface"])
    else:
        em = n_("ShaderNodeEmission"); L(em.outputs[0], out.inputs["Surface"])
        if what == "albedo":
            if hot:                                                   # bare steel, tempered blue and straw by the heat
                c = mix((0.2, 0.19, 0.18), (0.09, 0.08, 0.16), ramp(noi(9.0), 0.45, 0.65))
                c = mix(c, (0.3, 0.2, 0.08), ramp(noi(13.0), 0.55, 0.7))
            else:
                c = mix(vc.outputs["Color"], (0.11, 0.045, 0.018), mul(rust, 0.7))
            put(em.inputs["Color"], mix(c, (0.0, 0.0, 0.0), mul(grain, 0.25)))
        elif what == "rough":
            put(em.inputs["Color"], (0.42, 0.42, 0.42) if hot else mix((0.82, 0.82, 0.82), (0.96, 0.96, 0.96), rust))
        elif what == "metal":
            put(em.inputs["Color"], (0.85, 0.85, 0.85) if hot else (0.0, 0.0, 0.0))
        else:
            put(em.inputs["Color"], (1.0, 1.0, 1.0) if hot else (0.0, 0.0, 0.0))
    im = n_("ShaderNodeTexImage"); im.image = IMG[what]; nt.nodes.active = im


for what, kind in (("albedo", "EMIT"), ("rough", "EMIT"), ("metal", "EMIT"), ("hot", "EMIT"), ("normal", "NORMAL"), ("ao", "AO")):
    for m in MATS.values():
        tree(m, what)
    sc.cycles.samples = 64 if kind == "AO" else 4
    bpy.ops.object.bake(type=kind, margin=6, use_clear=True, normal_space="TANGENT")
    print("baked", what)


def px(im):
    a = np.empty(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(SIZE, SIZE, 4)


DIR = os.path.dirname(os.path.abspath(OUT)); STEM = os.path.splitext(os.path.basename(OUT))[0]


def save(name, rgba):
    im = bpy.data.images.new(name + "_out", SIZE, SIZE, alpha=True)
    im.colorspace_settings.name = "sRGB" if name == "albedo" else "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(rgba, np.float32).ravel())
    im.filepath_raw = os.path.join(DIR, f"{STEM}_{name}.png"); im.file_format = "PNG"; im.save()


alb = px(IMG["albedo"]).copy(); alb[..., 3] = 1.0
save("albedo", alb)
nrm = px(IMG["normal"]).copy(); nrm[..., 3] = 1.0; save("normal", nrm)
orm = np.ones((SIZE, SIZE, 4), np.float32)
orm[..., 0] = px(IMG["ao"])[..., 0] * 0.6 + 0.4; orm[..., 1] = px(IMG["rough"])[..., 0]; orm[..., 2] = px(IMG["metal"])[..., 0]
save("orm", orm)

# ---------------------------------------------------------------- the export: one material naming the three PNGs
for o in PARTS:                                                      # the hot mask: the tears' faces on their own vertices,
    bm = bmesh.new(); bm.from_mesh(o.data)                           # each vertex's _HOT 1 there and 0 elsewhere
    seam = [e for e in bm.edges if len({f.material_index for f in e.link_faces}) > 1]
    bmesh.ops.split_edges(bm, edges=seam)
    bm.to_mesh(o.data); bm.free()
    hot_ = o.data.attributes.new("_HOT", "FLOAT", "POINT")
    for p in o.data.polygons:
        if p.material_index == HOT:
            for vi in p.vertices:
                hot_.data[vi].value = 1.0
    for p in o.data.polygons:
        p.material_index = 0
    o.data.materials.pop(index=1)
    o.data.color_attributes.remove(o.data.color_attributes["Col"])
MATS["wreck"].node_tree.nodes.clear()
MATS["wreck"].node_tree.nodes.new("ShaderNodeOutputMaterial")
bpy.ops.object.select_all(action="DESELECT")
for o in PARTS:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_extras=True, export_attributes=True, export_animations=False)
b = open(OUT, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
j["images"] = [{"uri": f"{STEM}_{k}.png"} for k in ("albedo", "normal", "orm")]
j["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
j["textures"] = [{"source": i, "sampler": 0} for i in range(3)]
j["materials"] = [{"name": "wreck", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                   "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "OPAQUE",
                   "extras": {"hotMask": "the vertex attribute _HOT (three.js: _hot): 1 on the tears' faces, 0 elsewhere"}}]
for me_ in j["meshes"]:
    for pr_ in me_["primitives"]:
        pr_["material"] = 0
t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * ((4 - len(t) % 4) % 4)
open(OUT, "wb").write(b[:8] + struct.pack("<I", 20 + len(t) + len(rest)) + struct.pack("<I", len(t)) + b"JSON" + t + rest)
print("written", OUT, {o.name: (o["mass"], list(o["size"])) for o in PARTS})
