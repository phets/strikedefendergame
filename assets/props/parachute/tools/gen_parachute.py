"""The paratroopers' parachutes, without anyone under them: a steerable ram-air canopy and a collapsed chute on the ground.

Run headless: blender -b --factory-startup --python assets/props/parachute/tools/gen_parachute.py -- <absolute out dir>
It writes canopy.glb and chute_ground.glb there.

- canopy.glb (glTF Y-up, metres, real size): one rigid piece, `canopy`, a rectangular ram-air wing of nine cells (pale sand, the odd cells dark olive), about
  8.1 m across its arch and 3.4 m in chord, its leading edge forward (-Z) with the cells' open mouths; its lines gathering
  in cascades to a small slider low down, then one riser bundle to the origin, the canopy about 5.6 m above it. Two brakes, `brake_L` and `brake_R`: the
  trailing edge of the three outer cells each side, each node's origin on its hinge with its own +X along it, turned
  positive to pull the trailing edge down (a turn to that side). No jumper, no person anywhere.
- chute_ground.glb: `chute_1`..`chute_3`, three collapsed white ram-air canopies on the ground, long crumpled strips
  (7.6 to 8.6 m by about 2 m) with the cells' rib creases, billowed up to about a metre where air is caught, one end
  lifted, their lines snaking off past the -X end;
  their origins on the ground at their middle.

@module
"""
import bpy, bmesh, math, os, sys, json, struct, re
import mathutils
import numpy as np

