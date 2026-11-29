"""The occupied house's kit: four small props the house code adds to a house the team holds (no people anywhere).

Run headless: blender -b --factory-startup --python assets/props/occupied/tools/gen_occupied.py -- <absolute out dir>
It writes occupied.glb and occupied_albedo.png (one 256 px atlas, painted flat in the sand table's manner).

File frame (glTF): metres, Y up, each prop's front facing +Z. One material, `occupied`, on every mesh, so each kind is
one InstancedMesh (Rendering's brief, 2026-11-28):
- sandbags: a stack sized for a 1.2 m window, its origin at the middle of the sill's front edge, standing out of the
  wall 0.15 m;
- shutter: one leaf, 0.6 by 1.4 m, its hinge line the Y axis through the origin, the leaf along +X;
- flag: the pole (2.2 m), its foot at the origin; `cloth`, its own node, 0.9 by 0.6 m, with a second uv set, `wave`:
  u = 0 at the pole, 1 at the free edge (v 0 at the bottom, 1 at the top), for the vertex shader's wave;
- panel: a recognition panel (VS-17 size, 1.8 by 0.6 m) lying in XZ, 2 cm thick, its origin at its middle.

@module
"""
import bpy, bmesh, math, os, sys, json, struct
import mathutils
import numpy as np

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")
ATLAS = 256
# The atlas's regions, u0, v0, u1, v1 (v up from the bottom, as Blender and glTF uv read it after the flip).
R = {"bag": (0.0, 0.5, 0.5, 1.0), "shutter": (0.5, 0.5, 1.0, 1.0), "panel": (0.0, 0.0, 0.5, 0.5),
     "cloth": (0.5, 0.0, 0.75, 0.5), "pole": (0.75, 0.0, 1.0, 0.5)}

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MATERIAL = bpy.data.materials.new("occupied"); MATERIAL.use_nodes = True


def paint_atlas(path):
    """The atlas, painted flat with a little hand-made variation (the houses' manner): burlap, green shutter planks,
    the panel's cerise and orange halves, the flag's cloth, the pole's grey."""
    rng = np.random.default_rng(1985)
    img = np.zeros((ATLAS, ATLAS, 3), np.float32)
    yy, xx = np.mgrid[0:ATLAS, 0:ATLAS] / ATLAS

    def fill(reg, base, var=0.04):
        u0, v0, u1, v1 = reg
        r0, r1 = int((1 - v1) * ATLAS), int((1 - v0) * ATLAS); c0, c1 = int(u0 * ATLAS), int(u1 * ATLAS)
        n = rng.normal(0, var, (r1 - r0, c1 - c0, 1))
        img[r0:r1, c0:c1] = np.clip(np.array(base) * (1 + n), 0, 1)
        return r0, r1, c0, c1
    r0, r1, c0, c1 = fill(R["bag"], (0.62, 0.53, 0.36), 0.06)
    weave = (np.sin(xx[r0:r1, c0:c1] * 260) * np.sin(yy[r0:r1, c0:c1] * 260))[..., None] * 0.05
    img[r0:r1, c0:c1] *= 1 + weave
    img[r0 + 4:r0 + 8, c0:c1] *= 0.78                                   # a tie's seam near one end
    r0, r1, c0, c1 = fill(R["shutter"], (0.24, 0.36, 0.25), 0.03)
    for k in range(1, 6):                                                # the planks' joints, vertical
        c = c0 + k * (c1 - c0) // 6; img[r0:r1, c - 1:c + 1] *= 0.6
    for c in range(c0, c1):                                              # worn paint, the wood showing through
        for r in range(r0, r1):
            if rng.random() < 0.003:
                img[r:r + 2, c:c + 3] = (0.48, 0.38, 0.25)
    r0, r1, c0, c1 = fill(R["panel"], (0.93, 0.25, 0.42), 0.02)          # VS-17: orange on top (the region's upper half), cerise below
    img[r0:(r0 + r1) // 2, c0:c1] = np.clip(np.array((0.98, 0.45, 0.10)) * (1 + rng.normal(0, 0.02, ((r1 - r0) // 2, c1 - c0, 1))), 0, 1)
    fill(R["cloth"], (0.95, 0.42, 0.10), 0.03)
    fill(R["pole"], (0.42, 0.42, 0.40), 0.03)
    im = bpy.data.images.new("occupied_albedo", ATLAS, ATLAS, alpha=True)
    px = np.ones((ATLAS, ATLAS, 4), np.float32); px[..., :3] = img
    im.pixels.foreach_set(np.ascontiguousarray(px[::-1]).ravel())
    im.filepath_raw = path; im.file_format = "PNG"; im.save()


def to_region(bm, reg, uv_name="UVMap", plane="xz", box=None):
    """Planar uvs (Blender axes) mapped into an atlas region; box (a0, a1, b0, b1) the extent mapped to it."""
    uv = bm.loops.layers.uv.get(uv_name) or bm.loops.layers.uv.new(uv_name)
    ia, ib = {"xz": (0, 2), "xy": (0, 1), "yz": (1, 2)}[plane]
    vs = [v.co for v in bm.verts]
    a0, a1, b0, b1 = box or (min(v[ia] for v in vs), max(v[ia] for v in vs), min(v[ib] for v in vs), max(v[ib] for v in vs))
    u0, v0, u1, v1 = reg
    pad = 0.02
    for f in bm.faces:
        for lp in f.loops:
            p = lp.vert.co
            s = (p[ia] - a0) / max(a1 - a0, 1e-6); t = (p[ib] - b0) / max(b1 - b0, 1e-6)
            lp[uv].uv = (u0 + (u1 - u0) * (pad + (1 - 2 * pad) * s), v0 + (v1 - v0) * (pad + (1 - 2 * pad) * t))


def obj(name, bm, parent=None, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(MATERIAL)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(40))
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = parent
    return o


def merge(bm, other):
    me = bpy.data.meshes.new("tmp"); other.to_mesh(me); other.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)


