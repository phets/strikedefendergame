"""The unit shelf's stands: the battle HUD's desk-model stands (an aircraft's and the gun's), built in Blender.

Run headless: blender -b --factory-startup --python assets/props/shelf/tools/gen_stands.py -- <absolute out.glb>
The bases are turned, varnished walnut (the owner's choice, 2026-11-28): the shelf's walnut, stands_wood_*.png at 512
beside <out.glb> (see the README). The rod and cup are aged brass, the only metal.

File frame (glTF, Y-up): metres in the depot table's units (desk aircraft about 0.30 m long), each stand standing on
y = 0 with its axis on its node's origin, its front (where the pips are) towards +Z, the camera's side.
Two top-level nodes, each a stand the game clones:
- stand_air: base, ring, pip_1..6, band, rod (with its cup), seat (an empty: where the aircraft's middle sits);
- stand_gun: the same without the rod, its seat on the base's top, and a rack with shell_1..4.
The ring's UV: U the angle from 12 o'clock (-Z, the back), clockwise seen from above, 0..1; V across the ring, 0 inner, 1
outer. The pips are dark glass beads the game lights; the band (black crepe) is shown only for a lost unit, and hides
the pips' row. No text anywhere.

@module
"""
import bpy, bmesh, math, os, re, sys, json, struct
import mathutils
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..", "stands.glb")
OUT = os.path.abspath(OUT)

# ---------------------------------------------------------------- sizes (the UI expert's, 2026-11-28: pitch 0.32)
SEG = 72                       # round parts' segments
R_BASE = 0.055                 # the base's foot
R_BAND = 0.0537                # the base's upright band, where the pips sit
Z_PIP = 0.0103                 # the pips' row height: the middle of the upright band (UI's ask: 10 mm pips)
R_RING = (0.0404, 0.0496)      # the ring inlay's inner and outer radius
Z_RING = 0.0191                # the inlay's face, 1.4 mm below the rim
Z_TOP = 0.0225                 # the base's boss top
ROD = 0.040                    # the rod's length above the boss
PIP_STEP = 15.0                # degrees between pips (14 mm apart along the band)
R_PIP = 0.0050                 # a pip bead's radius: 10 mm across
GUN_AT = 0.32                  # where stand_gun stands in the file (one stand pitch along +X), for viewing only

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def material(name, base, metal, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1.0); b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    return m


COLOURS = {   # name: (base colour, metalness, roughness, maps: "orm" the brass wear map, "wood" the walnut's, or none)
    "wood": ((1.0, 1.0, 1.0), 0.0, 1.0, "wood"),
    "wood_end": ((0.50, 0.44, 0.38), 0.0, 1.0, "wood"),      # the rim's darker end grain
    "bezel": ((0.07, 0.055, 0.04), 0.6, 0.45, None),         # the pips' dark sockets
    "brass": ((0.46, 0.34, 0.18), 1.0, 1.0, "orm"),          # aged, darker brass: the rod and cup only
    "ring_inlay": ((0.06, 0.06, 0.055), 0.0, 0.55, False),
    "pip": ((0.10, 0.075, 0.04), 0.0, 0.12, False),
    "crepe": ((0.018, 0.018, 0.02), 0.0, 0.92, False),
    "shell_olive": ((0.20, 0.22, 0.13), 0.2, 0.55, False),
}
MAT = {k: material(k, c, m, r) for k, (c, m, r, _) in COLOURS.items()}


def obj(name, bm, mats, loc=(0, 0, 0), smooth=True, parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(MAT[m])
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40))
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    o.location = loc; o.parent = parent
    return o


def empty(name, loc, parent):
    o = bpy.data.objects.new(name, None); col.objects.link(o); o.location = loc; o.parent = parent
    o.empty_display_size = 0.01
    return o


def merge(bm, other):
    me = bpy.data.meshes.new("tmp"); other.to_mesh(me); other.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)


