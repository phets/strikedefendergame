"""WEASEL's source (the strike game's F-4G, a video game asset): andertan's "McDonnell Douglas F-4 Phantom II" (CC BY
4.0, the owner's find of 2026-11-30) made into the adoption's source. It is an F-4C/D, the short nose, in Vietnam
paint and a full load; its faces are regrouped, untouched, by their connected parts into the game's nodes:

- `stabilator_L`, `stabilator_R`: the all-moving tailplanes; `canopy`: the glass; `fuselage`: everything else fixed;
- left out: its stores (the tanks, the bombs, the Sparrows, the pylons' racks), the afterburner plumes and the decal
  digits and plates (its codes and kill marks drawn as geometry).

It turns the nose to +Y (the download's is +X), adds the crew in tandem (the seats are empty: pilots sit in this
game's cockpits), welds the corners and high-passes the textures: their own paint job out, their panel lines and
rivets kept for the adoption's bake. The camouflage is the technical order's European I (paint/make_pattern_eu1.py).

    blender -b --factory-startup -P prep_source.py -- <the download's .glb> <out .glb>

Places here are the download's: its units, the nose to +X, +Y the aircraft's left, +Z up.
"""
import bpy, bmesh, sys, math, os, tempfile
import numpy as np
from mathutils import Matrix

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
DROP = {"Object_7", "Object_9", "Object_14", "Object_17", "Object_19", "Object_20", "Object_21", "Object_22",
        "Object_23", "Object_24", "Object_25"}                        # the stores, the plumes, the decals
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
bpy.context.view_layer.update()
SOURCE = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in SOURCE:
    o.data.transform(o.matrix_world)
for o in list(bpy.context.scene.objects):
    o.parent = None
for o in SOURCE:
    o.matrix_world = Matrix.Identity(4)
for o in [o for o in bpy.context.scene.objects if o.type != "MESH"]:
    bpy.data.objects.remove(o)


def components(me):
    v = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
    _, weld = np.unique(np.round(v / 1e-4).astype(np.int64), axis=0, return_inverse=True); weld = weld.ravel()
    par = list(range(weld.max() + 1))

    def root(a):
        while par[a] != a:
            par[a] = par[par[a]]; a = par[a]
        return a
    for p in me.polygons:
        vs = [weld[i] for i in p.vertices]
        for a, b in zip(vs, vs[1:]):
            ra, rb = root(a), root(b)
            if ra != rb:
                par[ra] = rb
    return np.array([root(weld[p.vertices[0]]) for p in me.polygons]), v


def node_of(obj, lo, hi):
    """The game node a connected part goes to (None: left out)."""
    if obj in DROP:
        return None
    if obj == "Object_5":
        return "canopy"
    if hi[2] < -0.3 and abs(lo[1] + hi[1]) / 2 > 1.8:                 # under the wings: the bombs, the tanks' halves
        return None
    if obj == "Object_8" and hi[0] < -9.8 and abs(lo[1] + hi[1]) / 2 > 0.5:
        return "stabilator_L" if lo[1] + hi[1] > 0 else "stabilator_R"   # +Y is the aircraft's left
    return "fuselage"


GROUPS = {}
for o in SOURCE:
    if o.name in DROP:
        continue
    lab, v = components(o.data)
    for c in np.unique(lab):
        faces = np.nonzero(lab == c)[0]
        pts = v[np.concatenate([np.array(o.data.polygons[i].vertices) for i in faces])]
        nd = node_of(o.name, pts.min(0), pts.max(0))
        if nd:
            GROUPS.setdefault(nd, []).append((o, set(faces.tolist())))
TURN = Matrix.Rotation(math.pi / 2, 4, "Z")                           # the nose from +X to +Y
made = {}
for nd, parts in GROUPS.items():
    pieces = []
    for o, keep in parts:
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context="FACES")
        me = bpy.data.meshes.new(nd); bm.to_mesh(me); bm.free()
        for m in o.data.materials:
            me.materials.append(m)
        ob = bpy.data.objects.new(nd, me); bpy.context.scene.collection.objects.link(ob); pieces.append(ob)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in pieces:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    made[nd] = bpy.context.view_layer.objects.active
    print("node", nd, sum(len(p) for _, p in parts), "faces")
for o in SOURCE:
    bpy.data.objects.remove(o)
for nd, ob in made.items():
    ob.name = nd
    ob.data.transform(TURN)

# ---------------------------------------------------------------- the crew in tandem (after the turn: the nose to +Y)
# the seats' tops: the front at y 2.38 (z 1.69), the rear at y 0.66 (z 1.89); the canopy's glass to z 2.10
CREW = [  # material, centre (x, y, z) from the seat's top, radii (x, y, z), pitch (degrees, + the top aft)
    ("pilot_suit", (0.0, 0.12, -0.42), (0.22, 0.15, 0.3), 12), ("pilot_suit", (0.19, 0.1, -0.2), (0.09, 0.11, 0.07), 12),
    ("pilot_suit", (-0.19, 0.1, -0.2), (0.09, 0.11, 0.07), 12), ("pilot_helmet", (0.0, 0.16, 0.0), (0.16, 0.18, 0.17), 8),
    ("pilot_visor", (0.0, 0.26, -0.02), (0.15, 0.12, 0.09), 8)]
me_ = bpy.data.meshes.new("crew"); bm = bmesh.new(); mats = []


def add(name, verts):
    if name not in mats:
        mats.append(name)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mats.index(name)


for sy, sz in ((2.38, 1.69), (0.66, 1.89)):                           # the pilot, the weapon systems officer
    for name, c, r, pitch in CREW:
        g = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=10, radius=1.0); vs = g["verts"]
        bmesh.ops.scale(bm, vec=r, verts=vs)
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-pitch), 3, "X"))
        bmesh.ops.translate(bm, verts=vs, vec=(c[0], sy + c[1], sz + c[2]))
        add(name, vs)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me_); bm.free()
for name in mats:
    me_.materials.append(bpy.data.materials.new(name))
me_.uv_layers.new(name="UVMap")
crew = bpy.data.objects.new("crew", me_); bpy.context.scene.collection.objects.link(crew)


def needle(f):
    a_ = f.calc_area()
    return a_ < 1e-9 or a_ < 1e-4 * max(e.calc_length() for e in f.edges) ** 2


for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:  # the corners welded, the needle faces out
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if needle(f)], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(o.data); bm.free()


def high_pass(im, r=5):
    """Its own paint job out, its fine detail kept (the panel lines, the rivets): only what is distinctly darker than
    its neighbourhood and thin (a thicker stroke is a marking: it and its rim go), on a flat grey."""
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


TMP = tempfile.mkdtemp()
for im in list(bpy.data.images):                                      # its textures at 1024, high-passed
    if im.size[0] == 0:
        continue
    if im.size[0] > 1024:
        im.scale(1024, int(1024 * im.size[1] / im.size[0]))
    high_pass(im)
    path = os.path.join(TMP, bpy.path.clean_name(im.name) + ".jpg")
    im.filepath_raw = path; im.file_format = "JPEG"; im.save()
    if im.packed_file:                                                # (the export takes a packed image's packed bytes:
        im.unpack(method="REMOVE"); im.filepath_raw = path; im.reload()   # it reads the edited file instead)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_image_format="JPEG",
                          export_jpeg_quality=88)
print("written", OUT)