OUT = os.path.abspath(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else os.path.join(os.path.dirname(__file__), "..")

CELLS = 9
SPAN_ANGLE = math.radians(78)      # the arch's whole angle, seen from the front
ARCH_R = 6.4                       # the arch's radius about the confluence
CHORD = 3.4
THICK = 0.16                       # of the chord
BRAKE_FROM = 0.72                  # the brakes' hinge, as a fraction of the chord
BRAKE_CELLS = 3                    # each side
SLIDER_Z = 0.55                   # the slider rests low, just above the riser bundle
SLIDER = (0.20, 0.16)             # its size, m: a small square
LOAD_RIBS = (0, 2, 4, 5, 7, 9)    # the ribs that carry lines


def material(name, base, rough, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*base, 1.0); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if glow:                                           # a little light of its own, so it reads in a valley's shade
        b.inputs["Emission Color"].default_value = (*base, 1.0); b.inputs["Emission Strength"].default_value = glow
    return m


# The canopy's livery (the lead's call of 2026-11-29, from the drop at the game's camera: olive drab vanished over woods
# and roofs): its cells alternate pale sand and dark olive, so one of the two always stands out, over pale fields as
# over dark roofs and woods; the pale cells with a little light of their own (Rendering's run-time tint, made the file's).
COLOURS = {"canopy": ((0.62, 0.56, 0.40), 0.85, 0.18), "canopy_panel": ((0.10, 0.11, 0.07), 0.85, 0.0),
           "intake": ((0.05, 0.055, 0.04), 0.95, 0.0), "lines": ((0.12, 0.12, 0.11), 0.8, 0.0),
           "pack": ((0.20, 0.22, 0.14), 0.9, 0.0), "slider": ((0.22, 0.24, 0.15), 0.85, 0.0),
           "nylon": ((0.80, 0.80, 0.78), 0.7, 0.0), "cord": ((0.55, 0.55, 0.52), 0.8, 0.0)}
MAT = {}


def scene_reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for k, (c, r, g) in COLOURS.items():               # the factory reset frees the materials: made again
        MAT[k] = material(k, c, r, glow=g)


def obj(name, bm, mats, loc=(0, 0, 0), parent=None, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(MAT[m])
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(50))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.location = loc; o.parent = parent
    return o


def airfoil(n=14):
    """A ram-air section: (u along the chord 0 front .. 1 back, z), the upper surface front to back then the lower back to
    front; the mouth left open at the front's lower part (its first and last points)."""
    up = []
    for k in range(n + 1):
        u = 0.5 * (1 - math.cos(math.pi * k / n))                  # denser at the nose
        t = THICK * (1.4845 * math.sqrt(max(u, 1e-6)) - 0.63 * u - 1.758 * u ** 2 + 1.4215 * u ** 3 - 0.5075 * u ** 4) / 1.0
        up.append((u, t * 0.62 + 0.03 * (1 - u) * 0))
    low = []
    for k in range(n, -1, -1):
        u = 0.5 * (1 - math.cos(math.pi * k / n))
        t = THICK * 0.38 * (1.4845 * math.sqrt(max(u, 1e-6)) - 0.63 * u - 1.758 * u ** 2 + 1.4215 * u ** 3 - 0.5075 * u ** 4)
        low.append((u, -t))
    sec = up + low[1:]
    # the mouth: the lower front, from u 0.0 to 0.06, cut open (its points dropped off the lower surface)
    return sec


def station(i_f):
    """The arch at spanwise position i_f (0 .. CELLS): the point on the arch and the arch's local up (out of the arc)."""
    a = -SPAN_ANGLE / 2 + SPAN_ANGLE * i_f / CELLS
    return mathutils.Vector((ARCH_R * math.sin(a), 0.0, ARCH_R * math.cos(a))), mathutils.Vector((math.sin(a), 0.0, math.cos(a)))


def section_point(i_f, u, z, pillow):
    """A point of the section at station i_f: u along the chord (front +Y, the chord centred), z off the chord line along
    the arch's up; pillow: the cell's bulge between the ribs, added to the upper surface."""
    p, up = station(i_f)
    y = CHORD * (0.42 - u)                                          # the leading edge forward (+Y), a touch ahead of the middle
    return p + up * (z * CHORD + (pillow if z > 0 else -0.4 * pillow)) + mathutils.Vector((0, y, 0))


def canopy_glb(path):
    scene_reset()
    sec = airfoil()
    ns = len(sec)
    SUB = 4                                                         # stations per cell, for the pillowing
    nst = CELLS * SUB
    grid = []
    bm = bmesh.new()
    for s in range(nst + 1):
        i_f = s / SUB
        frac = (s % SUB) / SUB
        pillow = 0.035 * CHORD * math.sin(math.pi * frac) * 0.5       # the cells' bulge (zero on the ribs)
        row = []
        for (u, z) in sec:
            q = section_point(i_f, u, z, pillow * (1 - u) ** 0.5 if z > 0 else pillow * 0.3)
            row.append(bm.verts.new(q))
        grid.append(row)
    brakes = {"brake_L": bmesh.new(), "brake_R": bmesh.new()}
    bvmap = {k: {} for k in brakes}
    faces = []
    for s in range(nst):
        for k in range(ns - 1):
            u0, z0 = sec[k]; u1, z1 = sec[k + 1]
            in_mouth = z0 <= 0 and z1 <= 0 and max(u0, u1) < 0.07
            if in_mouth:
                continue                                            # the open mouth
            vs = [grid[s][k], grid[s + 1][k], grid[s + 1][k + 1], grid[s][k + 1]]
            cell = s // SUB
            dark = cell % 2 == 1                                        # the livery: the odd cells dark
            side = "brake_L" if cell < BRAKE_CELLS else ("brake_R" if cell >= CELLS - BRAKE_CELLS else None)
            if side and min(u0, u1) >= BRAKE_FROM - 1e-6:
                b2 = brakes[side]; vm = bvmap[side]
                for v in vs:
                    if v not in vm:
                        vm[v] = b2.verts.new(v.co)
                b2.faces.new([vm[v] for v in vs]).material_index = 1 if dark else 0
                continue
            f = bm.faces.new(vs); faces.append(f)
            f.material_index = 5 if dark else 0
    # the ribs' end walls (the two outer ribs closed), and the mouths' inner walls: the dark inside seen through them
    for s in (0, nst):
        pts = [grid[s][k] for k in range(ns)]
        f = bm.faces.new(pts); f.material_index = 1
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # the inside, behind the mouths: an inner skin a little inside, dark (the open cells read dark from the front)
    inner = bmesh.new()
    for s in range(nst):
        u_in = 0.10
        a0 = section_point(s / SUB, u_in, 0.05, 0); a1 = section_point((s + 1) / SUB, u_in, 0.05, 0)
        b0 = section_point(s / SUB, u_in, -0.03, 0); b1 = section_point((s + 1) / SUB, u_in, -0.03, 0)
        f = inner.faces.new([inner.verts.new(a0), inner.verts.new(a1), inner.verts.new(b1), inner.verts.new(b0)])
    me_tmp = bpy.data.meshes.new("tmp"); inner.to_mesh(me_tmp); inner.free()
    for p in me_tmp.polygons:
        p.material_index = 1
    bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
    # the lines, as a real canopy's: on the load-bearing ribs only, each rib's four attachment points (A to D) joined in
    # pairs by short cascades a metre under the canopy, two main lines a rib down to the slider; the slider small and low,
    # just above the confluence; one riser bundle from there to the origin. (No jumper, and nothing that reads as one.)
    lines = bmesh.new()

    def cord(a, b, r=0.012, m=0):
        d = b - a; d.normalize()
        q = mathutils.Vector((0, 0, 1)).rotation_difference(d).to_matrix()
        ring_a = [lines.verts.new(a + q @ mathutils.Vector((r * math.cos(t), r * math.sin(t), 0))) for t in (0, 2.094, 4.189)]
        ring_b = [lines.verts.new(b + q @ mathutils.Vector((r * math.cos(t), r * math.sin(t), 0))) for t in (0, 2.094, 4.189)]
        for k in range(3):
            j = (k + 1) % 3
            lines.faces.new([ring_a[k], ring_a[j], ring_b[j], ring_b[k]]).material_index = m
    corner = lambda sx, sy: mathutils.Vector((sx * SLIDER[0] / 2, sy * SLIDER[1] / 2, SLIDER_Z))
    for c in LOAD_RIBS:
        sx = -1 if c < CELLS / 2 else 1
        for pair, sy in (((0.06, 0.30), 1), ((0.55, 0.85), -1)):
            tops = [section_point(c, u, -THICK * 0.30, 0) for u in pair]
            mid = (tops[0] + tops[1]) / 2
            knot = mid + (corner(sx, sy) - mid).normalized() * 1.1        # where the cascade joins its main line
            for t in tops:
                cord(knot, t, r=0.010)
            cord(corner(sx, sy), knot, r=0.014)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cord(mathutils.Vector((0.0, 0.0, 0.0)), corner(sx, sy), r=0.018)
    me_tmp = bpy.data.meshes.new("tmp"); lines.to_mesh(me_tmp); lines.free()
    for p in me_tmp.polygons:
        p.material_index = 2
    bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
    # the slider: a small square of cloth resting at the bottom of the lines, its grommets at its corners
    sb = bmesh.new()
    sq = [(-SLIDER[0] / 2, -SLIDER[1] / 2), (SLIDER[0] / 2, -SLIDER[1] / 2), (SLIDER[0] / 2, SLIDER[1] / 2), (-SLIDER[0] / 2, SLIDER[1] / 2)]
    sb.faces.new([sb.verts.new((x, y, SLIDER_Z + 0.01)) for x, y in sq]); sb.faces.new([sb.verts.new((x, y, SLIDER_Z)) for x, y in sq[::-1]])
    me_tmp = bpy.data.meshes.new("tmp"); sb.to_mesh(me_tmp); sb.free()
    for p in me_tmp.polygons:
        p.material_index = 4
    bm.from_mesh(me_tmp); bpy.data.meshes.remove(me_tmp)
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x / 9 + 0.5, lp.vert.co.y / 4 + 0.5)
    root = obj("canopy", bm, ["canopy", "intake", "lines", "pack", "slider", "canopy_panel"], smooth=True)
    # the brakes: each its own node, its origin on its hinge, its +X along the hinge (outboard to inboard on the left,
    # inboard to outboard on the right: positive pulls the trailing edge down on both)
    for side, b2 in brakes.items():
        lo_i, hi_i = (0, BRAKE_CELLS) if side == "brake_L" else (CELLS - BRAKE_CELLS, CELLS)
        h0 = section_point(lo_i, BRAKE_FROM, 0.0, 0); h1 = section_point(hi_i, BRAKE_FROM, 0.0, 0)
        x = (h1 - h0).normalized(); mid = (h0 + h1) / 2
        y = mathutils.Vector((0, 1, 0)); z = x.cross(y).normalized(); y = z.cross(x).normalized()
        if z.z < 0:
            z = -z; y = z.cross(x).normalized()
        M = mathutils.Matrix.Identity(4)
        M.col[0][:3], M.col[1][:3], M.col[2][:3], M.col[3][:3] = x, y, z, mid
        bmesh.ops.recalc_face_normals(b2, faces=list(b2.faces))
        b2.transform(M.inverted())
        uvb = b2.loops.layers.uv.verify()
        for f in b2.faces:
            for lp in f.loops:
                lp[uvb].uv = (0.5, 0.5)
        o = obj(side, b2, ["canopy", "canopy_panel"], parent=root)
        o.matrix_world = M
        o["hingeLimits"] = [0, 60]
    root["about"] = ("ram-air canopy, no jumper: origin where the riser bundle ends; the canopy about 5.6 m above; "
                     "forward -Z; brake_L / brake_R turn about their own +X, positive pulls the trailing edge down (0..60 deg)")
    root["size"] = {"span": round(2 * ARCH_R * math.sin(SPAN_ANGLE / 2), 2), "chord": CHORD, "height": round(ARCH_R + THICK * CHORD, 2)}
    export(path, [root])