def revolve(bm, prof, n=SEG, mats=0, flip=False, cx=0.0, cy=0.0):
    """A surface of revolution about Z through (cx, cy): profile [(r, z)]. `mats`: one index, or one per segment. UVs:
    u round the axis, v along the profile. Faces look up on a profile running outward; `flip` turns them."""
    uv = bm.loops.layers.uv.verify(); made = []
    L = [0.0]
    for a, b in zip(prof, prof[1:]):
        L.append(L[-1] + math.dist(a, b))
    rings = []
    for (r, z) in prof:
        if r < 1e-9:
            rings.append([bm.verts.new((cx, cy, z))] * n)
        else:
            rings.append([bm.verts.new((cx + r * math.sin(2 * math.pi * i / n), cy + r * math.cos(2 * math.pi * i / n), z)) for i in range(n)])
    for k in range(len(prof) - 1):
        A, B = rings[k], rings[k + 1]
        mi = mats[k] if isinstance(mats, (list, tuple)) else mats
        for i in range(n):
            j = (i + 1) % n
            vs = [A[i], A[j], B[j], B[i]]
            uvs = [(i / n, L[k] / L[-1]), ((i + 1) / n, L[k] / L[-1]), ((i + 1) / n, L[k + 1] / L[-1]), (i / n, L[k + 1] / L[-1])]
            keep = [q for q in range(4) if q == 0 or vs[q] is not vs[q - 1]]
            if len(keep) > 1 and vs[keep[-1]] is vs[keep[0]]:
                keep = keep[:-1]
            if len(keep) < 3:
                continue
            f = bm.faces.new([vs[q] for q in keep]); f.material_index = mi; made.append(f)
            for lp, q in zip(f.loops, keep):
                lp[uv].uv = uvs[q]
    if flip:
        bmesh.ops.reverse_faces(bm, faces=made)
    return made


def aimed(bm_part, at, axis_to):
    """Turn a part built along +Z about the origin so +Z points along `axis_to`, then move it to `at`."""
    q = mathutils.Vector((0, 0, 1)).rotation_difference(mathutils.Vector(axis_to))
    bmesh.ops.rotate(bm_part, verts=bm_part.verts, cent=(0, 0, 0), matrix=q.to_matrix())
    bmesh.ops.translate(bm_part, verts=bm_part.verts, vec=at)


def pip_angles():
    """The pips' angles (Blender: from +Y, the back, clockwise from above), pip_1 the leftmost seen from the front."""
    return [180.0 + PIP_STEP * (2.5 - i) for i in range(6)]


def wood_uv(bm, mats, tile=0.32):
    """The walnut's UVs: the grain along X, as on the shelf; the top projected from above, the sides from the front."""
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index not in mats:
            continue
        up = abs(f.normal.z) > 0.6
        for lp in f.loops:
            p = lp.vert.co
            lp[uv].uv = (p.x / tile, (p.y if up else p.z + 0.4 * p.y) / tile)


# ---------------------------------------------------------------- one stand
W, E, K = 0, 1, 2    # the base's material slots: wood, its end-grain rim, the pips' bezels


