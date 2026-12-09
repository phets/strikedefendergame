"""In the strike video game: an adopted tank's tracks made to run and its middle level made whole (adopt.json
"runningGear"), a step after adopt_ground.py on the packed copy it wrote.

- **The tracks:** the source's own belts, one mesh a side with modelled grousers, are cut out of the near hull and each
  replaced, on the near and middle levels, by a belt of the T-72's kind (assets/vehicles/t72/tools/build_t72.py
  `track`): a band round the source belt's own outline, every face whole links on one fixed tile, v along the belt, as
  the nodes `tracks_L` and `tracks_R`, so the game's shader scrolls its links as it drives
  (src/render/units/trackScroll.ts). The far level keeps the source's belts (they are blocks there).
- **The middle level:** made again from the near one (`simplified`), since adopt_ground.py's collapse straight from the
  source tore the hull's thin plates apart.

The paint is not baked again: the tiles are the T-72's, copied into the vehicle's own set at the same v
(track_tiles.py), and every other face keeps the near level's uv. The source file stays untouched. Blender, headless:

    blender -b --factory-startup -P assets/vehicles/tools/running_gear.py -- <adopt.json> <absolute out dir>

adopt.json "runningGear": {"belts": [source belt meshes], "width": m, "thick": m, "link": m (the pitch),
"cut": m (a near hull face is the belt's when its every corner lies this near the source belt), "middle": {"nodes":
{node: triangles}, "minPart": m, "wheelSides": n} (the middle level made again from the near one: `simplified`),
"tiles": {"track_outer"|"track_inner"|"track_edge": [x, y, w, h] texels in the 2048 set}}.
"""
import bpy, bmesh, math, os, sys, json, struct
from mathutils import Matrix, Vector, geometry
from mathutils.bvhtree import BVHTree

a = sys.argv[sys.argv.index("--") + 1:]
CFG_PATH, OUT = a[0], a[1]
CFG = json.load(open(CFG_PATH, encoding="utf-8"))
NAME, GEAR = CFG["id"], CFG["runningGear"]
SIZE = 2048
GLB = os.path.join(OUT, NAME + ".glb")


def ruv(rect, s, t):
    """A point in a fixed rectangle as Blender's uv: s across it (0 left), t up it (0 its bottom edge)."""
    x, y, w, h = rect
    return ((x + s * w) / SIZE, 1 - (y + h - t * h) / SIZE)


# ---------------------------------------------------------------- the source's belts, in the game's frame (as adopt_ground.py)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(CFG_PATH), CFG["source"]))
SRC = list(bpy.context.scene.objects)
BY_NAME = {o.name: o for o in SRC}
out_ = set()
for nm in CFG.get("hide", []):
    for o in [BY_NAME[nm]] + list(BY_NAME[nm].children_recursive):
        out_.add(o.name)
