"""A cluster of structures falling part by part (the strike video game; the building collapses): the Brocken's Soviet
station (`gru`), whose node holds two radomes on their drums, two lattice masts and the barracks huts. Each radome's
shell above its drum (its cap too) splits into eight petals, each hinged on the drum's rim and peeled out and
down at its own pace and angle like a fruit's (four laid flat read as a square plinth); each mast topples from
its foot, breaking at its middle; the drums and huts stand. Baked into the house bakes' layout (one skinned mesh, the
structure's own material, one clip `collapse`).

    blender -b --factory-startup -P fold.py -- <landmark .glb> <node> <out dir> '<json>'

json: {"domes": [{"at": [x, y], "r": radius, "base": z}], "masts": [{"at": [x, y], "r": radius, "break": z}],
       "seconds": 7, "variants": {"a": {"mast_ways": [[x, y], [x, y]]}, ...}}  (x east, y north, from the node's origin)

@module
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]; GLB, NODE, OUT, SPEC = a[0], a[1], a[2], json.loads(a[3])
FPS, STEP = 30, 2
PETALS = int(SPEC.get("petals", 8))                                   # (eight: a peeled fruit, not a square of four)
SECONDS = float(SPEC.get("seconds", 7.0))
os.makedirs(OUT, exist_ok=True)


def load():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
    ob = bpy.data.objects[NODE]
    for o in list(bpy.context.scene.objects):
        if o is not ob:
            bpy.data.objects.remove(o)
    mw = ob.matrix_world.copy(); ob.parent = None
    ob.data.transform(mw); ob.matrix_world = Matrix.Identity(4)
    ob.data.transform(Matrix.Translation(-Vector((mw.translation.x, mw.translation.y, 0.0))))
    return ob


def part_of(c):
    """The part a face (its centre c) belongs to: ("dome", i, quadrant), ("mast", i, upper?) or ("standing",)."""
    for i, d in enumerate(SPEC["domes"]):
        dx, dy = c.x - d["at"][0], c.y - d["at"][1]
        if math.hypot(dx, dy) < d["r"] * 1.05 and c.z > d["base"] - 0.4:    # (the drum's cap too: the drum stands open)
            return ("dome", i, int((math.atan2(dy, dx) + math.pi) / (2 * math.pi) * PETALS) % PETALS)
    for i, m in enumerate(SPEC["masts"]):
        if math.hypot(c.x - m["at"][0], c.y - m["at"][1]) < m["r"]:
            return ("mast", i, c.z > m["break"])
    return ("standing",)


def ease(t, a_, b_):
    return 0.0 if t <= a_ else 1.0 if t >= b_ else ((t - a_) / (b_ - a_)) ** 2


def pose(part, t, ways):
    """A part's rigid motion at t (s): a matrix, world from rest."""
    if part[0] == "standing":
        return Matrix.Identity(4)
    if part[0] == "dome":                                             # a petal: hinged on the drum's rim, peeled out
        d = SPEC["domes"][part[1]]; q = part[2]                       # and down, leaning from the rim to the ground
        a_ = (q + 0.5) / PETALS * 2 * math.pi - math.pi
        out = Vector((math.cos(a_), math.sin(a_), 0))
        hinge = Vector((d["at"][0], d["at"][1], d["base"])) + out * d["r"] * 0.95
        axis = Vector((-out.y, out.x, 0))
        h = ((q * 7919 + part[1] * 104729) % 97) / 97.0                # each its own: when and how far
        f = ease(t, 0.3 + 0.12 * q, 2.2 + 0.12 * q + 0.6 * h)
        ang = math.radians(145 + 30 * h) * f                          # (the dome stands 8 m over its rim: it takes
                                                                      # 145-175 degrees to bring a petal down to the ground)
        M = Matrix.Translation(hinge) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-hinge)
        splay = math.radians(18 * (h - 0.5)) * f                        # splayed apart: the drum shows between them
        M = Matrix.Translation(hinge) @ Matrix.Rotation(splay, 4, "Z") @ Matrix.Translation(-hinge) @ M
        if h < 0.35:                                                  # about a third torn off: slid out, lying on the ground
            g = ease(t, 2.0 + 0.12 * q, 3.4 + 0.12 * q)
            M = Matrix.Translation(out * (2.5 + 4 * h) * g + Vector((0, 0, -d["base"] * 0.85 * g))) @ M
        return M
    m = SPEC["masts"][part[1]]; way = Vector((*ways[part[1]], 0)).normalized()
    axis = Vector((-way.y, way.x, 0.0))
    u = ease(t, 0.2, 3.6)
    base = math.radians(86) * u
    foot = Vector((m["at"][0], m["at"][1], 0.0))
    M0 = Matrix.Translation(foot) @ Matrix.Rotation(-base, 4, axis) @ Matrix.Translation(-foot)
    if not part[2]:
        return M0
    j = M0 @ Vector((m["at"][0], m["at"][1], m["break"]))
    bend = math.radians(-18) * ease(t, 3.2, 4.0)                       # broken at its middle as it lands, kinked up
    jr = Vector((m["at"][0], m["at"][1], m["break"]))
    return Matrix.Translation(j) @ Matrix.Rotation(-(base + bend), 4, axis) @ Matrix.Translation(-jr)


