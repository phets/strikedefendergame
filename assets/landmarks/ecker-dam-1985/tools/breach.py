"""The Ecker dam's breach (the strike video game: DAM, the Harz; Rendering's flood solver opens the same hole): the
`wall` node of assets/landmarks/ecker-dam-1985/ecker.glb cut into blocks round the old bed, and the blocks let go as
the breach widens, pushed out by the lake, baked by Blender's rigid bodies into ONE skinned mesh (the intact wall at
rest; the wall's material `eckerdam` and `core` on the cut faces) with one clip, `breach`.

The breach (Rendering's, 2026-12-02): centred on the old bed (station s = +27.5 m from the crest's middle, east
positive), 40 m wide at the crest narrowing to 25 m at its floor, from the crest (559 m NN) down to 506 m; a 12 m notch
through the crest at 0 s, the full depth by 8 s, the full width by 20 s. The clip runs 20 s.

    blender -b --factory-startup -P assets/landmarks/ecker-dam-1985/tools/breach.py -- <ecker.glb> <out dir>

Writes collapse_breach.glb (the frame: ecker.glb's, the origin the crest's middle at 559 m, glTF +X east, +Y up,
+Z south) and breach_report.json. Then assets/destruction/house-collapse/tools/merge_anim.mjs (CLIP=breach), its far_lod.mjs, and meshopt (README).

@module
"""
import bpy, bmesh, json, math, os, random, sys, time
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]; GLB, OUT = a[0], a[1]
os.makedirs(OUT, exist_ok=True)
FPS, STEP, SECONDS = 30, 4, 20
AXIS = Vector((0.65616769, 0.75461511, 0.0))                         # along the crest, west to east (gen_ecker.py)
LAKE = Vector((0.75461511, -0.65616769, 0.0))                        # toward the lake (upstream)
S_BED, DEPTH = 27.5, 53.0                                            # the breach's middle (m along) and its depth
W_TOP, W_FLOOR, W_NOTCH = 40.0, 25.0, 12.0
T_DEEP, T_WIDE = 8.0, 20.0


def core_material():
    m = bpy.data.materials.get("core") or bpy.data.materials.new("core")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.5, 0.5, 0.48, 1)
    return m


def half_width(z):
    """The breach's half-width at depth z (0 at the crest, negative down)."""
    f = min(1.0, max(0.0, -z / DEPTH))
    return (W_TOP + (W_FLOOR - W_TOP) * f) / 2


def clip(bm, co, no, keep_positive):
    """Cut `bm` by the plane (co, no), keeping the side `no` points to (or the other), the cut capped (core)."""
    r = bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no,
                               clear_inner=keep_positive, clear_outer=not keep_positive)
    edges = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
    if edges:
        try:
            for f in bmesh.ops.holes_fill(bm, edges=edges, sides=0)["faces"]:
                f.material_index = 1
        except Exception:
            pass


def pos(s, u, z):
    return AXIS * s + LAKE * u + Vector((0, 0, z))


def side_planes():
    """The breach's two sloping sides, as (point, normal pointing into the breach)."""
    out = []
    for sg in (-1, 1):
        top = pos(S_BED + sg * W_TOP / 2, 0, 0); bot = pos(S_BED + sg * W_FLOOR / 2, 0, -DEPTH)
        along = (bot - top).normalized()
        n = along.cross(LAKE).normalized()
        if n.dot(pos(S_BED, 0, -DEPTH / 2) - top) < 0:
            n = -n
        out.append((top, n))
    return out


def load():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
    w = bpy.data.objects["wall"]
    for o in list(bpy.context.scene.objects):
        if o is not w:
            bpy.data.objects.remove(o)
    mw = w.matrix_world.copy(); w.parent = None; w.data.transform(mw); w.matrix_world = Matrix.Identity(4)
    if len(w.data.materials) < 2:
        w.data.materials.append(core_material())
    return w


