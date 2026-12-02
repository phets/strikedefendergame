"""The strike video game's building-collapse prototype (destruction-prototypes.md, part A): ONE common house, a
two-storey gabled house 12 x 10 m mapped from the houses' trim sheet as the generator maps it, broken into Voronoi
cells, dropped by Blender's rigid bodies (Bullet) and baked to keyframes, in three variants, each ending in a standing
rubble pile. A prototype for measuring, not a game asset.

    blender -b --factory-startup -P collapse.py -- <house .glb> <out dir> [chunks] [variants]

The house .glb comes from assets/houses/tools/sample_house.py with L, D = 12, 10 (see the README). Cell Fracture is
an extension no longer shipped with Blender, so the cells are cut here the same way: each is the solid house cut by
the half-planes between its seed and every other seed, its cut faces capped. Seeds are scattered over the walls and
the roof, a few more low down, so the pieces follow the shell.

Variants:
- `a` in place: nothing pushes it; the cut house, its pieces 3% apart, crumbles under its own weight.
- `b` blast: a charge inside the ground floor throws everything out and up.
- `c` street hit: a pulse from the street, low on the front, throws the front in; the house falls back into its garden.

Each writes collapse_<v>.glb: one node per chunk (its mesh in the chunk's own frame, the trim's uvs kept on the
house's faces, the cut faces on a second material, `core`), one animation sampled every 2nd frame at 30 fps, 5 s, and
the chunks' last places as the rubble pile. Prints the triangles, the size and each bake's time.
@module
"""
import bpy, bmesh, json, math, os, random, sys, time
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
HOUSE, OUT = a[0], a[1]
CHUNKS = int(a[2]) if len(a) > 2 else 0                              # 0: by the walls' area
TRIM = os.environ.get("TRIM", "assets/houses/trim.json")              # the trim sheet's spec (its strips' rectangles)
VARIANTS = a[3] if len(a) > 3 else "abc"
FPS, SECONDS, STEP = 30, int(os.environ.get("SECONDS", 5)), 2                 # (SECONDS=8: a tall tower, all landed by the end)
NEIGHBOUR = 15.0                                                      # the neighbours' middles, m along the row (x)
WALL, ROOF = 0.4, 0.25                                                # the solid's thicknesses, m
os.makedirs(OUT, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=HOUSE)
    h = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    h.name = "house"
    global ARCH
    ARCH = {"kind": h.get("kind", "house"), "length": float(h.get("length", 12.0)), "depth": float(h.get("depth", 10.0)),
            "eave": float(h.get("eave", 6.0)), "roof": h.get("roof", "gable"), "pitch": float(h.get("pitch", 45.0)),
            "outline": [tuple(p) for p in h.get("outline", [(-6, -5), (6, -5), (6, 5), (-6, 5)])],
            "ridge": float(h.get("ridge", 1e9))}
    return h


def solid(h):
    """The shell made solid: its roof's slopes taken off (they break into tiles of their own, `roof_tiles`), the walls
    and gables 0.4 m thick, thickened inward; the upper floor as a slab."""
    bm = bmesh.new(); bm.from_mesh(h.data); bm.normal_update()
    top = max(v.co.z for v in bm.verts)
    eave = ARCH["eave"]
    roof = [f for f in bm.faces if eave - 0.7 < f.calc_center_median().z < ARCH["ridge"] + 0.2 and f.normal.z > 0.15 and
            (f.normal.z < 0.97 or ARCH["roof"] == "flat")]
    global ROOF
    ROOF = bpy.data.meshes.new("roof_src")
    rb_ = bmesh.new(); rb_.from_mesh(h.data); rb_.faces.ensure_lookup_table()
    keep = {f.index for f in roof}
    bmesh.ops.delete(rb_, geom=[f for f in rb_.faces if f.index not in keep], context="FACES")
    rb_.to_mesh(ROOF); rb_.free()
    for m in h.data.materials:                                        # (its material: the tiles keep the roof's look)
        ROOF.materials.append(m)
    bmesh.ops.delete(bm, geom=roof, context="FACES")
    bm.to_mesh(h.data); bm.free(); bm = bmesh.new()
    m = h.modifiers.new("s", "SOLIDIFY"); m.thickness = WALL; m.offset = -1.0; m.use_even_offset = True
    m.material_offset_rim = 1; m.material_offset = 1                  # the new inner and rim faces: the core
    bpy.context.view_layer.objects.active = h
    if len(h.data.materials) < 2:
        h.data.materials.append(core_material())
    bpy.ops.object.modifier_apply(modifier="s")
    bm.free()
    # the upper floors: a slab 0.25 m thick at each storey, inside the walls (the outline's box, for an L its wings')
    bm = bmesh.new(); bm.from_mesh(h.data)
    st = 3.0 if ARCH["kind"] == "house" else ARCH["eave"]
    zs = [k * st for k in range(1, int(round(ARCH["eave"] / st)))]
    if INTERIOR and ARCH["roof"] != "flat" and all(abs(z - (ARCH["eave"] - 0.15)) > 1.0 for z in zs):
        zs.append(ARCH["eave"] - 0.15)                                 # the attic's floor: what a hole in the roof shows
    for z in zs:
        for (x0, y0, x1, y1) in boxes_of(ARCH["outline"]):
            x0, x1, y0, y1 = x0 + WALL + 0.6, x1 - WALL - 0.6, y0 + WALL + 0.6, y1 - WALL - 0.6
            if x1 - x0 < 1 or y1 - y0 < 1:
                continue
            g = bmesh.ops.create_cube(bm, size=1.0)
            for v in g["verts"]:
                v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), z - 0.125 + v.co.z * 0.25))
            for f in {f for v in g["verts"] for f in v.link_faces}:
                f.material_index = 1
    if INTERIOR and h.data.materials[0].name == "house":
        while len(h.data.materials) < 2:
            h.data.materials.append(core_material())
        h.data.materials.append(inside_material())
        interior(bm)
    bm.to_mesh(h.data); bm.free()
    return top


