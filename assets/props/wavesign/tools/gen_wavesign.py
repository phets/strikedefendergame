"""The next wave's sign (a video game asset): a square kit-steel plate on a painted tube post, hinged at its foot so
it swings up as a wave is announced and folds away as it comes in. The UI prints the wave on its `face`
(src/render/marks/printOn.ts).

In the UI's units (src/ui/waveSign.ts): the face 1 x 1, its middle 1.05 above the foot. glTF: +Y up, the face looking
toward +Z.
- `sign` (root, at the post's foot on the ground)
  - `base`: the ground plate with the hinge's two outer knuckles (static)
  - `hinge`: the pivot at the foot, axis X: rotation.x 0 stands the sign up, -90 degrees lays it back flat
    - `post`: a painted steel tube, its middle knuckle at the foot, and two pipe clamps holding the plate
    - `plate`: the steel behind the face: a folded rim, four bolt heads outside the face, worn edges
      - `face`: the printable square, its own mesh and material `face`; UV 0 to 1 over exactly the square (u right,
        v up); a slight dent pressed in low on the right; its albedo the worn paint the print lies on
Two materials: `steel` (plate, rim, bolts, post, clamps, base; a 512 set) and `face` (a 512 albedo and ORM).

Blender, headless, every path absolute:
  blender -b --factory-startup --python gen_wavesign.py -- <out folder>
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
FOOT, SIDE, PLATE = 0.55, 1.0, 1.14                      # the face's foot above the ground, its side, the plate's side
MID = FOOT + SIDE / 2                                    # the face's middle above the ground
T = 0.022                                                # the plate's thickness
HZ = 0.03                                                # the hinge's axis above the ground
POST_R, POST_Y = 0.034, 0.075                            # the tube's radius; its axis behind the plate's front (Blender +y)
SIZE = 512
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def obj(name, me=None, parent=None, loc=(0, 0, 0)):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    o.parent = parent; o.location = loc
    return o


def mesh_of(bm, name, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    return me


def cyl(bm, a, b, r, n, cap=True):
    """A cylinder of `n` sides from point a to point b, added to `bm`."""
    a, b = Vector(a), Vector(b); d = (b - a); L = d.length
    g = bmesh.ops.create_cone(bm, cap_ends=cap, segments=n, radius1=r, radius2=r, depth=L)
    q = d.normalized().to_track_quat("Z", "Y")
    for v in g["verts"]:
        v.co = q @ v.co + (a + b) / 2


def box(bm, c, s):
    g = bmesh.ops.create_cube(bm, size=1.0)
    for v in g["verts"]:
        v.co = Vector((v.co.x * s[0], v.co.y * s[1], v.co.z * s[2])) + Vector(c)


# ---------------------------------------------------------------- the parts (Blender: x right, -y toward the viewer, z up)
root = obj("sign")
bm = bmesh.new()
box(bm, (0, 0, 0.006), (0.24, 0.16, 0.012))                                     # the ground plate
for x in (-0.055, 0.055):                                                       # the outer knuckles
    cyl(bm, (x - 0.022, 0, HZ), (x + 0.022, 0, HZ), 0.02, 8)
    box(bm, (x, 0, HZ / 2), (0.044, 0.03, HZ))
base = obj("base", mesh_of(bm, "base"), root)
hinge = obj("hinge", None, root, (0, 0, HZ))
FRONT = -POST_Y                                                                 # the plate's front, in the hinge's frame (toward the viewer)

bm = bmesh.new()
cyl(bm, (-0.03, 0, 0), (0.03, 0, 0), 0.02, 8)                                    # the middle knuckle
top = MID + PLATE / 2 - 0.06 - HZ
cyl(bm, (0, 0, 0.0), (0, 0, top), POST_R, 8)                                     # the tube
for z in (MID - 0.32 - HZ, MID + 0.32 - HZ):                                      # the pipe clamps: a band round the tube, a strap to the plate
    cyl(bm, (0, 0, z - 0.022), (0, 0, z + 0.022), POST_R + 0.008, 8)
    gap = POST_Y - T - POST_R                                                    # from the plate's back to the tube
    box(bm, (0, FRONT + T + gap / 2, z), (0.07, gap + 0.004, 0.036))
post = obj("post", mesh_of(bm, "post"), hinge)

# The plate: a slab with its front's edges turned back (the rim), and the four bolt heads outside the face.
bm = bmesh.new()
box(bm, (0, FRONT + T / 2, MID - HZ), (PLATE, T, PLATE))
bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6 and e.verts[0].co.y < FRONT + 1e-6],
                offset=0.012, segments=1, affect="EDGES")
# The plate's front opened behind the face: the face's dent (1.8 cm) then lies inside the plate's thickness (2.2 cm)
# instead of behind a flat front that showed through it; the rim round it stays.
front = [f for f in bm.faces if f.normal.y < -0.99 and abs(f.calc_center_median().y - FRONT) < 1e-5 and f.calc_area() > 0.5]
inner = bmesh.ops.inset_region(bm, faces=front, thickness=(PLATE - 2 * 0.012 - SIDE) / 2, use_even_offset=True)
bmesh.ops.delete(bm, geom=front, context="FACES")
for x in (-1, 1):
    for z in (-1, 1):
        c = Vector((x * (SIDE / 2 + 0.034), FRONT - 0.001, MID - HZ + z * (SIDE / 2 + 0.034)))
        cyl(bm, c + Vector((0, 0.002, 0)), c + Vector((0, -0.011, 0)), 0.019, 6)   # a hex head
        cyl(bm, c + Vector((0, -0.011, 0)), c + Vector((0, -0.015, 0)), 0.008, 6)  # its bolt's end
plate = obj("plate", mesh_of(bm, "plate"), hinge)

# The face: a grid (so the dent can be pressed in), UV 0 to 1 over exactly the square.
bm = bmesh.new()
N = 10
bmesh.ops.create_grid(bm, x_segments=N, y_segments=N, size=SIDE / 2)
uvl = bm.loops.layers.uv.new("UVMap")
for f in bm.faces:
    for l in f.loops:
        # (glTF's v runs down from the image's top, Blender's up: written flipped here, so in the file v runs up, 0 at
        # the square's foot, as printOn reads it, y = 1 - v.)
        l[uvl].uv = (l.vert.co.x / SIDE + 0.5, 0.5 - l.vert.co.y / SIDE)
DENT = Vector((0.24, -0.27)); DR, DD = 0.2, 0.018                                 # where (face units from the middle), how wide, how deep
for v in bm.verts:
    d = (Vector((v.co.x, v.co.y)) - DENT).length
    dz = DD * max(0.0, 1 - (d / DR) ** 2) ** 2
    v.co = Vector((v.co.x, v.co.z + dz, v.co.y))                                 # the grid stood up: y back is in, z up
face = obj("face", mesh_of(bm, "face", smooth=True), plate, (0, FRONT - 0.0006, MID - HZ))
# (The face's normals, for the dent's shading, from its geometry; the grid lies in the plate's front.)


# ---------------------------------------------------------------- the materials, baked from nodes
def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links.new


def wear_graph(m, N_, L, paint, bare, scale, is_face):
    """Paint over bare steel, worn through at the edges and in a few small chips, with a little grime; returns the
    albedo, roughness and metalness outputs. The edges: where a Bevel node's rounded normal leaves the face's own
    (the steel), or near the square's border (the face, by its UV)."""
    geo = N_.new("ShaderNodeNewGeometry")
    def mr(x, a_, b_, c_=0.0, d_=1.0):
        r = N_.new("ShaderNodeMapRange"); r.inputs[1].default_value = a_; r.inputs[2].default_value = b_
        r.inputs[3].default_value = c_; r.inputs[4].default_value = d_; L(x, r.inputs[0]); return r.outputs[0]
    def op(o, x, y):
        r = N_.new("ShaderNodeMath"); r.operation = o; r.use_clamp = True
        for i, v in enumerate((x, y)):
            if isinstance(v, (int, float)):
                r.inputs[i].default_value = v
            else:
                L(v, r.inputs[i])
        return r.outputs[0]
    def noise(sc_, det, w=None):
        n_ = N_.new("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = sc_; n_.inputs["Detail"].default_value = det
        L(geo.outputs["Position"], n_.inputs["Vector"]); return n_.outputs["Fac"]
    if is_face:
        uvn = N_.new("ShaderNodeUVMap"); sep = N_.new("ShaderNodeSeparateXYZ"); L(uvn.outputs[0], sep.inputs[0])
        du = op("MINIMUM", sep.outputs[0], op("SUBTRACT", 1.0, sep.outputs[0]))
        dv = op("MINIMUM", sep.outputs[1], op("SUBTRACT", 1.0, sep.outputs[1]))
        border = mr(op("MINIMUM", du, dv), 0.035, 0.0)
        edge = op("MULTIPLY", border, mr(noise(30.0, 6), 0.35, 0.6))
    else:
        bev = N_.new("ShaderNodeBevel"); bev.samples = 8; bev.inputs["Radius"].default_value = 0.008
        dot = N_.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"
        L(bev.outputs[0], dot.inputs[0]); L(geo.outputs["Normal"], dot.inputs[1])
        edge = op("MULTIPLY", mr(dot.outputs["Value"], 0.99, 0.93), mr(noise(40.0, 6), 0.45, 0.65))
    chips = mr(noise(scale, 8), 0.70, 0.74)
    w = op("MAXIMUM", edge, chips)
    grime = mr(noise(scale * 0.3, 3), 0.3, 0.7, 0.85, 1.06)
    col = N_.new("ShaderNodeMix"); col.data_type = "RGBA"
    col.inputs[6].default_value = (*paint, 1); col.inputs[7].default_value = (*bare, 1); L(w, col.inputs[0])
    shade = N_.new("ShaderNodeMix"); shade.data_type = "RGBA"; shade.blend_type = "MULTIPLY"; shade.inputs[0].default_value = 1
    L(col.outputs[2], shade.inputs[6]); L(grime, shade.inputs[7])
    return shade.outputs[2], mr(w, 0, 1, 0.72, 0.38), mr(w, 0, 1, 0.0, 0.85)


PAINT = (0.045, 0.043, 0.036)                     # the kit's dark olive-grey (the plate's 0x2a2622 in linear)
BARE = (0.30, 0.29, 0.27)
mats = {}
for name, objs, scale, is_face in (("steel", (base, post, plate), 14.0, False), ("face", (face,), 11.0, True)):
    m, N_, L = node_mat(name)
    a_, r_, mt = wear_graph(m, N_, L, PAINT, BARE, scale, is_face)
    mats[name] = (m, N_, L, a_, r_, mt)
    for o in objs:
        o.data.materials.append(m)

# The steel parts' UVs: one smart projection over all three into one square (the face keeps its own).
bpy.ops.object.select_all(action="DESELECT")
for o in (base, post, plate):
    o.select_set(True)
bpy.context.view_layer.objects.active = plate
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.02)
bpy.ops.object.mode_set(mode="OBJECT")
# (Pointiness needs dense enough geometry: the face's dent and the bevelled rim give it.)

sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = 4


def bake(name, objs, out_name, what, colour):
    m, N_, L, a_, r_, mt = mats[name]
    im = bpy.data.images.new(out_name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    t = N_.get("bake_t") or N_.new("ShaderNodeTexImage"); t.name = "bake_t"; t.image = im; N_.active = t
    em = N_.get("bake_em") or N_.new("ShaderNodeEmission"); em.name = "bake_em"
    for l_ in list(em.inputs["Color"].links):
        m.node_tree.links.remove(l_)
    if what == "albedo":
        L(a_, em.inputs["Color"])
    else:                                                    # ORM: occlusion 1, roughness, metalness
        cmb = N_.new("ShaderNodeCombineColor"); cmb.inputs[0].default_value = 1.0
        L(r_, cmb.inputs[1]); L(mt, cmb.inputs[2]); L(cmb.outputs[0], em.inputs["Color"])
    L(em.outputs[0], N_["Material Output"].inputs["Surface"])
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="EMIT", margin=4)
    im.filepath_raw = os.path.join(OUT, out_name + ".png"); im.file_format = "PNG"; im.save()
    return im


imgs = {}
for name, objs in (("steel", [base, post, plate]), ("face", [face])):
    imgs[name] = (bake(name, objs, f"wavesign_{name}_albedo", "albedo", True), bake(name, objs, f"wavesign_{name}_orm", "orm", False))

