"""HOG's source (the strike game's A-10A, a video game asset): KOG_THORNS' "A-10 ThunderBolt II" (CC BY 4.0, the
owner's find of 2026-11-30) made into the adoption's source, its geometry otherwise as drawn:

- scaled evenly to the real length (16.26 m), nose forward (+Y in Blender, -Z in glTF), centred in plan, its lowest
  point (the wheels) at 0;
- split by material, its own load left out (the AIM-9s, GBU-10s and -12, the Mk 84, the LAU-68s, the ALQ-131s, the
  tanks: the game hangs its own), the nose gear and its doors left out (the game flies the gear folded: the main
  wheels stay half out of their pods, the nose gear is out of sight);
- a pilot added on the seat (`PILOT`: the model has none, and pilots sit in this game's cockpits);
- grouped into the game's nodes: `canopy` (the glass), `gun` (the GAU-8's barrels), `gear_L`, `gear_R` (the main
  legs and wheels); the rest the fuselage;
- its textures kept at 512 texels, inside the GLB, high-passed: their own paint job (a grey scheme, its markings,
  soot) out, their fine detail (the panel lines, rivets, access panels) kept for the adoption's bake.

    blender -b --factory-startup --disable-autoexec -P prep_source.py -- <A-10 ThunderBolt.obj> <out .glb>
"""
import bpy, sys, math
from mathutils import Vector, Matrix

SRC, OUT = sys.argv[sys.argv.index("--") + 1:]
LEAVE = ("aim9m", "gbu", "mk84", "lau68", "alq131", "fuelTank", "Meshesa40031", "Meshesa40061", "Meshesa40081",
         "Main7", "Meshesa40051", "Meshesa40041", "Meshesa40021")   # (the nose gear too: the game flies it folded away)
GROUPS = {"canopy": ("Meshesaglass0021", "Meshesaglass0041"), "gun": ("Meshesayes1",),
          }
SIDES = {"gear": ("Wheel", "Main5", "Main6", "Meshesa30111", "Meshesa31Mtl", "Meshesa30071", "Meshesa30141")}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=SRC)
o = next(o for o in bpy.context.scene.objects if o.type == "MESH")
o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)
vs = [v.co.copy() for v in o.data.vertices]
lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
k = 16.26 / (hi.y - lo.y); c = (lo + hi) / 2
o.data.transform(Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(k, 4) @ Matrix.Translation(Vector((-c.x, -c.y, -lo.z))))
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.mesh.separate(type="MATERIAL")
parts = [p for p in bpy.context.scene.objects if p.type == "MESH"]


def mat(p):
    return p.data.materials[0].name if p.data.materials else ""


groups = {}
for p in parts:
    m = mat(p)
    if any(t in m for t in LEAVE):
        bpy.data.objects.remove(p); continue
    name = next((g for g, keys in GROUPS.items() if any(m.startswith(t) for t in keys)), None)
    if name is None and any(m.startswith(t) for t in SIDES["gear"]):
        xs = [v.co.x for v in p.data.vertices]
        name = "gear_R" if sum(xs) / len(xs) > 0 else "gear_L"
    groups.setdefault(name or "body", []).append(p)
for name, ps in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for p in ps:
        p.select_set(True)
    bpy.context.view_layer.objects.active = ps[0]
    if len(ps) > 1:
        bpy.ops.object.join()
    ps[0].name = name; ps[0].data.name = name
import os, tempfile
import bmesh
import numpy as np