# The inside as a hole in the roof shows it (the lead, 2026-12-02: the holes read as flat pale shapes): the walls' inner
# sides, the slabs and the battens on a third material, `inside`, mapped on the trim sheet's felt (undersides and
# walls) and rough boards (tops), so Rendering draws them charred and never as an outside strip (Rendering, round 3).
# (The cut faces, the broken masonry, stay `core`.) INTERIOR=0 leaves them all core, as the first bakes.
INTERIOR = os.environ.get("INTERIOR", "1") != "0"
STRIPS_ = {s_["name"]: s_ for s_ in json.load(open(TRIM, encoding="utf-8"))["strips"]} if os.path.exists(TRIM) else {}


def strip_uv(f, uvl, name):
    """Face `f` mapped onto the trim strip `name` by metres (its two directions: a top's x and y, a wall's run and z),
    clamped to the strip's height (dark, plain strips: a stretch does not show)."""
    st = STRIPS_[name]; n = f.normal
    if abs(n.z) > 0.8:
        cs = [(l.vert.co.x, l.vert.co.y) for l in f.loops]
    else:
        hz = Vector((-n.y, n.x, 0.0)).normalized() if Vector((n.x, n.y, 0)).length > 1e-6 else Vector((1, 0, 0))
        cs = [(l.vert.co.dot(hz), l.vert.co.z) for l in f.loops]
    a0 = min(c[0] for c in cs); b0 = min(c[1] for c in cs)
    for l, (a_, b_) in zip(f.loops, cs):
        u = st["u0"] + min((a_ - a0) / st["tileWidthMetres"], 1.0) * (st["u1"] - st["u0"])
        v = st["v1"] - min((b_ - b0) / st["heightMetres"], 1.0) * (st["v1"] - st["v0"])
        l[uvl].uv = (u, 1.0 - v)


def interior(bm):
    uvl = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.verify()
    for f in bm.faces:
        if f.material_index != 1:
            continue
        f.material_index = 2
        strip_uv(f, uvl, "wall_planks_rough" if f.normal.z > 0.9 else "roof_felt")


def boxes_of(outline):
    """An outline as rectangles: itself if it is one; an L as its two wings (cut at its inner corner, along x)."""
    xs = sorted({p[0] for p in outline}); ys = sorted({p[1] for p in outline})
    if len(outline) == 4:
        return [(xs[0], ys[0], xs[-1], ys[-1])]
    out = []
    for y0, y1 in zip(ys, ys[1:]):
        inside = [x for x in xs if inside_outline(outline, (x + 1e-3, (y0 + y1) / 2)) or inside_outline(outline, (x - 1e-3, (y0 + y1) / 2))]
        if inside:
            out.append((min(inside), y0, max(inside), y1))
    return out


def inside_outline(outline, p):
    """Whether point p (x, y) is inside the outline (crossings)."""
    c = False
    for i in range(len(outline)):
        (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % len(outline)]
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < x0 + (p[1] - y0) * (x1 - x0) / (y1 - y0):
            c = not c
    return c


def inside_material():
    """The inside's faces (the walls' inner sides, the slabs, the battens): their own material, `inside`."""
    m = bpy.data.materials.get("inside") or bpy.data.materials.new("inside")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.12, 0.09, 0.07, 1)   # sooted felt, boards
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
    return m


def core_material():
    m = bpy.data.materials.get("core") or bpy.data.materials.new("core")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.38, 0.33, 1)   # broken brick, plaster
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
    return m


def seeds(h, n, rng):
    """`n` seeds on the house's outer faces, weighted by area, a few more below 3 m; each 0.2 m inside."""
    me = h.data; faces = [p for p in me.polygons if p.material_index == 0]
    w = [p.area * (1.6 if p.center.z < 3.0 else 1.0) for p in faces]
    out = []
    while len(out) < n:
        p = rng.choices(faces, weights=w)[0]
        vs = [me.vertices[i].co for i in p.vertices]
        r = [rng.random() for _ in vs]; s = sum(r)
        q = sum((v * (k / s) for v, k in zip(vs, r)), Vector()) - p.normal * 0.2
        if all((q - o).length > 1.2 for o in out):
            out.append(q)
    return out


def cuts():
    """The planes each cell is cut along, so each piece lies in one wall: each rectangle's two diagonals; for an L, also
    the lines through its inner corner."""
    out = []
    for (x0, y0, x1, y1) in boxes_of(ARCH["outline"]):
        c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, 0)); L_, D_ = x1 - x0, y1 - y0
        out += [(c, Vector((D_, -L_, 0)).normalized()), (c, Vector((D_, L_, 0)).normalized())]
    if len(ARCH["outline"]) > 4:
        for x, y in ARCH["outline"]:
            if inside_outline(ARCH["outline"], (x + 0.3, y + 0.3)) + inside_outline(ARCH["outline"], (x - 0.3, y + 0.3)) + \
                    inside_outline(ARCH["outline"], (x + 0.3, y - 0.3)) + inside_outline(ARCH["outline"], (x - 0.3, y - 0.3)) == 3:
                out += [(Vector((x, y, 0)), Vector((1, 0, 0))), (Vector((x, y, 0)), Vector((0, 1, 0)))]
    return out