def pieces(w):
    """The wall split: the standing rest (the wall outside the breach), and the breach's blocks (a grid along the crest,
    up and across the section, each clipped to the breach's sides and floor), each a mesh with its release time."""
    sides = side_planes()
    rest = []
    # the standing rest: west of the breach, east of it, and the breach's floor's foot below it
    for k, (co, n) in enumerate(sides):
        b = bmesh.new(); b.from_mesh(w.data); clip(b, co, n, False); rest.append(b)
    b = bmesh.new(); b.from_mesh(w.data)
    for co, n in sides:
        clip(b, co, n, True)
    clip(b, pos(0, 0, -DEPTH), Vector((0, 0, 1)), False); rest.append(b)
    blocks = []
    rng = random.Random(1943)
    # the blocks on the wall's own 8 m grid (gen_ecker.py's cut(): its faces already end every 8 m along the crest and
    # up; a cut across a face elsewhere broke its uvs into pale patches on the intact wall)
    s_edges = [s_ for s_ in range(-120, 121, 8) if S_BED - W_TOP / 2 - 8 < s_ < S_BED + W_TOP / 2 + 8]
    z_edges = [float(z) for z in range(0, -56, -8)] + [-DEPTH]
    u_edges = [3.0, -6.0, -15.0, -24.0, -33.0, -50.0]                  # across the section: the upstream face at u = 0
    for s0, s1 in zip(s_edges, s_edges[1:]):
        for z1, z0 in zip(z_edges, z_edges[1:]):
            for u1, u0 in zip(u_edges, u_edges[1:]):
                b = bmesh.new(); b.from_mesh(w.data)
                clip(b, pos(s0, 0, 0), AXIS, True); clip(b, pos(s1, 0, 0), AXIS, False)
                clip(b, Vector((0, 0, z0)), Vector((0, 0, 1)), True); clip(b, Vector((0, 0, z1)), Vector((0, 0, 1)), False)
                clip(b, pos(0, u0, 0), LAKE, True); clip(b, pos(0, u1, 0), LAKE, False)
                for co, n in sides:
                    clip(b, co, n, True)
                clip(b, Vector((0, 0, -DEPTH)), Vector((0, 0, 1)), True)
                if len(b.faces) < 4:
                    b.free(); continue
                # (every piece kept, slivers too: a sliver along the sloping downstream face carries that face, and
                # dropping it left a hole in the intact wall)
                d = abs((s0 + s1) / 2 - S_BED)
                t_deep = (-z1) / DEPTH * T_DEEP                            # the notch deepens first,
                t_wide = max(0.0, (d - W_NOTCH / 2) / (W_TOP / 2 - W_NOTCH / 2)) * T_WIDE   # then the sides go
                t = max(t_deep, t_wide) + rng.uniform(0.0, 0.6) + (0.0 if u1 > -1 else 0.4)   # (the lake side first)
                blocks.append((b, min(t, SECONDS - 3.0)))
    return rest, blocks


def to_object(b, name, mats):
    me = bpy.data.meshes.new(name); b.to_mesh(me); b.free()
    for m in mats:
        me.materials.append(m)
    c = sum((v.co for v in me.vertices), Vector()) / max(1, len(me.vertices))
    me.transform(Matrix.Translation(-c))
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); ob.location = c
    return ob