# ---------------------------------------------------------------- the exported materials: the baked maps
for name, (alb, orm) in imgs.items():
    m = mats[name][0]; N_ = m.node_tree.nodes; L = m.node_tree.links.new
    for n in list(N_):
        if n.type not in ("OUTPUT_MATERIAL",):
            N_.remove(n)
    b = N_.new("ShaderNodeBsdfPrincipled"); L(b.outputs[0], N_["Material Output"].inputs["Surface"])
    ta = N_.new("ShaderNodeTexImage"); ta.image = alb; L(ta.outputs["Color"], b.inputs["Base Color"])
    to = N_.new("ShaderNodeTexImage"); to.image = orm; orm.colorspace_settings.name = "Non-Color"
    sp = N_.new("ShaderNodeSeparateColor"); L(to.outputs["Color"], sp.inputs[0])
    L(sp.outputs[1], b.inputs["Roughness"]); L(sp.outputs[2], b.inputs["Metallic"])

bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "wavesign.glb"), export_format="GLB", export_yup=True,
                          export_image_format="NONE", export_materials="EXPORT", export_apply=False)


def patch(path):
    """The baked maps referenced beside the GLB (as the kit's other files): each material's colour and its
    occlusion-roughness-metalness (glTF reads roughness from G, metalness from B); one-sided."""
    import json, struct
    raw = open(path, "rb").read(); n = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20:20 + n]); rest = raw[20 + n:]
    names = ["wavesign_steel_albedo", "wavesign_steel_orm", "wavesign_face_albedo", "wavesign_face_orm"]
    g["images"] = [{"uri": k + ".png"} for k in names]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"sampler": 0, "source": i} for i in range(4)]
    for m in g["materials"]:
        k = 0 if m["name"] == "steel" else 2
        m.pop("doubleSided", None)
        m["pbrMetallicRoughness"] = {"baseColorTexture": {"index": k}, "metallicRoughnessTexture": {"index": k + 1}}
        m["occlusionTexture"] = {"index": k + 1}
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    body = struct.pack("<I", len(js)) + b"JSON" + js + rest
    open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 12 + len(body)) + body)


patch(os.path.join(OUT, "wavesign.glb"))
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in sc.objects if o.type == "MESH")
print("triangles", tris)