def cells(h, pts):
    """The Voronoi cells of `pts` in the solid house: each the house cut by the half-planes to every other seed."""
    out = []
    for i, p in enumerate(pts):
        bm = bmesh.new(); bm.from_mesh(h.data)
        near = sorted((q for k, q in enumerate(pts) if k != i), key=lambda q: (q - p).length)
        for q in near:
            if not bm.verts:
                break
            n = (q - p).normalized(); mid = (p + q) / 2
            if max(v.co.dot(n) for v in bm.verts) < mid.dot(n):
                continue                                              # this plane misses the piece
            r = bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=mid,
                                       plane_no=n, clear_outer=True)
            cut = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
            if cut:
                fill = bmesh.ops.holes_fill(bm, edges=cut, sides=0)
                for f in fill["faces"]:
                    f.material_index = 1
        # each cell cut along the house's two diagonals, so each piece lies in one wall (a corner's L-shaped piece
        # had a hull reaching across into its neighbours, and the simulation burst them apart)
        parts = [bm]
        for co_, nrm in CUTS:
            nxt = []
            for b_ in parts:
                for keep_pos in (True, False):
                    c_ = b_.copy()
                    r = bmesh.ops.bisect_plane(c_, geom=list(c_.verts) + list(c_.edges) + list(c_.faces),
                                               plane_co=co_, plane_no=nrm, clear_outer=not keep_pos,
                                               clear_inner=keep_pos)
                    cut = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
                    if cut:
                        for f in bmesh.ops.holes_fill(c_, edges=cut, sides=0)["faces"]:
                            f.material_index = 1
                    if len(c_.faces) >= 4:
                        nxt.append(c_)
                    else:
                        c_.free()
                b_.free()
            parts = nxt
        for k_, b_ in enumerate(parts):
            bmesh.ops.triangulate(b_, faces=b_.faces)
            nm = "chunk_%02d_%d" % (i, k_)
            me = bpy.data.meshes.new(nm); b_.to_mesh(me); b_.free()
            if volume_of(me) < 0.02:
                bpy.data.meshes.remove(me); continue
            for m in h.data.materials:
                me.materials.append(m)
            ob = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(ob)
            # the chunk's own frame: its origin at its centre of volume's estimate (the vertices' mean)
            c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
            me.transform(Matrix.Translation(-c)); ob.location = c
            out.append(ob)
    return out


def volume_of(me):
    bm = bmesh.new(); bm.from_mesh(me); v = abs(bm.calc_volume(signed=False)); bm.free()
    return v


def flat_material(name, rgb):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True; m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
    return m


def shared_box(name, size, mats, uv=None):
    """One mesh for every instance of a kind: a box `size` (x, y, z) centred on its origin."""
    bm = bmesh.new(); g = bmesh.ops.create_cube(bm, size=1.0)
    for v in g["verts"]:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    if uv:                                                            # the top face on the trim sheet, the rest core
        lay = me.uv_layers.new(name="UVMap")
        for poly in me.polygons:
            top = poly.normal.z > 0.9
            poly.material_index = 0 if top else 1
            for li in poly.loop_indices:
                co = me.vertices[me.loops[li].vertex_index].co
                a = (co.x / size[0] + 0.5); b = (co.y / size[1] + 0.5)
                lay.data[li].uv = (uv[0] + a * (uv[2] - uv[0]), 1 - (uv[1] + b * (uv[3] - uv[1])))
    return me


def place(me, name, loc, rot):
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    ob.location = loc; ob.rotation_euler = rot
    return ob


HOLE = None


def hole_shape(ts):
    """A staged bake's bomb hole in the roof (the lead, round 3: the holes read as skylights): an irregular outline in
    plan round the hit, on the hit's slope (a gable end's straddles the ridge), 11 points at 0.6 to 1.15 of its reach.
    Its tiles are cut along it and fall in stage 1; `in(face)` tells a roof face inside it. Kept in HOLE for staged()."""
    global HOLE
    HOLE = None
    if not STAGED or variant not in "fblr":
        return None
    xs_ = [p[0] for p in ARCH["outline"]]; ys_ = [p[1] for p in ARCH["outline"]]
    x0, x1, y0, y1 = min(xs_), max(xs_), min(ys_), max(ys_)
    K = max(1.0, max(x1 - x0, y1 - y0) / 14.0)
    rng = random.Random("fblr".index(variant) + 31)
    gable = variant in "lr"
    sgn = 0 if gable else (-1 if variant == "f" else 1)
    if gable:
        c = Vector(((x0 + 2.4 * K) if variant == "l" else (x1 - 2.4 * K), (y0 + y1) / 2))
        ax, ay = 2.0 * K, 2.6 * K
    else:
        c = Vector(((x0 + x1) / 2, (y0 + y1) / 2 + sgn * (y1 - y0) / 4))
        ax, ay = 2.6 * K, 0.95 * (y1 - y0) / 4
    ax, ay = min(ax, 0.3 * (x1 - x0)), min(ay, 0.3 * (y1 - y0))      # (a garage's roof keeps most of itself)
    n = 11
    poly = []
    for i in range(n):
        t = 2 * math.pi * (i + 0.35 * (rng.random() - 0.5)) / n; r = 0.6 + 0.55 * rng.random()
        poly.append(Vector((c.x + ax * r * math.cos(t), c.y + ay * r * math.sin(t))))
    pitched = ARCH["roof"] == "gable"
    def inside(f):
        q = f.calc_center_median()
        return inside_outline([(p.x, p.y) for p in poly], (q.x, q.y)) and (not pitched or not sgn or f.normal.y * sgn > 0.05)
    HOLE = {"poly": poly, "c": c, "reach": max(ax, ay) * 1.15 + 2 * ts, "in": inside, "sgn": sgn, "K": K}
    return HOLE


def hole_dist(q):
    """How far plan point q lies outside the hole's outline (negative inside), m: by its nearest edge."""
    poly = HOLE["poly"]; best = 1e9
    for p, r in zip(poly, poly[1:] + poly[:1]):
        d = r - p; t = max(0.0, min(1.0, (q - p).dot(d) / max(d.length_squared, 1e-9)))
        best = min(best, (q - (p + d * t)).length)
    return -best if inside_outline([(p.x, p.y) for p in poly], (q.x, q.y)) else best


