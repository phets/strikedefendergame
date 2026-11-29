"""The HUD's pocket stopwatch: a 1950s Swiss decimal stopwatch, 16 size, built from the owner's photo.

Run headless: blender -b --factory-startup --python assets/props/stopwatch/tools/gen_stopwatch.py -- <out.glb>

Frame (also the file's, exported without the Y-up swap): metres, the dial facing +Z, the crown up (+Y), the case's
centre at the origin. Every moving part is its own node with its pivot at the node's origin:
- hand_main, hand_sub: turn about their local +Z (the dial's normal); at rest they point at 0 (+Y);
- crown, pusher_left, pusher_right_top, pusher_right_bottom: pressed along their local -Y (into the case), 1.5 mm;
- dial, subdial: flat, own materials, UVs filling 0..1 over their diameter (the game paints their printing);
- crystal: the domed glass, its own mesh and material.
No brand, no text: the dial is plain cream.

@module
"""
import bpy, bmesh, math, os, sys, json, struct
import mathutils
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..", "stopwatch.glb")
OUT = os.path.abspath(OUT)

# ---------------------------------------------------------------- measured from the photo (51 mm case, 0.098 mm/px)
R_CASE = 0.0255                    # the band's radius
R_DIAL = 0.0226                    # the dial's printed face, inside the bezel
Z_DIAL = 0.0010                    # the dial's face
SUB_C = (0.0, 0.46 * R_DIAL)       # the 30-minute sub-dial, between the 0 and the centre, clear of the main hub
R_SUB = 0.22 * R_DIAL              # its circle spans 0.24 to 0.68 of the dial's radius
SUB_DEPTH = 0.0003                 # the sub-dial sits recessed
SEG = 64                           # round parts' segments
TRAVEL = 0.0015                    # the crown's and pushers' press travel
PUSHERS = {"pusher_left": -60.0, "pusher_right_top": 60.0, "pusher_right_bottom": 120.0}   # clock angle, from 12, clockwise
Z_BAND = -0.0010                   # the band's middle height, where the pushers sit

bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def material(name, base, metal, rough, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1.0); b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough; b.inputs["Alpha"].default_value = alpha
    return m


MAT = {
    "chrome": material("chrome", (0.86, 0.86, 0.85), 1.0, 0.16),
    "knurl": material("knurl", (0.62, 0.62, 0.61), 1.0, 0.34),
    "dial": material("dial", (0.90, 0.88, 0.78), 0.0, 0.62),
    "subdial": material("subdial", (0.88, 0.86, 0.76), 0.0, 0.62),
    "blue_steel": material("blue_steel", (0.22, 0.42, 0.85), 0.85, 0.24),
    "crystal": material("crystal", (1.0, 1.0, 1.0), 0.0, 0.04, 0.12),
    "engraving": material("engraving", (0.03, 0.03, 0.03), 0.0, 0.6),
}
# The pushers' engraved signs (the UI expert's ask, 2026-11-28), drawn upright on the screen (+X right, +Y up) in mm
# about the middle of the tab's front face: the 2 o'clock pusher, the one speed toggle, a fast-forward sign; the
# 10 o'clock pusher, the menu, three bars. Filled black, as engraving is on a watch.
GLYPHS = {
    "pusher_right_top": [[(-1.4, -1.0), (0.0, 0.0), (-1.4, 1.0)], [(0.0, -1.0), (1.4, 0.0), (0.0, 1.0)]],
    "pusher_left": [[(-1.3, y - 0.22), (1.3, y - 0.22), (1.3, y + 0.22), (-1.3, y + 0.22)] for y in (-0.8, 0.0, 0.8)],
}


def obj(name, bm, mats, loc=(0, 0, 0), rot_z=0.0, smooth=True, parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(MAT[m])
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(35))
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    o.location = loc; o.rotation_euler = (0, 0, math.radians(rot_z)); o.parent = parent
    return o


