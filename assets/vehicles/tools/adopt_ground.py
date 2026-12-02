"""Adopting a downloaded ground model into the strike game (a video game) without changing its file: a packed copy in the
T-72's format, its parts merged into the game's nodes, three levels made by simplification, and a new paint set baked
the way the T-72's was (the period's protective green, darker and cooler than the meadow; dusty tops, darker sides,
worn edges, streaks, mud low down, the occlusion baked), keeping only the source's own drawn detail (hatches, grilles,
bolts) as a brightness factor under the new paint. Blender, headless:

    blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- <adopt.json> <CC0 folder> <absolute out dir>

adopt.json names the source file (kept untouched beside it in source/, credited), the real length the model is scaled
to evenly, which way its nose points, nodes to leave out, the game's nodes (each a source node whose subtree it takes,
its pivot, its parent) and each level's triangle budget.
"""
import bpy, bmesh, math, os, sys, json, struct
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
CFG_PATH, CC0, OUT = a[0], a[1], a[2]
CFG = json.load(open(CFG_PATH, encoding="utf-8"))
NAME = CFG["id"]
SIZE = 2048
REGIONS = {"near": (0, 0, SIZE, 1400), "middle": (0, 1416, SIZE, 400), "far": (0, 1832, 1024, 216)}
MARKS = (1040, 1832, 1008, 216)  # the near level's marked faces, each marking at MARK_DENSITY: its own crisp patch
GREEN = (58, 68, 50)            # the T-72's: the period's protective green, darker and cooler than the meadow
STEEL, RUST, MUD, DUST, RUBBER = (70, 68, 64), (96, 58, 36), (86, 72, 54), (142, 136, 118), (34, 34, 33)

# ---------------------------------------------------------------- the source, untouched, and its parts by node
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(CFG_PATH), CFG["source"]))
SRC = list(bpy.context.scene.objects)
BY_NAME = {o.name: o for o in SRC}
for nm in CFG.get("hide", []):                                        # left out: the source's loose parts
    for o in [BY_NAME[nm]] + list(BY_NAME[nm].children_recursive):
        o.hide_render = True; o["out"] = True
bpy.context.view_layer.update()
MESHES = [o for o in SRC if o.type == "MESH" and not o.get("out")]
NODES = CFG["nodes"]                                                  # game node -> {"source", "pivot", "parent"}


def owner(o):
    """The game node a source mesh belongs to: the nearest ancestor that a node takes; else the hull."""
    p = o
    while p is not None:
        for nm, nd in NODES.items():
            if nd.get("source") == p.name:
                return nm
        p = p.parent
    return "hull"