def roof_tiles_of_roof():
    """The house's own roof (kept by `solid`) cut on a grid into about 80 tiles, each made 0.15 m thick upward (clear
    of the gables' tops): its top the roof's strip as the house has it, its edges the core."""
    out = []
    bm = bmesh.new(); bm.from_mesh(ROOF); bm.normal_update()
    area = sum(f.calc_area() for f in bm.faces)
    if area < 1.0:
        bm.free(); return out
    ts = max(0.7, math.sqrt(area / float(os.environ.get("TILES", 80))))   # (TILES=160: a ragged hole's edge)
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]
    for x in [math.floor(min(xs) / ts) * ts + k * ts for k in range(1, int((max(xs) - min(xs)) / ts) + 2)]:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(x, 0, 0), plane_no=(1, 0, 0))
    for y in [math.floor(min(ys) / ts) * ts + k * ts for k in range(1, int((max(ys) - min(ys)) / ts) + 2)]:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, y, 0), plane_no=(0, 1, 0))
    H = hole_shape(ts)
    if H:                                                             # the bomb's hole cut into the tiles it crosses
        near = lambda: [f for f in bm.faces if (f.calc_center_median().xy - H["c"]).length < H["reach"]]
        poly = H["poly"]
        for p, q in zip(poly, poly[1:] + poly[:1]):                   # its outline: broken, slanting tile edges
            g = near(); e = {x for f in g for x in f.edges}; v = {x for f in g for x in f.verts}
            bmesh.ops.bisect_plane(bm, geom=list(v) + list(e) + g, plane_co=(p.x, p.y, 0), plane_no=(q.y - p.y, p.x - q.x, 0))
        hs = ts / 2                                                   # inside it, smaller pieces
        for k in range(-8, 9):
            for no, co in (((1, 0, 0), (H["c"].x + k * hs, 0, 0)), ((0, 1, 0), (0, H["c"].y + k * hs, 0))):
                g = [f for f in near() if H["in"](f)]; e = {x for f in g for x in f.edges}; v = {x for f in g for x in f.verts}
                if g:
                    bmesh.ops.bisect_plane(bm, geom=list(v) + list(e) + g, plane_co=co, plane_no=no)
    cells_ = {}
    for f in bm.faces:
        c = f.calc_center_median()
        if H and H["in"](f):
            cells_.setdefault(("h", math.floor(c.x / (ts / 2)), math.floor(c.y / (ts / 2)), f.normal.y > 0.1), []).append(f.index)
        else:
            cells_.setdefault((math.floor(c.x / ts), math.floor(c.y / ts), f.normal.y > 0.1), []).append(f.index)
    me_all = bpy.data.meshes.new("roof_cut"); bm.to_mesh(me_all); bm.free()
    for k, (key, idx) in enumerate(cells_.items()):
        t = bmesh.new(); t.from_mesh(me_all); t.faces.ensure_lookup_table()
        keep = set(idx)
        bmesh.ops.delete(t, geom=[f for f in t.faces if f.index not in keep], context="FACES")
        t.normal_update()
        nref = sum((f.normal for f in t.faces), Vector()).normalized()  # out of the roof
        top = {f.index for f in t.faces}
        before = sum((v.co for v in t.verts), Vector()) / len(t.verts)
        bmesh.ops.solidify(t, geom=list(t.faces), thickness=0.15)    # the roof's own faces (their uvs) stay on top
        t.faces.ensure_lookup_table(); t.normal_update()
        for f in t.faces:                                             # the top keeps the roof's strip; the underside
            f.material_index = 0 if (f.index in top and f.normal.dot(nref) > 0.7) else 1   # and edges the core
        after = sum((v.co for v in t.verts), Vector()) / len(t.verts)
        lift = 0.15 if (after - before).dot(nref) < 0 else 0.0        # the tile lifted clear of the gables' tops
        for v in t.verts:
            v.co += nref * lift
        name = ("tile_h%03d" if key[0] == "h" else "tile_%03d") % k   # (`tile_h`: in the hole, stage 1)
        me = bpy.data.meshes.new(name); t.to_mesh(me); t.free()
        if not me.vertices:
            continue
        own = [m for m in ROOF.materials if m.name not in ("core", "timber")]
        for m in (own[0] if own else bpy.data.materials["house"], core_material()):
            me.materials.append(m)
        c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        me.transform(Matrix.Translation(-c))
        out.append(place(me, name, c, (0, 0, 0)))
    bpy.data.meshes.remove(me_all)
    return out


def roof_tiles(spec):
    """The roof's two slopes as tiles about 1.5 m a side, each an instance of one mesh: its top the clay roof's strip
    (one tile's worth of it), its edges the core; 0.15 m thick, on the slopes the sample house builds (on top of the
    plane, clear of the gables' tops)."""
    st = {s_["name"]: s_ for s_ in spec["strips"]}["roof_clay"]
    L, D, EAVE, OVER, VERGE = 12.0, 10.0, 6.0, 0.4, 0.3
    along, nx = L + 2 * VERGE, 8
    slope = (D / 2 + OVER) * math.sqrt(2.0); ny = 5
    tw, th = along / nx, slope / ny
    du = tw / st["tileWidthMetres"] * (st["u1"] - st["u0"]); dv = th / st["heightMetres"] * (st["v1"] - st["v0"])
    me = shared_box("roof_tile", (tw, th, 0.15), [bpy.data.materials["house"] if "house" in bpy.data.materials
                    else bpy.data.materials[0], core_material()], uv=(st["u0"], st["v0"], st["u0"] + du, st["v0"] + dv))
    out = []
    for side in (-1, 1):
        for i in range(nx):
            for j in range(ny):
                x = -along / 2 + (i + 0.5) * tw
                d = (j + 0.5) * th                                    # down the slope from the ridge
                y = side * d / math.sqrt(2.0); z = 11.0 - d / math.sqrt(2.0)
                n = Vector((0, side, 1)).normalized()
                out.append(place(me, "tile_%s%d%d" % ("ns"[side > 0], i, j), Vector((x, y, z)) + n * 0.08,
                                 (math.radians(-side * 45.0), 0, 0)))
    return out


def timbers():
    """A gable roof's timbers, by the house's size: the ridge beam in two halves, a rafter pair every 3 m or so; dark
    wood, under the roof's plane."""
    if ARCH["roof"] != "gable":
        return []
    wood = flat_material("timber", (0.24, 0.16, 0.1))
    L_, D_, eave, pt = ARCH["length"], ARCH["depth"], ARCH["eave"], math.radians(ARCH["pitch"])
    ridge_z = eave + D_ / 2 * math.tan(pt)
    rl = D_ / 2 / math.cos(pt) * 0.9
    ridge = shared_box("timber_r", (L_ / 2 - 0.4, 0.2, 0.22), [wood]); raft = shared_box("timber_f", (0.16, rl, 0.2), [wood])
    out = [place(ridge, "ridge_%d" % k, (x, 0, ridge_z - 0.45), (0, 0, 0)) for k, x in enumerate((-L_ / 4, L_ / 4))]
    xs = [(-L_ / 2 + 1.5 + i * (L_ - 3) / max(1, round((L_ - 3) / 3))) for i in range(int(round((L_ - 3) / 3)) + 1)]
    for k, x in enumerate(xs[1:-1] if len(xs) > 2 else xs):
        for side in (-1, 1):
            n = Vector((0, side * math.sin(pt), math.cos(pt)))
            d = D_ / 4
            c = Vector((x, side * d, ridge_z - d * math.tan(pt))) - n * 0.2
            out.append(place(raft, "rafter_%d%s" % (k, "ns"[side > 0]), c, (-side * pt, 0, 0)))
    return out


