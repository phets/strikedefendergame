"""The strike video game's village kit: the wire fence, built here (SINNON's wire was real geometry, which no budget
keeps): an East German chain-link fence on precast concrete posts, 3.0 m a segment.

    python wire_fence.py <models dir>          (paints wire_basecolor/normal/orm.png beside it)
    blender -b --factory-startup -P wire_fence.py -- <models dir>      (writes wire_fence.glb)

The segment runs along X from x = -1.5 to 1.5, one post at its start (x = -1.5; the next segment's start closes it),
the front (+Y in Blender, glTF +Z) its road side. The mesh: a concrete post 0.12 m square, 1.75 m, its top cut on a
slant; the mesh card 1.45 m high from 0.08 m, sagging 4 cm between posts, a little bellied; a tension wire along its top.
"""
import sys, os
if "bpy" not in sys.modules:
    try:
        import bpy                                                     # noqa
    except ImportError:
        bpy = None
else:
    import bpy

D = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else sys.argv[1]

if bpy is None:
    # the texture: 256 x 256; top three quarters chain-link on transparency, the bottom quarter the post's concrete
    import numpy as np
    from PIL import Image, ImageDraw
    rng = np.random.default_rng(4)
    S = 256
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    p = 24                                                             # one diamond's pitch, texels
    for k in range(-S, 2 * S, p):
        d.line([(k, 0), (k + 192, 192)], fill=(88, 90, 86, 255), width=1)
        d.line([(k, 192), (k + 192, 0)], fill=(78, 80, 76, 255), width=1)
    a = np.asarray(img, np.float32)
    rust = rng.random((S, S)) < 0.04                                   # rust specks along the wire
    a[..., :3] = np.where((rust & (a[..., 3] > 0))[..., None], [120, 70, 40], a[..., :3])
    a[192:, :, :3] = (140 + rng.normal(0, 10, (64, S, 1))).clip(0, 255) * np.array([1, 0.98, 0.94])
    a[192:, :, 3] = 255
    for _ in range(40):                                                # lichen and dirt on the concrete
        x, y = rng.integers(0, S), rng.integers(192, S); a[y:y + 3, x:x + 5, :3] *= 0.75
    Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA").save(os.path.join(D, "wire_basecolor.png"))
    Image.new("RGB", (S, S), (128, 128, 255)).save(os.path.join(D, "wire_normal.png"))
    orm = np.zeros((S, S, 3), np.uint8); orm[..., 0] = 255; orm[..., 1] = 150; orm[:192, :, 2] = 200; orm[192:, :, 1] = 235
    Image.fromarray(orm, "RGB").save(os.path.join(D, "wire_orm.png"))
    print("wire textures")
    sys.exit(0)

import bmesh
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
m = bpy.data.materials.new("wire"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
for kind, sock in (("basecolor", "Base Color"), ("normal", None), ("orm", None)):
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(D, "wire_%s.png" % kind))
    if sock:
        nt.links.new(t.outputs["Color"], b.inputs[sock]); nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"])
bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")


def quad(ps, uvs):
    f = bm.faces.new([bm.verts.new(p) for p in ps])
    for l, u in zip(f.loops, uvs):
        l[uv].uv = u


# the post: four sides and the slanted top, on the concrete quarter (v 0..0.25)
x0, s, h = -1.5, 0.06, 1.75
c = [(x0 - s, -s), (x0 + s, -s), (x0 + s, s), (x0 - s, s)]
for i in range(4):
    (ax, ay), (bx, by) = c[i], c[(i + 1) % 4]
    ha, hb = h - 0.06 * (ay > 0), h - 0.06 * (by > 0)
    quad([(ax, ay, 0), (bx, by, 0), (bx, by, hb), (ax, ay, ha)], [(0, 0), (0.1, 0), (0.1, 0.25), (0, 0.25)])
quad([(c[0][0], c[0][1], h), (c[1][0], c[1][1], h), (c[2][0], c[2][1], h - 0.06), (c[3][0], c[3][1], h - 0.06)], [(0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1)])
# the mesh card: 4 spans, sagging in the middle, bellied a little; on the chain-link (v 0.25..1), ~6 cm diamonds
n = 4
for i in range(n):
    xa, xb = x0 + 3.0 * i / n, x0 + 3.0 * (i + 1) / n
    sag = lambda x: -0.04 * (1 - ((x - (x0 + 1.5)) / 1.5) ** 2)
    belly = lambda x: 0.03 * (1 - ((x - (x0 + 1.5)) / 1.5) ** 2)
    ua, ub = 3.0 * i / n / 0.75, 3.0 * (i + 1) / n / 0.75             # (the tile repeats every 0.75 m along)
    quad([(xa, belly(xa), 0.08 + sag(xa)), (xb, belly(xb), 0.08 + sag(xb)), (xb, belly(xb), 1.53 + sag(xb)), (xa, belly(xa), 1.53 + sag(xa))],
         [(ua % 4 / 4, 0.25), (ua % 4 / 4 + 0.25, 0.25), (ua % 4 / 4 + 0.25, 1), (ua % 4 / 4, 1)])
me = bpy.data.meshes.new("wire_fence"); bm.to_mesh(me); bm.free(); me.materials.append(m)
ob = bpy.data.objects.new("wire_fence", me); bpy.context.scene.collection.objects.link(ob)
bpy.ops.export_scene.gltf(filepath=os.path.join(D, "wire_fence.glb"), export_format="GLB")
print("wire_fence", sum(len(p.vertices) - 2 for p in me.polygons), "tris")