# the frame: nose to +Y (Blender; glTF -Z), scaled evenly so the longest horizontal extent is the real length,
# centred over the origin, standing on the ground
TURNS = {"-z": 0.0, "+z": math.pi, "+x": math.pi / 2, "-x": -math.pi / 2}   # the source's nose, in glTF's frame (Blender's
turn = Matrix.Rotation(TURNS[CFG.get("nose", "-z")], 4, "Z")          # +X stays +X, glTF's -Z is Blender's +Y)
pts = [turn @ o.matrix_world @ Vector(c) for o in MESHES for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
S_ = CFG["length"] / max(hi.x - lo.x, hi.y - lo.y)
cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
if "centre" in CFG:                                                   # the hull's middle, when the gun overhangs
    cx, cy = CFG["centre"]
W = Matrix.Translation((-cx * S_, -cy * S_, -lo.z * S_)) @ Matrix.Scale(S_, 4) @ turn
print("scale", round(S_, 4))


def pivot_of(nm):
    nd = NODES[nm]
    pv = nd.get("pivot")
    if isinstance(pv, str):                                           # a source node's origin
        return W @ BY_NAME[pv].matrix_world.translation
    if isinstance(pv, list) and len(pv) == 3:                         # in the source's frame
        return W @ Vector(pv)
    # the middle of its parts' box in plan, at their bottom
    ms = [o for o in MESHES if owner(o) == nm]
    p_ = [W @ o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]
    return Vector(((min(p.x for p in p_) + max(p.x for p in p_)) / 2, (min(p.y for p in p_) + max(p.y for p in p_)) / 2, min(p.z for p in p_)))


KIND_OF = {}                                                          # source material -> the paint's kind


def kind_of(mat):
    """paint, track (dark steel), steel (grey), glass (bluish) or black, by the source material's mean colour."""
    if mat.name in KIND_OF:
        return KIND_OF[mat.name]
    if mat.name in CFG.get("kinds", {}):
        KIND_OF[mat.name] = CFG["kinds"][mat.name]; return KIND_OF[mat.name]
    im = next((x.image for x in mat.node_tree.nodes if x.type == "TEX_IMAGE"), None) if mat.use_nodes else None
    if im:
        px_ = np.zeros(len(im.pixels), np.float32); im.pixels.foreach_get(px_); c = px_.reshape(-1, 4)[:, :3].mean(0)
    else:
        c = np.array(mat.diffuse_color[:3])
    l_ = float(c @ np.array([0.3, 0.59, 0.11])); sat = float(c.max() - c.min()) / max(float(c.max()), 1e-4)
    if l_ < 0.035 or c[0] > 1.5 * c[1]:
        k = "black"
    elif c[2] > c[1] * 1.02 and c[2] > c[0] * 1.08:
        k = "glass"
    elif l_ < 0.075:
        k = "track"
    elif sat < 0.08:
        k = "steel"
    else:
        k = "paint"
    KIND_OF[mat.name] = k
    return k


def node_mesh(nm):
    """One mesh of a node's source parts, in the game's frame, its origin at the node's pivot; the source's uv kept as
    'src', its materials kept (one a source material)."""
    ms = [o for o in MESHES if owner(o) == nm]
    bm = bmesh.new()
    mats = []
    for o in ms:
        me = o.data.copy()
        # a kind for a source material's faces above a height in the source's own frame (a soft top sharing the
        # body's material): those faces get a copy of the material named for the kind; with "dropLining", its faces
        # that face in (a top's lining, a few mm under it, fought the top and baked as blocks) left out
        for mname, (zmin, kind_, *opt) in CFG.get("kindsAbove", {}).items():
            if "dropLining" in opt:
                bm_ = bmesh.new(); bm_.from_mesh(me); mw_ = o.matrix_world
                mid_ = sum((mw_ @ v.co for v in bm_.verts), Vector()) / max(len(bm_.verts), 1)
                lining = [f for f in bm_.faces if f.material_index < len(me.materials) and me.materials[f.material_index].name == mname
                          and (mw_ @ f.calc_center_median()).z > zmin
                          and (mw_.to_3x3() @ f.normal).dot(mw_ @ f.calc_center_median() - mid_) < 0]
                bmesh.ops.delete(bm_, geom=lining, context="FACES_ONLY"); bm_.to_mesh(me); bm_.free()
                print("lining", o.name, len(lining), "faces left out")
            for p in me.polygons:
                if p.material_index < len(me.materials) and me.materials[p.material_index].name == mname and (o.matrix_world @ p.center).z > zmin:
                    cp = bpy.data.materials.get(f"{mname}__{kind_}") or me.materials[p.material_index].copy()
                    cp.name = f"{mname}__{kind_}"; KIND_OF[cp.name] = kind_
                    if cp.name not in [m_.name for m_ in me.materials]:
                        me.materials.append(cp)
                    p.material_index = [m_.name for m_ in me.materials].index(cp.name)
        me.transform(W @ o.matrix_world)
        forced = None                                                 # a kind for a whole subtree (tracks sharing the paint's material)
        p_ = o
        while p_ is not None and forced is None:
            forced = CFG.get("kindsBySource", {}).get(p_.name); p_ = p_.parent
        if forced:
            for i_, m_ in enumerate(me.materials):
                cp = bpy.data.materials.get(f"{m_.name}__{forced}") or m_.copy()
                cp.name = f"{m_.name}__{forced}"; KIND_OF[cp.name] = forced; me.materials[i_] = cp
        if me.uv_layers:
            me.uv_layers[0].name = "src"
        tmp = bpy.data.objects.new("tmp", me)
        idx = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            idx.append(mats.index(m))
        for p in me.polygons:
            p.material_index = idx[p.material_index] if idx else 0
        bm.from_mesh(me)
        bpy.data.objects.remove(tmp); bpy.data.meshes.remove(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    out = bpy.data.meshes.new(nm); bm.to_mesh(out); bm.free()
    for m in mats:
        out.materials.append(m)
    return out


def drop_small(me, size):
    """Leave out the mesh's loose parts whose box is under `size` metres across (bolts, handles, lamps at a distance)."""
    if size <= 0:
        return
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    seen, gone = set(), []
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
        vs = {v for g in part for v in g.verts}
        lo_ = [min(v.co[i] for v in vs) for i in range(3)]; hi_ = [max(v.co[i] for v in vs) for i in range(3)]
        if max(hi_[i] - lo_[i] for i in range(3)) < size:
            gone += part
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(me); bm.free()


def boxes(me):
    """Each loose part of the mesh as its box (the far level, where a part would not simplify), its faces keeping the
    part's commonest material."""
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    seen, parts = set(), []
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
        vs = {v for g in part for v in g.verts}
        mats_ = [g.material_index for g in part]
        parts.append(([min(v.co[i] for v in vs) for i in range(3)], [max(v.co[i] for v in vs) for i in range(3)], max(set(mats_), key=mats_.count)))
    bm.free()
    out = bmesh.new()
    for lo_, hi_, mi in parts:
        c = [(x, y, z) for z in (lo_[2], hi_[2]) for y in (lo_[1], hi_[1]) for x in (lo_[0], hi_[0])]
        vs = [out.verts.new(p) for p in c]
        for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
            f = out.faces.new([vs[i] for i in q]); f.material_index = mi
    bmesh.ops.recalc_face_normals(out, faces=out.faces)
    out.to_mesh(me); out.free()


# ---------------------------------------------------------------- the levels: the nodes, then simplified copies
root = bpy.data.objects.new(NAME, None); col.objects.link(root)
BASE = {}
for nm in ["hull"] + list(NODES):
    BASE[nm] = node_mesh(nm)
PIV = {"hull": Vector((0, 0, 0))}
for nm in NODES:
    PIV[nm] = pivot_of(nm)
order = ["hull"] + [n for n in NODES if NODES[n].get("parent", "hull") == "hull"]
while len(order) < len(NODES) + 1:
    order += [n for n in NODES if n not in order and NODES[n].get("parent", "hull") in order]
total = sum(len(BASE[n].polygons) for n in order)
LEVELS = {}
for lvl in ("near", "middle", "far"):
    e = bpy.data.objects.new(lvl, None); col.objects.link(e); e.parent = root
    objs, by = [], {}
    kept = {}
    for n in order:                                                   # what the level keeps once the small parts go
        tmp = BASE[n].copy(); drop_small(tmp, CFG.get("minPart", {}).get(lvl, 0.0))
        kept[n] = sum(len(p.vertices) - 2 for p in tmp.polygons); bpy.data.meshes.remove(tmp)
    ratio = min(1.0, CFG["levels"][lvl] / max(1, sum(kept.values())))
    total_far = sum(len(BASE[n].polygons) for n in order)
    for nm in order:
        me = BASE[nm].copy(); me.name = f"{lvl}_{nm}"
        me.transform(Matrix.Translation(-PIV[nm]))
        o = bpy.data.objects.new(f"{lvl}_{nm}", me); col.objects.link(o)
        parent = by.get(NODES.get(nm, {}).get("parent", "hull")) if nm != "hull" else e
        o.parent = parent
        o.location = PIV[nm] - (PIV[NODES[nm].get("parent", "hull")] if nm != "hull" else Vector((0, 0, 0)))
        drop_small(me, CFG.get("minPart", {}).get(lvl, 0.0))
        if ratio < 1.0:
            bpy.context.view_layer.objects.active = o
            mod = o.modifiers.new("dec", "DECIMATE"); mod.decimate_type = "COLLAPSE"; mod.ratio = ratio; mod.use_collapse_triangulate = True
            dg = bpy.context.evaluated_depsgraph_get()
            new = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
            o.modifiers.clear(); old = o.data; o.data = new; new.name = f"{lvl}_{nm}"; bpy.data.meshes.remove(old)
        if lvl == "far" and sum(len(p.vertices) - 2 for p in o.data.polygons) > 2 * CFG["levels"]["far"] * len(o.data.polygons) / max(1, total_far):
            boxes(o.data)                                             # where it will not simplify: its parts' boxes
        for k_, v in NODES.get(nm, {}).get("extras", {}).items():
            o[k_] = v
        o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
        o.data.set_sharp_from_angle(angle=math.radians(35))
        if "UVMap" not in o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        fx = o.data.attributes.new("fixed", "INT", "FACE")
        by[nm] = o; objs.append(o)
    for nm, emp in CFG.get("empties", {}).items():                   # e.g. the muzzle, at a point of its node
        par = by[emp["node"]]
        x = bpy.data.objects.new(f"{lvl}_{nm}", None); col.objects.link(x); x.parent = par
        x.location = W @ Vector(emp["at"]) - (PIV[emp["node"]] if emp["node"] != "hull" else Vector((0, 0, 0)))
    LEVELS[lvl] = (e, objs)
tris = {lvl: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs) for lvl, (e, objs) in LEVELS.items()}
print("triangles", tris)


# ---------------------------------------------------------------- the atlas: each level's free faces packed in its region
def boost_zones():
    """The regions given more texels, [(where, k)]: adopt.json "texelBoostWhere" ([{"where", "k"}])."""
    return [(z["where"], z["k"]) for z in CFG.get("texelBoostWhere", [])]


def unwrap(objs, region):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True); o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    for o in objs:                                                     # only the faces not on a fixed rectangle
        bm = bmesh.from_edit_mesh(o.data); fx = bm.faces.layers.int.get("fixed")
        for f in bm.faces:
            f.select_set(f[fx] == 0)
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    zones = boost_zones()
    if zones:                                                         # regions given more texels: their faces' uv scaled
        lo, hi = [1e9, 1e9], [-1e9, -1e9]                             # up, then all of it back into the unit square (the
        for o in objs:                                                # packer keeps the islands' sizes, moving them apart)
            bm = bmesh.from_edit_mesh(o.data); fx = bm.faces.layers.int.get("fixed"); uvl = bm.loops.layers.uv["UVMap"]
            for f in bm.faces:
                if f[fx] != 0:
                    continue
                c_ = o.matrix_world @ f.calc_center_median(); k_ = 1.0
                for w_, kz in zones:
                    if all(w_[ax][0] <= (abs(c_.x) if ax == "ax" else c_["xyz".index(ax)]) <= w_[ax][1] for ax in w_):
                        k_ = max(k_, kz)
                for l in f.loops:
                    l[uvl].uv = (l[uvl].uv[0] * k_, l[uvl].uv[1] * k_)
                    for i in (0, 1):
                        lo[i] = min(lo[i], l[uvl].uv[i]); hi[i] = max(hi[i], l[uvl].uv[i])
            bmesh.update_edit_mesh(o.data)
        span = max(hi[0] - lo[0], hi[1] - lo[1], 1e-9)
        for o in objs:
            bm = bmesh.from_edit_mesh(o.data); fx = bm.faces.layers.int.get("fixed"); uvl = bm.loops.layers.uv["UVMap"]
            for f in bm.faces:
                if f[fx] == 0:
                    for l in f.loops:
                        l[uvl].uv = ((l[uvl].uv[0] - lo[0]) / span, (l[uvl].uv[1] - lo[1]) / span)
            bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    # into the region: as large as fits, its aspect kept (the packing filled the unit square)
    x, y, w, h = region
    s = min(w, h) / SIZE
    if w > h and "udim_source" in bpy.ops.uv.pack_islands.get_rna_type().properties.keys():
        bpy.ops.object.mode_set(mode="EDIT")                           # a wide region: pack again into its shape
        if True:
            for o in objs:
                bm = bmesh.from_edit_mesh(o.data); fx = bm.faces.layers.int.get("fixed"); uvl = bm.loops.layers.uv["UVMap"]
                for f in bm.faces:
                    if f[fx] == 0:
                        for l in f.loops:
                            l[uvl].uv = (l[uvl].uv[0] * w / SIZE, l[uvl].uv[1] * h / SIZE)
                bmesh.update_edit_mesh(o.data)
            bpy.ops.uv.pack_islands(udim_source="ORIGINAL_AABB", margin=0.004, rotate=True)
            s = None
        bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        me = o.data; uv = me.uv_layers["UVMap"].data; fx = me.attributes["fixed"].data
        for p in me.polygons:
            if fx[p.index].value == 0:
                for li in p.loop_indices:
                    u_, v_ = uv[li].uv
                    if s is not None:
                        u_, v_ = u_ * s * SIZE / SIZE, v_ * s
                    uv[li].uv = (x / SIZE + u_, 1 - (y + h) / SIZE + v_)



