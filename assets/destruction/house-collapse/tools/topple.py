"""A tall structure's fall (the strike video game; the building collapses): a mast or tower cut up its height into
segments that topple as a chain: the base segment pivots on its foot toward the fall's side, each segment above
breaks at its joint and folds a little further, and the whole lies along the ground at the end, broken. Baked into
the house bakes' layout (one skinned mesh, the structure's own material and `core` on the cut faces, one clip
`collapse`), so tools/merge_anim.mjs, tools/far_lod.mjs and the game's player take it as they take a house.

    blender -b --factory-startup -P topple.py -- <landmark .glb> <node> <out dir> '<json>'

json: {"cuts": [heights, m], "halfwidth": m (the foot's half-width across the fall), "dir": [x, y] (the fall's way, Blender's x east, y north), "seconds": 8,
       "variants": {"a": [x, y], "b": [x, y], ...} (a fall's way each), "fold": degrees each joint bends}

Writes collapse_<v>.glb for each variant and collapse_report.json. The frame: the node's own origin (where the game
stands it), Blender's x east, y north, z up (glTF +X east, +Y up, +Z south).

@module
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Matrix, Vector, Quaternion

a = sys.argv[sys.argv.index("--") + 1:]; GLB, NODE, OUT, SPEC = a[0], a[1], a[2], json.loads(a[3])
FPS, STEP = 30, 2
SECONDS = float(SPEC.get("seconds", 8.0))
HALF = float(SPEC.get("halfwidth", 1.0))                               # the foot's half-width across the fall, m
os.makedirs(OUT, exist_ok=True)


def core_material():
    m = bpy.data.materials.get("core") or bpy.data.materials.new("core")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.38, 0.33, 1)
    return m


def load():
    """The node alone, its placement applied, its origin the node's own."""
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
    ob = bpy.data.objects[NODE]
    for o in list(bpy.context.scene.objects):
        if o is not ob:
            bpy.data.objects.remove(o)
    mw = ob.matrix_world.copy(); ob.parent = None
    ob.data.transform(mw); ob.matrix_world = Matrix.Identity(4)
    ob.data.transform(Matrix.Translation(-Vector((mw.translation.x, mw.translation.y, 0.0))))
    if len(ob.data.materials) < 2:
        ob.data.materials.append(core_material())
    return ob


def segments(ob, cuts):
    """The structure cut at each height in `cuts` into stacked segments, each a mesh of its own, its cut faces filled
    (core); returns [(mesh, z0, z1)]."""
    out = []
    bounds = [-10.0] + list(cuts) + [1e4]
    for z0, z1 in zip(bounds, bounds[1:]):
        bm = bmesh.new(); bm.from_mesh(ob.data)
        for z, keep_above in ((z0, True), (z1, False)):
            if z <= -10 or z >= 1e4:
                continue
            r = bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=(0, 0, z),
                                       plane_no=(0, 0, 1), clear_inner=keep_above, clear_outer=not keep_above)
            edges = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary]
            if edges:
                try:
                    for f in bmesh.ops.holes_fill(bm, edges=edges, sides=0)["faces"]:
                        f.material_index = 1
                except Exception:
                    pass
        if bm.faces:
            me = bpy.data.meshes.new("seg_%d" % len(out)); bm.to_mesh(me)
            for m in ob.data.materials:
                me.materials.append(m)
            out.append((me, max(z0, 0.0), z1))
        bm.free()
    return out


def chain_pose(t, n, way, fold, heights, seconds):
    """Each segment's rigid motion at time t (s): the base pivots on its foot about the axis across `way`, its angle
    eased from 0 to about 90 degrees over the fall (a tall thing falls slowly at first); each joint above bends by up to
    `fold` degrees more, opening as it nears the ground, so the pieces lie broken along the ground. Returns a list of
    4x4 matrices (world from rest) and the chain's angles."""
    T = seconds * 0.62                                                  # the time to reach the ground
    u = min(1.0, max(0.0, (t - 0.25) / T))
    base = math.radians(88.0) * (u ** 2.2)                              # slow, then fast
    axis = Vector((-way[1], way[0], 0.0)).normalized()                  # (positive turns the top toward `way`)
    mats = []; pivot = Vector((0, 0, 0)); ang = 0.0; prev = Matrix.Identity(4)
    land = max(0.0, (t - 0.25 - T * 0.85) / (T * 0.3))                  # the joints give as it lands
    for k in range(n):
        z0 = heights[k]
        bend = 0.0 if k == 0 else -math.radians(fold) * min(1.0, land) * (1.0 if k % 2 else 0.4)   # (kinked up, off the ground)
        ang = (base if k == 0 else ang + bend)
        # the joint's place: where the segment below's top went
        jp = prev @ Vector((0, 0, z0)) if k > 0 else Vector((0, 0, 0))
        R = Matrix.Rotation(-ang, 4, axis)
        M = Matrix.Translation(jp) @ R @ Matrix.Translation(Vector((0, 0, -z0)))
        mats.append(M); prev = M
    # its near side would sink as it lies down: the chain lifted by its foot's half-width as it turns
    lift = Matrix.Translation(Vector((0, 0, HALF * math.sin(base))))
    return [lift @ M for M in mats]


