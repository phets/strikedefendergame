"""The strike game's prepared position (a video game asset): an empty, built-up fighting position for one tank or one
anti-tank missile vehicle, the spot a placed unit goes. A cleared pad of dug earth with track ruts runs in from the
open rear. An earth parapet in a horseshoe stands round its front and sides, with a row of sandbags on the front crest
and two marker stakes with white tape at the entrance. Empty, it reads as a slot in the meadow; filled, the vehicle
sits hull-down behind the parapet. It is built up rather than dug, so the terrain needs no cut. Blender, headless:

    blender -b --factory-startup -P assets/positions/prepared/tools/build_position.py -- <CC0 folder> <absolute out dir>

The CC0 folder holds ambientCG's Ground048_2K-JPG and Fabric026_2K-JPG. Axes as glTF reads them: +Y up, forward -Z (the parapet's front), +X right; the origin on the ground at the
pad's middle. In Blender (Z up) forward is +Y. Measures in metres.
"""
import bpy, bmesh, math, os, sys, json, struct
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
CC0, OUT = a[0], a[1]
NAME = "position"
SIZE = 2048
REGIONS = {"near": (0, 0, SIZE, 1400), "middle": (0, 1416, SIZE, 400), "far": (0, 1832, 1024, 216)}

PAD_W, PAD_L = 5.4, 9.2          # the cleared pad: room for an M1 (3.66 x 7.9 hull) with a margin
PAD_Z = 0.04                     # the pad's surface, a little above the ground so it never fights the terrain
FRONT_H, SIDE_H = 1.45, 1.0      # the parapet's crest above the ground: hull-down at the front, lower on the sides
CREST_W, OUT_SLOPE, IN_SLOPE = 0.5, 2.2, 0.55
KINDS = ["earth", "pad", "sandbag", "stake", "tape"]
rng = np.random.default_rng(1985)


def lump(x, y, s=1.0):
    """A deterministic lumpiness of dug earth, metres."""
    return s * (0.06 * math.sin(1.7 * x + 0.3 * y) + 0.04 * math.sin(3.1 * y - 1.3 * x) + 0.025 * math.sin(6.3 * x + 5.1 * y))


class Part:
    def __init__(self):
        self.bm = bmesh.new()

    def face(self, pts, kind):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs); f.material_index = KINDS.index(kind)
        return f

    def grid(self, rows, kind):
        """Quads between rows of points (each the same count)."""
        R = [[self.bm.verts.new(p) for p in r] for r in rows]
        for A, B in zip(R, R[1:]):
            for i in range(len(A) - 1):
                f = self.bm.faces.new([A[i], A[i + 1], B[i + 1], B[i]]); f.material_index = KINDS.index(kind)

    def box(self, c, s, kind, rz=0.0, bulge=0.0):
        """A box about c, turned rz about Z; bulge rounds its top (a sandbag)."""
        M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z")
        vs = []
        for sz in (-1, 1):
            for sy in (-1, 1):
                for sx in (-1, 1):
                    vs.append(self.bm.verts.new(M @ Vector((sx * s[0] / 2 * (1 - 0.15 * (sz > 0) * bulge), sy * s[1] / 2 * (1 - 0.15 * (sz > 0) * bulge), sz * s[2] / 2))))
        for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            f = self.bm.faces.new([vs[i] for i in q]); f.material_index = KINDS.index(kind)