MARK_DENSITY = 256.0                                                  # px a metre on the 2048 set (128 packed at 1024)
DIRS = {"left": Vector((-1, 0, 0)), "right": Vector((1, 0, 0)), "front": Vector((0, 1, 0)), "rear": Vector((0, -1, 0)),
        "top": Vector((0, 0, 1))}


def face_ab(face, p):
    """A point's (a, b) on a marking's face as seen from outside (markings.py's faces)."""
    return {"right": (p.y, p.z), "left": (-p.y, p.z), "front": (-p.x, p.z), "rear": (p.x, p.z), "top": (p.x, p.y)}[face]


def in_where(w_, c_):
    return all(w_[ax][0] <= (abs(c_.x) if ax == "ax" else c_["xyz".index(ax)]) <= w_[ax][1] for ax in w_)


def fix_marking_faces(objs):
    """The near level's faces under each marking (in its "where", turned its way): projected flat onto the marking's
    face at MARK_DENSITY and laid out in MARKS, fixed there (the packer leaves them), so each number or code gets its
    own crisp patch whatever the model's own unwrap gives that place."""
    bpy.context.view_layer.update()                                   # (a node's parts: their world matrices current)
    slots, taken = [], set()
    for mk in CFG.get("markings", []):
        if not mk.get("where"):
            continue
        d_ = DIRS[mk["face"]]; sel = []
        for o in objs:
            mw = o.matrix_world; nm3 = mw.to_3x3()
            for p in o.data.polygons:
                if (o.name, p.index) in taken:
                    continue
                c_ = mw @ p.center; n_ = (nm3 @ p.normal).normalized()
                side = c_.dot(d_) > 0 if mk["face"] != "top" else True     # its side by place, its normal either way
                facing = abs(n_.dot(d_)) > 0.45 if mk["face"] != "top" else n_.dot(d_) > 0.5
                if facing and side and in_where(mk["where"], c_):
                    sel.append((o, p.index)); taken.add((o.name, p.index))
        if not sel:
            print("marking: no faces under", mk.get("text", mk["kind"]), mk["face"]); continue
        if mk.get("outermost"):                                       # only the outermost layer (within 4 cm of the farthest
            depth = {(o.name, pi): (o.matrix_world @ o.data.polygons[pi].center).dot(d_) for o, pi in sel}   # out): a plate's
            far_ = max(depth.values())                                # backing or a skirt behind it would share the patch's
            for o, pi in sel:                                         # texels and bake its own paint over the plate's
                if depth[(o.name, pi)] < far_ - 0.04:
                    taken.discard((o.name, pi))
            sel = [(o, pi) for o, pi in sel if depth[(o.name, pi)] >= far_ - 0.04]
        ab = [face_ab(mk["face"], o.matrix_world @ o.data.vertices[o.data.loops[li].vertex_index].co)
              for o, pi in sel for li in o.data.polygons[pi].loop_indices]
        lo = (min(a_ for a_, _ in ab), min(b_ for _, b_ in ab)); hi = (max(a_ for a_, _ in ab), max(b_ for _, b_ in ab))
        slots.append((mk, sel, lo, hi))
    if not slots:
        return
    x0, y0, W_, H_ = MARKS; dens = MARK_DENSITY
    while True:                                                       # rows, left to right; denser than fits: less dense
        place, x, y, row = [], 0, 0, 0
        for mk, sel, lo, hi in slots:
            w_, h_ = (hi[0] - lo[0]) * dens + 4, (hi[1] - lo[1]) * dens + 4
            if x + w_ > W_:
                x, y, row = 0, y + row, 0
            place.append((x, y, w_, h_)); x += w_; row = max(row, h_)
        if y + row <= H_ and all(w_ <= W_ for _, _, w_, _ in place):
            break
        dens *= 0.85
    for (mk, sel, lo, hi), (px_, py_, w_, h_) in zip(slots, place):
        for o, pi in sel:
            me = o.data; uv = me.uv_layers["UVMap"].data
            me.attributes["fixed"].data[pi].value = 1
            for li in me.polygons[pi].loop_indices:
                a_, b_ = face_ab(mk["face"], o.matrix_world @ me.vertices[me.loops[li].vertex_index].co)
                uv[li].uv = ((x0 + px_ + 2 + (a_ - lo[0]) * dens) / SIZE, 1 - (y0 + py_ + h_ - 2 - (b_ - lo[1]) * dens) / SIZE)
                FIXED_UV[(o.name, li)] = tuple(uv[li].uv)
    print("markings: fixed", sum(len(sl) for _, sl, _, _ in slots), "faces at", round(dens), "px/m")