def revolve(bm, prof, n=SEG, cx=0.0, cy=0.0, mat=0, u_span=1.0, flip=False):
    """A surface of revolution about the Z axis through (cx, cy): profile [(r, z)] from the first to the last point.
    UVs: u round the axis, v along the profile's length. A point at r = 0 closes the surface there. The faces look
    up (+Z) on a profile running outward; `flip` turns them (a profile running back to front, inward)."""
    made = []
    uv = bm.loops.layers.uv.verify()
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
        for i in range(n):
            j = (i + 1) % n
            vs = [A[i], A[j], B[j], B[i]]
            uvs = [(i / n * u_span, L[k] / L[-1]), ((i + 1) / n * u_span, L[k] / L[-1]), ((i + 1) / n * u_span, L[k + 1] / L[-1]), (i / n * u_span, L[k + 1] / L[-1])]
            keep = [q for q in range(4) if q == 0 or vs[q] is not vs[q - 1]]
            if len(keep) > 1 and vs[keep[-1]] is vs[keep[0]]:
                keep = keep[:-1]
            if len(keep) < 3:
                continue
            f = bm.faces.new([vs[q] for q in keep]); f.material_index = mat; made.append(f)
            for lp, q in zip(f.loops, keep):
                lp[uv].uv = uvs[q]
    if flip:
        bmesh.ops.reverse_faces(bm, faces=made)
    return rings