bpy.context.view_layer.update()
MESHES = [o for o in SRC if o.type == "MESH" and o.name not in out_]
TURNS = {"-z": 0.0, "+z": math.pi, "+x": math.pi / 2, "-x": -math.pi / 2}
turn = Matrix.Rotation(TURNS[CFG.get("nose", "-z")], 4, "Z")
pts = [turn @ o.matrix_world @ Vector(c) for o in MESHES for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
S_ = CFG["length"] / max(hi.x - lo.x, hi.y - lo.y)
cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
if "centre" in CFG:
    cx, cy = CFG["centre"]
W = Matrix.Translation((-cx * S_, -cy * S_, -lo.z * S_)) @ Matrix.Scale(S_, 4) @ turn
BELTS = []                                                            # (side, vertices, BVH of its faces)
for nm in GEAR["belts"]:
    o = BY_NAME[nm]; mw = W @ o.matrix_world
    vs = [mw @ v.co for v in o.data.vertices]
    polys = [list(p.vertices) for p in o.data.polygons]
    side = 1 if sum(v.x for v in vs) > 0 else -1
    BELTS.append((side, vs, BVHTree.FromPolygons(vs, polys)))
for o in SRC:
    bpy.data.objects.remove(o, do_unlink=True)


def outline(vs):
    """The belt's outline seen from the side, (y, z): the convex hull of its vertices, counter-clockwise from +X."""
    p_ = sorted({(round(v.y, 4), round(v.z, 4)) for v in vs})

    def cross(o, a_, b_):
        return (a_[0] - o[0]) * (b_[1] - o[1]) - (a_[1] - o[1]) * (b_[0] - o[0])
    lower, upper = [], []
    for p in p_:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(p_):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def centre_line(hull, thick):
    """The outline moved in by half the belt's thickness (each corner along its two edges' inward normals)."""
    n = len(hull); out = []
    for i in range(n):
        p0, p1, p2 = hull[i - 1], hull[i], hull[(i + 1) % n]
        nrm = []
        for a_, b_ in ((p0, p1), (p1, p2)):
            ty, tz = b_[0] - a_[0], b_[1] - a_[1]; l = math.hypot(ty, tz) or 1.0
            nrm.append((-tz / l, ty / l))                              # left of the way round: inward (counter-clockwise)
        ny, nz = nrm[0][0] + nrm[1][0], nrm[0][1] + nrm[1][1]; l = math.hypot(ny, nz) or 1.0
        k = (thick / 2) / max(0.3, (ny / l) * nrm[0][0] + (nz / l) * nrm[0][1])
        out.append((p1[0] + ny / l * k, p1[1] + nz / l * k))
    return out


def walk(hull, step):
    """The closed path walked in whole steps of about `step` metres: the points, the total length."""
    seg = [math.dist(hull[i], hull[(i + 1) % len(hull)]) for i in range(len(hull))]
    total = sum(seg); n = max(8, round(total / step)); out = []
    for k in range(n):
        d = total * k / n; i = 0
        while d > seg[i]:
            d -= seg[i]; i += 1
        p0, p1 = hull[i], hull[(i + 1) % len(hull)]; t = d / seg[i]
        out.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
    return out, total


def belt_mesh(side, vs, links_a_face, detail):
    """The T-72's band (build_t72.py `track`) round this belt's outline, in the track node's frame (its origin on the
    belt's middle line, x across): each face `links_a_face` links long, mapped on its fixed tile, v along the belt."""
    T, hw = GEAR["thick"], GEAR["width"] / 2
    xs = sorted(v.x for v in vs); xc = xs[len(xs) // 2]
    xc = (xs[int(len(xs) * 0.05)] + xs[int(len(xs) * 0.95)]) / 2
    path0 = centre_line(outline(vs), T)
    total = walk(path0, GEAR["link"])[1]
    links = round(total / GEAR["link"])
    path, total = walk(path0, total / (links / links_a_face))
    n = len(path)
    nor = []
    for i in range(n):
        p0, p1 = path[i - 1], path[(i + 1) % n]
        ty, tz = p1[0] - p0[0], p1[1] - p0[1]; l = math.hypot(ty, tz)
        nor.append((tz / l, -ty / l))
    out = [(p[0] + m[0] * T / 2, p[1] + m[1] * T / 2) for p, m in zip(path, nor)]
    inn = [(p[0] - m[0] * T / 2, p[1] - m[1] * T / 2) for p, m in zip(path, nor)]
    xo, xi = side * hw, -side * hw
    bm = bmesh.new(); auv = bm.loops.layers.uv.new("UVMap")
    R = lambda r: [ruv(GEAR["tiles"][r], 0, 0), ruv(GEAR["tiles"][r], 1, 0), ruv(GEAR["tiles"][r], 1, 1), ruv(GEAR["tiles"][r], 0, 1)]

    def poly(p_, uv_, away):
        nx = ny = nz = 0.0
        for i in range(len(p_)):
            (x0, y0, z0), (x1, y1, z1) = p_[i], p_[(i + 1) % len(p_)]
            nx += (y0 - y1) * (z0 + z1); ny += (z0 - z1) * (x0 + x1); nz += (x0 - x1) * (y0 + y1)
        c = [sum(p[k] for p in p_) / len(p_) for k in range(3)]
        if nx * (c[0] - away[0]) + ny * (c[1] - away[1]) + nz * (c[2] - away[2]) < 0:
            p_, uv_ = list(reversed(p_)), list(reversed(uv_))
        f = bm.faces.new([bm.verts.new(p) for p in p_])
        for l_, u_ in zip(f.loops, uv_):
            l_[auv].uv = u_
    for i in range(n):
        j = (i + 1) % n
        o0, o1, i0, i1 = out[i], out[j], inn[i], inn[j]
        away = (0.0, (o0[0] + o1[0] + i0[0] + i1[0]) / 4, (o0[1] + o1[1] + i0[1] + i1[1]) / 4)
        P = lambda x, A: (x, A[0], A[1])
        poly([P(xi, o0), P(xo, o0), P(xo, o1), P(xi, o1)], R("track_outer"), away)
        poly([P(xo, o0), P(xo, i0), P(xo, i1), P(xo, o1)], R("track_edge"), away)
        if detail:
            poly([P(xi, o0), P(xi, i0), P(xi, i1), P(xi, o1)], R("track_edge"), away)
            poly([P(xi, i0), P(xo, i0), P(xo, i1), P(xi, i1)], R("track_inner"), away)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    me = bpy.data.meshes.new("belt"); bm.to_mesh(me); bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(35))
    return me, xc, total, links


# ---------------------------------------------------------------- the packed copy: belts cut out, tracks put in
bpy.ops.import_scene.gltf(filepath=GLB)
ROOT = bpy.data.objects[NAME]
LEVEL_OF = {}
for lvl in ("near", "middle", "far"):
    e = next(o for o in ROOT.children if o.name.split(".")[0] == lvl)
    e.name = lvl
    for o in e.children_recursive:
        LEVEL_OF[o] = lvl
for o, lvl in LEVEL_OF.items():
    o.name = f"{lvl}_{o.name.split('.')[0]}"
if any(o.name.endswith("_tracks_L") for o in LEVEL_OF):
    raise SystemExit(f"{GLB} has its tracks already: run adopt_ground.py first")
MAT = next(m for m in bpy.data.materials if m.users)
info = {}


def tris_of(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def loose_parts(bm):
    """The bmesh's loose parts, each a list of its faces."""
    bm.faces.ensure_lookup_table(); seen, parts = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, part = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); part.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
        parts.append(part)
    return parts


def box_of(part):
    vs = {v for g in part for v in g.verts}
    return [min(v.co[i] for v in vs) for i in range(3)], [max(v.co[i] for v in vs) for i in range(3)]


def is_wheel(lo_, hi_):
    """A road wheel, the idler or the sprocket: a part low at the side, about as tall as long, narrow across."""
    dy, dz = hi_[1] - lo_[1], hi_[2] - lo_[2]
    return hi_[2] < 1.0 and min(abs(lo_[0]), abs(hi_[0])) > 1.2 and 0.45 < dy < 1.0 and 0.45 < dz < 1.0 and hi_[0] - lo_[0] < 0.4


def simple_wheel(bm_out, uvl_out, part, sides):
    """A wheel as a `sides`-gon prism (its outer face and its rim; the inner face never shows), each corner's uv taken
    from the nearest point of the part's own surface, so the paint stays the near level's."""
    tmp = bmesh.new(); vmap = {}
    uv_in, tri_uv = PART_UV, tmp.loops.layers.uv.new("UVMap")
    for f in part:
        nv = []
        for v in f.verts:
            if v not in vmap:
                vmap[v] = tmp.verts.new(v.co)
            nv.append(vmap[v])
        g = tmp.faces.new(nv)
        for l_new, l_old in zip(g.loops, f.loops):
            l_new[tri_uv].uv = l_old[uv_in].uv
    bmesh.ops.triangulate(tmp, faces=tmp.faces[:])
    tmp.faces.ensure_lookup_table()
    tree = BVHTree.FromBMesh(tmp)
    lo_, hi_ = box_of(part)
    cy, cz, r = (lo_[1] + hi_[1]) / 2, (lo_[2] + hi_[2]) / 2, max(hi_[1] - lo_[1], hi_[2] - lo_[2]) / 2
    out_x, in_x = (hi_[0], lo_[0]) if hi_[0] > 0 else (lo_[0], hi_[0])
    ring = lambda x: [Vector((x, cy + r * math.cos(2 * math.pi * k / sides), cz + r * math.sin(2 * math.pi * k / sides))) for k in range(sides)]

    def uv_at(p):
        loc, nrm, fi, d = tree.find_nearest(p); f = tmp.faces[fi]
        a_, b_, c_ = (l.vert.co for l in f.loops)
        w = geometry.barycentric_transform(loc, a_, b_, c_, Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)))
        u_ = sum(w[k] * f.loops[k][tri_uv].uv[0] for k in range(3)); v_ = sum(w[k] * f.loops[k][tri_uv].uv[1] for k in range(3))
        return (u_, v_)
    o_ring, i_ring = ring(out_x), ring(in_x)
    centre = Vector(((out_x + in_x) / 2, cy, cz))

    def face(ps):
        nrm = (ps[1] - ps[0]).cross(ps[2] - ps[0]); mid = sum(ps, Vector()) / len(ps)
        if nrm.dot(mid - centre) < 0:
            ps = list(reversed(ps))
        f = bm_out.faces.new([bm_out.verts.new(p) for p in ps])
        for l_, p in zip(f.loops, ps):
            l_[uvl_out].uv = uv_at(p)
    face(o_ring)
    for k in range(sides):
        face([o_ring[k], o_ring[(k + 1) % sides], i_ring[(k + 1) % sides], i_ring[k]])
    tmp.free()