def stand(name, at, with_rod):
    root = bpy.data.objects.new(name, None); col.objects.link(root); root.location = at
    # the base: a turned, varnished walnut plinth: a foot bead, the pips' band, a darker end-grain rim, the ring's groove
    bm = bmesh.new()
    prof = [(0.0, 0.0), (0.0540, 0.0), (R_BASE, 0.0006), (R_BASE + 0.0003, 0.0016), (R_BASE, 0.0026), (R_BAND, 0.0032),
            (R_BAND, 0.0173), (0.0541, 0.0179), (0.0543, 0.0187), (0.0537, 0.0197), (0.0520, 0.0205), (0.0498, 0.0205),
            (R_RING[1], Z_RING - 0.0002), (R_RING[0], Z_RING - 0.0002), (0.0402, 0.0205), (0.0388, 0.0211),
            (0.0360, Z_TOP), (0.0060, Z_TOP), (0.0, Z_TOP)]
    mats = [W, W, W, W, W, W, E, E, E, E, E, W, W, W, W, W, W, W]
    revolve(bm, prof, mats=mats, flip=True)
    for a in pip_angles():                           # a dark socket round each pip
        t = bmesh.new()
        revolve(t, [(R_PIP, 0.0), (R_PIP + 0.0006, 0.0006), (R_PIP + 0.0012, 0.0005), (R_PIP + 0.0012, -0.0006)], n=20, mats=K)
        r = math.radians(a)
        aimed(t, (R_BAND * math.sin(r), R_BAND * math.cos(r), Z_PIP), (math.sin(r), math.cos(r), 0))
        merge(bm, t)
    wood_uv(bm, (W, E))
    obj("base", bm, ["wood", "wood_end", "bezel"], parent=root)

    # the ring inlay: a flat annulus in the groove; U = angle from the back, clockwise from above; V across
    bm = bmesh.new(); uv = bm.loops.layers.uv.verify(); n = SEG
    inner = [bm.verts.new((R_RING[0] * math.sin(2 * math.pi * i / n), R_RING[0] * math.cos(2 * math.pi * i / n), Z_RING)) for i in range(n + 1)]
    outer = [bm.verts.new((R_RING[1] * math.sin(2 * math.pi * i / n), R_RING[1] * math.cos(2 * math.pi * i / n), Z_RING)) for i in range(n + 1)]
    for i in range(n):
        f = bm.faces.new([inner[i], outer[i], outer[i + 1], inner[i + 1]]); f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
        for lp in f.loops:
            k = inner.index(lp.vert) if lp.vert in inner else outer.index(lp.vert)
            lp[uv].uv = (k / n, 0.0 if lp.vert in inner else 1.0)
    obj("ring", bm, ["ring_inlay"], smooth=False, parent=root)

    # the pips: dark glass beads in their sockets, each its own node at its bead's centre
    for k, a in enumerate(pip_angles()):
        r = math.radians(a); c = (R_BAND * math.sin(r), R_BAND * math.cos(r), Z_PIP)
        bm = bmesh.new()
        revolve(bm, [(0.0, 0.0028)] + [(R_PIP * math.sin(t), 0.0028 * math.cos(t)) for t in np.linspace(0.25, math.pi / 2, 4)] + [(R_PIP, -0.0006), (0.0, -0.0006)], n=16)
        aimed(bm, (0, 0, 0), (math.sin(r), math.cos(r), 0))
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for lp in f.loops:
                lp[uv].uv = (0.5, 0.5)
        obj(f"pip_{k + 1}", bm, ["pip"], loc=c, parent=root)

    # the mourning band: black crepe hugging the upright band, its knot at the front-left
    bm = bmesh.new()
    ro, ri, z0, z1 = 0.0559, 0.0548, 0.0024, 0.0185
    revolve(bm, [(ri, z1), (ro - 0.0003, z1), (ro, z1 - 0.0006), (ro + 0.0002, (z0 + z1) / 2), (ro, z0 + 0.0006), (ro - 0.0003, z0), (ri, z0)], n=96)
    for v in bm.verts:                               # the crepe's soft pleats round the band
        r = math.hypot(v.co.x, v.co.y)
        if r > ri + 1e-5:
            th = math.atan2(v.co.x, v.co.y); k = 1.0 + 0.0045 * math.sin(48 * th)
            v.co.x *= k; v.co.y *= k
    kn = bmesh.new()                                 # the rosette: a pleated disc, two ribbon tails hanging behind it
    revolve(kn, [(0.0, 0.0016), (0.0025, 0.0014), (0.0050, 0.0007), (0.0064, 0.0001), (0.0062, -0.0004), (0.0, -0.0004)], n=48, flip=False)
    for v in kn.verts:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.002:
            th = math.atan2(v.co.x, v.co.y); k = 1.0 + 0.07 * (r / 0.0064) * math.sin(14 * th)
            v.co.x *= k; v.co.y *= k; v.co.z += 0.0003 * math.cos(14 * th) * (r / 0.0064)
    for s in (-1, 1):
        tl = bmesh.new()
        w = 0.0013
        pts = [(-w, 0.0), (w, 0.0), (w + 0.0012 * s, -0.0130), (0.0 + 0.0012 * s, -0.0118), (-w + 0.0012 * s, -0.0130)]
        lo = [tl.verts.new((x, y, -0.0008)) for x, y in pts]; hi = [tl.verts.new((x, y, -0.0005)) for x, y in pts]
        tl.faces.new(hi); tl.faces.new(lo[::-1])
        for i in range(len(pts)):
            j = (i + 1) % len(pts); tl.faces.new([lo[i], lo[j], hi[j], hi[i]])
        bmesh.ops.rotate(tl, verts=tl.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(math.radians(9 * s), 3, "Z"))
        merge(kn, tl)
    ka = math.radians(205.0)
    # the knot's local frame: +Z out of the band, +Y up the stand
    rot = mathutils.Matrix((
        (math.cos(ka), 0, math.sin(ka)),
        (-math.sin(ka), 0, math.cos(ka)),
        (0, 1, 0)))
    bmesh.ops.rotate(kn, verts=kn.verts, cent=(0, 0, 0), matrix=rot)
    bmesh.ops.translate(kn, verts=kn.verts, vec=((ro + 0.0004) * math.sin(ka), (ro + 0.0004) * math.cos(ka), (z0 + z1) / 2))
    merge(bm, kn)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5, 0.5)
    obj("band", bm, ["crepe"], parent=root)

    if with_rod:
        # the rod and its cup: brass; the aircraft's middle rests in the cup, whatever its heading
        bm = bmesh.new()
        revolve(bm, [(0.0, Z_TOP), (0.0062, Z_TOP), (0.0058, Z_TOP + 0.0016), (0.0034, Z_TOP + 0.0030),
                     (0.0032, Z_TOP + ROD - 0.004), (0.0045, Z_TOP + ROD - 0.0012), (0.0078, Z_TOP + ROD + 0.0006),
                     (0.0082, Z_TOP + ROD + 0.0014), (0.0074, Z_TOP + ROD + 0.0014), (0.0040, Z_TOP + ROD - 0.0002),
                     (0.0, Z_TOP + ROD - 0.0002)], n=24, flip=True)
        obj("rod", bm, ["brass"], parent=root)
        empty("seat", (0, 0, Z_TOP + ROD + 0.0010), root)
    else:
        empty("seat", (0, 0, Z_TOP), root)
        # the rack: a brass strip behind the base holding four 105 mm rounds upright
        bm = bmesh.new()
        xs = [-0.0180, -0.0060, 0.0060, 0.0180]; y_r = 0.0680
        rk = [(-0.0255, -0.0075), (0.0255, -0.0075), (0.0255, 0.0075), (-0.0255, 0.0075)]
        lo = [bm.verts.new((x, y_r + y, 0.0)) for x, y in rk]; hi = [bm.verts.new((x, y_r + y, 0.0050)) for x, y in rk]
        bm.faces.new(hi); bm.faces.new(lo[::-1])
        for i in range(4):
            j = (i + 1) % 4; bm.faces.new([lo[i], lo[j], hi[j], hi[i]])
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0008, segments=2, affect="EDGES")
        for x in xs:                                  # a collar round each round's foot
            t = bmesh.new()
            revolve(t, [(0.0052, 0.0050), (0.0062, 0.0050), (0.0062, 0.0085), (0.0056, 0.0090), (0.0052, 0.0090)], n=20, mats=0, flip=True, cx=x, cy=y_r)
            merge(bm, t)
        wood_uv(bm, (0,))
        rack = obj("rack", bm, ["wood"], parent=root)
        for k, x in enumerate(xs):                    # each round: brass case, olive shell, its fuze; origin at its foot
            bm = bmesh.new()
            rc = 0.0050
            case = [(0.0, 0.0050), (rc + 0.0003, 0.0050), (rc + 0.0003, 0.0058), (rc, 0.0060), (rc, 0.0300), (rc - 0.0002, 0.0306)]
            ogive = [(rc - 0.0002, 0.0310)] + [(rc * math.cos(t) ** 0.8, 0.0310 + 0.0150 * math.sin(t)) for t in np.linspace(0.15, math.pi / 2 - 0.25, 5)]
            fuze = [(0.0016, 0.0470), (0.0010, 0.0482), (0.0, 0.0484)]
            prof = case + ogive + fuze
            mats = [0] * (len(case) - 1) + [1] * (len(prof) - len(case))
            revolve(bm, prof, n=20, mats=mats, flip=True)
            bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, -0.0050))
            obj(f"shell_{k + 1}", bm, ["brass", "shell_olive"], loc=(x, y_r, 0.0050), parent=root)
    return root