def chute_glb(path):
    """Three collapsed ram-air canopies: each a long crumpled strip (the canopy's span laid out, its chord bunched), the
    cells' rib creases across it, wrinkles, one end lifted where air is caught, the lines snaking off to one end."""
    scene_reset()
    roots = []
    for k in range(3):
        rng = np.random.default_rng(130 + k)
        bm = bmesh.new()
        L, NX, NY = 7.6 + 0.5 * k, 48, 10
        width = [1.7 + 0.7 * rng.random() for _ in range(7)]            # the bunched chord, varying along the strip
        bend = rng.uniform(-0.8, 0.8); lift_at = rng.choice([-1, 1]) * rng.uniform(0.25, 0.4); lift_h = rng.uniform(0.55, 0.8)
        # The billows: air caught under the cloth in a few broad mounds along it, so it stands up from the drawn ground
        # (a near-flat strip was hidden by it at the game's camera: Rendering's drop, #277).
        mounds = [(rng.uniform(-0.42, 0.42), rng.uniform(0.07, 0.13), rng.uniform(0.35, 0.6)) for _ in range(4)]
        cell = L / CELLS
        ph = rng.uniform(0, 6, 6)

        def w_at(s_):                                                   # the strip's width at s_ (0..1 along it)
            t = s_ * 6; a_ = int(min(t, 5.999)); f_ = t - a_; f_ = f_ * f_ * (3 - 2 * f_)
            return width[a_] * (1 - f_) + width[a_ + 1] * f_
        V = []
        for i in range(NX + 1):
            s_ = i / NX; x = (s_ - 0.5) * L
            yc = bend * math.sin(math.pi * s_)                         # the strip lies in a gentle curve
            row = []
            for j in range(NY + 1):
                t = j / NY - 0.5; w = w_at(s_)
                y = yc + t * w
                edge = abs(t) * 2                                       # 0 on the middle line, 1 at the long edges
                rib = 0.13 * (0.5 + 0.5 * math.cos(2 * math.pi * x / cell)) ** 4      # the ribs' creases, ridged
                wr = 0.12 * math.sin(3.1 * x + ph[0] + 2.0 * t) * math.sin(4.3 * t + ph[1]) + 0.06 * math.sin(7.7 * x + 5.1 * t + ph[2])
                lift = lift_h * math.exp(-((x / L - lift_at) / 0.09) ** 2) * (1 - edge ** 2)   # caught air, one end
                billow = sum(hh * math.exp(-((x / L - c_) / w_) ** 2) for c_, w_, hh in mounds) * (1 - edge ** 2) ** 0.8
                h = 0.012 + max(0.0, (rib + wr + 0.10) * (1 - edge ** 3) + lift + billow)
                row.append(bm.verts.new((x, y, h)))
            V.append(row)
        for i in range(NX):
            for j in range(NY):
                bm.faces.new([V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]])
        uv = bm.loops.layers.uv.verify()
        for f in bm.faces:
            for lp in f.loops:
                lp[uv].uv = (lp.vert.co.x / L + 0.5, lp.vert.co.y / 3 + 0.5)
        # the lines: from points along the lower long edge, snaking off past the -X end into one bundle
        tie = mathutils.Vector((-L / 2 - rng.uniform(2.5, 3.5), rng.uniform(-1.5, 0.0), 0.02))
        for c in range(8):
            s_ = 0.08 + 0.84 * c / 7
            a = V[int(s_ * NX)][0].co.copy(); a.z = 0.02
            pts = []
            for t in range(9):
                f_ = t / 8
                p = a.lerp(tie, f_ ** 0.8)
                p += mathutils.Vector((0, 0.35 * math.sin(f_ * 9 + c) * math.sin(math.pi * f_), 0))
                pts.append(p)
            for p0, p1 in zip(pts, pts[1:]):
                d = (p1 - p0); side = mathutils.Vector((-d.y, d.x, 0)).normalized() * 0.012
                f = bm.faces.new([bm.verts.new(p0 - side), bm.verts.new(p1 - side), bm.verts.new(p1 + side), bm.verts.new(p0 + side)])
                f.material_index = 1
        for f in bm.faces:
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        o = obj(f"chute_{k + 1}", bm, ["nylon", "cord"])
        o.location = (0, k * 6.0, 0)
        o["about"] = "a collapsed ram-air canopy lying along X, its lines snaking off past its -X end; origin on the ground at its middle"
        roots.append(o)
    export(path, roots)


def export(path, roots):
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.context.scene.objects:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
                              export_materials="EXPORT", export_extras=True, export_animations=False)
    b = open(path, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); rest = b[20 + jl:]
    for m in j.get("materials", []):
        if m["name"] in ("nylon", "cord"):
            m["doubleSided"] = True
    t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * ((4 - len(t) % 4) % 4)
    open(path, "wb").write(b[:8] + struct.pack("<I", 20 + len(t) + len(rest)) + struct.pack("<I", len(t)) + b"JSON" + t + rest)
    tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH"}
    print("written", path, tris, "total", sum(tris.values()))


canopy_glb(os.path.join(OUT, "canopy.glb"))
chute_glb(os.path.join(OUT, "chute_ground.glb"))