PART_UV = None


def simplified(me, target, min_part, wheel_sides):
    """A copy of a near level's mesh for the middle level: its loose parts under `min_part` m left out, its road wheels
    made simple prisms (simple_wheel), the rest dissolved where flat (uv seams kept) and collapsed to `target`
    triangles. (adopt_ground.py's collapse straight from the source tore the hull's thin plates apart.)"""
    global PART_UV
    bm = bmesh.new(); bm.from_mesh(me); PART_UV = bm.loops.layers.uv["UVMap"]
    small, wheels = [], []
    for part in loose_parts(bm):
        lo_, hi_ = box_of(part)
        if max(hi_[i] - lo_[i] for i in range(3)) < min_part:
            small += part
        elif wheel_sides and is_wheel(lo_, hi_):
            wheels.append(part)
    # (A wheel is often several loose parts, its discs and hub: those of one side whose middles lie within 0.2 m make
    # one wheel.)
    groups = []
    for part in wheels:
        lo_, hi_ = box_of(part); key = (hi_[0] > 0, (lo_[1] + hi_[1]) / 2, (lo_[2] + hi_[2]) / 2)
        g = next((g for g in groups if g[0][0] == key[0] and math.hypot(g[0][1] - key[1], g[0][2] - key[2]) < 0.2), None)
        if g:
            g[1].extend(part)
        else:
            groups.append((key, list(part)))
    wb = bmesh.new(); wuv = wb.loops.layers.uv.new("UVMap")
    for key, faces in groups:
        simple_wheel(wb, wuv, faces, wheel_sides)
    print("wheels", len(wheels), "parts,", len(groups), "wheels")
    bmesh.ops.delete(bm, geom=small + [f for p in wheels for f in p], context="FACES")
    body = bpy.data.meshes.new("body"); bm.to_mesh(body); bm.free()
    o = bpy.data.objects.new("body", body); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new("flat", "DECIMATE"); m.decimate_type = "DISSOLVE"; m.angle_limit = math.radians(4); m.delimit = {"UV"}
    bpy.ops.object.modifier_apply(modifier="flat")
    if tris_of(body) > target:
        m = o.modifiers.new("less", "DECIMATE"); m.decimate_type = "COLLAPSE"; m.ratio = target / tris_of(body); m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier="less")
    bm = bmesh.new(); bm.from_mesh(o.data)
    if len(wb.faces):
        wm = bpy.data.meshes.new("w"); wb.to_mesh(wm); bm.from_mesh(wm); bpy.data.meshes.remove(wm)
    wb.free()
    out = bpy.data.meshes.new(me.name + "_middle"); bm.to_mesh(out); bm.free()
    bpy.data.objects.remove(o); bpy.data.meshes.remove(body)
    out.polygons.foreach_set("use_smooth", [True] * len(out.polygons))
    out.set_sharp_from_angle(angle=math.radians(35))
    return out


