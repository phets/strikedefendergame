"""The strike game's landmark (a video game: 1985, Geisa): the parish church St. Philippus und Jakobus, built from its
measures onto the atlas (church_atlas.json) and written as a glTF binary with the nodes `near` and `middle`. Blender,
headless:

    blender -b --factory-startup -P assets/landmarks/geisa-church/tools/build_church.py -- <geisa-church dir> <out.glb>

The plan is the area package's ring (OpenStreetMap, way 135322425, © OpenStreetMap contributors, ODbL), given by
Rendering relative to its origin: one hall 24 by 15.5 m with a three-sided east end, the tower's 7.5 by 7.2 m base at
the west end, north of the axis. The heights are measured on photos (Wikimedia Commons; README.md names them), scaled
to the map's eaves (9.3 m over the ground at the origin):
- Michael Sander's south-east view: the ridge where it meets the tower 2.28 times the eaves (21.2 m); the tower's
  gallery 2.5 times (23.3 m); the clock storey 4.2 m over it; the cap and cross to about 34 m;
- Tilman2007's north view: the eaves level all round (the east end is no higher: the south-east view's perspective
  only made it look so), five bays, the stair turret.

Blender's frame: x east, y north, z up; the exporter turns it to glTF's +X east, +Y up, +Z south, Rendering's frame.
The origin is Rendering's (705.0, -4459.0 in its area frame, the ground 293.8 m), the church built in place.
"""
import bpy, bmesh, json, math, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
spec = json.load(open(os.path.join(DIR, "church_atlas.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
O = {o["name"]: o for o in spec["openings"]}
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- the measures (metres; x east, y north from Rendering's origin; its ring from the area package)
RING = [(13.0, -8.2), (-10.8, -7.8), (-10.8, -2.1), (-17.9, -2.1), (-17.6, 5.1), (-10.4, 4.7), (-10.4, 7.7), (13.4, 7.3),
        (13.4, 3.5), (14.2, 3.5), (17.6, 0.1), (17.6, -5.2)]                     # (for the record and the far node)
TX0, TX1, TY0, TY1 = -17.9, -10.4, -2.1, 5.1             # the tower's base: the ring's west block
NX0, NX1 = -10.6, 13.2                                   # the nave's west and east ends (the ring's, averaged)
YC, NHW = -0.25, 7.75                                    # the nave's axis and half-width (15.5 m)
EX = 17.6                                                # the polygonal east end's face
K = 0.93                                                 # the photos' heights scaled to the map's 9.3 m eaves
NAVE_EAVE, RIDGE = 9.3, 22.8 * K
TOWER_TOP, LANTERN_TOP = 25.0 * K, 29.5 * K
TCX, TCY = (TX0 + TX1) / 2, (TY0 + TY1) / 2
SKIRT = -0.5                                             # the walls go this far under the ground, for the slope
END = [(NX1, YC + NHW), (EX, YC + NHW * 0.42), (EX, YC - NHW * 0.42), (NX1, YC - NHW)]   # the three-sided east end


class Builder:
    """Faces with uvs from the atlas, cut where a strip repeats."""
    def __init__(self):
        self.bm = bmesh.new(); self.uv = self.bm.loops.layers.uv.new("UVMap")

    def face(self, pts, uvs):
        try:
            f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        except ValueError:
            return
        for l, uv in zip(f.loops, uvs):
            l[self.uv].uv = (uv[0], 1 - uv[1])

    def wall(self, origin, along, up, poly, strip, base=0.0):
        """A planar face: `poly` in its plane (s along, t up from origin), on a strip; u = s / tileWidth."""
        st = S[strip]; H = st["heightMetres"]; R = st["repeatMetres"]
        lo, hi = min(p[1] for p in poly), max(p[1] for p in poly)
        k = base + math.floor((lo - base) / R + 1e-9) * R
        while k < hi - 1e-9:
            part = clip(clip(poly, k, True), k + R, False)
            if len(part) >= 3:
                pts = [tuple(origin[i] + along[i] * s + up[i] * t for i in range(3)) for s, t in part]
                self.face(pts, [(s / st["tileWidthMetres"], st["v1"] - ((t - k) / H) * (st["v1"] - st["v0"])) for s, t in part])
            k += R

    def opening(self, name, origin, along, up, s0, t0, w=None, h=None, out=0.03):
        """An opening's quad `out` metres proud of its plane, its lower left at (s0, t0); its own size unless given."""
        o = O[name]; w = w or o["widthMetres"]; h = h or o["heightMetres"]
        n = cross(along, up)
        p = lambda s, t: tuple(origin[i] + along[i] * s + up[i] * t + n[i] * out for i in range(3))
        self.face([p(s0, t0), p(s0 + w, t0), p(s0 + w, t0 + h), p(s0, t0 + h)],
                  [(o["u0"], o["v1"]), (o["u1"], o["v1"]), (o["u1"], o["v0"]), (o["u0"], o["v0"])])

    def done(self, name):
        me = bpy.data.meshes.new(name); self.bm.normal_update(); self.bm.to_mesh(me); self.bm.free()
        return me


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


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def unit(v):
    l = math.sqrt(sum(c * c for c in v)) or 1
    return tuple(c / l for c in v)


UP = (0, 0, 1)


def side(b, p0, p1, z0, z1, strip, base=0.0, top=None):
    """A vertical wall from p0 to p1 (x, y), facing to the right of p0 -> p1 (out for an anticlockwise loop); its top
    straight at z1 or, if `top` is given, a gable rising to `top` (z) at its middle."""
    along = unit((p1[0] - p0[0], p1[1] - p0[1], 0)); L = math.dist(p0, p1)
    poly = [(0, z0), (L, z0), (L, z1), (0, z1)] if top is None else [(0, z0), (L, z0), (L, z1), (L / 2, top), (0, z1)]
    b.wall((p0[0], p0[1], 0), along, UP, poly, strip, base)


def banded_wall(b, p0, p1, top, detail=True):
    """A masonry wall: the plinth to 1 m, the rubble to the cornice, the cornice's 0.5 m under the eaves."""
    side(b, p0, p1, SKIRT, 1.0, "plinth", SKIRT)
    side(b, p0, p1, 1.0, top - 0.5 if detail else top, "rubble", 1.0)
    if detail:
        side(b, p0, p1, top - 0.5, top, "cornice", top - 0.5)


def opening_on(b, name, p0, p1, s_mid, z0, w=None, h=None):
    along = unit((p1[0] - p0[0], p1[1] - p0[1], 0))
    o = O[name]; w = w or o["widthMetres"]
    b.opening(name, (p0[0], p0[1], 0), along, UP, s_mid - w / 2, z0, w, h)


def roof_plane(b, e0, e1, r0, r1, strip="slate"):
    """A roof's plane from its eaves edge e0 -> e1 up to r1 <- r0 (r0 above e0's end): a quad (or a triangle when r0 and
    r1 meet), v up the slope from the eaves."""
    along = unit(tuple(e1[i] - e0[i] for i in range(3)))
    mid_e = tuple((e0[i] + e1[i]) / 2 for i in range(3)); mid_r = tuple((r0[i] + r1[i]) / 2 for i in range(3))
    d = tuple(mid_r[i] - mid_e[i] for i in range(3))
    dot = sum(d[i] * along[i] for i in range(3))
    up = unit(tuple(d[i] - along[i] * dot for i in range(3)))
    st = lambda p: (sum((p[i] - e0[i]) * along[i] for i in range(3)), sum((p[i] - e0[i]) * up[i] for i in range(3)))
    poly = [st(e0), st(e1), st(r1)] + ([] if math.dist(r0, r1) < 1e-6 else [st(r0)])
    b.wall(e0, along, up, poly, strip, 0.0)


def buttress(b, foot, outward, along, width, depth, height, step=None):
    """A stepped buttress against a wall: `foot` its middle on the wall's line, out along `outward`; red ashlar; its
    top sloping back to the wall; a step at `step` where it narrows to two-thirds."""
    ox, oy = outward[0], outward[1]
    ax, ay = along[0], along[1]
    tiers = [(0.0, step or height, depth)] + ([(step, height, depth * 0.66)] if step else [])
    for z0, z1, d in tiers:
        c = [(foot[0] - ax * width / 2, foot[1] - ay * width / 2), (foot[0] - ax * width / 2 + ox * d, foot[1] - ay * width / 2 + oy * d),
             (foot[0] + ax * width / 2 + ox * d, foot[1] + ay * width / 2 + oy * d), (foot[0] + ax * width / 2, foot[1] + ay * width / 2)]
        for p0, p1 in ((c[0], c[1]), (c[1], c[2]), (c[2], c[3])):
            side(b, p0, p1, z0 + (SKIRT if z0 == 0 else 0), z1, "ashlar", 0.0)
        # its top, sloping from the wall (z1 + d) down to its face (z1)
        roof_plane(b, (c[1][0], c[1][1], z1), (c[2][0], c[2][1], z1), (c[0][0], c[0][1], z1 + d * 0.8), (c[3][0], c[3][1], z1 + d * 0.8), "ashlar")


def church(detail):
    """The church at the `near` level (detail) or the `middle` (its masses and openings)."""
    b = Builder()
    sw, se, ne, nw = (NX0, YC - NHW), (NX1, YC - NHW), (NX1, YC + NHW), (NX0, YC + NHW)
    # -- the hall: the south wall, the east end's three faces, the north wall; the west wall either side of the tower
    loop = [sw, se, END[3], END[2], END[1], END[0], ne, nw]
    for i in range(len(loop) - 1):
        if math.dist(loop[i], loop[i + 1]) > 1e-6:
            banded_wall(b, loop[i], loop[i + 1], NAVE_EAVE, detail)
    banded_wall(b, nw, (NX0, TY1), NAVE_EAVE, detail); banded_wall(b, (NX0, TY0), sw, NAVE_EAVE, detail)
    side(b, nw, sw, NAVE_EAVE, NAVE_EAVE, "rubble", NAVE_EAVE, top=RIDGE)
    # -- the roof: two long planes to the ridge, hipped over the east end to the ridge's end at NX1
    o = 0.3                                                                            # the eaves' overhang
    for s_ in (-1, 1):
        e0, e1 = (NX0 - 0.1, YC + s_ * (NHW + o), NAVE_EAVE - 0.2), (NX1, YC + s_ * (NHW + o), NAVE_EAVE - 0.2)
        r0, r1 = (NX0 - 0.1, YC, RIDGE), (NX1, YC, RIDGE)
        if s_ < 0:
            roof_plane(b, e0, e1, r0, r1)
        else:
            roof_plane(b, e1, e0, r1, r0)
    apex = (NX1, YC, RIDGE)
    grow = lambda p: (NX1 + (p[0] - NX1) * (1 + o / NHW), YC + (p[1] - YC) * (1 + o / NHW), NAVE_EAVE - 0.2)
    for i in range(3):                                                                 # the end's hipped facets
        roof_plane(b, grow(END[3 - i]), grow(END[2 - i]), apex, apex)
    if detail:                                                                         # small dormers on both slopes
        pitch = math.atan2(RIDGE - NAVE_EAVE, NHW)
        for s_ in (-1, 1):
            for k in range(5):
                x = NX0 + 3.0 + 4.6 * k
                for frac in ((0.3, 0.62) if k % 2 == 0 else (0.45,)):
                    d = NHW * (1 - frac)
                    zr = NAVE_EAVE + (NHW - d) * math.tan(pitch) + 0.05
                    y = YC + s_ * (d + 0.06)
                    p0, p1 = (x - 0.35, y), (x + 0.35, y)
                    if s_ > 0:
                        p0, p1 = p1, p0
                    side(b, p0, p1, zr, zr + 0.35, "slate_fine", zr)                # its little upright face
    # -- the tower: rubble to its gallery, red quoins, the gallery's floor and balustrade
    tw = [(TX0, TY0), (TX1, TY0), (TX1, TY1), (TX0, TY1)]
    for i in range(4):
        p0, p1 = tw[i], tw[(i + 1) % 4]
        side(b, p0, p1, SKIRT, 1.0, "plinth", SKIRT); side(b, p0, p1, 1.0, TOWER_TOP, "rubble", 1.0)
        if detail:
            Lq = math.dist(p0, p1); along = unit((p1[0] - p0[0], p1[1] - p0[1], 0)); n = cross(along, UP)
            for s0 in (0.0, Lq - 0.6):
                o2 = (p0[0] + n[0] * 0.02, p0[1] + n[1] * 0.02, 0)
                b.wall(o2, along, UP, [(s0, 1.0), (s0 + 0.6, 1.0), (s0 + 0.6, TOWER_TOP), (s0, TOWER_TOP)], "ashlar", 1.0)
    b.wall((TX0, TY0, TOWER_TOP), (1, 0, 0), (0, 1, 0), [(0, 0), (TX1 - TX0, 0), (TX1 - TX0, TY1 - TY0), (0, TY1 - TY0)], "plinth")
    for i in range(4):
        p0, p1 = tw[i], tw[(i + 1) % 4]
        side(b, p0, p1, TOWER_TOP, TOWER_TOP + 0.95, "balustrade", TOWER_TOP)
        if detail:
            side(b, (p1[0] + (TCX - p1[0]) * 0.06, p1[1] + (TCY - p1[1]) * 0.06), (p0[0] + (TCX - p0[0]) * 0.06, p0[1] + (TCY - p0[1]) * 0.06),
                 TOWER_TOP, TOWER_TOP + 0.95, "balustrade", TOWER_TOP)
    for i in range(4):
        p0, p1 = tw[i], tw[(i + 1) % 4]; Lt = math.dist(p0, p1)
        opening_on(b, "louvres", p0, p1, Lt / 2, TOWER_TOP - 5.0)
        if i in (0, 3):
            opening_on(b, "window_small", p0, p1, Lt / 2, TOWER_TOP * 0.52)
    # -- the clock storey and its cornice; the cap, the small lantern, the ball and the cross
    R = 2.6 / math.cos(math.pi / 8)
    octo = [(TCX + R * math.cos(math.pi / 8 + k * math.pi / 4), TCY + R * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    for k in range(8):
        p0, p1 = octo[k], octo[(k + 1) % 8]; Lo = math.dist(p0, p1)
        along = unit((p1[0] - p0[0], p1[1] - p0[1], 0))
        b.opening("lantern_clock" if k % 2 == 0 else "lantern_plain", (p0[0], p0[1], 0), along, UP, 0, TOWER_TOP, Lo, LANTERN_TOP - TOWER_TOP, out=0.0)
        side(b, p0, p1, LANTERN_TOP, LANTERN_TOP + 0.4, "cornice", LANTERN_TOP)
    sides = 12 if detail else 6
    prof = [(R + 0.15, LANTERN_TOP + 0.4), (R + 0.45, LANTERN_TOP + 0.95), (R + 0.3, LANTERN_TOP + 1.7), (R - 0.4, LANTERN_TOP + 2.4),
            (1.2, LANTERN_TOP + 3.05), (0.6, LANTERN_TOP + 3.45)]
    if not detail:
        prof = [prof[0], prof[2], prof[4], prof[5]]
    ang = [math.pi / sides + k * 2 * math.pi / sides for k in range(sides)]
    for j in range(len(prof) - 1):
        (ra, za), (rb, zb) = prof[j], prof[j + 1]
        for k in range(sides):
            a0, a1 = ang[k], ang[(k + 1) % sides]
            roof_plane(b, (TCX + ra * math.cos(a0), TCY + ra * math.sin(a0), za), (TCX + ra * math.cos(a1), TCY + ra * math.sin(a1), za),
                       (TCX + rb * math.cos(a0), TCY + rb * math.sin(a0), zb), (TCX + rb * math.cos(a1), TCY + rb * math.sin(a1), zb), "slate_fine")
    z = LANTERN_TOP + 3.45
    small = [(TCX + 0.55 * math.cos(a), TCY + 0.55 * math.sin(a)) for a in ang]
    for k in range(sides):
        p0, p1 = small[k], small[(k + 1) % sides]
        side(b, p0, p1, z, z + 0.85, "balustrade" if detail else "ashlar", z)
        roof_plane(b, (p0[0], p0[1], z + 0.85), (p1[0], p1[1], z + 0.85), (TCX, TCY, z + 1.6), (TCX, TCY, z + 1.6), "slate_fine")
    if detail:
        for p0, p1, z0, z1 in (((TCX - 0.05, TCY), (TCX + 0.05, TCY), z + 1.6, z + 3.2), ((TCX - 0.33, TCY), (TCX + 0.33, TCY), z + 2.55, z + 2.7)):
            side(b, p0, p1, z0, z1, "slate_fine", z0); side(b, p1, p0, z0, z1, "slate_fine", z0)
    # -- five bays: the south portal in the westmost, windows in the rest and along the north; the east end's three
    L = NX1 - NX0
    for k in range(5):
        s_mid = L * (k + 0.5) / 5
        opening_on(b, "portal" if k == 0 else "window_nave", sw, se, s_mid, 0.0 if k == 0 else 2.4)
        if k != 0:                                                                     # the turret stands in the north's westmost bay
            opening_on(b, "window_nave", ne, nw, L - s_mid, 2.4)
    for i in range(3):
        p0, p1 = END[3 - i], END[2 - i]; Lf = math.dist(p0, p1)
        opening_on(b, "window_choir", p0, p1, Lf / 2, 2.4, w=1.9, h=6.6)
    # -- the buttresses (near only): at the bays' divisions and the east end's corners; the stair turret
    if detail:
        for k in range(1, 5):
            x = NX0 + L * k / 5
            buttress(b, (x, YC - NHW), (0, -1, 0), (1, 0, 0), 1.0, 1.3, 7.4, 3.7)
            buttress(b, (x, YC + NHW), (0, 1, 0), (-1, 0, 0), 1.0, 1.3, 7.4, 3.7)
        for p in END:
            out = unit((p[0] - NX1 + 0.01, p[1] - YC, 0))
            buttress(b, p, out, (-out[1], out[0], 0), 1.0, 1.3, 7.4, 3.7)
        tc, tr = (NX0 + 2.4, YC + NHW + 0.6), 1.3
        tp = [(tc[0] + tr * math.cos(k * math.pi / 4), tc[1] + tr * math.sin(k * math.pi / 4)) for k in range(8)]
        for k in range(8):
            p0, p1 = tp[k], tp[(k + 1) % 8]
            side(b, p0, p1, SKIRT, 6.5, "rubble", 1.0)
            roof_plane(b, (p0[0], p0[1], 6.5), (p1[0], p1[1], 6.5), (tc[0], tc[1], 9.3), (tc[0], tc[1], 9.3))
    return b


def far():
    """The church seen from kilometres off: the hall's walls and roof, the tower, the clock storey and its cap."""
    b = Builder()
    sw, se, ne, nw = (NX0, YC - NHW), (NX1, YC - NHW), (NX1, YC + NHW), (NX0, YC + NHW)
    loop = [sw, se, END[3], END[2], END[1], END[0], ne, nw, sw]
    for i in range(len(loop) - 1):
        if math.dist(loop[i], loop[i + 1]) > 1e-6:
            side(b, loop[i], loop[i + 1], SKIRT, NAVE_EAVE, "rubble", 1.0)
    for s_ in (-1, 1):
        e0, e1 = (NX0, YC + s_ * NHW, NAVE_EAVE), (NX1, YC + s_ * NHW, NAVE_EAVE)
        if s_ < 0:
            roof_plane(b, e0, e1, (NX0, YC, RIDGE), (NX1, YC, RIDGE))
        else:
            roof_plane(b, e1, e0, (NX1, YC, RIDGE), (NX0, YC, RIDGE))
    for i in range(3):
        p0, p1 = END[3 - i], END[2 - i]
        roof_plane(b, (p0[0], p0[1], NAVE_EAVE), (p1[0], p1[1], NAVE_EAVE), (NX1, YC, RIDGE), (NX1, YC, RIDGE))
    tw = [(TX0, TY0), (TX1, TY0), (TX1, TY1), (TX0, TY1)]
    for i in range(4):
        side(b, tw[i], tw[(i + 1) % 4], SKIRT, TOWER_TOP + 0.95, "rubble", 1.0)
    R = 2.6 / math.cos(math.pi / 8)
    octo = [(TCX + R * math.cos(math.pi / 8 + k * math.pi / 4), TCY + R * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    for k in range(8):
        p0, p1 = octo[k], octo[(k + 1) % 8]
        b.opening("lantern_plain", (p0[0], p0[1], 0), unit((p1[0] - p0[0], p1[1] - p0[1], 0)), UP, 0, TOWER_TOP + 0.95, math.dist(p0, p1),
                  LANTERN_TOP - TOWER_TOP - 0.95, out=0.0)
        roof_plane(b, (p0[0], p0[1], LANTERN_TOP), (p1[0], p1[1], LANTERN_TOP), (TCX, TCY, LANTERN_TOP + 5.0), (TCX, TCY, LANTERN_TOP + 5.0), "slate_fine")
    return b


near = church(True).done("near"); middle = church(False).done("middle"); farm = far().done("far")
mat = bpy.data.materials.new("church"); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes["Principled BSDF"]


def img(f, colour):
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(os.path.join(DIR, f))
    t.image.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return t


ta = img("church_albedo.png", True); nt.links.new(ta.outputs["Color"], bsdf.inputs["Base Color"])
to = img("church_orm.png", False); sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(to.outputs["Color"], sep.inputs["Color"])
nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"]); nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
tn = img("church_normal.png", False); nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tn.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
info = {"length": round(EX - TX0, 2), "depth": 15.9, "height": round(LANTERN_TOP + 3.45 + 3.2, 2), "osm": 135322425, "areaX": 705.0, "areaY": -4459.0, "ground": 293.8}
for me in (near, middle, farm):
    me.materials.append(mat)
    ob = bpy.data.objects.new(me.name, me); bpy.context.scene.collection.objects.link(ob)
    for k, v in info.items():
        ob[k] = v
    ob["triangles"] = sum(len(p.vertices) - 2 for p in me.polygons)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_image_format="AUTO")


def externalise(path):
    """The GLB's images named as the atlas's files beside it, not carried (as the sample house's)."""
    import struct
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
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
    open(path, "wb").write(out)


externalise(OUT)
print("near", sum(len(p.vertices) - 2 for p in near.polygons), "middle", sum(len(p.vertices) - 2 for p in middle.polygons), "far", sum(len(p.vertices) - 2 for p in farm.polygons))
