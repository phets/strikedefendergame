"""Geisa's parish church ready for its collapse bake (the strike video game; the building collapses): the `middle` node (or the one named) of
assets/landmarks/geisa-church/geisa_church.glb, its world placement applied (its axes are already the area's: the
hall runs along +X, east), tagged as tools/collapse.py reads a building (kind, size, eave, roof, pitch, ridge,
outline: the hall, its three-sided east end and the west tower, measured from the model's footprint).

    blender -b --factory-startup -P prep_geisa.py -- <geisa_church.glb> <out .glb> [node, middle]

Then: blender -b --factory-startup -P collapse.py -- <out .glb> <bake dir> 0 abc

@module
"""
import bpy, sys, math
from mathutils import Matrix
a = sys.argv[sys.argv.index("--") + 1:]; GLB, OUT = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
ch = bpy.data.objects[a[2] if len(a) > 2 else "middle"]   # (the middle level: the near one cut into 64k triangles)
for o in list(bpy.context.scene.objects):
    if o is not ch:
        bpy.data.objects.remove(o)
mw = ch.matrix_world.copy(); ch.parent = None
ch.data.transform(mw); ch.matrix_world = Matrix.Identity(4)
ch["kind"] = "church"; ch["length"] = 36.8; ch["depth"] = 15.5; ch["eave"] = 9.3; ch["roof"] = "hip"   # (no gable timbers)
ch["pitch"] = math.degrees(math.atan2(21.2 - 9.3, 15.5 / 2)); ch["ridge"] = 21.2
# the outline the bake cuts and fills by: the hall with its east end, as one rectangle (the full footprint, ten corners,
# cut every cell along sixteen planes: 491 pieces, 38k triangles); the tower breaks by its cells alone
ch["outline"] = [[-10.6, -8.0], [17.6, -8.0], [17.6, 7.5], [-10.6, 7.5]]
ch.name = "house"
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_image_format="NONE", export_texcoords=True)
print("PREP geisa: pitch", round(ch["pitch"], 1))