# ---------------------------------------------------------------- the horseshoe's centre line, rear left round to rear right
def centreline(n_side, n_front):
    """Points along the parapet's crest line with their outward normal and crest height: up the left side, round the
    front corners, along the front, down the right side."""
    hw, hl = PAD_W / 2 + IN_SLOPE + CREST_W / 2, PAD_L / 2 + IN_SLOPE + CREST_W / 2
    r = 1.6                                                           # the front corners' radius
    pts = []
    y_end = -PAD_L / 2 + 0.6                                          # the sides stop short of the rear: the entrance
    for i in range(n_side + 1):                                       # the left side, from the rear forward
        y = y_end + (hl - r - y_end) * i / n_side
        pts.append(((-hw, y), (-1, 0), i / n_side))
    for i in range(1, n_front // 4 + 1):                              # the left front corner
        t = math.pi - (math.pi / 2) * i / (n_front // 4)
        pts.append(((-hw + r + r * math.cos(t), hl - r + r * math.sin(t)), (math.cos(t), math.sin(t)), 1.0))
    for i in range(1, n_front // 2):                                  # the front
        x = -hw + r + (2 * hw - 2 * r) * i / (n_front // 2)
        pts.append(((x, hl), (0, 1), 1.0))
    for i in range(0, n_front // 4 + 1):                              # the right front corner
        t = math.pi / 2 - (math.pi / 2) * i / (n_front // 4)
        pts.append(((hw - r + r * math.cos(t), hl - r + r * math.sin(t)), (math.cos(t), math.sin(t)), 1.0))
    for i in range(1, n_side + 1):                                    # the right side, forward to the rear
        y = hl - r - (hl - r - y_end) * i / n_side
        pts.append(((hw, y), (1, 0), 1 - i / n_side))
    return pts


def parapet(b, n_side, n_front, n_prof, lumpy):
    """The earth parapet: a profile swept along the horseshoe, its height from the sides' to the front's, tapering to
    the ground at the entrance."""
    rows = []
    cl = centreline(n_side, n_front)
    for k, ((cx, cy), (nx, ny), along) in enumerate(cl):
        front = max(0.0, min(1.0, (cy - (PAD_L / 2 - 2.5)) / 2.5))
        h = SIDE_H + (FRONT_H - SIDE_H) * front
        taper = min(1.0, along / 0.22) if along < 1.0 else 1.0       # the sides' rear ends run down to the ground
        h *= 0.15 + 0.85 * math.sqrt(taper)
        # the profile across, from the inner toe on the pad to the outer toe in the grass
        prof = [(-CREST_W / 2 - IN_SLOPE, PAD_Z), (-CREST_W / 2 - IN_SLOPE * 0.45, h * 0.62), (-CREST_W / 2, h * 0.97),
                (0.0, h), (CREST_W / 2, h * 0.96), (CREST_W / 2 + OUT_SLOPE * 0.35, h * 0.62),
                (CREST_W / 2 + OUT_SLOPE * 0.75, h * 0.18), (CREST_W / 2 + OUT_SLOPE, -0.05)]
        if n_prof < len(prof):
            prof = [prof[i] for i in np.linspace(0, len(prof) - 1, n_prof).round().astype(int)]
        row = []
        for j, (s, z) in enumerate(prof):
            x, y = cx + nx * s, cy + ny * s
            dz = lump(x, y) if lumpy and 0 < j < len(prof) - 1 else 0.0
            row.append((x, y, z + dz))
        rows.append(row)
    b.grid(rows, "earth")


def pad(b, nx_, ny_, lumpy):
    """The cleared pad, its edges rounded under the parapet's inner toe and open at the rear."""
    rows = []
    for j in range(ny_ + 1):
        y = -PAD_L / 2 - 0.3 + (PAD_L + 0.3 + 0.3) * j / ny_
        rows.append([(-PAD_W / 2 - 0.3 + (PAD_W + 0.6) * i / nx_, y, PAD_Z + (0.012 * math.sin(2.3 * i + 1.7 * j) if lumpy else 0.0)) for i in range(nx_ + 1)])
    b.grid(rows, "pad")


def sandbags(b, detail):
    """A row of sandbags on the front crest, a second course on its middle part."""
    hw = PAD_W / 2 + IN_SLOPE + CREST_W / 2 - 1.2
    yl = PAD_L / 2 + IN_SLOPE + CREST_W / 2
    n = int(2 * hw / 0.62)
    for k in range(n):
        x = -hw + (k + 0.5) * 2 * hw / n
        b.box((x, yl - 0.05, FRONT_H + 0.07), (0.6, 0.34, 0.15), "sandbag", rz=float(rng.normal(0, 0.06)), bulge=1.0 if detail else 0.0)
        if detail and abs(x) < hw - 0.9 and k % 1 == 0:
            b.box((x + 0.31, yl - 0.08, FRONT_H + 0.21), (0.6, 0.34, 0.14), "sandbag", rz=float(rng.normal(0, 0.06)), bulge=1.0)


def stakes(b):
    """Two marker stakes at the entrance, white tape near their tops: where a vehicle backs in."""
    for s in (-1, 1):
        x, y = s * (PAD_W / 2 + 0.15), -PAD_L / 2 + 0.2
        b.box((x, y, 0.55), (0.06, 0.06, 1.1), "stake", rz=0.3 * s)
        b.box((x, y, 0.95), (0.075, 0.075, 0.12), "tape", rz=0.3 * s)


def level(lvl):
    b = Part()
    if lvl == "near":
        parapet(b, 14, 32, 8, True); pad(b, 10, 16, True); sandbags(b, True); stakes(b)
    elif lvl == "middle":
        parapet(b, 6, 16, 6, True); pad(b, 2, 3, False); sandbags(b, False); stakes(b)
    else:
        parapet(b, 2, 8, 4, False); pad(b, 1, 1, False)
    bmesh.ops.remove_doubles(b.bm, verts=b.bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(b.bm, faces=b.bm.faces)
    return b


# ---------------------------------------------------------------- the objects
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
root = bpy.data.objects.new(NAME, None); col.objects.link(root)
MATS = {k: bpy.data.materials.new(k) for k in KINDS}
LEVELS = {}
for lvl in ("near", "middle", "far"):
    e = bpy.data.objects.new(lvl, None); col.objects.link(e); e.parent = root
    me = bpy.data.meshes.new(f"{lvl}_position"); level(lvl).bm.to_mesh(me)
    for k in KINDS:
        me.materials.append(MATS[k])
    o = bpy.data.objects.new(f"{lvl}_position", me); col.objects.link(o); o.parent = e
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40))
    me.uv_layers.new(name="UVMap")
    LEVELS[lvl] = (e, [o])
tris = {lvl: sum(len(p.vertices) - 2 for p in objs[0].data.polygons) for lvl, (e, objs) in LEVELS.items()}
print("triangles", tris)


def unwrap(objs, region):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    x, y, w, h = region
    for o in objs:
        bm = bmesh.from_edit_mesh(o.data); uvl = bm.loops.layers.uv["UVMap"]
        for f in bm.faces:
            for l in f.loops:
                l[uvl].uv = (l[uvl].uv[0] * w / SIZE, l[uvl].uv[1] * h / SIZE)
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.pack_islands(udim_source="ORIGINAL_AABB", margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        for l in o.data.uv_layers["UVMap"].data:
            u_, v_ = l.uv
            l.uv = (x / SIZE + u_, 1 - (y + h) / SIZE + v_)


for lvl, (e, objs) in LEVELS.items():
    unwrap(objs, REGIONS[lvl])


# ---------------------------------------------------------------- the materials: CC0 grain, the build's own colours
def load(folder, key, colour):
    d = os.path.join(CC0, folder)
    f = next(x for x in os.listdir(d) if key in x and x.lower().endswith((".jpg", ".png")))
    im = bpy.data.images.load(os.path.join(d, f), check_existing=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


EARTH, PAD_C, DRY, MEADOW = (92, 74, 52), (70, 56, 40), (128, 108, 80), (74, 84, 46)
BAG, STAKE, TAPE = (150, 132, 96), (96, 78, 54), (225, 225, 215)


def build(kind):
    m = MATS[kind]; m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    bsdf = N["Principled BSDF"]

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

    def mix(c1, c2, f):
        n_ = nd("ShaderNodeMix", data_type="RGBA")
        for s_, v in ((n_.inputs[6], c1), (n_.inputs[7], c2), (n_.inputs[0], f)):
            if isinstance(v, (tuple, int, float)):
                s_.default_value = v
            else:
                L(v, s_)
        return n_.outputs[2]

    def ramp(x, a_, b_):
        r = nd("ShaderNodeMapRange", clamp=True); L(x, r.inputs[0]); r.inputs[1].default_value = a_; r.inputs[2].default_value = b_
        return r.outputs[0]

    geo = nd("ShaderNodeNewGeometry")
    sep = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Position"], sep.inputs[0])
    sepn = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Normal"], sepn.inputs[0])
    X, Y, Z, nz = sep.outputs[0], sep.outputs[1], sep.outputs[2], sepn.outputs[2]

    def box_img(im, scale):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = (scale,) * 3
        t = nd("ShaderNodeTexImage", projection="BOX", projection_blend=0.3); t.image = im; L(mp.outputs[0], t.inputs[0])
        return t

    def noise(scale, detail_=4.0, offset=(0, 0, 0)):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Location"].default_value = offset
        n_ = nd("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = scale; n_.inputs["Detail"].default_value = detail_
        L(mp.outputs[0], n_.inputs["Vector"])
        return n_.outputs["Fac"]

    def tinted(folder, scale, colour, keep=0.55):
        """The texture's grain (its brightness over its mean, partly kept) times the build's own colour."""
        t = box_img(load(folder, "_Color", True), scale)
        bw = nd("ShaderNodeRGBToBW"); L(t.outputs["Color"], bw.inputs[0])
        g = mth("ADD", 1.0 - keep, mth("MULTIPLY", mth("DIVIDE", bw.outputs[0], 0.18), keep))
        cm = nd("ShaderNodeCombineColor")
        for i in range(3):
            L(mth("MULTIPLY", g, lin(colour)[i]), cm.inputs[i])
        return cm.outputs[0], t

    rough, nrm = 0.92, None
    if kind in ("earth", "pad"):
        col_, _ = tinted("Ground048_2K-JPG", 0.5, EARTH if kind == "earth" else PAD_C)
        n_ = box_img(load("Ground048_2K-JPG", "_NormalGL", False), 0.5)
        nm = nd("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.8; L(n_.outputs["Color"], nm.inputs["Color"]); nrm = nm.outputs[0]
        if kind == "earth":
            # dry, pale crumbs on the crest; the outer toe greening into the meadow; streaks of darker clods
            col_ = mix(col_, lin(DRY), mth("MULTIPLY", ramp(Z, 0.55, 1.1), mth("MULTIPLY", ramp(noise(3.0), 0.4, 0.7), 0.6)))
            toe = mth("MULTIPLY", ramp(Z, 0.35, 0.0), ramp(nz, 0.5, 0.9))
            col_ = mix(col_, lin(MEADOW), mth("MULTIPLY", toe, mth("ADD", 0.35, ramp(noise(5.0, offset=(3, 1, 2)), 0.35, 0.65))))
            col_ = mix(col_, lin((58, 46, 34)), mth("MULTIPLY", ramp(noise(9.0, offset=(7, 7, 1)), 0.62, 0.72), 0.5))
        else:
            # the tracks' ruts: two smoother, darker strips in from the rear, and the pad's edge fading under the grass
            rut = mth("MAXIMUM", ramp(mth("ABSOLUTE", mth("SUBTRACT", mth("ABSOLUTE", X), 1.42)), 0.42, 0.22), 0.0)
            col_ = mix(col_, lin((48, 38, 28)), mth("MULTIPLY", rut, 0.75))
            rough = mth("SUBTRACT", 0.9, mth("MULTIPLY", rut, 0.25))
            edge = ramp(mth("MAXIMUM", mth("SUBTRACT", mth("ABSOLUTE", X), PAD_W / 2 - 0.1), mth("SUBTRACT", mth("MULTIPLY", Y, -1.0), PAD_L / 2 - 0.4)), 0.0, 0.7)
            col_ = mix(col_, lin(MEADOW), mth("MULTIPLY", edge, 0.9))
    elif kind == "sandbag":
        col_, _ = tinted("Fabric026_2K-JPG", 1.5, BAG, keep=0.35)
        col_ = mix(col_, lin((110, 92, 64)), mth("MULTIPLY", ramp(noise(4.0), 0.4, 0.75), 0.6))
        n_ = box_img(load("Fabric026_2K-JPG", "_NormalGL", False), 1.5)
        nm = nd("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value = 0.6; L(n_.outputs["Color"], nm.inputs["Color"]); nrm = nm.outputs[0]
        rough = 0.95
    elif kind == "stake":
        col_, rough = lin(STAKE), 0.85
    else:
        col_, rough = lin(TAPE), 0.6
    aon = nd("ShaderNodeAmbientOcclusion", samples=16); aon.inputs["Distance"].default_value = 0.6
    ao_ = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); L(col_, ao_.inputs[6]) if not isinstance(col_, tuple) else None
    if isinstance(col_, tuple):
        ao_.inputs[6].default_value = col_
    L(mth("SUBTRACT", 1.0, aon.outputs["AO"]), ao_.inputs[0]); ao_.inputs[7].default_value = (0.5, 0.5, 0.5, 1)
    L(ao_.outputs[2], bsdf.inputs["Base Color"])
    if isinstance(rough, float):
        bsdf.inputs["Roughness"].default_value = rough
    else:
        L(rough, bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0
    if nrm is not None:
        L(nrm, bsdf.inputs["Normal"])


for k in KINDS:
    build(k)

# ---------------------------------------------------------------- the bake
sc = bpy.context.scene
sc.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dt in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = "GPU"; break
        except Exception:
            pass
except Exception:
    pass
IMGS = {}


def target(name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for m in MATS.values():
        n_ = m.node_tree.nodes.get("bake_target") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n_.name = "bake_target"; n_.image = im; m.node_tree.nodes.active = n_
    IMGS[name] = im


def bake(kind, name, colour, samples, **kw):
    target(name, colour); sc.cycles.samples = samples
    first = True
    for lvl, (e, objs) in LEVELS.items():
        for l2, (e2, o2) in LEVELS.items():
            for o in o2:
                o.hide_render = l2 != lvl
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.bake(type=kind, margin=6, use_clear=first, **kw)
        first = False
    print("baked", name)


bake("DIFFUSE", "albedo", True, 16, pass_filter={"COLOR"})
bake("NORMAL", "normal", False, 8, normal_space="TANGENT")
bake("ROUGHNESS", "rough", False, 4)
bake("AO", "ao", False, 64)
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        o.hide_render = False


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


def save_png(arr, name):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()


IMGS["albedo"].filepath_raw = os.path.join(OUT, NAME + "_albedo.png"); IMGS["albedo"].file_format = "PNG"; IMGS["albedo"].save()
save_png(px(IMGS["normal"]), NAME + "_normal")
ao, ro = px(IMGS["ao"]), px(IMGS["rough"])
save_png(np.stack([ao[..., 0], ro[..., 0], np.zeros_like(ao[..., 0]), np.ones_like(ao[..., 0])], axis=-1), NAME + "_orm")

# ---------------------------------------------------------------- export
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        o.data.materials.clear()
SIZE_M = {"length": round(PAD_L / 2 + IN_SLOPE + CREST_W + OUT_SLOPE + PAD_L / 2 + 0.3, 2),
          "width": round(PAD_W + 2 * (IN_SLOPE + CREST_W + OUT_SLOPE), 2), "height": FRONT_H + 0.28}
root["size"] = SIZE_M
SLOT = {"floorY": PAD_Z, "padWidth": PAD_W, "padLength": PAD_L, "facing": "-Z", "crestFront": FRONT_H, "crestSides": SIDE_H}
root["slot"] = SLOT
root["about"] = ("The prepared position (a video game asset): an empty, built-up fighting position for one tank or one anti-tank "
                 "missile vehicle. Levels near, middle and far. A placed vehicle stands with its origin at the pad's middle, "
                 "slot.floorY up, facing slot.facing (the parapet's front), hull-down behind the parapet.")
GLB = os.path.join(OUT, NAME + ".glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True,
                          export_attributes=False, export_animations=False)


def finish(path):
    """One material on every primitive, its images named beside the GLB; the level prefixes off the node names."""
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": NAME + s + ".png"} for s in ("_albedo", "_normal", "_orm")]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(3)]
    g["materials"] = [{"name": NAME, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                       "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}]
    for m in g["meshes"]:
        for p in m["primitives"]:
            p["material"] = 0
    for nd_ in g["nodes"]:
        for lvl in ("near_", "middle_", "far_"):
            if nd_.get("name", "").startswith(lvl):
                nd_["name"] = nd_["name"][len(lvl):]
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
gl_uv = lambda r: [round(r[0] / SIZE, 6), round(r[1] / SIZE, 6), round((r[0] + r[2]) / SIZE, 6), round((r[1] + r[3]) / SIZE, 6)]
layout = {"about": "The prepared position's texture layout (a video game asset). uv as glTF reads it, from the image's top-left: [u0, v0, u1, v1].",
          "size": SIZE_M, "slot": SLOT, "triangles": tris,
          "regions": {k: {"px": list(v), "uv": gl_uv(v)} for k, v in REGIONS.items()}}
with open(os.path.join(OUT, NAME + ".json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(layout, f, indent=1); f.write("\n")
print("triangles", tris)