def battens():
    """A gable roof's battens: laths across the rafters every 0.9 m down each slope, in 2.4 m lengths (a hole breaks
    some and leaves the rest), just under the tiles; their tops on the trim's rough boards, their sides the core."""
    if ARCH["roof"] != "gable" or not INTERIOR:
        return []
    L_, D_, eave, pt = ARCH["length"], ARCH["depth"], ARCH["eave"], math.radians(ARCH["pitch"])
    ridge_z = eave + D_ / 2 * math.tan(pt); slope = D_ / 2 / math.cos(pt)
    st = STRIPS_.get("wall_planks_rough")
    uv = (st["u0"], st["v0"], st["u0"] + 2.4 / st["tileWidthMetres"] * (st["u1"] - st["u0"]), st["v0"] + 0.06 / st["heightMetres"] * (st["v1"] - st["v0"])) if st else None
    me = shared_box("batten", (2.35, 0.07, 0.05), [inside_material(), core_material()], uv=uv)
    out = []
    nseg = max(1, int(round(L_ / 2.4)))
    for side in (-1, 1):
        n = Vector((0, side * math.sin(pt), math.cos(pt)))
        for j, d in enumerate(np.arange(0.5, slope - 0.2, 0.9)):
            for i in range(nseg):
                x = -L_ / 2 + (i + 0.5) * L_ / nseg
                c = Vector((x, side * d * math.cos(pt), ridge_z - d * math.sin(pt))) - n * 0.12
                out.append(place(me, "batten_%s%02d%02d" % ("ns"[side > 0], j, i), c, (-side * pt, 0, 0)))
    return out


def rubble(rng, n=70):
    """The ground floor's contents and broken inner walls: `n` small pieces, instances of three rough shapes, packed
    inside the ground floor (out of sight until it breaks); in the end they make the pile a mound."""
    shapes = []
    for k in range(3):
        bm = bmesh.new()
        for _ in range(12):
            bm.verts.new((rng.uniform(-0.35, 0.35), rng.uniform(-0.3, 0.3), rng.uniform(-0.25, 0.25)))
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        me = bpy.data.meshes.new("rubble_%d" % k); bm.to_mesh(me); bm.free(); me.materials.append(core_material())
        shapes.append(me)
    ol = ARCH["outline"]; xs_ = [p[0] for p in ol]; ys_ = [p[1] for p in ol]
    spots = [(x, y, z) for z in (0.55, 1.35) for x in np.arange(min(xs_) + 1.0, max(xs_) - 0.9, 1.15)
             for y in np.arange(min(ys_) + 1.0, max(ys_) - 0.9, 1.13)
             if all(inside_outline(ol, (x + dx, y + dy)) for dx in (-0.9, 0.9) for dy in (-0.9, 0.9))]
    rng.shuffle(spots)
    n = min(n, len(spots))
    return [place(shapes[k % 3], "rubble_%02d" % k, Vector(spots[k]), (0, 0, rng.uniform(0, 6.28))) for k in range(n)]


def proxies(vis):
    """Each visible piece's body: a copy 3% smaller (neighbours' hulls do not start overlapped), simulated in its
    place; the visible pieces, full size and seamless before the hit, take the bodies' motion afterwards."""
    out = {}
    for ob in vis:
        me = ob.data.copy(); me.transform(Matrix.Scale(0.97, 4))
        px = bpy.data.objects.new("px_" + ob.name, me); bpy.context.scene.collection.objects.link(px)
        px.location = ob.location.copy(); px.rotation_mode = ob.rotation_mode     # (not matrix_world: a new object's
        px.rotation_euler = ob.rotation_euler.copy(); out[ob] = px                # is identity until the scene updates)
    return out


def volume(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data); v = abs(bm.calc_volume(signed=False)); bm.free()
    return max(v, 0.01)


