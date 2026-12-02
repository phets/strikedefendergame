"""A landmark's building ready for its collapse bake (the strike video game; the building collapses): one node of a
landmark's .glb (the Brocken's station, post, weather station...), its world placement applied and moved so the
node's own origin (where the game stands it) is the origin (the bake's frame: Blender's x east, y north, z up), tagged as tools/collapse.py
reads a building from a JSON of its measures (kind, eave, roof, pitch, ridge; its outline: its footprint's box unless
given).

    blender -b --factory-startup -P prep_landmark.py -- <landmark .glb> <node> <out .glb> '<json>'

e.g. '{"kind": "station", "eave": 4.5, "ridge": 9.0, "roof": "hip"}'. Then: NEIGHBOURS=0 blender -b --factory-startup
-P collapse.py -- <out .glb> <bake dir> 0 abc (a building standing alone).

@module
"""
import bpy, sys, json, math
from mathutils import Matrix, Vector
a = sys.argv[sys.argv.index("--") + 1:]; GLB, NODE, OUT, SPEC = a[0], a[1], a[2], json.loads(a[3])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
ch = bpy.data.objects[NODE]
for o in list(bpy.context.scene.objects):
    if o is not ch:
        bpy.data.objects.remove(o)
mw = ch.matrix_world.copy(); ch.parent = None
ch.data.transform(mw); ch.matrix_world = Matrix.Identity(4)
vs = [v.co for v in ch.data.vertices]
lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
mid = Vector((mw.translation.x, mw.translation.y, 0.0))
ch.data.transform(Matrix.Translation(-mid)); lo -= mid; hi -= mid
L, D = hi.x - lo.x, hi.y - lo.y
ch["kind"] = SPEC.get("kind", NODE); ch["length"] = L; ch["depth"] = D
ch["eave"] = SPEC["eave"]; ch["roof"] = SPEC.get("roof", "flat"); ch["ridge"] = SPEC.get("ridge", SPEC["eave"] + 0.3)
ch["pitch"] = SPEC.get("pitch", math.degrees(math.atan2(ch["ridge"] - ch["eave"], min(L, D) / 2)))
ch["outline"] = SPEC.get("outline", [[lo.x, lo.y], [hi.x, lo.y], [hi.x, hi.y], [lo.x, hi.y]])
ch.name = "house"
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_image_format="NONE", export_texcoords=True)
print("PREP", NODE, "size", round(L, 1), round(D, 1), "moved by", [round(c, 1) for c in mid])