# Blender's frame: glTF +Z (the front) is Blender's -Y; glTF +Y (up) Blender's +Z.
# ---------------------------------------------------------------- sandbags: three rows on the sill, out of the wall
bags = bmesh.new()
L_, W_, H_ = 0.58, 0.34, 0.14


def bag(cx, cy, cz, yaw=0.0):
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1.0)
    bmesh.ops.bevel(b, geom=list(b.edges), offset=0.22, segments=1, affect="EDGES")
    for v in b.verts:                                                    # a filled bag: rounded, its middle fuller
        x, y, z = v.co
        bulge = 1.0 + 0.10 * (1 - (2 * x) ** 2)
        v.co = mathutils.Vector((x * L_, y * W_ * bulge, z * H_ * bulge))
    bmesh.ops.rotate(b, verts=b.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(yaw, 3, "Z"))
    bmesh.ops.translate(b, verts=b.verts, vec=(cx, cy, cz))
    merge(bags, b)


for (x, z, yaw) in ((-0.30, 0.07, 0.03), (0.30, 0.07, -0.04), (-0.30, 0.20, -0.05), (0.30, 0.20, 0.04), (0.0, 0.33, 0.02)):
    bag(x, -0.02, z, yaw)                                                # their middles 2 cm out of the sill's front edge
to_region(bags, R["bag"], plane="xz")
sandbags = obj("sandbags", bags)

# ---------------------------------------------------------------- shutter: one leaf, hinged on the Y axis (Blender Z)
sh = bmesh.new()
bmesh.ops.create_cube(sh, size=1.0, matrix=mathutils.Matrix.Translation((0.30, 0.0, 0.70)) @ mathutils.Matrix.Diagonal((0.60, 0.035, 1.40, 1)))
for z in (0.25, 1.15):                                                  # two battens on its front
    bmesh.ops.create_cube(sh, size=1.0, matrix=mathutils.Matrix.Translation((0.30, -0.025, z)) @ mathutils.Matrix.Diagonal((0.54, 0.02, 0.09, 1)))
to_region(sh, R["shutter"], plane="xz")
shutter = obj("shutter", sh, smooth=False)

