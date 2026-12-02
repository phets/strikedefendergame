"""The strike video game's GRU bake check: at the last frame, each petal's highest point and how far that point is from
its drum's axis (a high point is fine only when it leans on the drum: within its radius + 1 m).

    blender -b --factory-startup -P petal_check.py -- <collapse_x.glb>
"""
import bpy, sys, math
from collections import defaultdict
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene
body = next(o for o in bpy.data.objects if o.type == "MESH")
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
act = arm.animation_data.action if arm.animation_data else None
end = int(act.frame_range[1]) if act else sc.frame_end
sc.frame_set(end)
dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
names = {g.index: g.name for g in body.vertex_groups}
by = defaultdict(list)
for v, vo in zip(me.vertices, body.data.vertices):
    if vo.groups:
        g = max(vo.groups, key=lambda x: x.weight).group
        by["_".join(names[g].split("_")[:3])].append((body.matrix_world @ v.co))
DOMES = [(0.0, 0.0), (-32.0, -6.0)]
# (the glTF frame: Blender's import keeps the node's origin; the domes' axes in the bake's frame)
bad = 0
for n, ps in sorted(by.items()):
    if not n.startswith("dome"):
        continue
    i = int(n.split("_")[1]); cx, cy = DOMES[i]
    top = max(ps, key=lambda p: p.z); r = math.hypot(top.x - cx, top.y - cy)
    low = min(p.z for p in ps)
    ok = top.z <= 2.0 or r <= 7.3 + 1.0
    bad += not ok
    print("PETAL %-12s top %5.2f m at %5.2f m from the axis, lowest %5.2f %s" % (n, top.z, r, low, "" if ok else "<- UP IN THE AIR"))
print("FRAME", end, "BAD", bad)
