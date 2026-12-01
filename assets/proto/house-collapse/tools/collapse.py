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
- `c` side hit: a shell's hit low on the east gable throws that end in; the house falls toward it.

Each writes collapse_<v>.glb: one node per chunk (its mesh in the chunk's own frame, the trim's uvs kept on the
house's faces, the cut faces on a second material, `core`), one animation sampled every 2nd frame at 30 fps, 5 s, and
the chunks' last places as the rubble pile. Prints the triangles, the size and each bake's time.
@module
"""
import bpy, bmesh, json, math, os, random, sys, time
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
HOUSE, OUT = a[0], a[1]
CHUNKS = int(a[2]) if len(a) > 2 else 45
VARIANTS = a[3] if len(a) > 3 else "abc"
FPS, SECONDS, STEP = 30, 5, 2
WALL, ROOF = 0.4, 0.25                                                # the solid's thicknesses, m
os.makedirs(OUT, exist_ok=True)


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=HOUSE)
    h = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    h.name = "house"
    return h


def solid(h):
    """The shell made solid: walls 0.4 m and the roof 0.25 m, thickened inward; the upper floor as a slab."""
    bm = bmesh.new(); bm.from_mesh(h.data); bm.normal_update()
    top = max(v.co.z for v in bm.verts)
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
        if len(bm.faces) < 4:
            bm.free(); continue
        bmesh.ops.triangulate(bm, faces=bm.faces)
        me = bpy.data.meshes.new("chunk_%02d" % i); bm.to_mesh(me); bm.free()
        for m in h.data.materials:
            me.materials.append(m)
        ob = bpy.data.objects.new("chunk_%02d" % i, me); bpy.context.scene.collection.objects.link(ob)
        # the chunk's own frame: its origin at its centre of volume's estimate (the vertices' mean)
        c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        me.transform(Matrix.Translation(-c)); ob.location = c
        me.transform(Matrix.Scale(0.97, 4))                           # 3% in: neighbours' hulls do not start overlapped
        out.append(ob)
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
    rng = random.Random({"a": 1, "b": 2, "c": 3}[variant])
    for ob in chunks:
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.rigidbody.object_add(type="ACTIVE")
        rb = ob.rigid_body; rb.collision_shape = "CONVEX_HULL"; rb.mass = volume(ob) * 1800.0
        rb.friction = 0.8; rb.restitution = 0.05; rb.collision_margin = 0.005
        rb.linear_damping = 0.15; rb.angular_damping = 0.3
        ob.select_set(False)
    # the charge (b) and the shell's hit (c): a force field's pulse over the first five frames
    if variant in "bc":
        if variant == "b":
            bpy.ops.object.effector_add(type="FORCE", location=(0.0, 0.0, 1.5)); f = bpy.context.object
            f.field.falloff_type = "SPHERE"; f.field.use_max_distance = True; f.field.distance_max = 12.0
            peak = 8.0e6                                               # (Blender scales a field on a rigid body
                                                                          # to about 5% of its strength)
        else:
            bpy.ops.object.effector_add(type="FORCE", location=(9.0, 0.0, 1.0)); f = bpy.context.object
            f.field.use_max_distance = True; f.field.distance_max = 8.0
            peak = 5.0e7
        f.field.flow = 0.0
        for fr, k in ((1, 1.0), (5, 1.0), (6, 0.0)):                  # positive strength: away from the field's place
            f.field.strength = peak * k; f.keyframe_insert(data_path="field.strength", frame=fr)
    return 0.0


def to_keys(chunks):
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
                mats[ob].append(ob.matrix_world.copy())
    baked = time.time() - t0
    moved = sorted((m[-1].translation - m[0].translation).length for m in mats.values())
    print("MOVED median %.2f max %.2f" % (moved[len(moved) // 2], moved[-1]))
    for ob in chunks:
        ob.animation_data_clear()
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.rigidbody.object_remove(); ob.select_set(False)
        ob.rotation_mode = "QUATERNION"
        for f, m in zip(frames, mats[ob]):
            loc, rot, _s = m.decompose()
            ob.location = loc; ob.rotation_quaternion = rot
            ob.keyframe_insert("location", frame=f); ob.keyframe_insert("rotation_quaternion", frame=f)
    return frames, baked


def export(chunks, variant):
    sc = bpy.context.scene
    for o in list(sc.objects):
        if o not in chunks:
            bpy.data.objects.remove(o)
    root = bpy.data.objects.new("collapse_" + variant, None); sc.collection.objects.link(root)
    for ob in chunks:
        ob.parent = root
    root["about"] = ("The strike game's building-collapse prototype, variant %s: a 12 x 10 m two-storey gabled house in "
                     "%d chunks, baked from Bullet; one animation, %d fps, %d s; the last frame is the rubble pile. The "
                     "house's faces carry the trim sheet's uvs (material `house`), the cut faces material `core`." %
                     (variant, len(chunks), FPS // STEP, SECONDS))
    path = os.path.join(OUT, "collapse_%s.glb" % variant)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_extras=True, export_animations=True,
                              export_animation_mode="SCENE", export_frame_range=True, export_force_sampling=False,
                              export_image_format="NONE", export_materials="EXPORT")
    return path


report = {}
for variant in VARIANTS:
    h = fresh()
    top = solid(h)
    pts = seeds(h, CHUNKS, random.Random(1985))
    t0 = time.time(); chunks = cells(h, pts); t_cut = time.time() - t0
    bpy.data.objects.remove(h)
    simulate(chunks, variant, top)
    frames, t_bake = to_keys(chunks)
    path = export(chunks, variant)
    tris = sum(len(ob.data.polygons) for ob in chunks)
    report[variant] = {"chunks": len(chunks), "triangles": tris, "bytes": os.path.getsize(path),
                       "cutSeconds": round(t_cut, 1), "bakeSeconds": round(t_bake, 1), "keys": len(frames)}
    print("VARIANT", variant, json.dumps(report[variant]))
json.dump(report, open(os.path.join(OUT, "collapse_report.json"), "w"), indent=1)