def bake(variant, ways):
    ob = load(); me = ob.data
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    parts = {}
    for f in bm.faces:
        parts.setdefault(part_of(f.calc_center_median()), []).append(f.index)
    keys = sorted(parts.keys(), key=str)
    keys.remove(("standing",)); keys.insert(0, ("standing",))
    sc = bpy.context.scene; sc.render.fps = FPS
    nframes = int(SECONDS * FPS); sc.frame_start, sc.frame_end = 1, nframes
    arm_d = bpy.data.armatures.new("collapse_" + variant); arm = bpy.data.objects.new("collapse_" + variant, arm_d)
    sc.collection.objects.link(arm); bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    names = []
    for k, key in enumerate(keys):
        fs = [bm.faces[i] for i in parts[key]]
        c = sum((f.calc_center_median() for f in fs), Vector()) / len(fs)
        b = arm_d.edit_bones.new("_".join(str(x) for x in key)); b.head = c; b.tail = c + Vector((0, 0, 0.5)); names.append(b.name)
    bpy.ops.object.mode_set(mode="OBJECT")
    gi_of = {}
    for k, key in enumerate(keys):
        for i in parts[key]:
            gi_of[i] = k
    out = bmesh.new(); uv = out.loops.layers.uv.new("UVMap"); dl = out.verts.layers.deform.verify()
    suv = bm.loops.layers.uv.get("UVMap") or (bm.loops.layers.uv[0] if bm.loops.layers.uv else None)
    for f in bm.faces:                                                   # each face its own vertices, so parts part
        vs = [out.verts.new(v.co) for v in f.verts]
        for v in vs:
            v[dl][gi_of[f.index]] = 1.0
        nf = out.faces.new(vs); nf.material_index = f.material_index
        for l_new, l_old in zip(nf.loops, f.loops):
            l_new[uv].uv = l_old[suv].uv if suv is not None else (0.0, 0.0)
    by_part = {}                                                         # welded within each part only: one bone each
    for v in out.verts:                                                  # (welding across parts bound a face to two
        by_part.setdefault(max(v[dl].items(), key=lambda kv: kv[1])[0], []).append(v)   # bones and stretched it: the
    for vs_ in by_part.values():                                         # fallen mast's lattice became a solid wedge)
        bmesh.ops.remove_doubles(out, verts=vs_, dist=1e-5)
    body_me = bpy.data.meshes.new("collapse_%s_mesh" % variant); out.to_mesh(body_me); out.free(); bm.free()
    for m in me.materials:
        body_me.materials.append(m)
    bpy.data.objects.remove(ob)
    body = bpy.data.objects.new("collapse_%s_mesh" % variant, body_me); sc.collection.objects.link(body)
    for nm in names:
        body.vertex_groups.new(name=nm)
    body.parent = arm; mod = body.modifiers.new("arm", "ARMATURE"); mod.object = arm
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="POSE")
    frames = list(range(1, nframes + 1, STEP))
    if frames[-1] != nframes:
        frames.append(nframes)
    for fr in frames:
        sc.frame_set(fr)
        for k, key in enumerate(keys):
            pb = arm.pose.bones[names[k]]; pb.rotation_mode = "QUATERNION"
            pb.matrix = pose(key, (fr - 1) / FPS, ways) @ arm_d.bones[names[k]].matrix_local
        bpy.context.view_layer.update()
        for nm in names:
            pb = arm.pose.bones[nm]
            pb.keyframe_insert("location", frame=fr); pb.keyframe_insert("rotation_quaternion", frame=fr)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm["about"] = ("The strike game's %s falling (variant %s): its radomes peeled open in four petals each, its masts "
                    "toppled and broken, its drums and huts standing; one skinned mesh, one clip, %d s." % (NODE, variant, SECONDS))
    path = os.path.join(OUT, "collapse_%s.glb" % variant)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_extras=True, export_animations=True,
                              export_animation_mode="ACTIONS", export_skins=True, export_frame_range=True,
                              export_force_sampling=True, export_frame_step=STEP, export_image_format="NONE",
                              export_materials="EXPORT", export_texcoords=True)
    return {"pieces": len(keys), "bones": len(keys), "triangles": sum(len(p.vertices) - 2 for p in body_me.polygons),
            "bytes": os.path.getsize(path), "keys": len(frames)}


report = {}
for v, spec in SPEC["variants"].items():
    report[v] = bake(v, spec["mast_ways"])
    print("VARIANT", v, json.dumps(report[v]))
json.dump(report, open(os.path.join(OUT, "collapse_report.json"), "w"), indent=1)