def simulate(chunks, variant, top):
    """Rigid bodies on every chunk, a ground, the variant's kick, baked; returns the bake's seconds."""
    sc = bpy.context.scene; sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 1, FPS * SECONDS
    bpy.ops.rigidbody.world_add()
    w = sc.rigidbody_world; w.substeps_per_frame = 4; w.solver_iterations = 20
    w.point_cache.frame_start, w.point_cache.frame_end = 1, FPS * SECONDS
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -1.0)); g = bpy.context.object; g.name = "ground"
    g.scale = (300, 300, 2.0)                                         # a thick slab: the pieces never pass through
    bpy.ops.rigidbody.object_add(type="PASSIVE"); g.rigid_body.friction = 0.9; g.rigid_body.collision_shape = "BOX"
    for x in ((-(ARCH["length"] / 2 + 9.0), ARCH["length"] / 2 + 9.0) if os.environ.get("NEIGHBOURS", "1") != "0" else ()):   # the row's neighbours (NEIGHBOURS=0: a building alone, the Brocken's), 3 m off:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, 4.5)); nb = bpy.context.object   # what lands on them
        nb.name = "neighbour"; nb.scale = (12.0, 10.0, 9.0)                                   # stays on them
        bpy.ops.rigidbody.object_add(type="PASSIVE"); nb.rigid_body.collision_shape = "BOX"; nb.rigid_body.friction = 0.8
    rng = random.Random({"a": 1, "b": 2, "c": 3}.get(variant, 7))
    for ob in chunks:
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.rigidbody.object_add(type="ACTIVE")
        rb = ob.rigid_body; rb.mass = max(volume(ob) * 1800.0, 400.0)  # (no sliver light enough to fly off)
        # the wall cells by their own shape (a corner's hull reached into the rooms and its neighbours and burst them
        # apart; the bodies are shrunk copies, so no two share a face); the tiles, timbers and rubble are convex
        rb.collision_shape = os.environ.get("CELLSHAPE", "CONVEX_HULL") if ob.name.startswith("px_chunk") else "CONVEX_HULL"
        if ob.name.startswith("px_rubble"):                           # the contents weighted 8 times: a field pushes
            rb.mass *= 8.0                                            # every body alike, and threw them at 60 m/s
        rb.friction = 0.8; rb.restitution = 0.05; rb.collision_margin = 0.005
        rb.linear_damping = 0.4; rb.angular_damping = 0.4
        ob.select_set(False)
    if STAGED:
        staged(chunks, variant)
        return 0.0
    # the charge (b) and the shell's hit (c): a force field's pulse over the first five frames; a small building (under
    # 40 m2: a garage, a shed) is blown apart in every variant, nothing left standing (the lead's call)
    area = abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ARCH["outline"], ARCH["outline"][1:] + ARCH["outline"][:1]))) / 2
    small = area < 40.0
    if small and variant == "a":
        bpy.ops.object.effector_add(type="FORCE", location=(0.0, 0.0, 0.3)); f = bpy.context.object
        f.field.use_max_distance = True; f.field.distance_max = 8.0; f.field.flow = 0.0
        for fr, k in ((1, 1.0), (5, 1.0), (6, 0.0)):
            f.field.strength = 1.2e6 * k; f.keyframe_insert(data_path="field.strength", frame=fr)
    if variant in "bc":
        if variant == "b":
            bpy.ops.object.effector_add(type="FORCE", location=(0.0, 0.0, 1.5)); f = bpy.context.object
            f.field.falloff_type = "SPHERE"; f.field.use_max_distance = True; f.field.distance_max = 12.0
            peak = 3.0e5                                               # (Blender scales a field on a rigid body
                                                                          # to about 5% of its strength)
        else:
            bpy.ops.object.effector_add(type="FORCE", location=(0.0, -ARCH["depth"] / 2 - 5.0, 1.0)); f = bpy.context.object
            f.field.use_max_distance = True; f.field.distance_max = 10.0      # street: in a row, the gables touch)
            peak = 2.0e6
        f.field.flow = 0.0
        peak = 1.2e6 if small else peak * min(1.0, area / 120.0)      # (a mid-sized house pushed as lightly as it weighs)
        for fr, k in ((1, 1.0), (5, 1.0), (6, 0.0)):                  # positive strength: away from the field's place
            f.field.strength = peak * k; f.keyframe_insert(data_path="field.strength", frame=fr)
    return 0.0


# The staged fall (STAGED=1; the owner, 2026-12-02: "building get damaged in stages and have parts of them crumble before
# they collapse completely"): one bake, its variants the hit's side (f front, -y; b back; l the -x gable; r the +x one),
# its pieces held still (kinematic) until their stage lets them go:
#   1 damaged (0 to S1): the roof over the hit caves in, the wall section at the hit blown in; the rest held;
#   2 burning (S1 to S2): the corner or gable nearest the hit crumbles to the ground floor; the timbers stay (the beams);
#   3 collapse (S2 to the end): everything goes, under its own weight.
# tools/split_stages.mjs cuts the bake's one clip into `damaged`, `burning` and `collapse` at S1 and S2.
STAGED = os.environ.get("STAGED") == "1"
S1, S2 = 2.0, 5.0                                                     # the stages' starts, s


