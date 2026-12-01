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
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
HOUSE, OUT = a[0], a[1]
CHUNKS = int(a[2]) if len(a) > 2 else 32
TRIM = os.environ.get("TRIM", "assets/houses/trim.json")              # the trim sheet's spec (its strips' rectangles)
VARIANTS = a[3] if len(a) > 3 else "abc"
FPS, SECONDS, STEP = 30, 5, 2
NEIGHBOUR = 15.0                                                      # the neighbours' middles, m along the row (x)
WALL, ROOF = 0.4, 0.25                                                # the solid's thicknesses, m
os.makedirs(OUT, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=HOUSE)
    h = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    h.name = "house"
    return h


def solid(h):
    """The shell made solid: its roof's slopes taken off (they break into tiles of their own, `roof_tiles`), the walls
    and gables 0.4 m thick, thickened inward; the upper floor as a slab."""
    bm = bmesh.new(); bm.from_mesh(h.data); bm.normal_update()
    top = max(v.co.z for v in bm.verts)
    if not os.environ.get("KEEPROOF"):
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if 0.4 < f.normal.z < 0.95 and f.calc_center_median().z > 5.0],
                         context="FACES")
    bm.to_mesh(h.data); bm.free(); bm = bmesh.new()
    m = h.modifiers.new("s", "SOLIDIFY"); m.thickness = WALL; m.offset = -1.0; m.use_even_offset = True
    m.material_offset_rim = 1; m.material_offset = 1                  # the new inner and rim faces: the core
    bpy.context.view_layer.objects.active = h
    if len(h.data.materials) < 2:
        h.data.materials.append(core_material())
    bpy.ops.object.modifier_apply(modifier="s")
    bm.free()
    # the upper floor: a slab 0.25 m thick at 3.0 m, inside the walls
    bm = bmesh.new(); bm.from_mesh(h.data)
    xs = [v.co.x for v in bm.verts]; ys = [v.co.y for v in bm.verts]
    x0, x1 = min(xs) + WALL + 0.6, max(xs) - WALL - 0.6; y0, y1 = min(ys) + WALL + 0.6, max(ys) - WALL - 0.6
    g = bmesh.ops.create_cube(bm, size=1.0)
    for v in g["verts"]:
        v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), 2.875 + v.co.z * 0.25))
    for f in {f for v in g["verts"] for f in v.link_faces}:
        f.material_index = 1
    bm.to_mesh(h.data); bm.free()
    return top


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
        for nrm in ([] if os.environ.get("NODIAG") else (Vector((10.0, -12.0, 0)).normalized(), Vector((10.0, 12.0, 0)).normalized())):
            nxt = []
            for b_ in parts:
                for keep_pos in (True, False):
                    c_ = b_.copy()
                    r = bmesh.ops.bisect_plane(c_, geom=list(c_.verts) + list(c_.edges) + list(c_.faces),
                                               plane_co=(0, 0, 0), plane_no=nrm, clear_outer=not keep_pos,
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
            nm = "chunk_%02d%s" % (i, "abcd"[k_])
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
    """The roof's timbers: the ridge beam in two lengths of 6 m, four rafters of 7 m; dark wood."""
    wood = flat_material("timber", (0.24, 0.16, 0.1))
    ridge = shared_box("timber_6", (6.0, 0.2, 0.22), [wood]); raft = shared_box("timber_7", (0.16, 7.0, 0.2), [wood])
    out = [place(ridge, "ridge_%d" % k, (x, 0, 10.6), (0, 0, 0)) for k, x in enumerate((-2.9, 3.1))]   # under the
    for k, (x, side) in enumerate(((-3.0, -1), (3.0, -1), (-3.0, 1), (3.0, 1))):                       # roof's plane
        n = Vector((0, side, 1)).normalized()
        c = Vector((x, side * 2.55, 11.0 - 2.55)) - n * 0.16
        out.append(place(raft, "rafter_%d" % k, c, (math.radians(-side * 45.0), 0, 0)))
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
    spots = [(x, y, z) for z in (0.55, 1.35) for x in [-4.6 + 1.15 * i for i in range(9)]
             for y in [-3.4 + 1.13 * j for j in range(7)]]
    rng.shuffle(spots)
    return [place(shapes[k % 3], "rubble_%02d" % k, spots[k], (0, 0, rng.uniform(0, 6.28))) for k in range(n)]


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
    for x in (-NEIGHBOUR, NEIGHBOUR):                                 # the row's neighbours, gable to gable, 3 m off:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, 4.5)); nb = bpy.context.object   # what lands on them
        nb.name = "neighbour"; nb.scale = (12.0, 10.0, 9.0)                                   # stays on them
        bpy.ops.rigidbody.object_add(type="PASSIVE"); nb.rigid_body.collision_shape = "BOX"; nb.rigid_body.friction = 0.8
    rng = random.Random({"a": 1, "b": 2, "c": 3}[variant])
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
        rb.linear_damping = 0.15; rb.angular_damping = 0.3
        ob.select_set(False)
    # the charge (b) and the shell's hit (c): a force field's pulse over the first five frames
    if variant in "bc":
        if variant == "b":
            bpy.ops.object.effector_add(type="FORCE", location=(0.0, 0.0, 1.5)); f = bpy.context.object
            f.field.falloff_type = "SPHERE"; f.field.use_max_distance = True; f.field.distance_max = 12.0
            peak = 3.0e5                                               # (Blender scales a field on a rigid body
                                                                          # to about 5% of its strength)
        else:
            bpy.ops.object.effector_add(type="FORCE", location=(0.0, -10.0, 1.0)); f = bpy.context.object   # (the
            f.field.use_max_distance = True; f.field.distance_max = 10.0      # street: in a row, the gables touch)
            peak = 2.0e6
        f.field.flow = 0.0
        for fr, k in ((1, 1.0), (5, 1.0), (6, 0.0)):                  # positive strength: away from the field's place
            f.field.strength = peak * k; f.keyframe_insert(data_path="field.strength", frame=fr)
    return 0.0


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
    moved = sorted((m[-1].translation - m[0].translation).length for m in mats.values())
    print("MOVED median %.2f max %.2f" % (moved[len(moved) // 2], moved[-1]))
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
    mats = [bpy.data.materials["house"] if "house" in bpy.data.materials else core_material(), core_material()]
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
            nf.material_index = 0 if src.startswith("house") else 1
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
    pts = seeds(h, CHUNKS, random.Random(1985))
    t0 = time.time(); chunks = cells(h, pts); t_cut = time.time() - t0
    bpy.data.objects.remove(h)
    spec = json.load(open(os.path.join(os.path.dirname(HOUSE), "..", "..", "houses", "trim.json"), encoding="utf-8")) \
        if os.path.exists(os.path.join(os.path.dirname(HOUSE), "..", "..", "houses", "trim.json")) else json.load(open(TRIM, encoding="utf-8"))
    skip = os.environ.get("SKIP", "")                                 # (a test: leave a kind of piece out)
    chunks += ([] if "tiles" in skip else roof_tiles(spec)) + ([] if "timbers" in skip else timbers()) +         ([] if "rubble" in skip else rubble(random.Random(7)))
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
