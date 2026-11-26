"""The strike game's sample house (a video game: 1985, the villages round Geisa): one two-storey half-timbered house with
a gable roof, mapped from the trim sheet exactly as the house generator would (uvs from trim.json, in metres), for
Rendering's step 6 to compare against. Blender, headless:

    blender -b --factory-startup -P assets/houses/tools/sample_house.py -- <assets/houses dir> <out.glb>

A 10 x 8 m house: a 0.6 m stone plinth, the ground floor plastered to 3.0 m, the upper floor half-timbered (3.0 to
6.0 m, one strip), plastered gables, a 45-degree clay roof with 0.4 m eaves and 0.3 m verges, the eaves' gutter strip;
windows with shutters on both floors, the front door, a barn door at one end. Every face is cut where its strip
repeats, so no face spans a strip's edge. Metres, +Y up (glTF), the origin on the ground at the footprint's middle.
"""
import bpy, bmesh, json, math, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
spec = json.load(open(os.path.join(DIR, "trim.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
O = {o["name"]: o for o in spec["openings"]}
bpy.ops.wm.read_factory_settings(use_empty=True)

L, D = 10.0, 8.0                       # length (x) and depth (y)
PLINTH, FLOOR2, EAVE = 0.6, 3.0, 6.0
PITCH = math.radians(45)
OVER, VERGE = 0.4, 0.3
RIDGE = EAVE + (D / 2) * math.tan(PITCH)

bm = bmesh.new()
uvl = bm.loops.layers.uv.new("UVMap")


def face(pts, uvs):
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    for l, uv in zip(f.loops, uvs):
        l[uvl].uv = (uv[0], 1 - uv[1])           # glTF's v from the top; Blender's from the bottom
    return f


def clip(poly, k, above):
    """Sutherland-Hodgman on the second coordinate (height in the wall's plane) at k."""
    out = []
    ins = (lambda p: p[1] >= k - 1e-9) if above else (lambda p: p[1] <= k + 1e-9)
    for i, cur in enumerate(poly):
        prev = poly[i - 1]
        if ins(cur) != ins(prev):
            t = (k - prev[1]) / (cur[1] - prev[1])
            out.append((prev[0] + (cur[0] - prev[0]) * t, k))
        if ins(cur):
            out.append(cur)
    return out


def clip_s(poly, k, above):
    """The same cut on the first coordinate (along the wall)."""
    return [(b, a) for a, b in clip([(t, s) for s, t in poly], k, above)]


def tiles(poly, st):
    """The polygon cut at its strip's tile edges along the wall, each piece with u inside the strip's rectangle
    (u0..u1): u = u0 + fract(s / tileWidth) * (u1 - u0)."""
    tw = st["tileWidthMetres"]
    lo, hi = min(p[0] for p in poly), max(p[0] for p in poly)
    for j in range(math.floor(lo / tw + 1e-9), math.ceil(hi / tw - 1e-9)):
        part = clip_s(clip_s(poly, j * tw, True), (j + 1) * tw, False)
        if len(part) >= 3:
            yield part, (lambda s, j=j: st["u0"] + (s / tw - j) * (st["u1"] - st["u0"]))


def wall(origin, along, up, poly, strip, base):
    """A planar wall: `poly` in its own plane (s metres along `along`, t metres up `up` from `origin`), mapped on a
    strip: u by s inside the strip's rectangle, v by t - base within the strip, cut where the strip repeats and at
    its tile edges."""
    st = S[strip]; H = st["heightMetres"]; R = st["repeatMetres"]
    lo, hi = min(p[1] for p in poly), max(p[1] for p in poly)
    k0 = base + math.floor((lo - base) / R + 1e-9) * R
    k = k0
    while k < hi - 1e-9:
        part = clip(clip(poly, k, True), k + R, False)
        if len(part) >= 3:
            for piece, U in tiles(part, st):
                pts = [tuple(origin[i] + along[i] * s + up[i] * t for i in range(3)) for s, t in piece]
                uvs = [(U(s), st["v1"] - ((t - k) / H) * (st["v1"] - st["v0"])) for s, t in piece]
                face(pts, uvs)
        k += R


def opening(name, origin, along, up, s0, t0):
    """An opening's quad, 2 cm out from the wall, its lower left at (s0, t0) in the wall's plane."""
    o = O[name]; w, h = o["widthMetres"], o["heightMetres"]
    n = (along[1] * up[2] - along[2] * up[1], along[2] * up[0] - along[0] * up[2], along[0] * up[1] - along[1] * up[0])
    p = lambda s, t: tuple(origin[i] + along[i] * s + up[i] * t + n[i] * 0.02 for i in range(3))
    face([p(s0, t0), p(s0 + w, t0), p(s0 + w, t0 + h), p(s0, t0 + h)],
         [(o["u0"], o["v1"]), (o["u1"], o["v1"]), (o["u1"], o["v0"]), (o["u0"], o["v0"])])


hx, hy = L / 2, D / 2
UP = (0, 0, 1)
# the four walls, anticlockwise from above (each faces out: along x up = out)
walls = [((-hx, -hy, 0), (1, 0, 0), L, "front"), ((hx, -hy, 0), (0, 1, 0), D, "end_e"),
         ((hx, hy, 0), (-1, 0, 0), L, "back"), ((-hx, hy, 0), (0, -1, 0), D, "end_w")]
for origin, along, length, name in walls:
    wall(origin, along, UP, [(0, -0.3), (length, -0.3), (length, PLINTH), (0, PLINTH)], "plinth_stone", 0.0)
    wall(origin, along, UP, [(0, PLINTH), (length, PLINTH), (length, FLOOR2), (0, FLOOR2)], "wall_plaster", 0.0)
    wall(origin, along, UP, [(0, FLOOR2), (length, FLOOR2), (length, EAVE), (0, EAVE)], "wall_halftimber", FLOOR2)
    if name.startswith("end"):                                        # the gable, plastered
        wall(origin, along, UP, [(0, EAVE), (length, EAVE), (length / 2, RIDGE)], "wall_plaster", EAVE)

# the roof: two slopes from the eaves (overhanging) to the ridge, the strip's v up the slope
run = hy + OVER
slope = run / math.cos(PITCH)
drop = OVER * math.tan(PITCH)
for side in (-1, 1):
    e = (0, side * (hy + OVER), EAVE - drop)                          # the eaves line's middle
    along = (-side, 0, 0) if side > 0 else (1, 0, 0)
    upv = (0, -side * math.cos(PITCH), math.sin(PITCH))
    origin = (-(hx + VERGE) * along[0], e[1], e[2]) if side < 0 else ((hx + VERGE), e[1], e[2])
    wall(origin, along, upv, [(0, 0), (L + 2 * VERGE, 0), (L + 2 * VERGE, slope), (0, slope)], "roof_clay", 0.0)
    # the eaves' gutter strip, upright under the roof's edge
    wall((origin[0], origin[1], origin[2] - 0.5), along, UP, [(0, 0), (L + 2 * VERGE, 0), (L + 2 * VERGE, 0.5), (0, 0.5)], "eaves", 0.0)

# the openings: the front's door and windows on both floors, a window either side on each end, a barn door east
fo, fa = walls[0][0], walls[0][1]
opening("door_front", fo, fa, UP, 4.5, PLINTH)
for s in (0.8, 6.6):
    opening("window_shutters", fo, fa, UP, s, 1.5)
for s in (0.8, 4.4, 6.8):                       # each window centred in a 1.2 m panel between posts
    opening("window_shutters", fo, fa, UP, s, 3.9)
eo, ea = walls[1][0], walls[1][1]
opening("door_barn", eo, ea, UP, 2.6, 0.0)
opening("window_small", eo, ea, UP, 3.6, 4.2)
wo, wa = walls[3][0], walls[3][1]
for s in (1.2, 4.8):
    opening("window_wide", wo, wa, UP, s, 1.4)
bo, ba = walls[2][0], walls[2][1]
for s in (1.5, 7.0):
    opening("window_small", bo, ba, UP, s, 1.6)

me = bpy.data.meshes.new("house"); bm.normal_update(); bm.to_mesh(me); bm.free()
mat = bpy.data.materials.new("house"); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes["Principled BSDF"]
def img(f, colour):
    """An image node for one of the sheet's layers; colour data in sRGB, the rest as plain numbers."""
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(os.path.join(DIR, f))
    t.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return t



ta = img("trim_albedo.png", True); nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
to = img("trim_orm.png", False); sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(to.outputs["Color"], sep.inputs["Color"])
nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
tn = img("trim_normal.png", False); nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
me.materials.append(mat)
ob = bpy.data.objects.new("house", me); bpy.context.scene.collection.objects.link(ob)
ob["length"], ob["depth"], ob["ridge"] = L, D, RIDGE
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_image_format="AUTO")


def externalise(path):
    """Rewrites the GLB so its images name the sheet's files beside it (trim_albedo.png ...) instead of carrying them:
    the sheet is shared by every house, and the file stays small."""
    import struct
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl])
    bin_ = b[20 + jl + 8:]
    drop = set()
    for im in g.get("images", []):
        if "bufferView" in im:
            drop.add(im.pop("bufferView")); im.pop("mimeType", None)
            im["uri"] = im.get("name", "") + ".png"
    keep, new_bin, remap = [], bytearray(), {}
    for i, v in enumerate(g["bufferViews"]):
        if i in drop:
            continue
        chunk = bin_[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        v["byteOffset"] = len(new_bin); new_bin += chunk + bytes((4 - len(chunk) % 4) % 4)
        remap[i] = len(keep); keep.append(v)
    g["bufferViews"] = keep
    for acc in g.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
    g["buffers"] = [{"byteLength": len(new_bin)}]
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(new_bin)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(new_bin), 0x004E4942) + bytes(new_bin)
    open(path, "wb").write(out)


externalise(OUT)
print("house", len(me.polygons), "faces, ridge", round(RIDGE, 2))
