"""BUFF's source (the strike game's B-52, a video game asset): bohmerang's "Boeing B-52 Stratofortress" (CC BY 4.0, the
owner's find of 2026-11-30) made into the adoption's source: its .blend exported to glTF with its geometry as drawn, and
two things the model lacks added, so its windows show a manned cockpit (pilots sit in this game's cockpits):

- the cockpit's dark interior behind the windows (`cockpit_dark`), inside the fuselage's skin;
- the pilot and the co-pilot side by side (`pilot_*`), each on a seat back: flight suit, shoulders, helmet, dark visor;

and its textures kept at 512 and high-passed: their own paint job (a grey, nose art, an "LA 2nd BW" tail code, a fin
band) out, their panel lines and rivets kept for the adoption's bake.

    blender -b --factory-startup --disable-autoexec <B-52.blend> -P prep_source.py -- <out .glb>
"""
import bpy, bmesh, sys, math
from mathutils import Matrix

OUT = sys.argv[sys.argv.index("--") + 1]
# the windows (the model's Glass): x -1.21..1.21, y 23.77..25.87 (nose +Y), z 0.38..1.21; the skin round them x 1.44
CREW = [  # material, centre (x, y, z), radii (x, y, z), pitch (degrees, + the top aft)
    ("cockpit_seat", (0.0, 24.15, 0.55), (0.30, 0.08, 0.45), 10), ("pilot_suit", (0.0, 24.45, 0.42), (0.21, 0.15, 0.30), 10),
    ("pilot_suit", (0.18, 24.45, 0.66), (0.09, 0.10, 0.07), 10), ("pilot_suit", (-0.18, 24.45, 0.66), (0.09, 0.10, 0.07), 10),
    ("pilot_helmet", (0.0, 24.50, 0.86), (0.15, 0.165, 0.16), 6), ("pilot_visor", (0.0, 24.58, 0.84), (0.142, 0.12, 0.085), 6)]
me_ = bpy.data.meshes.new("crew"); bm = bmesh.new(); mats = []


def add(name, verts):
    if name not in mats:
        mats.append(name)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mats.index(name)


geom = bmesh.ops.create_cube(bm, size=1.0)                            # the cockpit's dark interior
bmesh.ops.scale(bm, vec=(2.1, 1.6, 1.15), verts=geom["verts"]); bmesh.ops.translate(bm, vec=(0, 24.2, 0.38), verts=geom["verts"])   # (inside the skin: it tapers ahead of y 25)
add("cockpit_dark", geom["verts"])
for side in (-0.55, 0.55):                                            # the pilot (left) and the co-pilot (right)
    for name, c, r, pitch in CREW:
        if name == "cockpit_seat":
            g = bmesh.ops.create_cube(bm, size=1.0); vs = g["verts"]
            bmesh.ops.scale(bm, vec=(2 * r[0], 2 * r[1], 2 * r[2]), verts=vs)
        else:
            g = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=10, radius=1.0); vs = g["verts"]
            bmesh.ops.scale(bm, vec=r, verts=vs)
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(pitch), 3, "X"))
        bmesh.ops.translate(bm, verts=vs, vec=(c[0] + side, c[1], c[2]))
        add(name, vs)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me_); bm.free()
for name in mats:
    me_.materials.append(bpy.data.materials.new(name))
me_.uv_layers.new(name="UVMap")
crew = bpy.data.objects.new("crew", me_); bpy.context.scene.collection.objects.link(crew)
fus = bpy.data.objects.get("Fuselage")
if fus:
    crew.parent = fus; crew.matrix_parent_inverse = fus.matrix_world.inverted()
import os, tempfile
import numpy as np


def high_pass(im, r=5):
    """Its own paint job out (its grey, its nose art, its "LA 2nd BW" tail code, its fin band), its fine detail kept
    (the panel lines, the rivets): only what is distinctly darker than its neighbourhood (2r+1 texels) and thin (a
    stroke still there after a texel's erosion is a letter or a marking: it and its rim go), on a flat grey."""
    w, h = im.size
    a = np.zeros(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    lum = a[..., :3].mean(-1)
    p = np.pad(lum, r + 1, mode="edge").cumsum(0).cumsum(1)
    k = 2 * r + 1
    blur = (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k])[:h, :w] / (k * k)
    d = lum - blur
    dark = d < -0.04
    thick = dark.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        thick &= np.roll(np.roll(dark, dy, 0), dx, 1)
    grown = thick.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
        grown |= np.roll(np.roll(thick, dy, 0), dx, 1)
    d = np.where(grown, 0.0, d)
    v = np.clip(0.6 + np.minimum(d + 0.04, 0.0) * 3.0, 0, 1)
    a[..., 0] = a[..., 1] = a[..., 2] = v
    im.pixels.foreach_set(a.ravel())


for m in bpy.data.materials:                                          # (no alpha: the glass is ours)
    if m.use_nodes:
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            for l in list(bsdf.inputs["Alpha"].links):
                m.node_tree.links.remove(l)
TMP = tempfile.mkdtemp()
for im in list(bpy.data.images):                                      # its textures at 512, high-passed, as JPEG
    if im.size[0] == 0:
        continue
    if im.size[0] > 512:
        im.scale(512, int(512 * im.size[1] / im.size[0]))
    high_pass(im)
    im.filepath_raw = os.path.join(TMP, bpy.path.clean_name(im.name) + ".jpg"); im.file_format = "JPEG"
    im.save()
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_image_format="JPEG", export_jpeg_quality=85)
print("written", OUT)