stand_air = stand("stand_air", (0, 0, 0), True)
stand_gun = stand("stand_gun", (GUN_AT, 0, 0), False)

# ---------------------------------------------------------------- the wear: a 512 ORM map (handled brass)
SIZE = 512
rng = np.random.default_rng(1985)
rough = np.full((SIZE, SIZE), 0.34, np.float32)
yy, xx = np.mgrid[0:SIZE, 0:SIZE]
blot = np.zeros_like(rough)
for _ in range(60):                                    # tarnish and handling
    cx, cy, r = rng.uniform(0, SIZE), rng.uniform(0, SIZE), rng.uniform(15, 60)
    blot += np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r)) * rng.uniform(0.05, 0.14)
for _ in range(260):                                   # turning marks and scratches, mostly round the axis (u)
    x0, y0 = rng.uniform(0, SIZE, 2); ang = rng.normal(0.0, 0.25); ln = rng.uniform(8, 50)
    for t in np.linspace(0, ln, int(ln)):
        x, y = int(x0 + math.cos(ang) * t) % SIZE, int(y0 + math.sin(ang) * t) % SIZE
        rough[y, x] = min(rough[y, x], rng.uniform(0.18, 0.26))
rough = np.clip(rough + blot, 0.0, 1.0)
orm = np.ones((SIZE, SIZE, 4), np.float32)
orm[..., 0] = 1.0 - np.clip(blot * 1.2, 0, 0.25); orm[..., 1] = rough; orm[..., 2] = 1.0
DIR = os.path.dirname(OUT); STEM = os.path.splitext(os.path.basename(OUT))[0]
im = bpy.data.images.new("orm", SIZE, SIZE, alpha=True); im.colorspace_settings.name = "Non-Color"
im.pixels.foreach_set(np.ascontiguousarray(orm[::-1], np.float32).ravel())
im.filepath_raw = os.path.join(DIR, f"{STEM}_orm.png"); im.file_format = "PNG"; im.save()