FIXED_UV = {}                                                         # (object, loop): the marked faces' own uv
fix_marking_faces(LEVELS["near"][1])
for lvl, (e, objs) in LEVELS.items():
    unwrap(objs, REGIONS[lvl])
for (on, li), uv_ in FIXED_UV.items():                                # back on their patch (the packer's synced selection
    bpy.data.objects[on].data.uv_layers["UVMap"].data[li].uv = uv_    # takes faces sharing a vertex with the rest)
if os.environ.get("ADOPT_GEOMETRY_ONLY"):
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "geometry_check.blend"))
    sys.exit(0)


# ---------------------------------------------------------------- the new paint: the T-72's, over the source's drawn detail
def load(folder, key, colour):
    d = os.path.join(CC0, folder)
    f = next(x for x in os.listdir(d) if key in x)
    im = bpy.data.images.load(os.path.join(d, f), check_existing=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


def mean_lin(im):
    """An image's mean luminance and mean HSV value, linear (its pixels come sRGB-encoded)."""
    a_ = np.zeros(len(im.pixels), np.float32); im.pixels.foreach_get(a_)
    a_ = a_.reshape(-1, 4)[:, :3]
    a_ = np.where(a_ <= 0.04045, a_ / 12.92, ((a_ + 0.055) / 1.055) ** 2.4)
    return float((a_ @ np.array([0.2126, 0.7152, 0.0722], np.float32)).mean()), float(a_.max(axis=1).mean())


PM = load("PaintedMetal005_2K-JPG", "_Color", True)
PM_MEAN = mean_lin(PM)[1]
METAL_OUT = {}


def material(src):
    """A bake material for one source material: its kind's paint, times the source's own detail (its texture's
    brightness over its mean, held to 0.6-1.2, times the model's value scale), then the T-72's wear, dust, dirt, mud and occlusion."""
    kind = kind_of(src)
    m = bpy.data.materials.new("bake_" + src.name); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    bsdf = N["Principled BSDF"]

    def nd(t, **kw):
        x = N.new(t)
        for k, v in kw.items():
            setattr(x, k, v)
        return x

    def mth(op, x, y=None):
        n_ = nd("ShaderNodeMath", operation=op)
        for i, v in enumerate((x, y)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n_.inputs[i].default_value = v
            else:
                L(v, n_.inputs[i])
        return n_.outputs[0]

    def mix(c1, c2, f):
        n_ = nd("ShaderNodeMix", data_type="RGBA")
        for i_, (s_, v) in enumerate(((n_.inputs[6], c1), (n_.inputs[7], c2), (n_.inputs[0], f))):
            if isinstance(v, (int, float)) and i_ < 2:
                s_.default_value = (v, v, v, 1.0)
            elif isinstance(v, (tuple, int, float)):
                s_.default_value = v
            else:
                L(v, s_)
        return n_.outputs[2]

    def ramp(x, a_, b_):
        r = nd("ShaderNodeMapRange", clamp=True); L(x, r.inputs[0]); r.inputs[1].default_value = a_; r.inputs[2].default_value = b_
        return r.outputs[0]

    geo = nd("ShaderNodeNewGeometry")
    sep = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Position"], sep.inputs[0])
    sepn = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Normal"], sepn.inputs[0])
    z, nz = sep.outputs[2], sepn.outputs[2]

    def box_img(im, scale):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = (scale,) * 3
        t = nd("ShaderNodeTexImage", projection="BOX", projection_blend=0.25); t.image = im; L(mp.outputs[0], t.inputs[0])
        return t

    def noise(scale, stretch=(1, 1, 1), detail_=4.0, offset=(0, 0, 0)):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = stretch
        mp.inputs["Location"].default_value = offset
        n_ = nd("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = scale; n_.inputs["Detail"].default_value = detail_
        L(mp.outputs[0], n_.inputs["Vector"])
        return n_.outputs["Fac"]

    # the source's drawn detail: its texture's brightness over its mean, by its own uv
    im = next((x.image for x in src.node_tree.nodes if x.type == "TEX_IMAGE"), None) if src.use_nodes else None
    detail = None
    if im:
        uvn = nd("ShaderNodeUVMap", uv_map="src")
        t = nd("ShaderNodeTexImage", interpolation="Closest"); t.image = im; L(uvn.outputs[0], t.inputs[0])
        lum = nd("ShaderNodeRGBToBW"); L(t.outputs["Color"], lum.inputs[0])
        mean = max(mean_lin(im)[0], 1e-3)
        detail = mth("MINIMUM", mth("MAXIMUM", mth("DIVIDE", lum.outputs[0], mean), 0.60), 1.20)
    # the paint: ambientCG's PaintedMetal005 moved to the period's green, its grain and normal kept
    pm_c = box_img(PM, 0.8)
    hsv = nd("ShaderNodeHueSaturation"); L(pm_c.outputs["Color"], hsv.inputs["Color"]); hsv.inputs["Saturation"].default_value = 0.0
    flat = nd("ShaderNodeMix", data_type="RGBA"); flat.inputs[0].default_value = 0.6
    L(hsv.outputs[0], flat.inputs[6]); flat.inputs[7].default_value = (PM_MEAN, PM_MEAN, PM_MEAN, 1)
    paint = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); paint.inputs[0].default_value = 1.0
    L(flat.outputs[2], paint.inputs[6])
    if "camo" in CFG:                                                 # a pattern of the period: large patches, black bands
        cm = CFG["camo"]; sc_ = cm.get("scale", 0.35)
        cols = [tuple(v / PM_MEAN for v in lin(c)[:3]) + (1,) for c in cm["colours"]]
        base = cols[0]
        for i, c_ in enumerate(cols[1:-1] if cm.get("bands") else cols[1:]):
            base = mix(base, c_, ramp(noise(sc_ * (1.0 + 0.27 * i), detail_=1.2, offset=(7.3 * (i + 1), 3.1 * (i + 1), 1.7)), 0.54, 0.56))
        if cm.get("bands"):                                           # the black: thin bands along another noise's contour
            nb = noise(sc_ * 0.8, detail_=1.0, offset=(2.2, 9.9, 4.4))
            band = mth("MULTIPLY", ramp(mth("ABSOLUTE", mth("SUBTRACT", nb, 0.5)), 0.035, 0.02), 1.0)
            base = mix(base, cols[-1], band)
        L(base, paint.inputs[7])
    else:
        paint.inputs[7].default_value = tuple(v / PM_MEAN for v in lin(tuple(CFG.get("green", GREEN)))[:3]) + (1,)
    col_ = paint.outputs[2]
    rough = mth("ADD", 0.55, mth("MULTIPLY", box_img(load("PaintedMetal005_2K-JPG", "_Roughness", False), 0.8).outputs[0], 0.25))
    metal = 0.0
    pm_n = box_img(load("PaintedMetal005_2K-JPG", "_NormalGL", False), 0.8)
    nmap = nd("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.6; L(pm_n.outputs["Color"], nmap.inputs["Color"])
    nrm = nmap.outputs[0]
    if kind == "track":
        col_ = mix(lin((36, 34, 32)), lin((70, 48, 34)), mth("MULTIPLY", ramp(noise(30.0), 0.3, 0.7), 0.4))
        rough, metal = 0.75, 0.55
    elif kind == "steel":
        col_ = mix(col_, lin((44, 46, 44)), 0.55)
    elif kind == "glass":
        col_, rough, metal = lin((18, 24, 28)), 0.12, 0.0
    elif kind == "black":
        col_, rough, metal = lin((14, 14, 13)), 0.7, 0.0
    elif kind == "canvas":                                            # a soft top: olive tarpaulin, matt, a shade lighter
        cv = tuple(CFG.get("canvas", (84, 86, 64)))                   # its own tone, not the metal's grain (box-projected,
        col_ = mix(lin(cv), lin(tuple(int(c * 0.86) for c in cv)), ramp(noise(5.0, detail_=4.0), 0.3, 0.7))  # a blotch a face)
        rough = 0.95
    elif kind == "rubber":                                            # tyres: dark, matt (a model asks for it by its kinds)
        col_, rough, metal = lin((28, 28, 26)), 0.92, 0.0
    if detail is not None and kind not in ("glass", "canvas"):            # (a canvas's source detail: blocks)
        dm = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); dm.inputs[0].default_value = 1.0
        if isinstance(col_, tuple):
            dm.inputs[6].default_value = col_
        else:
            L(col_, dm.inputs[6])
        cmb = nd("ShaderNodeCombineColor")
        detail = mth("MULTIPLY", detail, CFG.get("value", 1.0))
        for i in range(3):
            L(detail, cmb.inputs[i])
        L(cmb.outputs[0], dm.inputs[7]); col_ = dm.outputs[2]
    # the edges: worn through to the steel where a bevel turns the normal, broken by noise
    if kind in ("paint", "steel"):                                    # (a canvas never chips to steel)
        bev = nd("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.03; L(nrm, bev.inputs["Normal"])
        dot = nd("ShaderNodeVectorMath", operation="DOT_PRODUCT"); L(bev.outputs[0], dot.inputs[0]); L(geo.outputs["Normal"], dot.inputs[1])
        edge = ramp(mth("SUBTRACT", 1.0, dot.outputs["Value"]), 0.003, 0.03)
        chips = mth("MULTIPLY", mth("MULTIPLY", edge, ramp(noise(14.0, detail_=8.0), 0.34, 0.52)), CFG.get("wear", 1.0))
        steel = mix(lin(STEEL), lin(RUST), ramp(noise(40.0), 0.5, 0.75))
        col_ = mix(col_, steel, chips); rough = mix(rough, 0.42, chips); metal = mth("MULTIPLY", chips, 0.75)
    if kind != "glass":
        # streaks down the sides; the sides a shade darker than the tops, the tops dusty; the occlusion; mud low down
        col_ = mix(col_, lin((44, 42, 36)), mth("MULTIPLY", ramp(noise(3.0, (8, 8, 0.6)), 0.5, 0.8), 0.35))
        side = ramp(nz, 0.25, 0.75)
        sh = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); L(col_, sh.inputs[6]); sh.inputs[7].default_value = (0.8, 0.8, 0.82, 1)
        L(mth("SUBTRACT", 1.0, side), sh.inputs[0]); col_ = sh.outputs[2]
        dust = mth("MULTIPLY", ramp(nz, 0.6, 0.95), ramp(noise(2.5, detail_=6.0), 0.5, 0.85))
        if kind != "canvas":                                          # (a soft top's faces, each a little tilted, read as
            col_ = mix(col_, lin(DUST), mth("MULTIPLY", dust, 0.35)); rough = mix(rough, 0.92, dust)   # blocks of dust)
        aon = nd("ShaderNodeAmbientOcclusion", samples=16); aon.inputs["Distance"].default_value = 0.25
        ao_ = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); L(col_, ao_.inputs[6])
        L(mth("SUBTRACT", 1.0, aon.outputs["AO"]), ao_.inputs[0]); ao_.inputs[7].default_value = (0.45, 0.45, 0.45, 1)
        col_ = ao_.outputs[2]
        low = ramp(z, *CFG.get("mud", (1.15, 0.25)))                 # where the mud starts and where it is full, m
        mud = mth("MINIMUM", mth("MULTIPLY", low, mth("ADD", 0.35, ramp(noise(4.0, detail_=6.0), 0.35, 0.7))), 1.0)
        col_ = mix(col_, lin(MUD), mth("MULTIPLY", mud, 0.85)); rough = mix(rough, 0.95, mud)
        if not isinstance(metal, float):
            metal = mth("MULTIPLY", metal, mth("SUBTRACT", 1.0, mud))
    for nm_, v in (("Base Color", col_), ("Roughness", rough), ("Metallic", metal)):
        if isinstance(v, (int, float, tuple)):
            bsdf.inputs[nm_].default_value = v
        else:
            L(v, bsdf.inputs[nm_])
    L(nrm, bsdf.inputs["Normal"])
    METAL_OUT[m.name] = metal
    return m


BAKE_MATS = {}
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        for i, sm in enumerate(o.data.materials):
            if sm.name not in BAKE_MATS:
                BAKE_MATS[sm.name] = material(sm)
            o.data.materials[i] = BAKE_MATS[sm.name]
print("kinds", KIND_OF)
MATS = list(BAKE_MATS.values())

# ---------------------------------------------------------------- the bake, one level at a time
sc = bpy.context.scene
sc.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dt in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = "GPU"; break
        except Exception:
            pass
except Exception:
    pass
for o in SRC:
    o.hide_render = True
IMGS = {}


def target(name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for m in MATS:
        n_ = m.node_tree.nodes.get("bake_target") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n_.name = "bake_target"; n_.image = im
        m.node_tree.nodes.active = n_
    IMGS[name] = im


def bake(kind, name, colour, samples, **kw):
    target(name, colour)
    sc.cycles.samples = samples
    first = True
    for lvl, (e, objs) in LEVELS.items():
        for l2, (e2, o2) in LEVELS.items():
            for o in o2:
                o.hide_render = l2 != lvl
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]; o.data.uv_layers["UVMap"].active_render = True
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.bake(type=kind, margin=6, use_clear=first, **kw)
        first = False
    print("baked", name)


bake("DIFFUSE", "albedo", True, 16, pass_filter={"COLOR"})
bake("NORMAL", "normal", False, 8, normal_space="TANGENT")
bake("ROUGHNESS", "rough", False, 4)
bake("AO", "ao", False, 64)
for m in MATS:
    v = METAL_OUT[m.name]
    em = m.node_tree.nodes.new("ShaderNodeEmission")
    if isinstance(v, (int, float)):
        em.inputs["Color"].default_value = (v, v, v, 1)
    else:
        m.node_tree.links.new(v, em.inputs["Color"])
    m.node_tree.links.new(em.outputs[0], m.node_tree.nodes["Material Output"].inputs["Surface"])
bake("EMIT", "metal", False, 4)
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        o.hide_render = False


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


def save_png(arr, name):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False); im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()