# the near hull: the source's belts cut out (each face whose every corner lies on a belt's surface)
hull = bpy.data.objects["near_hull"]
bm = bmesh.new(); bm.from_mesh(hull.data); bm.faces.ensure_lookup_table()
mw = hull.matrix_world
gone = []
for f in bm.faces:
    if abs((mw @ f.calc_center_median()).x) < 0.8:
        continue
    for side, vs, tree in BELTS:
        if all((h := tree.find_nearest(mw @ v.co))[0] is not None and h[3] <= GEAR["cut"] for v in f.verts):
            gone.append(f); break
bmesh.ops.delete(bm, geom=gone, context="FACES")
bm.to_mesh(hull.data); bm.free()
print("belt faces cut out of the near hull:", len(gone))
# the middle level made again from the near one (adopt.json "runningGear.middle": each node's triangles)
MID = GEAR["middle"]
for nm, target in MID["nodes"].items():
    near_o, mid_o = bpy.data.objects[f"near_{nm}"], bpy.data.objects[f"middle_{nm}"]
    old = mid_o.data
    mid_o.data = simplified(near_o.data, target, MID["minPart"], MID["wheelSides"] if nm == "hull" else 0)
    mid_o.data.materials.clear(); mid_o.data.materials.append(MAT)
    bpy.data.meshes.remove(old)
    print("middle", nm, tris_of(mid_o.data))