def bake(variant, way):
    ob = load()
    cuts = SPEC["cuts"]; fold = float(SPEC.get("fold", 12.0))
    segs = segments(ob, cuts)
    bpy.data.objects.remove(ob)
    sc = bpy.context.scene; sc.render.fps = FPS
    nframes = int(SECONDS * FPS)
    sc.frame_start, sc.frame_end = 1, nframes
    arm_d = bpy.data.armatures.new("collapse_" + variant); arm = bpy.data.objects.new("collapse_" + variant, arm_d)
    sc.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    names = []
    for k, (me, z0, z1) in enumerate(segs):
        b = arm_d.edit_bones.new("seg_%02d" % k); b.head = (0, 0, z0); b.tail = (0, 0, z0 + 0.5); names.append(b.name)
    bpy.ops.object.mode_set(mode="OBJECT")
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap"); dl = bm.verts.layers.deform.verify()
    for gi, (me, z0, z1) in enumerate(segs):
        t = bmesh.new(); t.from_mesh(me); tuv = t.loops.layers.uv.get("UVMap") or (t.loops.layers.uv[0] if t.loops.layers.uv else None)
        vmap = {v: bm.verts.new(v.co) for v in t.verts}
        for v in vmap.values():
            v[dl][gi] = 1.0
        for f in t.faces:
            try:
                nf = bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            nf.material_index = f.material_index
            for l_new, l_old in zip(nf.loops, f.loops):
                l_new[uv].uv = l_old[tuv].uv if tuv is not None else (0.0, 0.0)
        t.free()
    mats = segs[0][0].materials
    body_me = bpy.data.meshes.new("collapse_%s_mesh" % variant); bm.to_mesh(body_me); bm.free()
    for m in mats:
        body_me.materials.append(m)
    body = bpy.data.objects.new("collapse_%s_mesh" % variant, body_me); sc.collection.objects.link(body)
    for nm in names:
        body.vertex_groups.new(name=nm)
    body.parent = arm; mod = body.modifiers.new("arm", "ARMATURE"); mod.object = arm
    heights = [z0 for (_, z0, _) in segs]
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="POSE")
    lowest = 0.0
    frames = list(range(1, nframes + 1, STEP))
    if frames[-1] != nframes:
        frames.append(nframes)
    for f in frames:
        sc.frame_set(f)
        ms = chain_pose((f - 1) / FPS, len(segs), way, fold, heights, SECONDS)
        for k, nm in enumerate(names):
            pb = arm.pose.bones[nm]; pb.rotation_mode = "QUATERNION"
            pb.matrix = ms[k] @ arm_d.bones[nm].matrix_local
        bpy.context.view_layer.update()
        for nm in names:
            pb = arm.pose.bones[nm]
            pb.keyframe_insert("location", frame=f); pb.keyframe_insert("rotation_quaternion", frame=f)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm["about"] = ("The strike game's %s falling (variant %s): cut into %d segments up its height, toppled as a chain toward "
                    "(%.2f, %.2f) east, north, broken as it lands; one skinned mesh, one clip, %d s." % (NODE, variant, len(segs), way[0], way[1], SECONDS))
    path = os.path.join(OUT, "collapse_%s.glb" % variant)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_extras=True, export_animations=True,
                              export_animation_mode="ACTIONS", export_skins=True, export_frame_range=True,
                              export_force_sampling=True, export_frame_step=STEP, export_image_format="NONE",
                              export_materials="EXPORT", export_texcoords=True)
    tris = sum(len(p.vertices) - 2 for p in body_me.polygons)
    return {"pieces": len(segs), "bones": len(segs), "triangles": tris, "bytes": os.path.getsize(path), "keys": len(frames)}


report = {}
for v, way in SPEC["variants"].items():
    report[v] = bake(v, Vector((way[0], way[1], 0.0)).normalized())
    print("VARIANT", v, json.dumps(report[v]))
json.dump(report, open(os.path.join(OUT, "collapse_report.json"), "w"), indent=1)