def staged(chunks, side):
    """The pieces each stage lets go, by the hit's side, held kinematic till then; a pulse at the hit for stage 1 and
    at the corner for stage 2."""
    xs_ = [p[0] for p in ARCH["outline"]]; ys_ = [p[1] for p in ARCH["outline"]]
    x0, x1, y0, y1 = min(xs_), max(xs_), min(ys_), max(ys_)
    out_ = {"f": Vector((0, -1, 0)), "b": Vector((0, 1, 0)), "l": Vector((-1, 0, 0)), "r": Vector((1, 0, 0))}[side]
    hit = {"f": Vector(((x0 + x1) / 2, y0, 2.0)), "b": Vector(((x0 + x1) / 2, y1, 2.0)),
           "l": Vector((x0, (y0 + y1) / 2, 2.0)), "r": Vector((x1, (y0 + y1) / 2, 2.0))}[side]
    corner = {"f": Vector((x1, y0, 0)), "b": Vector((x0, y1, 0)), "l": Vector((x0, (y0 + y1) / 2, 0)), "r": Vector((x1, (y0 + y1) / 2, 0))}[side]
    if not side in "lr":                                              # (an L's corner: the outline's nearest real one)
        corner = min((Vector((p[0], p[1], 0)) for p in ARCH["outline"]), key=lambda q: (q - corner).length)
    gable = side in "lr"
    K = max(1.0, max(x1 - x0, y1 - y0) / 14.0)                        # (a church's damage the size of its walls, not a house's)
    srand = random.Random("fblr".index(side) + 11)
    st1, st2, hang = set(), set(), []
    for ob in chunks:
        c = ob.location
        kind = ob.name[3:].split("_")[0]                             # (px_chunk_.., px_tile_.., px_rubble_.., px_ridge..)
        d_hit = (Vector((c.x, c.y, c.z)) - hit).length
        on_side = (c - hit).dot(out_) > -1.2                          # in the hit's wall, not across the house
        slope_ok = HOLE is not None and (not HOLE["sgn"] or ARCH["roof"] != "gable" or (c.y - (y0 + y1) / 2) * HOLE["sgn"] > -0.3)
        if kind == "chunk" and d_hit < 2.8 * K and on_side and c.z < 4.5 * K:
            st1.add(ob)
        elif HOLE and kind == "tile":                                 # the hole's tiles fall; a few at its rim hang
            if ob.name.startswith("px_tile_h"):
                st1.add(ob)
            elif slope_ok and ARCH["eave"] > 3.5 and hole_dist(c.xy) < 0.9 and srand.random() < 0.4:   # (a garage's
                                                                      # low roof sits in the blast: its hung tiles flipped up)
                st1.add(ob); hang.append(ob)
        elif HOLE and kind == "batten":                               # half the laths over it fall, the rest hang by
            d = hole_dist(c.xy)                                       # an end, as do some at its rim
            if slope_ok and (d < 0 or (d < 1.0 and srand.random() < 0.35)):
                st1.add(ob)
                if d >= 0 or srand.random() < 0.5:
                    hang.append(ob)
        elif kind == "tile" and abs((c.x if not gable else c.y) - (hit.x if not gable else hit.y)) < 2.6 * K * (0.6 + 0.6 * srand.random()) and                 ((c.y - (y0 + y1) / 2) * out_.y > 0 if not gable else abs(c.x - hit.x) < 3.5 * K) and srand.random() < 0.8:
            st1.add(ob)                                               # (a ragged hole, not a strip: some tiles hang on)
        elif kind == "batten" and abs((c.x if not gable else c.y) - (hit.x if not gable else hit.y)) < 2.2 * K and                 ((c.y - (y0 + y1) / 2) * out_.y > 0 if not gable else abs(c.x - hit.x) < 3.0 * K) and srand.random() < 0.5:
            st1.add(ob)                                               # (half the laths over the hole broken, half hanging)
        elif kind == "rubble" and d_hit < 3.0 * K:
            st1.add(ob)
        reach = abs(c.x - corner.x) < 3.2 * K if gable else Vector((c.x - corner.x, c.y - corner.y)).length < 4.2 * K
        if ob not in st1 and reach and kind in ("chunk", "tile", "rubble", "batten") and c.z > 1.1:
            st2.add(ob)
    F1, F2 = int(S1 * FPS) + 1, int(S2 * FPS) + 1
    for ob in chunks:                                                 # held till its stage, then let go
        if ob in st1:
            continue
        start = F1 if ob in st2 else F2
        ob.rigid_body.kinematic = True; ob.rigid_body.keyframe_insert("kinematic", frame=1)
        ob.rigid_body.keyframe_insert("kinematic", frame=start - 1)
        ob.rigid_body.kinematic = False; ob.rigid_body.keyframe_insert("kinematic", frame=start)
    for fr0, at, peak in ((1, hit + out_ * 2.5, 2.5e5), (F1, Vector((corner.x, corner.y, 5.0)) + out_ * 2.5, 1.5e5)):
        bpy.ops.object.effector_add(type="FORCE", location=at); f = bpy.context.object
        f.field.use_max_distance = True; f.field.distance_max = 4.5 * K; f.field.flow = 0.0
        f.field.strength = 0.0; f.keyframe_insert(data_path="field.strength", frame=max(1, fr0 - 1))
        for fr, k in ((fr0, 1.0), (fr0 + 4, 1.0), (fr0 + 5, 0.0)):     # positive: away from the field, into the house
            f.field.strength = peak * k; f.keyframe_insert(data_path="field.strength", frame=fr)
    ground = bpy.data.objects["ground"]
    for ob in hang:                                                   # hung by a hinge at its edge away from the hole
        c = ob.location.copy()                                        # (or a lath's far end), let go when all falls
        if ob.name.startswith("px_batten"):
            end = 1.17 if abs(c.x + 1.17 - HOLE["c"].x) > abs(c.x - 1.17 - HOLE["c"].x) else -1.17
            pivot, axis = c + Vector((end, 0, 0)), Vector((0, 1, 0))
        else:
            a = Vector((c.x - HOLE["c"].x, c.y - HOLE["c"].y, 0))
            a = a.normalized() if a.length > 1e-6 else Vector((1, 0, 0))
            pivot, axis = c + a * (0.45 * max(ob.dimensions.x, ob.dimensions.y)), Vector((-a.y, a.x, 0))
        bpy.ops.object.empty_add(location=pivot); e = bpy.context.object; e.name = "hinge_" + ob.name
        e.rotation_euler = axis.to_track_quat("Z", "Y").to_euler()
        bpy.ops.rigidbody.constraint_add(); rc = e.rigid_body_constraint
        rc.type = "HINGE"; rc.object1 = ob; rc.object2 = ground; rc.disable_collisions = True
        rc.enabled = True; rc.keyframe_insert("enabled", frame=F2 - 1)
        rc.enabled = False; rc.keyframe_insert("enabled", frame=F2)
    print("STAGES", side, "1:", len(st1), "2:", len(st2), "3:", len(chunks) - len(st1) - len(st2), "hang:", len(hang))