# the pilot (the model has none; pilots sit in this game's cockpits): the volumes that read through the glass, on the
# seat (its cushion at y 4.9, z 3.0; its headrest's top at y 4.3, z 3.85; the glass's top at 3.97), leaning back with it
PILOT = [  # material, centre (x, y, z), radii (x, y, z), pitch (degrees, + the top aft)
    ("pilot_suit", (0, 4.95, 3.08), (0.18, 0.30, 0.09), 0), ("pilot_suit", (0, 4.62, 3.33), (0.20, 0.13, 0.27), 15),
    ("pilot_suit", (0.18, 4.62, 3.52), (0.09, 0.10, 0.07), 15), ("pilot_suit", (-0.18, 4.62, 3.52), (0.09, 0.10, 0.07), 15),
    ("pilot_suit", (0.23, 4.80, 3.36), (0.06, 0.06, 0.17), -30), ("pilot_suit", (-0.23, 4.80, 3.36), (0.06, 0.06, 0.17), -30),
    ("pilot_suit", (0, 4.63, 3.62), (0.06, 0.06, 0.07), 0), ("pilot_helmet", (0, 4.66, 3.74), (0.15, 0.165, 0.16), 8),
    ("pilot_visor", (0, 4.74, 3.72), (0.142, 0.12, 0.085), 8), ("pilot_mask", (0, 4.81, 3.64), (0.045, 0.045, 0.045), 0)]
me_ = bpy.data.meshes.new("pilot"); bm = bmesh.new(); mats = []
for name, c, r, pitch in PILOT:
    if name not in mats:
        mats.append(name)
    geom = bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
    vs = geom["verts"]
    bmesh.ops.scale(bm, vec=r, verts=vs)
    bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(pitch), 3, "X"))
    bmesh.ops.translate(bm, verts=vs, vec=c)
    for f in {f for v in vs for f in v.link_faces}:
        f.material_index = mats.index(name)
bm.to_mesh(me_); bm.free()
for name in mats:
    m = bpy.data.materials.new(name); me_.materials.append(m)
me_.uv_layers.new(name="UVMap")
bpy.context.scene.collection.objects.link(bpy.data.objects.new("pilot", me_))


def high_pass(im, r=5):
    """Its own paint job out (its grey scheme, its markings, its soot), its fine detail kept (the panel lines, the
    rivets, the access panels): each texel against its neighbourhood's mean (2r+1 texels); only what is distinctly
    darker than its neighbourhood kept, as a line on a flat grey (no mottle inside the paint's patches)."""
    w, h = im.size
    a = np.zeros(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    lum = a[..., :3].mean(-1)
    p = np.pad(lum, r + 1, mode="edge").cumsum(0).cumsum(1)
    k = 2 * r + 1
    blur = (p[k:, k:] - p[:-k, k:] - p[k:, :-k] + p[:-k, :-k])[:h, :w] / (k * k)
    d = lum - blur                                                    # only what is distinctly darker than round it:
    dark = d < -0.04                                                  # the grooves and rivets; the rest one flat grey
    thick = dark.copy()                                               # and only the thin: a stroke still there after
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):                 # a texel's erosion is a letter or an insignia
        thick &= np.roll(np.roll(dark, dy, 0), dx, 1)                 # (its own markings: "SP 649", its stars), not a
    grown = thick.copy()                                              # panel line; it and its rim go
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
        grown |= np.roll(np.roll(thick, dy, 0), dx, 1)
    d = np.where(grown, 0.0, d)
    v = np.clip(0.6 + np.minimum(d + 0.04, 0.0) * 3.0, 0, 1)
    a[..., 0] = a[..., 1] = a[..., 2] = v
    im.pixels.foreach_set(a.ravel())


for m in bpy.data.materials:                                          # (its alpha off: the glass is ours, and an image
    if m.use_nodes:                                                   # with alpha stays a PNG in the export)
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            for l in list(bsdf.inputs["Alpha"].links):
                m.node_tree.links.remove(l)
            bsdf.inputs["Alpha"].default_value = 1.0
        m.blend_method = "OPAQUE" if hasattr(m, "blend_method") else None
TMP = tempfile.mkdtemp()
for im in list(bpy.data.images):                                      # its textures at 512, as JPEG (the detail; the
    if im.size[0] == 0:                                               # paint is ours)
        continue
    if im.size[0] > 512:
        im.scale(512, int(512 * im.size[1] / im.size[0]))
    high_pass(im)
    im.filepath_raw = os.path.join(TMP, bpy.path.clean_name(im.name) + ".jpg"); im.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 85
    im.save()
for name in groups:
    ob = bpy.data.objects[name]
    print("node", name, "faces", len(ob.data.polygons))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_image_format="JPEG", export_jpeg_quality=85)
print("written", OUT)
