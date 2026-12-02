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
from mathutils import Matrix, Quaternion, Vector, noise

a = sys.argv[sys.argv.index("--") + 1:]; GLB, NODE, OUT, SPEC = a[0], a[1], a[2], json.loads(a[3])
FPS, STEP = 30, 2
SETTLE = {}                                                            # a torn petal's drop to the ground, m (bake())
MID = {}                                                               # each dome's middle height, m (bake())
ZB = {}                                                                # each dome's foot (its sphere's centre), m
BAND = {}                                                              # each petal band: rest centre, turn, place
BANDS = 4
TEAR = float(SPEC.get("tear", 0.22))                                     # how far a petal's edge wanders, radians
CAPZ = {}                                                              # each cap piece's height: what it drops into the drum
SEAM_R = {}                                                            # its radius there, m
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


def part_of(c, n=None):
    """The part a face (its centre c, its normal n) belongs to: ("dome", i, petal), ("cap", i, sector) (the drum's flat
    cap, which falls into the drum), ("mast", i, upper?) or ("standing",)."""
    for i, d in enumerate(SPEC["domes"]):
        dx, dy = c.x - d["at"][0], c.y - d["at"][1]
        if math.hypot(dx, dy) < d["r"] * 1.05 and c.z > d["base"] - 0.4:    # (the drum's cap too: the drum stands open)
            tear = TEAR * noise.noise(Vector((c.x * 0.9, c.y * 0.9, c.z * 0.9)) + Vector((i * 17.3, 0, 0)))   # (a torn
            k = int((math.atan2(dy, dx) + math.pi + tear) / (2 * math.pi) * PETALS) % PETALS               # edge, not a seam)
            if n is not None and abs(n.z) > 0.8 and (c.z < d["base"] + 0.6 or c.z < ZB.get(i, 0) + 0.6):
                return ("cap", i, k // 2)                                   # (four sectors of the flat cap and of the
                                                                            # dome's floor disc: into the drum)
            if math.hypot(dx, dy) < 2.0:                                     # the faces round the axis (the crown, the
                return ("cap", i, 4 + int(c.z > MID.get(i, 0)))             # floor disc's middle) with the cap: into the drum
            phi = math.atan2(c.z - ZB[i], math.hypot(dx, dy))               # (a petal in four bands up its meridian:
            return ("dome", i, k, min(BANDS - 1, max(0, int(phi / (math.pi / 2) * BANDS))))   # one sheet, unrolled)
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
    if part[0] == "cap":                                              # the cap's sector: down into the drum, tilted
        d = SPEC["domes"][part[1]]; q = part[2]
        g = ease(t, 0.6 + 0.2 * q, 1.6 + 0.2 * q)
        c = Vector((d["at"][0], d["at"][1], d["base"]))
        tilt = Matrix.Rotation(math.radians(12 + 6 * q) * g, 4, Vector((math.cos(q * 1.7), math.sin(q * 1.7), 0)))
        return Matrix.Translation(Vector((0, 0, -(CAPZ.get(part, d["base"]) - 0.6) * g))) @ Matrix.Translation(c) @ tilt @ Matrix.Translation(-c)
    if part[0] == "dome":                                             # a petal's band: the petal peeled off and
        d = SPEC["domes"][part[1]]; q = part[2]; b = part[3]          # unrolled outside up onto the ground, its bands
        c0, rot, at = BAND[part]                                      # in a row outward from the drum, as one sheet
        h = ((q * 7919 + part[1] * 104729) % 97) / 97.0
        e = ease(t, 0.4 + 0.12 * q + 0.15 * (BANDS - 1 - b), 2.4 + 0.12 * q + 0.5 * h + 0.15 * (BANDS - 1 - b))
        R = Quaternion().slerp(rot, e).to_matrix().to_4x4()
        M = Matrix.Translation(c0.lerp(at, e)) @ R @ Matrix.Translation(-c0)
        drop = SETTLE.get(part, 0.0)                                  # then onto the ground, as drawn (bake())
        if drop:
            M = Matrix.Translation(Vector((0, 0, -drop * ease(t, 2.4 + 0.12 * q, 3.6 + 0.12 * q)))) @ M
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
    for i, d in enumerate(SPEC["domes"]):                            # each dome's middle (between its foot and top)
        zs = [v.co.z for v in bm.verts if math.hypot(v.co.x - d["at"][0], v.co.y - d["at"][1]) < d["r"] * 1.05 and v.co.z > d["base"] + 0.6]
        MID[i] = (min(zs) + max(zs)) / 2 if zs else d["base"] + 4
        ring = [math.hypot(v.co.x - d["at"][0], v.co.y - d["at"][1]) for v in bm.verts
                if abs(v.co.z - MID[i]) < 0.8 and math.hypot(v.co.x - d["at"][0], v.co.y - d["at"][1]) < d["r"] * 1.05]
        SEAM_R[i] = max(ring) if ring else d["r"] * 0.8
        ZB[i] = min(zs) if zs else d["base"] + 1.5
    shell = [f for f in bm.faces if any(math.hypot(f.calc_center_median().x - d["at"][0], f.calc_center_median().y - d["at"][1]) < d["r"] * 1.05
                                         and f.calc_center_median().z > ZB[i] + 0.3 for i, d in enumerate(SPEC["domes"]))]
    edges = list({e for f in shell for e in f.edges})                 # the domes' shells cut finer, so a petal's torn
    bmesh.ops.subdivide_edges(bm, edges=edges, cuts=2, use_grid_fill=True)   # edge can wander between their faces
    bm.faces.ensure_lookup_table()
    parts = {}
    for f in bm.faces:
        parts.setdefault(part_of(f.calc_center_median(), f.normal), []).append(f.index)
    SETTLE.clear(); BAND.clear(); CAPZ.clear()
    for key, idx in parts.items():                                   # the cap's and crown's pieces: each down by its
        if key[0] == "cap":                                          # own height, onto the drum's floor
            CAPZ[key] = sum(bm.faces[j].calc_center_median().z for j in idx) / len(idx)
    for key, idx in parts.items():                                   # each band's turn and place on the ground: turned
        if key[0] != "dome":                                         # outside up, laid outward from the drum by its arc
            continue                                                 # length up the meridian (its pole end inward)
        i, q, b = key[1], key[2], key[3]; d = SPEC["domes"][i]
        a_ = (q + 0.5) / PETALS * 2 * math.pi - math.pi; out = Vector((math.cos(a_), math.sin(a_), 0))
        co = [bm.faces[j].calc_center_median() for j in idx]
        c0 = sum(co, Vector()) / len(co)
        rho = math.hypot(c0.x - d["at"][0], c0.y - d["at"][1]); phi = math.atan2(c0.z - ZB[i], rho)
        Rd = math.hypot(rho, c0.z - ZB[i])                           # the dome's radius at the band
        n = (out * math.cos(phi) + Vector((0, 0, 1)) * math.sin(phi)).normalized()
        rot = n.rotation_difference(Vector((0, 0, 1)))
        h = ((q * 7919 + i * 104729) % 97) / 97.0
        dist = d["r"] + 1.0 + 1.5 * h + Rd * (math.pi / 2 - phi)
        BAND[key] = (c0, rot, Vector((d["at"][0], d["at"][1], 0.15)) + out * dist)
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
    by_part = {}                                                         # welded within each part (a petal's two halves
    for v in out.verts:                                                  # as one: it bends, it does not tear), never
        g = max(v[dl].items(), key=lambda kv: kv[1])[0]                   # across parts (that bound a face to two
        k = keys[g]; wk = k[:3] if k[0] == "dome" else k                 # bones and stretched it: the fallen mast's
        by_part.setdefault(wk, []).append(v)                             # lattice became a solid wedge)
    for vs_ in by_part.values():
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
    def key_all():
        for fr in frames:
            sc.frame_set(fr)
            for k, key in enumerate(keys):
                pb = arm.pose.bones[names[k]]; pb.rotation_mode = "QUATERNION"
                pb.matrix = pose(key, (fr - 1) / FPS, ways) @ arm_d.bones[names[k]].matrix_local
            bpy.context.view_layer.update()
            for nm in names:
                pb = arm.pose.bones[nm]
                pb.keyframe_insert("location", frame=fr); pb.keyframe_insert("rotation_quaternion", frame=fr)

    def lowest():
        """Each petal's lowest point at the last frame, as the keyed bones deform it (what the game draws)."""
        sc.frame_set(frames[-1]); bpy.context.view_layer.update()
        ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); em = ev.to_mesh()
        low = {}
        for v, vo in zip(em.vertices, body.data.vertices):
            if vo.groups:
                key = keys[max(vo.groups, key=lambda x: x.weight).group]
                if key[0] == "dome":
                    low[key] = min(low.get(key, 1e9), v.co.z)
        ev.to_mesh_clear()
        return low

    key_all()
    for _ in range(2):                                                # checked as drawn: a petal not resting on the
        low = lowest()                                                # ground is moved down (or up) onto it, keyed again
        off = {pk: z - 0.03 for pk, z in low.items() if abs(z - 0.03) > 0.05}
        if not off:
            break
        for pk, dz in off.items():
            SETTLE[pk] = SETTLE.get(pk, 0.0) + dz
        stale = arm.animation_data.action                              # (the old keys' action removed, not just let go:
        arm.animation_data_clear(); bpy.data.actions.remove(stale)     # the export wrote every action, and the game
        key_all()                                                      # played the first, uncorrected one: a 0.6 m dig)
    print("PETALS", variant, {"_".join(str(x) for x in pk): round(z, 2) for pk, z in sorted(lowest().items())})
    # each bone's quaternions kept in one hemisphere from key to key (a petal turned near 180 degrees flipped sign
    # between keys, and any interpolation that does not take the short way cut through nonsense)
    fcs = {}
    for fc in arm.animation_data.action.fcurves if hasattr(arm.animation_data.action, "fcurves") else []:
        if fc.data_path.endswith("rotation_quaternion"):
            fcs.setdefault(fc.data_path, {})[fc.array_index] = fc
    if not fcs:                                                     # (Blender 5's layered actions: the channelbag's)
        for layer in arm.animation_data.action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        if fc.data_path.endswith("rotation_quaternion"):
                            fcs.setdefault(fc.data_path, {})[fc.array_index] = fc
    flips = 0
    for comp in fcs.values():
        if len(comp) < 4:
            continue
        n_ = len(comp[0].keyframe_points); prev = None
        for i in range(n_):
            q = [comp[c].keyframe_points[i].co[1] for c in range(4)]
            if prev is not None and sum(a * b for a, b in zip(q, prev)) < 0:
                q = [-x for x in q]; flips += 1
                for c in range(4):
                    comp[c].keyframe_points[i].co[1] = q[c]
            prev = q
        for c in range(4):
            comp[c].update()
    print("FLIPS", variant, flips)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.animation_data.action.name = "collapse"                        # one clip, named as landmarkBakes.ts finds it
    for a_ in [x for x in bpy.data.actions if x != arm.animation_data.action]:
        bpy.data.actions.remove(a_)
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