def prism(bm, pts, z0, z1, mat=0, uv_box=None):
    """A flat shape (outline [(x, y)], counter-clockwise) extruded from z0 to z1, both caps and the sides."""
    uv = bm.loops.layers.uv.verify()
    lo = [bm.verts.new((x, y, z0)) for x, y in pts]; hi = [bm.verts.new((x, y, z1)) for x, y in pts]
    top = bm.faces.new(hi); bot = bm.faces.new(lo[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new([lo[i], lo[j], hi[j], hi[i]]).material_index = mat
    for f in (top, bot):
        f.material_index = mat
    bmesh.ops.triangulate(bm, faces=[top, bot])
    return lo, hi


def ring_pts(cx, cy, r, n, a0=0.0):
    return [(cx + r * math.cos(a0 + 2 * math.pi * i / n), cy + r * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n)]


root = bpy.data.objects.new("stopwatch", None); col.objects.link(root)

# ---------------------------------------------------------------- the case: back, band, bezel; the pendant; the pusher sleeves
bm = bmesh.new()
revolve(bm, [
    (0.0, -0.0085), (0.0080, -0.0083), (0.0150, -0.0077), (0.0200, -0.0067), (0.0232, -0.0055), (0.0249, -0.0042),
    (0.0255, -0.0030), (0.0255, 0.0008), (0.0253, 0.0022), (0.0247, 0.0034), (0.0238, 0.0040), (0.0231, 0.0039),
    (0.0229, 0.0033), (0.0227, 0.0012), (0.0215, Z_DIAL - 0.0002),
], flip=True)
# The pendant (the crown's tube), from inside the band up; its two side bosses carry the bow.
pend = bmesh.new()
revolve(pend, [(0.0, R_CASE - 0.0012), (0.0031, R_CASE - 0.0012), (0.0031, R_CASE + 0.0030), (0.0027, R_CASE + 0.0042),
               (0.0021, R_CASE + 0.0044), (0.0, R_CASE + 0.0044)], n=24, flip=True)
bmesh.ops.rotate(pend, verts=pend.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(math.radians(-90), 3, "X"))
for v in pend.verts:
    v.co.z += Z_BAND
me_tmp = bpy.data.meshes.new("tmp"); pend.to_mesh(me_tmp); pend.free(); bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
for sx in (-1, 1):                                     # the bow's pivot bosses on the pendant's sides
    b2 = bmesh.new()
    revolve(b2, [(0.0, 0.0), (0.0012, 0.0), (0.0012, 0.0014), (0.0009, 0.0018), (0.0, 0.0018)], n=12, flip=True)
    bmesh.ops.rotate(b2, verts=b2.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(math.radians(90 * sx), 3, "Y"))
    bmesh.ops.translate(b2, verts=b2.verts, vec=(sx * 0.0024, R_CASE + 0.0022, Z_BAND))
    me_tmp = bpy.data.meshes.new("tmp"); b2.to_mesh(me_tmp); b2.free(); bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
for name, ang in PUSHERS.items():                      # a sleeve round each pusher, on the band
    b2 = bmesh.new()
    sl = [(-0.0034, -0.0006), (0.0034, -0.0006), (0.0034, 0.0009), (-0.0034, 0.0009)]
    prism(b2, sl, -0.0019, 0.0019)                     # drawn in x (along the band) and y (outward)
    bmesh.ops.translate(b2, verts=b2.verts, vec=(0, R_CASE - 0.0003, Z_BAND))
    bmesh.ops.rotate(b2, verts=b2.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(math.radians(-ang), 3, "Z"))
    bmesh.ops.bevel(b2, geom=[e for e in b2.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1e-6], offset=0.0004, segments=2, affect="EDGES")
    me_tmp = bpy.data.meshes.new("tmp"); b2.to_mesh(me_tmp); b2.free(); bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
case = obj("case", bm, ["chrome"], parent=root)

# ---------------------------------------------------------------- the bow: a round wire stirrup, its ends in the bosses
def bow_path():
    hw, y0, top = 0.0074, R_CASE + 0.0022, R_CASE + 0.0185
    pts = []
    # from the left boss out and up the side, round the top, down the right side, back into the right boss
    rt = hw                                                  # the top's radius
    yc = top - rt
    side = [(-0.0036, y0), (-0.0058, y0 + 0.0008), (-hw, y0 + 0.0030), (-hw, yc)]
    pts += side
    for i in range(1, 16):
        a = math.pi - math.pi * i / 16
        pts.append((rt * math.cos(a), yc + rt * math.sin(a)))
    pts += [(x * -1, y) for x, y in side[::-1]]
    return pts


cu = bpy.data.curves.new("bow", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = 0.0008; cu.bevel_resolution = 1
cu.use_fill_caps = True
sp = cu.splines.new("NURBS"); P = bow_path(); sp.points.add(len(P) - 1)
for p, (x, y) in zip(sp.points, P):
    p.co = (x, y, Z_BAND, 1.0)
sp.order_u = 3; sp.use_endpoint_u = True; sp.resolution_u = 3
co = bpy.data.objects.new("bow_curve", cu); col.objects.link(co)
dg = bpy.context.evaluated_depsgraph_get()
bm = bmesh.new(); bm.from_mesh(co.evaluated_get(dg).to_mesh()); bpy.data.objects.remove(co); bpy.data.curves.remove(cu)
uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co.x / 0.03 + 0.5, lp.vert.co.y / 0.03)
bow = obj("bow", bm, ["chrome"], parent=root)

# ---------------------------------------------------------------- the dial: a flat face with the sub-dial's hole
bm = bmesh.new()
outer = [bm.verts.new((x, y, Z_DIAL)) for x, y in ring_pts(0, 0, R_DIAL, SEG, math.pi / 2)]
inner = [bm.verts.new((x, y, Z_DIAL)) for x, y in ring_pts(SUB_C[0], SUB_C[1], R_SUB + 0.0002, 40, math.pi / 2)]
edges = [bm.edges.new((outer[i], outer[(i + 1) % SEG])) for i in range(SEG)] + [bm.edges.new((inner[i], inner[(i + 1) % 40])) for i in range(40)]
bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges)
# the recess's wall, from the dial down to the sub-dial
low = [bm.verts.new((v.co.x, v.co.y, Z_DIAL - SUB_DEPTH)) for v in inner]
for i in range(40):
    j = (i + 1) % 40
    bm.faces.new([inner[i], inner[j], low[j], low[i]])
for f in bm.faces:
    if f.normal.z < -0.5:
        f.normal_flip()
uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co.x / (2 * R_DIAL) + 0.5, lp.vert.co.y / (2 * R_DIAL) + 0.5)
dial = obj("dial", bm, ["dial"], smooth=False, parent=root)