# ---------------------------------------------------------------- flag: the pole and its cloth (its own node)
pole = bmesh.new()
bmesh.ops.create_cone(pole, cap_ends=True, segments=8, radius1=0.025, radius2=0.02, depth=2.2,
                      matrix=mathutils.Matrix.Translation((0, 0, 1.1)))
bmesh.ops.create_uvsphere(pole, u_segments=6, v_segments=4, radius=0.04, matrix=mathutils.Matrix.Translation((0, 0, 2.22)))
to_region(pole, R["pole"], plane="xz")
flag = obj("flag", pole)
cl = bmesh.new()
CW, CH, NU, NV = 0.9, 0.6, 8, 3
grid = [[cl.verts.new((0.03 + CW * i / NU, 0.0, 2.15 - CH + CH * j / NV)) for j in range(NV + 1)] for i in range(NU + 1)]
for i in range(NU):
    for j in range(NV):
        cl.faces.new([grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]])
for f in cl.faces:
    f.normal_update()
    if f.normal.y > 0:                                                  # its front towards -Y (glTF +Z)
        f.normal_flip()
to_region(cl, R["cloth"], plane="xz")
wave = cl.loops.layers.uv.new("wave")
for f in cl.faces:
    for lp in f.loops:
        lp[wave].uv = ((lp.vert.co.x - 0.03) / CW, (lp.vert.co.z - (2.15 - CH)) / CH)
cloth = obj("cloth", cl, parent=flag, smooth=False)

# ---------------------------------------------------------------- panel: lying flat, 2 cm thick, a little sag
pn = bmesh.new()
bmesh.ops.create_grid(pn, x_segments=4, y_segments=2, size=0.5)
for v in pn.verts:
    v.co = mathutils.Vector((v.co.x * 1.8, v.co.y * 0.6, 0.02))
top = list(pn.faces)
ext = bmesh.ops.extrude_face_region(pn, geom=top)
for v in [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]:
    v.co.z = 0.0
bmesh.ops.recalc_face_normals(pn, faces=list(pn.faces))
to_region(pn, R["panel"], plane="xy")
uvp = pn.loops.layers.uv.active                                       # the top in the region's upper half, the rest the lower
for f in pn.faces:
    up_ = f.normal.z > 0.5
    for lp in f.loops:
        u_, v_ = lp[uvp].uv
        lp[uvp].uv = (u_, (0.25 + 0.25 * (v_ / 0.5)) if up_ else 0.25 * (v_ / 0.5))
panel = obj("panel", pn, smooth=False)

# the props side by side for viewing (the house code places each)
for o, x in ((sandbags, 0.0), (shutter, 1.5), (flag, 3.0), (panel, 5.0)):
    o.location.x = x
sandbags["about"] = "for a 1.2 m window: origin at the middle of the sill's front edge; standing 0.15 m out of the wall (+Z)"
shutter["about"] = "one leaf 0.6 x 1.4 m: the hinge line is the Y axis through the origin, the leaf along +X, its battens on +Z"
flag["about"] = "the pole's foot at the origin, 2.2 m; its child `cloth` has a second uv set, wave: u 0 at the pole to 1 at the free edge"
panel["about"] = "a VS-17 recognition panel 1.8 x 0.6 m lying in XZ, 2 cm thick, its origin at its middle: fluorescent orange up, cerise below"

# ---------------------------------------------------------------- the atlas and the export, the material written by name
paint_atlas(os.path.join(OUT, "occupied_albedo.png"))
path = os.path.join(OUT, "occupied.glb")
bpy.ops.object.select_all(action="DESELECT")
for o in col.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                          export_materials="EXPORT", export_extras=True, export_animations=False)
b = open(path, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
j["images"] = [{"uri": "occupied_albedo.png"}]
j["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
j["textures"] = [{"source": 0, "sampler": 0}]
j["materials"] = [{"name": "occupied", "doubleSided": True,
                   "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 0.85}}]
t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * ((4 - len(t) % 4) % 4)
open(path, "wb").write(b[:8] + struct.pack("<I", 20 + len(t) + len(rest)) + struct.pack("<I", len(t)) + b"JSON" + t + rest)
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH"}
print("written", path, tris, "total", sum(tris.values()))