# ---------------------------------------------------------------- the export (Y-up), then names and materials fixed
for r in (stand_air, stand_gun):
    r["ringUV"] = "U = angle from 12 o'clock (-Z, the back), clockwise from above, 0..1; V = 0 inner, 1 outer"
    r["about"] = "pip_1..6 left to right from the front; band only for a lost unit (hide the pips then); seat = the model's middle"
bpy.ops.object.select_all(action="DESELECT")
for o in col.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_extras=True, export_animations=False)
b = open(OUT, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
for nd in j["nodes"]:                                  # Blender's unique names (base.001) back to the plain ones
    nd["name"] = re.sub(r"\.\d{3}$", "", nd["name"])
for me in j["meshes"]:
    me["name"] = re.sub(r"\.\d{3}$", "", me["name"])
j["images"] = [{"uri": f"{STEM}_orm.png"}] + [{"uri": f"{STEM}_wood_{k}.png"} for k in ("albedo", "normal", "orm")]
j["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
j["textures"] = [{"source": i, "sampler": 0} for i in range(4)]


def pbr(name):
    c, m, r, maps = COLOURS[name]
    d = {"baseColorFactor": [*c, 1], "metallicFactor": m, "roughnessFactor": r}
    if maps == "orm":
        d["metallicRoughnessTexture"] = {"index": 0}
        return {"pbrMetallicRoughness": d, "occlusionTexture": {"index": 0}}
    if maps == "wood":
        d["baseColorTexture"] = {"index": 1}; d["metallicRoughnessTexture"] = {"index": 3}
        return {"pbrMetallicRoughness": d, "normalTexture": {"index": 2}, "occlusionTexture": {"index": 3}}
    return {"pbrMetallicRoughness": d}


j["materials"] = [{"name": m["name"], **pbr(m["name"])} for m in j["materials"]]
t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * ((4 - len(t) % 4) % 4)
open(OUT, "wb").write(b[:8] + struct.pack("<I", 20 + len(t) + len(rest)) + struct.pack("<I", len(t)) + b"JSON" + t + rest)
tris = {}
for o in col.objects:
    if o.type == "MESH":
        k = f"{o.parent.name}/{o.name}"; tris[k] = sum(len(p.vertices) - 2 for p in o.data.polygons)
print("written", OUT, tris, "total", sum(tris.values()))
