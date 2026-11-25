"""The strike game's landmark (a video game: 1985, Geisa): the parish church St. Philippus und Jakobus, built from its
measures onto the atlas (church_atlas.json) and written as a glTF binary with the nodes `near` and `middle`. Blender,
headless:

    blender -b --factory-startup -P assets/landmarks/geisa-church/tools/build_church.py -- <geisa-church dir> <out.glb>

The plan is OpenStreetMap's (way 135322425, © OpenStreetMap contributors, ODbL): 35.4 m from the tower's west face to
the choir's east end, the nave 15.9 m wide, the tower 7.3 by 6.9 m, standing north of the axis. The heights and the
parts are measured on photos (Wikimedia Commons; README.md names them):
- Michael Sander's south-east view, scaled by the nave's eaves: the nave's walls 10 m, its roof's ridge 22.8 m where it
  meets the tower; the tower's gallery at 25 m; the clock storey about 4.5 m over it, the cap and spire to about 36 m;
- Tilman2007's north view: the choir's walls higher than the nave's (13 m), a five-sided end, the stair turret.
The choir's width (11.6 m) and the nave's length (14 m) are read from those views, as OSM's ring is coarse there.

Blender's frame: x east, y north, z up (the exporter turns it to glTF's +Y up). The origin on the ground at the
middle of OSM's footprint, Point Alpha's frame (1,489.4 m east, -524.6 m north): extras `frameX`, `frameY`.
"""
import bpy, bmesh, json, math, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
spec = json.load(open(os.path.join(DIR, "church_atlas.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
O = {o["name"]: o for o in spec["openings"]}
bpy.ops.wm.read_factory_settings(use_empty=True)

# ---- the measures (metres; x east, y north from the footprint's middle)
TX0, TX1, TY0, TY1 = -17.7, -10.4, -1.75, 5.15          # the tower (OSM)
NX0, NX1, NHW = -10.4, 3.6, 7.95                         # the nave: west and east ends, half-width
CX1, CHW = 11.9, 5.8                                     # the choir: its straight part's east end, half-width
NAVE_EAVE, CHOIR_EAVE, RIDGE = 10.0, 13.0, 22.8
TOWER_TOP, LANTERN_TOP = 25.0, 29.5
TCX, TCY = (TX0 + TX1) / 2, (TY0 + TY1) / 2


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
    side(b, p0, p1, -0.3, 1.0, "plinth", -0.3)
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
            side(b, p0, p1, z0 - (0.3 if z0 == 0 else 0), z1, "ashlar", 0.0)
        # its top, sloping from the wall (z1 + d) down to its face (z1)
        roof_plane(b, (c[1][0], c[1][1], z1), (c[2][0], c[2][1], z1), (c[0][0], c[0][1], z1 + d * 0.8), (c[3][0], c[3][1], z1 + d * 0.8), "ashlar")


def church(detail):
    b = Builder()
    # -- the nave: south, east (outside the choir), north and west (outside the tower) walls; gables
    sw, se, ne, nw = (NX0, -NHW), (NX1, -NHW), (NX1, NHW), (NX0, NHW)
    banded_wall(b, sw, se, NAVE_EAVE, detail); banded_wall(b, ne, nw, NAVE_EAVE, detail)
    banded_wall(b, se, (NX1, -CHW), NAVE_EAVE, detail); banded_wall(b, (NX1, CHW), ne, NAVE_EAVE, detail)
    banded_wall(b, nw, (NX0, TY1), NAVE_EAVE, detail); banded_wall(b, (NX0, TY0), sw, NAVE_EAVE, detail)
    side(b, se, ne, NAVE_EAVE, NAVE_EAVE, "rubble", NAVE_EAVE, top=RIDGE)            # the east gable
    side(b, nw, sw, NAVE_EAVE, NAVE_EAVE, "rubble", NAVE_EAVE, top=RIDGE)            # the west gable (behind the tower)
    for s_ in (-1, 1):                                                                 # the nave's roof
        e0, e1 = (NX0 - 0.1, s_ * (NHW + 0.3), NAVE_EAVE - 0.2), (NX1, s_ * (NHW + 0.3), NAVE_EAVE - 0.2)
        r0, r1 = (NX0 - 0.1, 0, RIDGE), (NX1, 0, RIDGE)
        if s_ < 0:
            roof_plane(b, e0, e1, r0, r1)
        else:
            roof_plane(b, e1, e0, r1, r0)
    # -- the choir: its straight sides, then a five-sided end round (CX1, 0)
    ring = [(NX1, -CHW), (CX1, -CHW)] + [(CX1 + CHW * math.cos(math.radians(a)), CHW * math.sin(math.radians(a))) for a in (-45, 0, 45)] + [(CX1, CHW), (NX1, CHW)]
    for i in range(len(ring) - 1):
        banded_wall(b, ring[i], ring[i + 1], CHOIR_EAVE, detail)
    apex = (CX1, 0, RIDGE)
    for s_ in (-1, 1):                                                                 # the choir's straight roof
        e0, e1 = (NX1, s_ * (CHW + 0.3), CHOIR_EAVE - 0.2), (CX1, s_ * (CHW + 0.3), CHOIR_EAVE - 0.2)
        if s_ < 0:
            roof_plane(b, e0, e1, (NX1, 0, RIDGE), apex)
        else:
            roof_plane(b, e1, e0, apex, (NX1, 0, RIDGE))
    for i in range(1, len(ring) - 2):                                                  # the end's hipped facets
        p0, p1 = ring[i], ring[i + 1]
        g = lambda p: (CX1 + (p[0] - CX1) * (CHW + 0.3) / CHW, p[1] * (CHW + 0.3) / CHW, CHOIR_EAVE - 0.2)
        roof_plane(b, g(p0), g(p1), apex, apex)
    # -- the tower: four walls of rubble to its gallery, red corner quoins, the gallery's floor and balustrade
    tw = [(TX0, TY0), (TX1, TY0), (TX1, TY1), (TX0, TY1)]
    for i in range(4):
        p0, p1 = tw[i], tw[(i + 1) % 4]
        side(b, p0, p1, -0.3, 1.0, "plinth", -0.3); side(b, p0, p1, 1.0, TOWER_TOP, "rubble", 1.0)
        if detail:                                                                       # quoins: an ashlar band at each end
            L = math.dist(p0, p1); along = unit((p1[0] - p0[0], p1[1] - p0[1], 0)); n = cross(along, UP)
            for s0 in (0.0, L - 0.6):
                o = (p0[0] + n[0] * 0.02, p0[1] + n[1] * 0.02, 0)
                b.wall(o, along, UP, [(s0, 1.0), (s0 + 0.6, 1.0), (s0 + 0.6, TOWER_TOP), (s0, TOWER_TOP)], "ashlar", 1.0)
    b.wall((TX0, TY0, TOWER_TOP), (1, 0, 0), (0, 1, 0), [(0, 0), (TX1 - TX0, 0), (TX1 - TX0, TY1 - TY0), (0, TY1 - TY0)], "plinth")
    for i in range(4):                                                                   # the balustrade: out, in, top
        p0, p1 = tw[i], tw[(i + 1) % 4]
        side(b, p0, p1, TOWER_TOP, TOWER_TOP + 1.0, "balustrade", TOWER_TOP)
        if detail:
            side(b, (p1[0] + (TCX - p1[0]) * 0.06, p1[1] + (TCY - p1[1]) * 0.06), (p0[0] + (TCX - p0[0]) * 0.06, p0[1] + (TCY - p0[1]) * 0.06),
                 TOWER_TOP, TOWER_TOP + 1.0, "balustrade", TOWER_TOP)
    # the tower's openings: twin louvres high on each face, a small window lower on the south and west
    for i in range(4):
        p0, p1 = tw[i], tw[(i + 1) % 4]; L = math.dist(p0, p1)
        opening_on(b, "louvres", p0, p1, L / 2, 20.0)
        if i in (0, 3):
            opening_on(b, "window_small", p0, p1, L / 2, 13.0)
    # -- the clock storey: an octagon on the gallery, a clock on its four main faces; its cornice
    rf = 2.6; R = rf / math.cos(math.pi / 8)
    octo = [(TCX + R * math.cos(math.pi / 8 + k * math.pi / 4), TCY + R * math.sin(math.pi / 8 + k * math.pi / 4)) for k in range(8)]
    for k in range(8):
        p0, p1 = octo[k], octo[(k + 1) % 8]; L = math.dist(p0, p1)
        along = unit((p1[0] - p0[0], p1[1] - p0[1], 0))
        b.opening("lantern_clock" if k % 2 == 0 else "lantern_plain", (p0[0], p0[1], 0), along, UP, 0, TOWER_TOP, L, LANTERN_TOP - TOWER_TOP, out=0.0)
        side(b, p0, p1, LANTERN_TOP, LANTERN_TOP + 0.4, "cornice", LANTERN_TOP)
    # -- the cap: a bell of slate on eight (detail) or six sides, a small lantern, a ball and a cross
    sides = 8 if detail else 6
    prof = [(R + 0.15, LANTERN_TOP + 0.4), (R + 0.45, LANTERN_TOP + 1.0), (R + 0.3, LANTERN_TOP + 1.8), (R - 0.4, LANTERN_TOP + 2.6),
            (1.2, LANTERN_TOP + 3.3), (0.6, LANTERN_TOP + 3.7)]
    if not detail:
        prof = [prof[0], prof[2], prof[4], prof[5]]
    ang = [math.pi / sides + k * 2 * math.pi / sides for k in range(sides)]
    for j in range(len(prof) - 1):
        (ra, za), (rb, zb) = prof[j], prof[j + 1]
        for k in range(sides):
            a0, a1 = ang[k], ang[(k + 1) % sides]
            e0 = (TCX + ra * math.cos(a0), TCY + ra * math.sin(a0), za); e1 = (TCX + ra * math.cos(a1), TCY + ra * math.sin(a1), za)
            r0 = (TCX + rb * math.cos(a0), TCY + rb * math.sin(a0), zb); r1 = (TCX + rb * math.cos(a1), TCY + rb * math.sin(a1), zb)
            roof_plane(b, e0, e1, r0, r1, "slate_fine")
    z = LANTERN_TOP + 3.7
    small = [(TCX + 0.6 * math.cos(a), TCY + 0.6 * math.sin(a)) for a in ang]
    for k in range(sides):                                                               # the small lantern, then its cap
        p0, p1 = small[k], small[(k + 1) % sides]
        side(b, p0, p1, z, z + 0.9, "ashlar" if not detail else "balustrade", z)
        e0, e1 = (p0[0], p0[1], z + 0.9), (p1[0], p1[1], z + 0.9)
        roof_plane(b, e0, e1, (TCX, TCY, z + 1.7), (TCX, TCY, z + 1.7), "slate_fine")
    if detail:                                                                           # the spire's rod and its cross
        for p0, p1, z0, z1 in (((TCX - 0.05, TCY), (TCX + 0.05, TCY), z + 1.7, z + 3.4), ((TCX - 0.35, TCY), (TCX + 0.35, TCY), z + 2.7, z + 2.85)):
            side(b, p0, p1, z0, z1, "slate_fine", z0); side(b, p1, p0, z0, z1, "slate_fine", z0)
    # -- the nave's windows and the south portal; the choir's windows
    bays = [NX0 + (NX1 - NX0) * (k + 0.5) / 3 for k in range(3)]
    for k, x in enumerate(bays):
        s_mid = x - NX0
        if k == 0:
            opening_on(b, "portal", sw, se, s_mid, 0.0)
        else:
            opening_on(b, "window_nave", sw, se, s_mid, 2.5)
        opening_on(b, "window_nave", ne, nw, (NX1 - NX0) - s_mid, 2.5)
    for i in range(1, len(ring) - 1):
        p0, p1 = ring[i], ring[i + 1]; L = math.dist(p0, p1)
        opening_on(b, "window_choir", p0, p1, L / 2, 3.0, w=min(2.0, L - 1.2))
    opening_on(b, "window_choir", ring[0], ring[1], (CX1 - NX1) / 2, 3.0)
    # -- the buttresses (near only): the nave's between its bays, the choir's at its corners
    if detail:
        for x in (NX0 + (NX1 - NX0) / 3, NX0 + 2 * (NX1 - NX0) / 3):
            buttress(b, (x, -NHW), (0, -1, 0), (1, 0, 0), 1.0, 1.4, 8.0, 4.0)
            buttress(b, (x, NHW), (0, 1, 0), (-1, 0, 0), 1.0, 1.4, 8.0, 4.0)
        for i in range(1, len(ring) - 1):
            p = ring[i]
            out = unit((p[0] - CX1, p[1], 0)) if p[0] >= CX1 - 1e-6 else (0, -1 if p[1] < 0 else 1, 0)
            along = (-out[1], out[0], 0)
            buttress(b, p, out, along, 1.0, 1.4, 11.0, 5.5)
        # the stair turret on the north side: eight sides, a cone of slate
        tc, tr = (NX0 + 2.6, NHW + 0.6), 1.3
        tp = [(tc[0] + tr * math.cos(k * math.pi / 4), tc[1] + tr * math.sin(k * math.pi / 4)) for k in range(8)]
        for k in range(8):
            p0, p1 = tp[k], tp[(k + 1) % 8]
            side(b, p0, p1, -0.3, 7.0, "rubble", 1.0)
            roof_plane(b, (p0[0], p0[1], 7.0), (p1[0], p1[1], 7.0), (tc[0], tc[1], 10.0), (tc[0], tc[1], 10.0))
    return b


near = church(True).done("near"); middle = church(False).done("middle")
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
info = {"length": 35.4, "depth": 15.9, "height": round(LANTERN_TOP + 3.7 + 3.4, 2), "osm": 135322425, "frameX": 1489.4, "frameY": -524.6}
for me in (near, middle):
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
print("near", sum(len(p.vertices) - 2 for p in near.polygons), "middle", sum(len(p.vertices) - 2 for p in middle.polygons))