bm = bmesh.new()
ring = [bm.verts.new((x, y, Z_DIAL - SUB_DEPTH)) for x, y in ring_pts(0, 0, R_SUB + 0.0002, 40, math.pi / 2)]
c = bm.verts.new((0, 0, Z_DIAL - SUB_DEPTH)); uv = bm.loops.layers.uv.verify()
for i in range(40):
    f = bm.faces.new([c, ring[i], ring[(i + 1) % 40]])
for f in bm.faces:
    for lp in f.loops:
        lp[uv].uv = (lp.vert.co.x / (2 * R_SUB) + 0.5, lp.vert.co.y / (2 * R_SUB) + 0.5)
subdial = obj("subdial", bm, ["subdial"], loc=(SUB_C[0], SUB_C[1], 0), smooth=False, parent=root)

# ---------------------------------------------------------------- the hands: blued steel, flat, each on its own arbor
def needle(length, tail, w_root, w_tip, ring_r):
    """A lance hand's outline, pointing +Y from the pivot, with a tail behind it ending in a counterweight ring."""
    return [(-w_tip / 2, length), (-w_root / 2, 0.15 * length), (-w_root * 0.8, 0.0), (-w_root * 0.45, -tail + ring_r),
            (w_root * 0.45, -tail + ring_r), (w_root * 0.8, 0.0), (w_root / 2, 0.15 * length), (w_tip / 2, length)]


def hand(name, length, tail, w_root, w_tip, ring_r, z, loc):
    bm = bmesh.new()
    T = 0.00018
    prism(bm, needle(length, tail, w_root, w_tip, ring_r), z, z + T)
    # the counterweight ring and the arbor's boss
    for cx, cy, r_out, r_in, n in ((0.0, -tail, ring_r, ring_r * 0.55, 16),):
        o_ = ring_pts(cx, cy, r_out, n); i_ = ring_pts(cx, cy, r_in, n)
        lo_o = [bm.verts.new((x, y, z)) for x, y in o_]; hi_o = [bm.verts.new((x, y, z + T)) for x, y in o_]
        lo_i = [bm.verts.new((x, y, z)) for x, y in i_]; hi_i = [bm.verts.new((x, y, z + T)) for x, y in i_]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([hi_o[i], hi_o[j], hi_i[j], hi_i[i]]); bm.faces.new([lo_o[j], lo_o[i], lo_i[i], lo_i[j]])
            bm.faces.new([lo_o[i], lo_o[j], hi_o[j], hi_o[i]]); bm.faces.new([lo_i[j], lo_i[i], hi_i[i], hi_i[j]])
    revolve(bm, [(0.0, z + T + 0.0004), (w_root * 0.9, z + T + 0.0003), (w_root * 0.9, z - 0.0006), (0.0, z - 0.0006)], n=12)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5, 0.5)
    return obj(name, bm, ["blue_steel"], loc=loc, smooth=False, parent=root)


hand_main = hand("hand_main", 0.0205, 0.0062, 0.0009, 0.00022, 0.0011, Z_DIAL + 0.0013, (0, 0, 0))
hand_sub = hand("hand_sub", 0.85 * R_SUB, 0.0012, 0.0006, 0.0002, 0.0004, Z_DIAL + 0.0002, (SUB_C[0], SUB_C[1], 0))
# (hand_main sits above hand_sub: its arbor is longer.)

# ---------------------------------------------------------------- the crystal: a domed glass in the bezel
bm = bmesh.new()
prof = [(0.0231 * math.sin(t), 0.0036 + 0.0026 * math.cos(t) ** 1.0) for t in np.linspace(math.pi / 2, 0.0, 9)]
prof = [(r, z) for r, z in prof][::-1]
prof = [(0.0, prof[0][1])] + prof[1:] if prof[0][0] > 1e-9 else prof
revolve(bm, sorted(prof, key=lambda p: p[0]))
crystal = obj("crystal", bm, ["crystal"], parent=root)