# ---------------------------------------------------------------- the markings (adopt.json "markings"): each texel's place
# and normal baked through the emission, then the decals laid on the albedo (markings.py, the aircraft tool's way)
if CFG.get("markings"):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import markings as MK
    for what in ("pos", "nrm"):
        for m in MATS:
            em = next(n_ for n_ in m.node_tree.nodes if n_.type == "EMISSION")
            for l_ in list(em.inputs["Color"].links):
                m.node_tree.links.remove(l_)
            g_ = m.node_tree.nodes.new("ShaderNodeNewGeometry")
            m.node_tree.links.new(g_.outputs["Position" if what == "pos" else "Normal"], em.inputs["Color"])
        bake("EMIT", what, False, 1)
    for lvl, (e, objs) in LEVELS.items():
        for o in objs:
            o.hide_render = False
    POS, NRM = px(IMGS["pos"])[..., :3], px(IMGS["nrm"])[..., :3]
    if os.environ.get("ADOPT_DEBUG"):                                 # for placing markings: each texel's place and normal
        np.save(os.path.join(OUT, "debug_pos.npy"), POS); np.save(os.path.join(OUT, "debug_nrm.npy"), NRM)
    alb = px(IMGS["albedo"])
    counts = MK.lay(alb, POS, NRM, CFG["markings"], valid=np.linalg.norm(NRM, axis=-1) > 0.5)
    IMGS["albedo"].pixels.foreach_set(np.ascontiguousarray(alb, np.float32).ravel())
    print("markings", counts)