def to_keys(chunks, px):
    """The simulation stepped frame by frame (Bullet runs only on the next frame, so this is the bake; its seconds
    returned), every STEP-th frame's places written as keyframes, the rigid bodies then removed."""
    sc = bpy.context.scene
    mats = {ob: [] for ob in chunks}
    frames = list(range(1, FPS * SECONDS + 1, STEP))
    if frames[-1] != FPS * SECONDS:
        frames.append(FPS * SECONDS)
    t0 = time.time()
    for f in range(1, FPS * SECONDS + 1):
        sc.frame_set(f)
        if f in frames:
            for ob in chunks:
                mats[ob].append(px[ob].matrix_world.copy())
    baked = time.time() - t0
    early = sorted(((m[3].translation - m[0].translation).length, ob.name) for ob, m in mats.items())[-8:]
    print("EARLY", [(n, round(d, 2)) for d, n in early])
    far = sorted(((m[-1].translation - m[0].translation).length, ob.name, tuple(round(c, 1) for c in m[0].translation)) for ob, m in mats.items())[-3:]
    print("FAR", far)
    moved = sorted((m[-1].translation - m[0].translation).length for m in mats.values())
    print("MOVED median %.2f max %.2f" % (moved[len(moved) // 2], moved[-1]))
    for e in [o for o in bpy.data.objects if o.name.startswith("hinge_")]:   # (the hinges before their bodies:
        bpy.data.objects.remove(e)                                    # Blender crashed the other way round)
    for ob in chunks:
        ob.animation_data_clear()
        bpy.data.objects.remove(px[ob])
        ob.rotation_mode = "QUATERNION"
        for f, m in zip(frames, mats[ob]):
            loc, rot, _s = m.decompose()
            ob.location = loc; ob.rotation_quaternion = rot
            ob.keyframe_insert("location", frame=f); ob.keyframe_insert("rotation_quaternion", frame=f)
    return frames, baked


def skin(chunks, frames, variant):
    """The pieces as ONE skinned mesh: an armature with a bone per piece (at the piece's place, its rest the house
    standing), the pieces' meshes joined in the house's frame, each vertex wholly its piece's bone; uvs kept (the
    house's faces carry the trim sheet's); two materials, house and core (the timbers on core). The bones keyed from
    the pieces' baked motion. Returns the armature and the mesh object."""
    sc = bpy.context.scene
    arm_d = bpy.data.armatures.new("collapse_" + variant); arm = bpy.data.objects.new("collapse_" + variant, arm_d)
    sc.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm
    sc.frame_set(1)
    rest = {ob: ob.matrix_world.copy() for ob in chunks}
    bpy.ops.object.mode_set(mode="EDIT")
    for ob in chunks:
        b = arm_d.edit_bones.new(ob.name); b.head = rest[ob].translation; b.tail = rest[ob].translation + Vector((0, 0, 0.3))
    bpy.ops.object.mode_set(mode="OBJECT")
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); dl = bm.verts.layers.deform.verify()
    own = [m for m in bpy.data.materials if m.name not in ("core", "timber", "g", "inside") and not m.name.startswith("Material")]
    mats = [own[0] if own else core_material(), core_material()]      # the building's own material (a house's `house`)
    if INTERIOR and "inside" in bpy.data.materials:
        mats.append(bpy.data.materials["inside"])                     # the inside's faces, a third (a hole shows them)
    for gi, ob in enumerate(chunks):
        t = bmesh.new(); t.from_mesh(ob.data); t.transform(rest[ob])
        tuv = t.loops.layers.uv.get("UVMap")
        vmap = {v: bm.verts.new(v.co) for v in t.verts}
        for v in vmap.values():
            v[dl][gi] = 1.0
        for f in t.faces:
            try:
                nf = bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            src = ob.data.materials[f.material_index].name if f.material_index < len(ob.data.materials) else "core"
            nf.material_index = 2 if src == "inside" and len(mats) > 2 else 0 if src not in ("core", "timber") else 1
            for l_new, l_old in zip(nf.loops, f.loops):
                l_new[uv].uv = l_old[tuv].uv if tuv is not None else (0.0, 0.0)
        t.free()
    me = bpy.data.meshes.new("collapse_%s_mesh" % variant); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    body = bpy.data.objects.new("collapse_%s_mesh" % variant, me); sc.collection.objects.link(body)
    for ob in chunks:
        body.vertex_groups.new(name=ob.name)
    body.parent = arm; mod = body.modifiers.new("arm", "ARMATURE"); mod.object = arm
    # the bones keyed: each bone's pose so its vertices move as its piece moved (piece now x piece at rest, inverted)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="POSE")
    for f in frames:
        sc.frame_set(f)
        for ob in chunks:
            pb = arm.pose.bones[ob.name]; pb.rotation_mode = "QUATERNION"
            pb.matrix = ob.matrix_world @ rest[ob].inverted() @ arm_d.bones[ob.name].matrix_local
        bpy.context.view_layer.update()
        for ob in chunks:
            pb = arm.pose.bones[ob.name]
            pb.keyframe_insert("location", frame=f); pb.keyframe_insert("rotation_quaternion", frame=f)
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm, body


def export(chunks, variant, frames):
    sc = bpy.context.scene
    arm, body = skin(chunks, frames, variant)
    for o in list(sc.objects):
        if o not in (arm, body):
            bpy.data.objects.remove(o)
    chunks = [body]
    root = arm
    if os.environ.get("TURN"):                                        # a building baked lying along +X turned back to
        arm.rotation_euler = (0, 0, math.radians(float(os.environ["TURN"])))   # its own bearing (the church: 12.2 degrees)
    root["about"] = ("The strike game's building-collapse prototype, variant %s: a 12 x 10 m two-storey gabled house in "
                     "%d pieces as one skinned mesh, a bone per piece, baked from Bullet; one animation, %d fps, %d s; "
                     "the last frame is the rubble pile. The house's faces carry the trim sheet's uvs (material "
                     "`house`), the cut faces and timbers material `core`." % (variant, len(arm.data.bones), FPS // STEP, SECONDS))
    path = os.path.join(OUT, "collapse_%s.glb" % variant)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_extras=True, export_animations=True,
                              export_animation_mode="ACTIONS", export_skins=True, export_frame_range=True,
                              export_force_sampling=True, export_frame_step=STEP, export_image_format="NONE",
                              export_materials="EXPORT",
                              export_texcoords=True)
    return path


report = {}
for variant in VARIANTS:
    h = fresh()
    top = solid(h)
    per = 2 * (ARCH["length"] + ARCH["depth"]) * ARCH["eave"]           # the walls' area: a seed for every 8 m2
    pts = seeds(h, int(min(60, max(10, per / 8.0))) if CHUNKS <= 0 else CHUNKS, random.Random(1985))
    CUTS = cuts()
    t0 = time.time(); chunks = cells(h, pts); t_cut = time.time() - t0
    bpy.data.objects.remove(h)
    area = abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ARCH["outline"], ARCH["outline"][1:] + ARCH["outline"][:1]))) / 2
    chunks += roof_tiles_of_roof() + timbers() + battens() + rubble(random.Random(7), int(min(90, area / 1.7)))
    px = proxies(chunks)
    simulate(list(px.values()), variant, top)
    frames, t_bake = to_keys(chunks, px)
    shared = len({ob.data.name for ob in chunks})
    tris = sum(sum(len(q.vertices) - 2 for q in ob.data.polygons) for ob in chunks)
    tris_u = tris
    n_pieces = len(chunks)
    path = export(chunks, variant, frames)
    report[variant] = {"pieces": n_pieces, "bones": n_pieces, "triangles": tris, "bytes": os.path.getsize(path),
                       "cutSeconds": round(t_cut, 1), "bakeSeconds": round(t_bake, 1), "keys": len(frames)}
    print("VARIANT", variant, json.dumps(report[variant]))
json.dump(report, open(os.path.join(OUT, "collapse_report.json"), "w"), indent=1)
