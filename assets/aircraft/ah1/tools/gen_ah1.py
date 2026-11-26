"""The strike game's AH-1F Cobra (a video game asset), its shape: lofted from the measured profile of a public-domain
three-view (ah1_profile.json, made by tools/profile_ah1.py; the drawing itself is never traced, shipped or kept in the
repo), with the build's own stub wings, skids, turret, fin, rotors and TOW launchers. It writes a plain GLB that
assets/aircraft/tools/adopt_aircraft.py then packs, paints and marks like the other aircraft. Blender, headless:

    blender -b --factory-startup -P assets/aircraft/ah1/tools/gen_ah1.py -- <ah1_profile.json> <out .glb>

Blender's frame: +Y forward, +Z up, +X right, the origin on the ground under the middle of the fuselage's length.
"""
import bpy, bmesh, math, sys, json
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index("--") + 1:]
P = json.load(open(a[0])); OUT = a[1]
L = P["length"]
ST = P["stations"]
ORDER = ["skin", "glass", "black", "steel"]
col = None


def Y(d):
    """A station (metres from the nose) to Blender's y."""
    return L / 2 - d


def obj(name, bm, parent=None, at=(0, 0, 0)):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for k in ORDER:
        me.materials.append(MATS[k])
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    o.location = at
    if parent:
        o.parent = parent
    return o


def face(bm, vs, kind):
    f = bm.faces.new(vs); f.material_index = ORDER.index(kind); return f


def cyl(bm, p0, p1, r, n, kind, caps=True, r1=None):
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    u = ax.orthogonal().normalized(); v = ax.cross(u)
    r1 = r if r1 is None else r1
    A = [bm.verts.new(p0 + (u * math.cos(t) + v * math.sin(t)) * r) for t in [2 * math.pi * k / n for k in range(n)]]
    B = [bm.verts.new(p1 + (u * math.cos(t) + v * math.sin(t)) * r1) for t in [2 * math.pi * k / n for k in range(n)]]
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind)
    if caps:
        face(bm, A[::-1], kind); face(bm, B, kind)