IMGS["albedo"].filepath_raw = os.path.join(OUT, NAME + "_albedo.png"); IMGS["albedo"].file_format = "PNG"; IMGS["albedo"].save()
save_png(px(IMGS["normal"]), NAME + "_normal")
ao, ro, me_ = px(IMGS["ao"]), px(IMGS["rough"]), px(IMGS["metal"])
save_png(np.stack([ao[..., 0], ro[..., 0], me_[..., 0], np.ones_like(ao[..., 0])], axis=-1), NAME + "_orm")

# ---------------------------------------------------------------- export: only the game's nodes, one material
for o in SRC:
    bpy.data.objects.remove(o, do_unlink=True)
ALL = [o for lvl in LEVELS.values() for o in lvl[1]]
for o in ALL:
    if "src" in o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers["src"])
    o.data.attributes.remove(o.data.attributes["fixed"])
    o.data.materials.clear()
root["size"] = CFG["size"]
root["credit"] = CFG["credit"]
root["about"] = CFG["about"]
for k_, v_ in CFG.get("rootExtras", {}).items():                      # e.g. where the game lays its recognition cloth
    root[k_] = v_
GLB = os.path.join(OUT, NAME + ".glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True,
                          export_attributes=False, export_animations=False)


def finish(path):
    """One material for every primitive, its images named beside the GLB; the level prefixes off the node names; the
    source's credit in the asset's copyright."""
    b = open(path, "rb").read()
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
    open(path, "wb").write(out)


finish(GLB)
gl_uv = lambda r: [round(r[0] / SIZE, 6), round(r[1] / SIZE, 6), round((r[0] + r[2]) / SIZE, 6), round((r[1] + r[3]) / SIZE, 6)]
layout = {"about": f"{NAME}'s texture layout (a video game asset). uv as glTF reads it, from the image's top-left: [u0, v0, u1, v1].",
          "size": CFG["size"], "triangles": tris, "kinds": KIND_OF,
          "regions": {k: {"px": list(v), "uv": gl_uv(v)} for k, v in {**REGIONS, "marks": MARKS}.items()}}
with open(os.path.join(OUT, NAME + ".json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(layout, f, indent=1); f.write("\n")
print("triangles", tris)
