"""The BTR-80's source (the strike game's smoke-grenade carrier, a video game asset): ivandzhoccer's "BTR-80" (CC BY 4.0,
the owner's find of 2026-11-30) made into the adoption's source. Its glTF is in millimetres and its meshes are merged by
material (the turret inside the hull's meshes), so its faces are regrouped, untouched, by their connected parts into
the game's nodes:

- `turret`: the BPU-1's cone with what stands on it (its six 902V smoke dischargers at the rear, the sight, the
  periscopes, the mantlet), its origin on the turret ring's axis at the roof;
- `gun`: the KPVT and the PKT beside it, its origin at the trunnions;
- `hull`: everything else, the eight wheels in it.

In metres, the corners welded (each face had its own: an island a face, a poor simplification), the zero-area and
needle faces out.

    blender -b --factory-startup -P prep_source.py -- <btr_80.glb> <out .glb>

Places here: metres, the nose to +Y, +X the right, +Z up, as the download has them.
"""
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
TURRET = Vector((0.0, 0.85, 1.835))                                    # the ring's axis at the roof
TRUNNION = Vector((0.0, 1.3, 2.0))
GUN_OBJECTS = {"Object_5", "Object_6", "Object_7"}                    # the KPVT, its jacket and the PKT
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
bpy.context.view_layer.update()
SOURCE = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in SOURCE:                                                      # its transforms (millimetres) into the vertices
    o.data.transform(Matrix.Scale(0.001, 4) @ o.matrix_world)
for o in list(bpy.context.scene.objects):
    o.parent = None
for o in SOURCE:
    o.matrix_world = Matrix.Identity(4)
for o in [o for o in bpy.context.scene.objects if o.type != "MESH"]:
    bpy.data.objects.remove(o)


def components(me):
    """Each face's connected part (faces joined by a shared position), as labels."""
    v = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
    _, weld = np.unique(np.round(v / 1e-5).astype(np.int64), axis=0, return_inverse=True); weld = weld.ravel()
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


def node_of(obj, pts):
    """The game node a connected part goes to: the turret is what stands above the roof within its ring's reach."""
    if obj in GUN_OBJECTS:
        return "gun"
    reach = float(np.hypot(pts[:, 0] - TURRET.x, pts[:, 1] - TURRET.y).max())
    if pts[:, 2].min() >= TURRET.z - 0.015 and reach <= 0.8:
        return "turret"
    return "hull"


GROUPS = {}
for o in SOURCE:
    lab, v = components(o.data)
    for c in np.unique(lab):
        faces = np.nonzero(lab == c)[0]
        pts = v[np.concatenate([np.array(o.data.polygons[i].vertices) for i in faces])]
        GROUPS.setdefault(node_of(o.name, pts), []).append((o, set(faces.tolist())))
made = {}
for nd, parts in GROUPS.items():
    bm = bmesh.new(); mats = []
    for o, keep in parts:
        b2 = bmesh.new(); b2.from_mesh(o.data); b2.faces.ensure_lookup_table()
        bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.index not in keep], context="FACES")
        for f in b2.faces:                                            # its materials into the node's list
            m = o.data.materials[f.material_index] if o.data.materials else None
            if m not in mats:
                mats.append(m)
            f.material_index = mats.index(m)
        me2 = bpy.data.meshes.new("tmp"); b2.to_mesh(me2); b2.free(); bm.from_mesh(me2); bpy.data.meshes.remove(me2)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-9
                               or f.calc_area() < 1e-4 * max(e.calc_length() for e in f.edges) ** 2], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    at = {"turret": TURRET, "gun": TRUNNION}.get(nd, Vector((0, 0, 0)))
    bmesh.ops.translate(bm, vec=-at, verts=bm.verts)                  # its origin at its pivot
    me = bpy.data.meshes.new(nd); bm.to_mesh(me); bm.free()
    for m in mats:
        me.materials.append(m)
    ob = bpy.data.objects.new(nd + "_new", me); bpy.context.scene.collection.objects.link(ob); ob.location = at
    made[nd] = ob
    print("node", nd, len(me.polygons), "faces")
for o in SOURCE:
    bpy.data.objects.remove(o)
for nd, ob in made.items():
    ob.name = nd
made["turret"].parent = made["hull"]
made["gun"].parent = made["turret"]; made["gun"].location = TRUNNION - TURRET
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_image_format="JPEG", export_jpeg_quality=88)
print("written", OUT)