def box(bm, c, s, kind):
    vs = [bm.verts.new((c[0] + sx * s[0] / 2, c[1] + sy * s[1] / 2, c[2] + sz * s[2] / 2)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
        face(bm, [vs[i] for i in q], kind)


def prism(bm, poly, x0, x1, kind):
    """A polygon in (y, z) extruded across x from x0 to x1."""
    A = [bm.verts.new((x0, y, z)) for y, z in poly]; B = [bm.verts.new((x1, y, z)) for y, z in poly]
    n = len(poly)
    for k in range(n):
        face(bm, [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind)
    face(bm, A[::-1], kind); face(bm, B, kind)


bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MATS = {k: bpy.data.materials.new(k) for k in ("skin", "glass", "black", "steel")}
for k, c in (("skin", (0.05, 0.06, 0.04)), ("glass", (0.02, 0.03, 0.05)), ("black", (0.01, 0.01, 0.01)), ("steel", (0.2, 0.2, 0.2))):
    MATS[k].diffuse_color = c + (1,)

# ---------------------------------------------------------------- the fuselage: superellipse sections along the profile
N, EXP = 22, 2.5
bm = bmesh.new(); rings = []
for p in ST:
    d = p["d"]
    if d > 12.6 or p["top"] is None:
        continue
    top, bot, hw = p["top"], p["bot"], max(p["hw"], 0.04)
    if d > 10.9:                                                      # the boom's top under the fin, not the fin
        top = min(top, 1.62 + (d - 10.9) * 0.17)
        bot = max(bot, top - 0.55)
    if d < 0.3:
        hw, top, bot = 0.06, 0.86, 0.74
    if d < 1.3:                                                       # the slim nose ahead of the cockpit
        hw *= 0.78
    zc, h = (top + bot) / 2, max((top - bot) / 2, 0.04)
    # the tandem cockpit: above the sill the section narrows to the flat-plate canopy, its sides and roof flat
    cab = max(0.0, min(1.0, (d - 0.9) / 0.3, (4.4 - d) / 0.3))
    ring = []
    for k in range(N):
        t = 2 * math.pi * k / N
        c, s = math.cos(t), math.sin(t)
        e = EXP + (5.0 - EXP) * cab * (s > 0)
        x = hw * math.copysign(abs(c) ** (2 / e), c); z = zc + h * math.copysign(abs(s) ** (2 / e), s)
        if s > 0:
            x *= 1 - 0.34 * cab * max(0.0, (z - zc) / h)
        ring.append(bm.verts.new((x, Y(d), z)))
    rings.append((d, zc, h, ring))
for (d0, zc, h, A), (d1, _, _, B) in zip(rings, rings[1:]):
    for k in range(N):
        t = 2 * math.pi * (k + 0.5) / N
        canopy = 0.9 < (d0 + d1) / 2 < 4.4 and math.sin(t) > 0.42       # the tandem cockpit's flat-plate canopy
        face(bm, [A[k], A[(k + 1) % N], B[(k + 1) % N], B[k]], "glass" if canopy else "skin")
face(bm, rings[0][3][::-1], "skin"); face(bm, rings[-1][3], "skin")
# the fin, swept up from the boom: thin, tapering in thickness to its tip, its edges sharpened; and the tail skid
FIN = [(10.9, 1.5), (11.3, 1.85), (12.75, 3.0), (13.3, 3.0), (13.59, 2.76), (13.3, 1.65), (12.4, 1.3)]
fz = lambda z: 0.16 - 0.09 * max(0.0, min(1.0, (z - 1.3) / 1.7))
A_ = [bm.verts.new((-fz(z) / 2, Y(d), z)) for d, z in FIN]; B_ = [bm.verts.new((fz(z) / 2, Y(d), z)) for d, z in FIN]
for k in range(len(FIN)):
    face(bm, [A_[k], A_[(k + 1) % len(FIN)], B_[(k + 1) % len(FIN)], B_[k]], "skin")
face(bm, A_[::-1], "skin"); face(bm, B_, "skin")
cyl(bm, (0, Y(12.1), 1.15), (0, Y(12.55), 0.72), 0.03, 6, "steel")
# the horizontal stabilizer across the boom
box(bm, (0, Y(9.7), 1.25), (2.26, 0.45, 0.06), "skin")
# the stub wings, mid-body, and the TOW launchers' rails under their tips
def wing(bm, s):
    """A stub wing: root chord 1.1 m at the body, tip chord 0.8 m at 1.64 m out, thinner and a little drooped at the tip."""
    secs = []
    for x, ch, th, z in ((0.42, 1.1, 0.2, 1.08), (1.64, 0.8, 0.11, 1.0)):
        y0 = Y(4.5) + ch / 2; y1 = Y(4.5) - ch / 2
        prof = [(y0, z), (y0 - 0.15 * ch, z + th / 2), (y1 + 0.1 * ch, z + th / 3), (y1, z), (y1 + 0.1 * ch, z - th / 3), (y0 - 0.15 * ch, z - th / 2)]
        secs.append([bm.verts.new((s * x, yy, zz)) for yy, zz in prof])
    A, B = secs
    for k in range(6):
        face(bm, [A[k], A[(k + 1) % 6], B[(k + 1) % 6], B[k]] if s > 0 else [B[k], B[(k + 1) % 6], A[(k + 1) % 6], A[k]], "skin")
    face(bm, A[::-1] if s > 0 else A, "skin"); face(bm, B if s > 0 else B[::-1], "skin")


for s in (-1, 1):
    wing(bm, s)
    box(bm, (s * 1.4, Y(4.5), 0.93), (0.1, 0.7, 0.14), "steel")                # the outboard pylon
    box(bm, (s * 1.4, Y(4.55), 0.85), (0.56, 2.0, 0.05), "steel")              # the M65 launcher's frame over its tubes
# the skids and their cross tubes
for s in (-1, 1):
    cyl(bm, (s * 1.065, Y(3.4), 0.05), (s * 1.065, Y(8.4), 0.05), 0.05, 8, "steel")
    cyl(bm, (s * 1.065, Y(3.4), 0.05), (s * 1.065, Y(3.0), 0.32), 0.05, 8, "steel")
    for d in (4.3, 7.0):
        cyl(bm, (s * 1.065, Y(d), 0.05), (s * 0.42, Y(d), 0.5), 0.045, 8, "steel")
# the turret under the nose and its 20 mm gun; the engine's exhaust; the mast
tur = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.32)
for v in tur["verts"]:
    v.co = Vector((v.co.x, v.co.y + Y(1.3), max(v.co.z, -0.22) + 0.47))           # the chin turret, its bottom flattened
for f in {f for v in tur["verts"] for f in v.link_faces}:
    f.material_index = ORDER.index("skin")
cyl(bm, (0, Y(1.2), 0.36), (0, Y(-0.3), 0.36), 0.05, 6, "black")              # the M197's barrels
cyl(bm, (0, Y(0.12), 0.8), (0, Y(-0.02), 0.8), 0.13, 12, "glass")             # the TOW sight's window in the nose
cyl(bm, (0, Y(6.9), 2.02), (0, Y(7.45), 1.96), 0.26, 10, "black", caps=False)
cyl(bm, (0, Y(4.6), 2.9), (0, Y(4.6), 3.32), 0.12, 10, "steel")
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
body = obj("body", bm)

# ---------------------------------------------------------------- the rotors: their own nodes, blades across at rest
hub = bpy.data.objects.new("rotor", None); col.objects.link(hub); hub.location = (0, Y(4.6), 3.38)
bm = bmesh.new()
box(bm, (0, 0, 0), (0.7, 0.35, 0.2), "steel")
for s in (-1, 1):
    box(bm, (s * 3.53, 0, 0.03), (6.36, 0.76, 0.05), "black")
obj("rotor_blades", bm, hub)
tr = bpy.data.objects.new("tail_rotor", None); col.objects.link(tr); tr.location = (-0.3, Y(12.5), 2.4)
bm = bmesh.new()
cyl(bm, (0.2, 0, 0), (-0.08, 0, 0), 0.1, 8, "steel")
for s in (-1, 1):
    box(bm, (0, s * 0.68, 0), (0.03, 1.2, 0.25), "black")       # at rest along the boom, as the drawing shows them
obj("tail_rotor_blades", bm, tr)

# ---------------------------------------------------------------- the TOW tubes: four under each wing tip, each its own node
k = 0
for s, side in ((1, "R"), (-1, "L")):
    for dz in (0.72, 0.49):
        for dx in (-0.12, 0.12):
            k += 1
            t = bpy.data.objects.new(f"tow_{k}", None); col.objects.link(t); t.location = (s * 1.4 + dx, Y(4.5), dz)
            bm = bmesh.new()
            cyl(bm, (0, 0.9, 0), (0, -1.2, 0), 0.11, 10, "skin")
            cyl(bm, (0, 0.91, 0), (0, 0.89, 0), 0.08, 10, "black", caps=True)
            obj(f"tow_{k}_tube", bm, t)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_animations=False)
print("written", OUT)