# ---------------------------------------------------------------- the crown: knurled, on its stem; pressed along -Y
bm = bmesh.new()
N_KN = 28
star = [((0.0043 if i % 2 == 0 else 0.0039) * math.sin(math.pi * i / N_KN), (0.0043 if i % 2 == 0 else 0.0039) * math.cos(math.pi * i / N_KN)) for i in range(2 * N_KN)]
# the stem, inside the pendant down to the case
revolve(bm, [(0.0, -0.0040), (0.0015, -0.0040), (0.0015, 0.0002), (0.0, 0.0002)], n=12, flip=True)
# the knurled body, standing along +Y: built along Z, then turned
kb = bmesh.new()
lo = [kb.verts.new((x, y, 0.0002)) for x, y in star]; hi = [kb.verts.new((x, y, 0.0046)) for x, y in star]
for i in range(len(star)):
    j = (i + 1) % len(star)
    kb.faces.new([lo[i], lo[j], hi[j], hi[i]])
top_c = kb.verts.new((0, 0, 0.0056)); bot_c = kb.verts.new((0, 0, 0.0002))
cap = [kb.verts.new((0.0034 * math.sin(math.pi * i / N_KN), 0.0034 * math.cos(math.pi * i / N_KN), 0.0053)) for i in range(2 * N_KN)]
for i in range(len(star)):
    j = (i + 1) % len(star)
    kb.faces.new([hi[i], hi[j], cap[j], cap[i]]); kb.faces.new([cap[i], cap[j], top_c]); kb.faces.new([lo[j], lo[i], bot_c])
bmesh.ops.reverse_faces(kb, faces=list(kb.faces))         # (the star runs clockwise)
me_tmp = bpy.data.meshes.new("tmp"); kb.to_mesh(me_tmp); kb.free(); bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=mathutils.Matrix.Rotation(math.radians(-90), 3, "X"))
uv = bm.loops.layers.uv.verify()
for f in bm.faces:
    for lp in f.loops:
        lp[uv].uv = (0.5, 0.5)
crown = obj("crown", bm, ["knurl"], loc=(0, R_CASE + 0.0044, Z_BAND), parent=root)

# ---------------------------------------------------------------- the pushers: flat tabs out of their sleeves
for name, ang in PUSHERS.items():
    bm = bmesh.new()
    # a flat tab, its outer end rounded in plan
    end = [(0.0026 - 0.0008 + 0.0008 * math.cos(t), 0.0026 + 0.0008 * math.sin(t)) for t in np.linspace(0, math.pi / 2, 4)]
    prism(bm, [(-0.0026, -0.0020), (0.0026, -0.0020)] + end + [(-x, y) for x, y in end[::-1]], -0.0010, 0.0010)
    a = math.radians(ang)
    for shape in GLYPHS.get(name, []):                     # its sign on the front face, turned so it reads upright
        pts = [(0.001 * (gx * math.cos(a) - gy * math.sin(a)), 0.0017 + 0.001 * (gx * math.sin(a) + gy * math.cos(a))) for gx, gy in shape]
        f = bm.faces.new([bm.verts.new((x, y, 0.00102)) for x, y in pts])
        f.material_index = 1
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (0.5, 0.5)
    obj(name, bm, ["chrome", "engraving"], loc=((R_CASE + 0.0006) * math.sin(a), (R_CASE + 0.0006) * math.cos(a), Z_BAND), rot_z=-ang, parent=root)

# ---------------------------------------------------------------- the wear: a 512 roughness map of fine scratches (chrome)
SIZE = 512
rng = np.random.default_rng(1950)
rough = np.full((SIZE, SIZE), 0.16, np.float32)
yy, xx = np.mgrid[0:SIZE, 0:SIZE]
for _ in range(320):                                   # hairline scratches, mostly round the case
    x0, y0 = rng.uniform(0, SIZE, 2); ang = rng.normal(0.0, 0.35) + (math.pi / 2 if rng.random() < 0.2 else 0.0)
    ln = rng.uniform(6, 40); dx, dy = math.cos(ang), math.sin(ang)
    for t in np.linspace(0, ln, int(ln)):
        x, y = int(x0 + dx * t) % SIZE, int(y0 + dy * t) % SIZE
        rough[y, x] = max(rough[y, x], rng.uniform(0.22, 0.30))
