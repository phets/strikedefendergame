"""The Martini-Kirche ready for its collapse bake (the strike video game; the building-collapse prototype): the `church`
node of assets/landmarks/andreasberg-church/church.glb (branch models/andreasberg-church), turned so its long axis
runs along +X and tagged as tools/collapse.py reads a building (kind, size, eave, roof, pitch, ridge, outline).

    blender -b --factory-startup -P prep_church.py -- <church.glb> <out .glb>

Then: TURN=12.24 blender -b --factory-startup -P collapse.py -- <out .glb> <bake dir> 0 abc (TURN turns the baked
rig back to the church's bearing).

@module
"""
import bpy, sys, math
from mathutils import Matrix
a = sys.argv[sys.argv.index("--") + 1:]; GLB, OUT = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=GLB)
ch = bpy.data.objects["church"]
for o in list(bpy.context.scene.objects):
    if o is not ch: bpy.data.objects.remove(o)
mw = ch.matrix_world.copy(); ch.parent = None
ch.data.transform(mw); ch.matrix_world = Matrix.Identity(4)
ang = math.atan2(-0.212, 0.977)                                     # the hall's axis in Blender's XY (east, north)
ch.data.transform(Matrix.Rotation(-ang, 4, "Z"))
ch["kind"] = "church"; ch["length"] = 33.6; ch["depth"] = 17.8; ch["eave"] = 10.0; ch["roof"] = "hip"; ch["pitch"] = 33.0; ch["ridge"] = 15.78
ch["outline"] = [[-16.8, -8.9], [16.8, -8.9], [16.8, 8.9], [-16.8, 8.9]]
ch.name = "house"
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_image_format="NONE", export_texcoords=True)
print("PREP rotated by", round(math.degrees(-ang), 2))