for lvl in ("near", "middle"):
    hull = bpy.data.objects[f"{lvl}_hull"]
    for side, vs, tree in BELTS:
        me, xc, total, links = belt_mesh(side, vs, 1 if lvl == "near" else 3, lvl == "near")
        sd = "L" if side < 0 else "R"
        o = bpy.data.objects.new(f"{lvl}_tracks_{sd}", me); bpy.context.scene.collection.objects.link(o)
        o.parent = hull; o.matrix_parent_inverse = Matrix.Identity(4); o.location = (xc, 0, 0)
        me.materials.append(MAT)
        info[f"{lvl}_{sd}"] = {"x": round(xc, 3), "length": round(total, 3), "links": links, "faces": len(me.polygons)}
print("tracks", info)
size = dict(CFG["size"])
ROOT["size"] = size

# ---------------------------------------------------------------- export, as adopt_ground.py does
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True,
                          export_attributes=False, export_animations=False)
b = open(GLB, "rb").read()
jl = struct.unpack_from("<I", b, 12)[0]
g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
g["images"] = [{"uri": NAME + s + ".png"} for s in ("_albedo", "_normal", "_orm")]
g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
g["textures"] = [{"source": i, "sampler": 0} for i in range(3)]
g["materials"] = [{"name": NAME, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                   "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}]
for m in g["meshes"]:
    for p in m["primitives"]:
        p["material"] = 0
for nd_ in g["nodes"]:
    for lvl in ("near_", "middle_", "far_"):
        if nd_.get("name", "").startswith(lvl):
            nd_["name"] = nd_["name"][len(lvl):]
g.setdefault("asset", {})["copyright"] = CFG["credit"]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
open(GLB, "wb").write(out)
# the layout (<id>.json): the tiles and the scroll's numbers, as the T-72's, and the triangles now
lay_path = os.path.join(OUT, NAME + ".json")
lay = json.load(open(lay_path, encoding="utf-8"))
lay["size"] = size
lay["triangles"] = {lvl: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects
                             if o.type == "MESH" and o.name.startswith(lvl + "_")) for lvl in ("near", "middle", "far")}
gl_uv = lambda r: [round(r[0] / SIZE, 6), round(r[1] / SIZE, 6), round((r[0] + r[2]) / SIZE, 6), round((r[1] + r[3]) / SIZE, 6)]
lay["tracks"] = {
    "about": "tracks_L and tracks_R (near, middle; running_gear.py): every face is whole links on one tile, v along the belt as the T-72's, so the game's shader scrolls them (offset = metres driven / metresPerTile on near, one link a face; / (3 * metresPerTile) on middle). The tiles are the T-72's, copied (track_tiles.py).",
    "metresPerTile": round(info["near_R"]["length"] / info["near_R"]["links"], 5), "links": info["near_R"]["links"],
    "tiles": {k: gl_uv(v) for k, v in GEAR["tiles"].items()}}
with open(lay_path, "w", encoding="utf-8", newline="\n") as f:
    json.dump(lay, f, indent=1); f.write("\n")
print("layout", lay["triangles"], lay["tracks"]["links"], lay["tracks"]["metresPerTile"])