def bake():
    w = load(); mats = list(w.data.materials)
    rest, blocks = pieces(w)
    bpy.data.objects.remove(w)
    rest_obs = [to_object(b, "rest_%d" % k, mats) for k, b in enumerate(rest)]
    blk = [(to_object(b, "block_%03d" % k, mats), t) for k, (b, t) in enumerate(blocks)]
    sc = bpy.context.scene; sc.render.fps = FPS
    N = int(SECONDS * FPS); sc.frame_start, sc.frame_end = 1, N
    bpy.ops.rigidbody.world_add(); rw = sc.rigidbody_world; rw.substeps_per_frame = 4; rw.solver_iterations = 20
    rw.point_cache.frame_start, rw.point_cache.frame_end = 1, N
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -DEPTH - 3.0)); g = bpy.context.object; g.scale = (600, 600, 2)
    bpy.ops.rigidbody.object_add(type="PASSIVE"); g.rigid_body.collision_shape = "BOX"; g.rigid_body.friction = 0.9
    for ob in rest_obs:
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.rigidbody.object_add(type="PASSIVE"); ob.rigid_body.collision_shape = "MESH"; ob.select_set(False)
    for ob, t in blk:
        bpy.context.view_layer.objects.active = ob; ob.select_set(True)
        bpy.ops.rigidbody.object_add(type="ACTIVE"); rb = ob.rigid_body
        bm_ = bmesh.new(); bm_.from_mesh(ob.data); vol = max(abs(bm_.calc_volume()), 0.5 * (ob.dimensions.x * ob.dimensions.y * ob.dimensions.z)); bm_.free()
        rb.mass = max(vol * 2400.0, 500.0); rb.collision_shape = "CONVEX_HULL"; rb.friction = 0.7; rb.restitution = 0.05
        rb.linear_damping = 0.3; rb.angular_damping = 0.3; rb.collision_margin = 0.02
        f0 = int(t * FPS) + 1
        rb.kinematic = True; rb.keyframe_insert("kinematic", frame=1); rb.keyframe_insert("kinematic", frame=max(1, f0 - 1))
        rb.kinematic = False; rb.keyframe_insert("kinematic", frame=f0)
        ob.select_set(False)
    # the lake: a steady push out of the breach, from its upstream side at mid-depth (positive: away from the field)
    bpy.ops.object.effector_add(type="FORCE", location=pos(S_BED, 25.0, -DEPTH * 0.45)); f = bpy.context.object
    f.field.use_max_distance = True; f.field.distance_max = 60.0; f.field.flow = 0.0; f.field.strength = float(os.environ.get("PUSH", 3.0e4))
    # the water over the widening breach's upper part: no block jams across the V (they wedged between its sloping
    # sides and hung like a chain); from 10 s, as the sides go
    bpy.ops.object.effector_add(type="FORCE", location=pos(S_BED, 20.0, -12.0)); f2 = bpy.context.object
    f2.field.use_max_distance = True; f2.field.distance_max = 40.0; f2.field.flow = 0.0
    f2.field.strength = 0.0; f2.keyframe_insert(data_path="field.strength", frame=int(10 * FPS))
    f2.field.strength = float(os.environ.get("PUSH", 3.0e4)) * 1.5; f2.keyframe_insert(data_path="field.strength", frame=int(10 * FPS) + 1)
    # the simulation stepped, every STEP-th frame recorded
    frames = list(range(1, N + 1, STEP))
    if frames[-1] != N:
        frames.append(N)
    mats_at = {ob: [] for ob, _ in blk}
    t0 = time.time()
    for fr in range(1, N + 1):
        sc.frame_set(fr)
        if fr in frames:
            for ob, _ in blk:
                mats_at[ob].append(ob.matrix_world.copy())
    baked = time.time() - t0
    moved = sorted((m[-1].translation - m[0].translation).length for m in mats_at.values())
    print("MOVED median %.1f max %.1f, blocks %d" % (moved[len(moved) // 2], moved[-1], len(blk)))
    # one skinned mesh: bone 0 the standing rest, a bone a block
    arm_d = bpy.data.armatures.new("breach"); arm = bpy.data.objects.new("ecker_breach", arm_d)
    sc.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm
    rest_m = {ob: mats_at[ob][0] for ob, _ in blk}
    bpy.ops.object.mode_set(mode="EDIT")
    b0 = arm_d.edit_bones.new("standing"); b0.head = (0, 0, 0); b0.tail = (0, 0, 1)
    for ob, _ in blk:
        b = arm_d.edit_bones.new(ob.name); b.head = rest_m[ob].translation; b.tail = rest_m[ob].translation + Vector((0, 0, 1))
    bpy.ops.object.mode_set(mode="OBJECT")
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); dl = bm.verts.layers.deform.verify()
    groups = ["standing"] + [ob.name for ob, _ in blk]
    for gi, ob in enumerate([None] + [o for o, _ in blk]):
        srcs = rest_obs if ob is None else [ob]
        for so in srcs:
            t = bmesh.new(); t.from_mesh(so.data); t.transform(Matrix.Translation(so.location) if ob is None else rest_m[ob])
            tuv = t.loops.layers.uv.get("UVMap") or (t.loops.layers.uv[0] if t.loops.layers.uv else None)
            vmap = {v: bm.verts.new(v.co) for v in t.verts}
            for v in vmap.values():
                v[dl][gi] = 1.0
            for fc in t.faces:
                try:
                    nf = bm.faces.new([vmap[v] for v in fc.verts])
                except ValueError:
                    continue
                nf.material_index = fc.material_index
                for ln, lo in zip(nf.loops, fc.loops):
                    ln[uv].uv = lo[tuv].uv if tuv is not None else (0.0, 0.0)
            t.free()
    me = bpy.data.meshes.new("wall"); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    body = bpy.data.objects.new("wall", me); sc.collection.objects.link(body)
    for nm in groups:
        body.vertex_groups.new(name=nm)
    names = [o.name for o, _ in blk]; track = {o.name: mats_at[o] for o, _ in blk}; rest_n = {o.name: rest_m[o] for o, _ in blk}
    for nm in [o.name for o in rest_obs] + [o.name for o, _ in blk] + [g.name, f.name, f2.name]:
        if nm in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[nm])
    body.parent = arm; mod = body.modifiers.new("arm", "ARMATURE"); mod.object = arm
    sc.rigidbody_world.enabled = False
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="POSE")
    for i, fr in enumerate(frames):
        sc.frame_set(fr)
        for nm in names:
            pb = arm.pose.bones[nm]; pb.rotation_mode = "QUATERNION"
            pb.matrix = track[nm][i] @ rest_n[nm].inverted() @ arm_d.bones[nm].matrix_local
        bpy.context.view_layer.update()
        for nm in names:
            pb = arm.pose.bones[nm]
            pb.keyframe_insert("location", frame=fr); pb.keyframe_insert("rotation_quaternion", frame=fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm["about"] = ("The strike game's Ecker dam breached (a video game landmark): the wall cut into %d blocks round the old bed "
                    "(s = +27.5 m), let go as the breach deepens (to 506 m by 8 s) and widens (to 40 m by 20 s), pushed out by "
                    "the lake; one skinned mesh, the clip `breach`, 20 s. The frame: ecker.glb's (the crest's middle at 559 m)." % len(blk))
    path = os.path.join(OUT, "collapse_breach.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_extras=True, export_animations=True,
                              export_animation_mode="ACTIONS", export_skins=True, export_frame_range=True,
                              export_force_sampling=True, export_frame_step=STEP, export_image_format="NONE",
                              export_materials="EXPORT", export_texcoords=True)
    rep = {"blocks": len(blk), "bones": len(blk) + 1, "triangles": sum(len(p.vertices) - 2 for p in me.polygons),
           "bytes": os.path.getsize(path), "bakeSeconds": round(baked, 1), "keys": len(frames)}
    json.dump(rep, open(os.path.join(OUT, "breach_report.json"), "w"), indent=1)
    print("BREACH", json.dumps(rep))


bake()