blot = np.zeros_like(rough)                            # a soft haze of handling
for _ in range(40):
    cx, cy, r = rng.uniform(0, SIZE), rng.uniform(0, SIZE), rng.uniform(20, 70)
    blot += np.exp(-((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * r * r)) * rng.uniform(0.02, 0.06)
rough = np.clip(rough + blot, 0.0, 1.0)
orm = np.ones((SIZE, SIZE, 4), np.float32)
orm[..., 0] = 1.0 - np.clip(blot * 1.5, 0, 0.15)        # a touch of grime where it's hazed
orm[..., 1] = rough; orm[..., 2] = 1.0
DIR = os.path.dirname(OUT); STEM = os.path.splitext(os.path.basename(OUT))[0]
im = bpy.data.images.new("orm", SIZE, SIZE, alpha=True); im.colorspace_settings.name = "Non-Color"
im.pixels.foreach_set(np.ascontiguousarray(orm[::-1], np.float32).ravel())
im.filepath_raw = os.path.join(DIR, f"{STEM}_orm.png"); im.file_format = "PNG"; im.save()

# ---------------------------------------------------------------- the export, then the materials written by name
root["dialRadius"] = R_DIAL; root["dialZ"] = Z_DIAL
root["subdialCentre"] = list(SUB_C); root["subdialRadius"] = R_SUB; root["pressTravel"] = TRAVEL
root["about"] = ("hands turn about local +Z, 0 = +Y; crown and pushers press along local -Y; "
                 "dial and subdial UVs fill 0..1 over their diameter, +U = +X, +V = +Y")
bpy.ops.object.select_all(action="DESELECT")
for o in col.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=False, export_apply=True,
                          export_materials="EXPORT", export_extras=True, export_animations=False)
b = open(OUT, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
j["images"] = [{"uri": f"{STEM}_orm.png"}]
j["samplers"] = [{"magFilter": 9729, "minFilter": 9987}]
j["textures"] = [{"source": 0, "sampler": 0}]
DEF = {
    "chrome": {"pbrMetallicRoughness": {"baseColorFactor": [0.86, 0.86, 0.85, 1], "metallicFactor": 1, "roughnessFactor": 1,
                                        "metallicRoughnessTexture": {"index": 0}}, "occlusionTexture": {"index": 0}},
    "knurl": {"pbrMetallicRoughness": {"baseColorFactor": [0.62, 0.62, 0.61, 1], "metallicFactor": 1, "roughnessFactor": 0.34}},
    "dial": {"pbrMetallicRoughness": {"baseColorFactor": [0.90, 0.88, 0.78, 1], "metallicFactor": 0, "roughnessFactor": 0.62}},
    "subdial": {"pbrMetallicRoughness": {"baseColorFactor": [0.88, 0.86, 0.76, 1], "metallicFactor": 0, "roughnessFactor": 0.62}},
    "blue_steel": {"pbrMetallicRoughness": {"baseColorFactor": [0.22, 0.42, 0.85, 1], "metallicFactor": 0.85, "roughnessFactor": 0.24}},
    "crystal": {"pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 0.12], "metallicFactor": 0, "roughnessFactor": 0.04},
                "alphaMode": "BLEND", "doubleSided": False},
    "engraving": {"pbrMetallicRoughness": {"baseColorFactor": [0.03, 0.03, 0.03, 1], "metallicFactor": 0, "roughnessFactor": 0.6}},
}
j["materials"] = [{"name": m["name"], **DEF[m["name"]]} for m in j["materials"]]
t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * ((4 - len(t) % 4) % 4)
open(OUT, "wb").write(b[:8] + struct.pack("<I", 20 + len(t) + len(rest)) + struct.pack("<I", len(t)) + b"JSON" + t + rest)
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH"}
print("written", OUT, tris, "total", sum(tris.values()))
