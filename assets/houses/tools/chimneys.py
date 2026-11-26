"""The strike game's chimneys (a video game: 1985, the villages round Geisa): two small pieces the house generator
places on its roofs, one or two a house, near the ridge. On the trim sheet and its material. Blender, headless:

    blender -b --factory-startup -P assets/houses/tools/chimneys.py -- <assets/houses dir> <out.glb>

- `chimney_brick`: red brick, 0.5 m square, a concrete cap with a dark flue;
- `chimney_plaster`: plastered (tintable, as the house's walls), its top 0.4 m of brick, the same cap.
Each 1.2 m tall over its pivot and reaching 1.5 m below it, so the generator can sink it into any roof's slope: the
pivot at the base's middle, where the generator puts the point it chooses on the roof. Metres, +Y up in glTF.
"""
import bpy, bmesh, json, math, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
spec = json.load(open(os.path.join(DIR, "trim.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
bpy.ops.wm.read_factory_settings(use_empty=True)
HALF, TOP, BELOW = 0.25, 1.2, -1.5


def build(name, body, top_band):
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")

    def quad(pts, uvs):
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        for l, uv in zip(f.loops, uvs):
            l[uvl].uv = (uv[0], 1 - uv[1])

    def band(strip, z0, z1, base):
        """The four sides from z0 to z1 on a strip, v by metres from `base` within it (cut at its repeats)."""
        st = S[strip]; H, R = st["heightMetres"], st["repeatMetres"]
        ring = [(-HALF, -HALF), (HALF, -HALF), (HALF, HALF), (-HALF, HALF)]
        s0 = 0.0
        for i in range(4):
            p0, p1 = ring[i], ring[(i + 1) % 4]
            k = base + math.floor((z0 - base) / R) * R
            while k < z1 - 1e-9:
                za, zb = max(z0, k), min(z1, k + R)
                v = lambda z: st["v1"] - ((z - k) / H) * (st["v1"] - st["v0"])
                U = lambda s: st["u0"] + s / st["tileWidthMetres"] * (st["u1"] - st["u0"])
                u0, u1 = U(s0), U(s0 + 2 * HALF)
                quad([(p0[0], p0[1], za), (p1[0], p1[1], za), (p1[0], p1[1], zb), (p0[0], p0[1], zb)],
                     [(u0, v(za)), (u1, v(za)), (u1, v(zb)), (u0, v(zb))])
                k += R
            s0 += 2 * HALF

    band(body, BELOW, TOP - top_band, BELOW)
    if top_band:
        band("wall_brick", TOP - top_band, TOP, TOP - top_band)
    # the cap: a concrete slab 0.65 m square, 8 cm thick, its edge and top on the plinth's stone; the flue dark
    c = 0.325
    st = S["plinth_stone"]; v0, v1 = st["v0"], st["v0"] + (st["v1"] - st["v0"]) * 0.08; a = st["u0"]
    ring = [(-c, -c), (c, -c), (c, c), (-c, c)]
    for i in range(4):
        p0, p1 = ring[i], ring[(i + 1) % 4]
        quad([(p0[0], p0[1], TOP), (p1[0], p1[1], TOP), (p1[0], p1[1], TOP + 0.08), (p0[0], p0[1], TOP + 0.08)],
             [(a, v1), (a + 0.02, v1), (a + 0.02, v0), (a, v0)])
    quad([(x, y, TOP + 0.08) for x, y in ring], [(a, v0), (a + 0.02, v0), (a + 0.02, v0 + 0.002), (a, v0 + 0.002)])
    f = 0.12; ro = S["roof_felt"]                                      # the flue: a dark square on the cap
    quad([(-f, -f, TOP + 0.085), (f, -f, TOP + 0.085), (f, f, TOP + 0.085), (-f, f, TOP + 0.085)],
         [(ro["u0"], ro["v0"]), (ro["u0"] + 0.01, ro["v0"]), (ro["u0"] + 0.01, ro["v0"] + 0.002), (ro["u0"], ro["v0"] + 0.002)])
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    return me


mat = bpy.data.materials.new("house"); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes["Principled BSDF"]


def img(f, colour):
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(DIR, f))
    t.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return t


ta = img("trim_albedo.png", True); nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
to = img("trim_orm.png", False); sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(to.outputs["Color"], sep.inputs["Color"])
nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
tn = img("trim_normal.png", False); nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
for name, body, top in (("chimney_brick", "wall_brick", 0.0), ("chimney_plaster", "wall_plaster", 0.4)):
    me = build(name, body, top); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob["height"], ob["below"], ob["width"] = TOP, -BELOW, 2 * HALF
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_image_format="AUTO")

# the images named as the sheet's files beside it, not carried (as the sample house's)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import struct
b = open(OUT, "rb").read(); jl = struct.unpack_from("<I", b, 12)[0]
g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
drop = set()
for im in g.get("images", []):
    if "bufferView" in im:
        drop.add(im.pop("bufferView")); im.pop("mimeType", None); im["uri"] = im.get("name", "") + ".png"
keep, nb, remap = [], bytearray(), {}
for i, v in enumerate(g["bufferViews"]):
    if i in drop:
        continue
    chunk = bin_[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
    v["byteOffset"] = len(nb); nb += chunk + bytes((4 - len(chunk) % 4) % 4)
    remap[i] = len(keep); keep.append(v)
g["bufferViews"] = keep
for acc in g.get("accessors", []):
    if "bufferView" in acc:
        acc["bufferView"] = remap[acc["bufferView"]]
g["buffers"] = [{"byteLength": len(nb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(nb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(nb), 0x004E4942) + bytes(nb)
open(OUT, "wb").write(out)
print("chimneys", len(out), "bytes")
