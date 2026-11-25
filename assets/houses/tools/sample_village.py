"""The strike game's sample village (a video game: 1985, the villages round Geisa): houses and outbuildings built as
the house generator would build them from the trim sheet, weathered and tinted per house by trim.json's numbers,
rendered headless for review. A reference for Rendering's generator, not a game asset. Blender, headless:

    blender -b --factory-startup -P assets/houses/tools/sample_village.py -- <assets/houses dir> <out dir>

Writes village_clean_worn.png (one house new and the same house worn), village_row_above.png (five houses from
straight above, then from high), village_outbuildings.png (a barn, a shed and a garage beside a house).
The weathering is trim.json's formulas, here in Blender's nodes; the gradients under the eaves and at the foot come
from each wall's own height, as the generator computes them.
"""
import bpy, bmesh, json, math, os, sys, random
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
spec = json.load(open(os.path.join(DIR, "trim.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
O = {o["name"]: o for o in spec["openings"]}
WX = spec["weathering"]; TINTS = spec["tints"]
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
UP = (0, 0, 1)
IMG = {}


def image(f, colour):
    if f not in IMG:
        IMG[f] = bpy.data.images.load(os.path.join(DIR, f)); IMG[f].colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return IMG[f]


def material(name, tint_rgb, base_rgb, wear, is_roof, eave, darker):
    """The sheet's material with a house's tint and weathering (trim.json's formulas)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; Lk = nt.links.new
    bsdf = N["Principled BSDF"]
    def node(t, **kw):
        n = N.new(t)
        for k, v in kw.items():
            setattr(n, k, v)
        return n
    def math_(op, a_, b_=None):
        n = node("ShaderNodeMath", operation=op)
        for i, v in enumerate((a_, b_)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                Lk(v, n.inputs[i])
        return n.outputs[0]
    def mix(c1, c2, f):
        n = node("ShaderNodeMix", data_type="RGBA", blend_type="MIX")
        for sock, v in ((n.inputs[6], c1), (n.inputs[7], c2), (n.inputs[0], f)):
            if isinstance(v, tuple):
                sock.default_value = v
            elif isinstance(v, (int, float)):
                sock.default_value = v
            else:
                Lk(v, sock)
        return n.outputs[2]
    def rgb(c):
        """An sRGB colour (0-255, as trim.json gives it) as the linear values Blender's nodes take."""
        lin = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
        return tuple(lin(x / 255) for x in c) + (1.0,)
    ta = node("ShaderNodeTexImage"); ta.image = image("trim_albedo.png", True)
    tw = node("ShaderNodeTexImage"); tw.image = image("trim_weather.png", False)
    sw = node("ShaderNodeSeparateColor"); Lk(tw.outputs["Color"], sw.inputs["Color"])
    R, G, B, A = sw.outputs[0], sw.outputs[1], sw.outputs[2], tw.outputs["Alpha"]
    alpha = ta.outputs["Alpha"]
    # the tint: albedo * tint / baseMean where the alpha says
    k = tuple(rgb(tint_rgb)[i] / rgb(base_rgb)[i] for i in range(3)) + (1.0,)       # the ratio in linear light
    mul = node("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mul.inputs[0].default_value = 1.0
    Lk(ta.outputs["Color"], mul.inputs[6]); mul.inputs[7].default_value = k
    c = mix(ta.outputs["Color"], mul.outputs[2], alpha)
    # the wall's own height: the object's z
    tc = node("ShaderNodeTexCoord"); sx = node("ShaderNodeSeparateXYZ"); Lk(tc.outputs["Object"], sx.inputs[0])
    z = sx.outputs[2]
    foot = math_("SUBTRACT", 1.0, math_("MINIMUM", math_("MAXIMUM", math_("DIVIDE", z, WX["grime"]["atFootMetres"]), 0.0), 1.0))
    eaves = math_("SUBTRACT", 1.0, math_("MINIMUM", math_("MAXIMUM", math_("DIVIDE", math_("SUBTRACT", eave, z), WX["grime"]["underEavesMetres"]), 0.0), 1.0))
    grad = 0.0 if is_roof else math_("MAXIMUM", eaves, foot)
    g_ = math_("MULTIPLY", R, WX["grime"]["strength"])
    if not is_roof:
        g_ = math_("ADD", g_, math_("MULTIPLY", grad, WX["grime"]["gradientStrength"]))
    g_ = math_("MINIMUM", math_("MULTIPLY", g_, wear), 1.0)
    c = mix(c, rgb(WX["grime"]["colour"]), g_)
    if not is_roof:                                                   # patches on the plaster
        pf = math_("MULTIPLY", math_("MULTIPLY", G, alpha), wear * WX["patches"]["strength"])
        c = mix(c, rgb(WX["patches"]["darker" if darker else "lighter"]), pf)
    mf = math_("MULTIPLY", B, wear * WX["moss"]["strength"])
    if not is_roof:
        mf = math_("MULTIPLY", mf, foot)
    c = mix(c, rgb(WX["moss"]["colour"]), mf)
    # each tile's, brick's or board's tone (trim.json's variation): albedo *= 1 + toneStrength * (a - 0.5) * 2
    k_ = WX["variation"]["toneStrength"] * 2
    f = math_("ADD", 1.0 - k_ * 0.5, math_("MULTIPLY", A, k_))
    mm = node("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); mm.inputs[0].default_value = 1.0
    Lk(c, mm.inputs[6]); cc = node("ShaderNodeCombineColor"); Lk(f, cc.inputs[0]); Lk(f, cc.inputs[1]); Lk(f, cc.inputs[2])
    Lk(cc.outputs[0], mm.inputs[7]); c = mm.outputs[2]
    Lk(c, bsdf.inputs["Base Color"])
    to = node("ShaderNodeTexImage"); to.image = image("trim_orm.png", False); so = node("ShaderNodeSeparateColor"); Lk(to.outputs["Color"], so.inputs[0])
    Lk(so.outputs[1], bsdf.inputs["Roughness"]); bsdf.inputs["Metallic"].default_value = 0.0
    tn = node("ShaderNodeTexImage"); tn.image = image("trim_normal.png", False); nm = node("ShaderNodeNormalMap"); Lk(tn.outputs["Color"], nm.inputs["Color"]); Lk(nm.outputs[0], bsdf.inputs["Normal"])
    return m


def clip(poly, k, above):
    out = []
    ins = (lambda p: p[1] >= k - 1e-9) if above else (lambda p: p[1] <= k + 1e-9)
    for i, cur in enumerate(poly):
        prev = poly[i - 1]
        if ins(cur) != ins(prev):
            t = (k - prev[1]) / (cur[1] - prev[1]); out.append((prev[0] + (cur[0] - prev[0]) * t, k))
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


class Part:
    """Faces of one material."""
    def __init__(self):
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new("UVMap")

    def face(self, pts, uvs):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        for l, uv in zip(f.loops, uvs):
            l[self.uv].uv = (uv[0], 1 - uv[1])

    def wall(self, origin, along, up, poly, strip, base, u_off=0.0):
        """`u_off` metres into the strip across: a roof's variant (trim.json's `variants`), so neighbours differ."""
        st = S[strip]; H = st["heightMetres"]; R = st["repeatMetres"]
        lo, hi = min(p[1] for p in poly), max(p[1] for p in poly)
        k = base + math.floor((lo - base) / R + 1e-9) * R
        while k < hi - 1e-9:
            part = clip(clip(poly, k, True), k + R, False)
            if len(part) >= 3:
                for piece, U in tiles([(s_ + u_off, t_) for s_, t_ in part], st):
                    self.face([tuple(origin[i] + along[i] * (s - u_off) + up[i] * t for i in range(3)) for s, t in piece],
                              [(U(s), st["v1"] - ((t - k) / H) * (st["v1"] - st["v0"])) for s, t in piece])
            k += R

    def opening(self, name, origin, along, up, s0, t0):
        o = O[name]; w, h = o["widthMetres"], o["heightMetres"]
        n = (along[1] * up[2] - along[2] * up[1], along[2] * up[0] - along[0] * up[2], along[0] * up[1] - along[1] * up[0])
        p = lambda s, t: tuple(origin[i] + along[i] * s + up[i] * t + n[i] * 0.02 for i in range(3))
        self.face([p(s0, t0), p(s0 + w, t0), p(s0 + w, t0 + h), p(s0, t0 + h)],
                  [(o["u0"], o["v1"]), (o["u1"], o["v1"]), (o["u1"], o["v0"]), (o["u0"], o["v0"])])

    def object(self, name, mat, loc):
        me = bpy.data.meshes.new(name); self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        me.materials.append(mat); ob = bpy.data.objects.new(name, me); ob.location = loc; col.objects.link(ob)
        return ob


def chimney(kind, loc, roof_mat_wall):
    """A chimney from chimneys.glb, placed with its pivot at `loc` (on the roof)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DIR, "chimneys.glb"))
    for o in set(bpy.data.objects) - before:
        if o.name.startswith(kind):
            o.location = loc
            o.data.materials[0] = roof_mat_wall
        else:
            bpy.data.objects.remove(o)


def building(name, loc, L, D, eave, lower, upper, roof, wall_tint, roof_tint, wear, chimneys=0, roof_form="gable",
             openings=None, plinth=True, darker=False, roof_u=0.0, plinth_kind="plinth_stone"):
    """A building as the generator would make it: a plinth, walls in one or two strips, a roof (gable, pent or flat)
    with its ridge cap and eaves, openings, chimneys; tinted and weathered per its numbers."""
    hx, hy = L / 2, D / 2
    walls, roofp = Part(), Part()
    ring = [((-hx, -hy, 0), (1, 0, 0), L, "front"), ((hx, -hy, 0), (0, 1, 0), D, "e"), ((hx, hy, 0), (-1, 0, 0), L, "back"), ((-hx, hy, 0), (0, -1, 0), D, "w")]
    pitch = math.radians(45) if roof_form == "gable" else math.radians(8)
    ridge = eave + (hy * math.tan(pitch) if roof_form == "gable" else (D * math.tan(pitch) if roof_form == "pent" else 0.3))
    for o, al, ln, nm in ring:
        if plinth:
            out = (al[1], -al[0], 0)                                # the wall's outward normal: the plinth 3.5 cm proud
            op = tuple(o[i] + out[i] * 0.035 - al[i] * 0.035 for i in range(3))
            walls.wall(op, al, UP, [(0, -0.4), (ln + 0.07, -0.4), (ln + 0.07, 0.6), (0, 0.6)], plinth_kind, 0.0)
        z0 = 0.6 if plinth else -0.4
        mid = min(3.0, eave) if upper else eave
        walls.wall(o, al, UP, [(0, z0), (ln, z0), (ln, mid), (0, mid)], lower, 0.0)
        if upper and eave > 3.0:
            walls.wall(o, al, UP, [(0, 3.0), (ln, 3.0), (ln, eave), (0, eave)], upper, 3.0)
        if roof_form == "gable" and nm in ("e", "w"):
            walls.wall(o, al, UP, [(0, eave), (ln, eave), (ln / 2, ridge)], lower if not upper else lower, eave)
        if roof_form == "pent" and nm in ("e", "w"):                  # the pent roof's triangle at each end
            tri = [(0, eave), (ln, eave), (ln, ridge)] if nm == "e" else [(0, eave), (ln, eave), (0, ridge)]
            walls.wall(o, al, UP, tri, lower, eave)
        if roof_form == "pent" and nm == "back":
            walls.wall(o, al, UP, [(0, eave), (ln, eave), (ln, ridge), (0, ridge)], lower, eave)
    for kind, o, al, s0, t0 in openings or []:
        walls.opening(kind, ring[o][0], ring[o][1], UP, s0, t0)
    ov = 0.35
    if roof_form == "gable":
        slope = (hy + ov) / math.cos(pitch); drop = ov * math.tan(pitch)
        for side in (-1, 1):
            along = (1, 0, 0) if side < 0 else (-1, 0, 0)
            upv = (0, -side * math.cos(pitch), math.sin(pitch))
            origin = (-(hx + 0.3), -(hy + ov), eave - drop) if side < 0 else ((hx + 0.3), (hy + ov), eave - drop)
            roofp.wall(origin, along, upv, [(0, 0), (L + 0.6, 0), (L + 0.6, slope), (0, slope)], roof, 0.0, roof_u + (0 if side < 0 else 7.3))
            # the verges: a strip 0.31 m wide along each gable edge, on roof_verge, 2 cm proud of the roof
            sv = S["roof_verge"]; nrm = (0, -side * math.sin(pitch) * -1 * 0 + side * -math.sin(pitch) * -1, 0)
            for end in (0, 1):
                x0 = (L + 0.6) if end else 0.0; x1 = x0 - 0.31 if end else 0.31
                P = lambda s_, t_: tuple(origin[i] + along[i] * s_ + upv[i] * t_ + (0, 0, 0.02)[i] for i in range(3))
                uu = lambda t_: sv["u0"] + (t_ / sv["tileWidthMetres"]) * (sv["u1"] - sv["u0"])
                pts = [P(x0, 0), P(x0, slope), P(x1, slope), P(x1, 0)]
                uvs = [(uu(0), sv["v0"]), (uu(slope), sv["v0"]), (uu(slope), sv["v1"]), (uu(0), sv["v1"])]
                roofp.face(pts if end == 0 else pts[::-1], uvs if end == 0 else uvs[::-1])
            walls.wall((origin[0], origin[1], origin[2] - 0.5), along, UP, [(0, 0), (L + 0.6, 0), (L + 0.6, 0.5), (0, 0.5)], "eaves", 0.0)
        # the ridge cap: two narrow planes over the ridge, on roof_ridge
        st = S["roof_ridge"]
        for side in (-1, 1):
            e = 0.16
            p0 = (-(hx + 0.3), side * e, ridge - 0.02); p1 = (hx + 0.3, side * e, ridge - 0.02)
            r0 = (-(hx + 0.3), 0, ridge + 0.12); r1 = (hx + 0.3, 0, ridge + 0.12)
            vm = (st["v0"] + st["v1"]) / 2; va = st["v1"] if side < 0 else st["v0"]
            pts = [p0, p1, r1, r0] if side < 0 else [p1, p0, r0, r1]
            ua = st["u0"]; uu = st["u0"] + (L + 0.6) / st["tileWidthMetres"] * (st["u1"] - st["u0"])
            roofp.face(pts, [(ua, va), (uu, va), (uu, vm), (ua, vm)] if side < 0 else [(uu, va), (ua, va), (ua, vm), (uu, vm)])
    else:
        rise = ridge - eave
        length = math.hypot(D + 2 * ov, rise)
        upv = (0, (D + 2 * ov) / length, rise / length)
        roofp.wall((-(hx + 0.3), -(hy + ov), eave), (1, 0, 0), upv, [(0, 0), (L + 0.6, 0), (L + 0.6, length), (0, length)], roof, 0.0)
        walls.wall((-(hx + 0.3), -(hy + ov), eave - 0.3), (1, 0, 0), UP, [(0, 0), (L + 0.6, 0), (L + 0.6, 0.3), (0, 0.3)], "eaves", 0.0)
    wb = TINTS.get(lower, {"baseMean": [128, 128, 128]})["baseMean"]
    rb = TINTS.get(roof, {"baseMean": [128, 128, 128]})["baseMean"]
    mw = material(name + "_walls", wall_tint or wb, wb, wear, False, eave, darker)
    mr = material(name + "_roof", roof_tint or rb, rb, wear, True, eave, darker)
    walls.object(name + "_walls", mw, loc); roofp.object(name + "_roof", mr, loc)
    for k in range(chimneys):                                         # near the ridge, a third and two-thirds along
        x = -hx + L * (k + 1) / (chimneys + 1)
        chimney("chimney_brick" if k % 2 == 0 else "chimney_plaster", (loc[0] + x, loc[1] + 0.6, loc[2] + ridge - 0.6), mw)


def scene_setup():
    bpy.ops.mesh.primitive_plane_add(size=1400); g = bpy.context.object; mg = bpy.data.materials.new("ground"); mg.use_nodes = True
    mg.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.2, 0.09, 1); g.data.materials.append(mg)
    sun = bpy.data.lights.new("s", "SUN"); sun.energy = 4; so = bpy.data.objects.new("s", sun); col.objects.link(so)
    so.rotation_euler = (math.radians(48), 0, math.radians(-40))
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.55, 0.65, 0.8, 1)
    sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    sc.view_settings.view_transform = "AgX"
    cam = bpy.data.cameras.new("c"); cam.clip_end = 4000; co = bpy.data.objects.new("c", cam); col.objects.link(co); sc.camera = co
    return sc, cam, co


def shot(sc, cam, co, name, p, t, lens):
    co.location = p; cam.lens = lens
    co.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(OUT, name + ".png"); bpy.ops.render.render(write_still=True)


def clear():
    for o in list(bpy.data.objects):
        if o.type == "MESH" and not o.name.startswith("Plane"):
            bpy.data.objects.remove(o)


sc, cam, co = scene_setup()
win = lambda o, s, t: ("window_shutters", o, None, s, t)
house_open = [("door_front", 0, None, 4.5, 0.6), ("window_shutters", 0, None, 0.8, 1.5), ("window_shutters", 0, None, 6.8, 1.5),
              ("window_shutters", 0, None, 0.8, 3.9), ("window_shutters", 0, None, 4.4, 3.9), ("window_shutters", 0, None, 6.8, 3.9)]
# 1. one house, new and worn
building("new", (-7, 0, 0), 10, 8, 6.0, "wall_plaster", "wall_halftimber", "roof_clay", None, None, 0.0, 2, openings=house_open)
building("worn", (7, 0, 0), 10, 8, 6.0, "wall_plaster", "wall_halftimber", "roof_clay", None, None, 0.85, 2, openings=house_open, darker=True)
shot(sc, cam, co, "village_clean_worn", (0, -30, 6), (0, 0, 4.5), 30)
clear()
# 2. five houses in a row, tinted and weathered as a village of 1985
random.seed(85)
P = TINTS["wall_plaster"]["palette"]; C = TINTS["roof_clay"]["palette"]
specs = [("wall_plaster", "wall_halftimber", "roof_clay", P[1], C[0], 0.6), ("wall_plaster", None, "roof_clay", P[2], C[2], 0.75),
         ("wall_roughcast_grey", None, "roof_clay", None, C[3], 0.8), ("wall_plaster", "wall_halftimber", "roof_slate", P[0], None, 0.5),
         ("wall_plaster", None, "roof_clay", P[3], C[1], 0.65)]
for i, (lo, up, rf, wt, rt, wear) in enumerate(specs):
    building("h%d" % i, (-34 + 17 * i, 0, 0), 11 if i % 2 else 9.5, 8.5 if i % 2 else 7.5, 6.0 if up else 5.6, lo, up, rf, wt, rt, wear,
             1 + (i % 2), openings=house_open[:3], darker=i % 2 == 1)
shot(sc, cam, co, "village_row_above", (0, 0.01, 95), (0, 0, 0), 30)
shot(sc, cam, co, "village_row_high", (-40, -70, 60), (0, 0, 2), 35)
clear()
# 3. a house with a barn, a shed and a garage
building("house", (-14, 4, 0), 10, 8, 6.0, "wall_plaster", "wall_halftimber", "roof_clay", P[2], C[0], 0.6, 2, openings=house_open)
building("barn", (2, 6, 0), 14, 9, 5.0, "wall_barn_boards", None, "roof_clay", None, C[3], 0.75,
         openings=[("door_barn", 0, None, 5.6, 0.0), ("vent_barn", 0, None, 2.0, 3.2), ("window_stable", 0, None, 10.5, 1.4)])
building("shed", (14, -2, 0), 5, 3.5, 2.6, "wall_planks_rough", None, "roof_corrugated", None, None, 0.7, roof_form="pent", plinth=False,
         openings=[("door_shed", 0, None, 1.0, -0.4)])
building("garage", (14, 7, 0), 3.2, 6, 2.5, "wall_concrete_block", None, "roof_felt", None, None, 0.6, roof_form="pent", plinth=False,
         openings=[("door_garage_metal", 0, None, 0.4, -0.4)])
shot(sc, cam, co, "village_outbuildings", (-6, -32, 9), (2, 3, 2.5), 26)
shot(sc, cam, co, "village_outbuildings_above", (0, 3, 80), (0, 3.01, 0), 32)


# ---- the roofs' test (the owner's verdict): a street of 12 x 8 m houses, clay and slate in their three variants and
# their tints, from treetop height and from 300 m; if a repeat can be seen, the roofs are not done
CL, SL = TINTS["roof_clay"]["palette"], TINTS["roof_slate"]["palette"]
street = [("roof_clay", CL[0], 0.0), ("roof_slate", SL[0], 0.0), ("roof_clay", CL[2], 10.5), ("roof_clay", CL[1], 21.0),
          ("roof_slate", SL[1], 10.5), ("roof_clay", CL[3], 5.0), ("roof_slate", SL[2], 21.0), ("roof_clay", CL[4], 15.0)]
for i, (rf, rt, ru) in enumerate(street):
    row, col_ = divmod(i, 4)
    building("t%d" % i, (300 + col_ * 16, row * 20, 0), 12, 8, 5.8, "wall_plaster", None, rf, P[i % len(P)], rt, 0.6,
             1 + i % 2, roof_u=ru, plinth_kind=("plinth_stone", "plinth_render", "plinth_tar")[i % 3])
shot(sc, cam, co, "roofs_treetop", (300 - 14, -26, 24), (318, 10, 4), 32)
shot(sc, cam, co, "roofs_close", (300 + 2, -12, 14), (306, 4, 7), 28)
shot(sc, cam, co, "roofs_300m", (324, -290, 300), (324, 10, 0), 50)
shot(sc, cam, co, "plinths_eye", (306, -9, 1.6), (318, 0, 0.6), 28)
