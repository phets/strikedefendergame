"""The F-111's source (the strike game's F-111E, a video game asset): mgg8's "General Dynamics F-111E Aardvark" (CC0,
the owner's find of 2026-11-30) made into the adoption's source. Its glTF holds ten meshes that do not follow the
aircraft's parts (one mesh both wings, another the fuselage's top with the tailplanes), so its faces are regrouped,
untouched, by their connected parts into the game's nodes:

- `wing_L`, `wing_R`: the swing wings, as the source has them (fully swept, 72.5 degrees);
- `taileron_L`, `taileron_R`: the all-moving tailplanes; `rudder`: the rudder's two skins;
- `canopy`: the canopy's glass; `fuselage`: everything else fixed;
- the gear (its wheels, legs, the nose gear's open doors and the main gear's lowered door) left out: the game flies it
  with the gear up, the belly closed.

It adds what the model lacks, so its canopy shows a manned cockpit (pilots sit in this game's cockpits): the cockpit's
dark interior and the crew side by side, the pilot on the left and the weapon systems officer on the right. Its
textures go to 512 and are high-passed: their own paint job (the camouflage, the codes) out, their panel lines and
rivets kept for the adoption's bake. The nose art (the tiger to port, the chief to starboard) is drawn as decals over
the skin: they are left out, and the textures under their places wiped flat. The camouflage is the technical order's
(paint/make_pattern_to.py).

    blender -b --factory-startup -P prep_source.py -- <source .glb> <out .glb>

Places here are the source's: metres, the nose to -Y, +X the aircraft's left, +Z up.
"""
import bpy, bmesh, sys, math, os, tempfile
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
bpy.context.view_layer.update()
SOURCE = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in SOURCE:                                                      # the transforms into the vertices (no parents here)
    o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)


def components(me):
    """Each face's connected part: faces joined by a shared position (the split-normal copies welded), as labels."""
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
    return [root(weld[p.vertices[0]]) for p in me.polygons], v


def gear(obj, lo, hi):
    """The gear, by where it hangs: under the nose (the leg, the wheels, the two open doors) and under the middle (the
    legs, the wheels, the lowered main door)."""
    if lo[2] >= 1.05:
        return False
    nose = abs(lo[0]) <= 0.4 and abs(hi[0]) <= 0.4 and lo[1] >= -6.05 and hi[1] <= -4.2
    main = abs(lo[0]) <= 1.8 and abs(hi[0]) <= 1.8 and lo[1] >= 0.7 and hi[1] <= 3.5
    return nose or main


def node_of(obj, lo, hi):
    """The game node a connected part goes to (None: left out)."""
    if gear(obj, lo, hi):
        return None
    if obj == "af_1" and -8.5 <= lo[1] and hi[1] <= -7.2 and 1.45 <= lo[2] and hi[2] <= 2.5:
        return None                                                   # the nose art: the tiger and the chief, decals
    if obj == "wing_port" or (obj != "fin_fillet" and (lo[0] > 3.0 or hi[0] < -3.0)):   # (its tips' lights too)
        return "wing_L" if lo[0] + hi[0] > 0 else "wing_R"           # +X is the aircraft's left
    if obj == "canopy":
        return "canopy"
    if obj == "fin_fillet" and lo[1] >= 5.0 and (lo[0] >= 1.5 or hi[0] <= -1.5) and 1.7 <= lo[2] and hi[2] <= 2.5:
        return "taileron_L" if lo[0] > 0 else "taileron_R"
    if obj == "fin" and lo[1] >= 8.6 and abs(lo[0]) <= 0.1 and abs(hi[0]) <= 0.1 and lo[2] >= 2.6 and hi[2] <= 5.0:
        return "rudder"
    return "fuselage"


GROUPS = {}                                                           # node -> [(source object, its face indices)]
for o in SOURCE:
    lab, v = components(o.data)
    lab = np.array(lab)
    for c in np.unique(lab):
        faces = np.nonzero(lab == c)[0]
        pts = v[np.concatenate([np.array(o.data.polygons[i].vertices) for i in faces])]
        nd = node_of(o.name, pts.min(0), pts.max(0))
        if nd:
            GROUPS.setdefault(nd, []).append((o, set(faces.tolist())))
for nd, parts in GROUPS.items():                                      # each node one object, its faces as drawn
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
    bpy.context.view_layer.objects.active.name = nd
    print("node", nd, sum(len(p) for _, p in parts), "faces")
for o in SOURCE:
    bpy.data.objects.remove(o)
for nd in GROUPS:                                                     # (named as the source's, now gone)
    for o in bpy.context.scene.objects:
        if o.name.split(".")[0] == nd:
            o.name = nd

# ---------------------------------------------------------------- the nose gear's doors shut, the cockpit's tub dark
fus = bpy.data.objects["fuselage"]
bm = bmesh.new(); bm.from_mesh(fus.data)
DARK = len(fus.data.materials); fus.data.materials.append(bpy.data.materials.new("cockpit_dark"))
for f in bm.faces:                                                    # the source's light tub and seats under the glass
    c = f.calc_center_median()
    if abs(c.x) < 0.56 and -6.1 < c.y < -4.3 and 2.2 < c.z < 3.3:
        f.material_index = DARK
DOOR = len(fus.data.materials); fus.data.materials.append(bpy.data.materials.new("gear_door"))
g = bmesh.ops.create_cube(bm, size=1.0)                               # the nose gear's two doors, shut: one plate
bmesh.ops.scale(bm, vec=(0.68, 1.52, 0.012), verts=g["verts"]); bmesh.ops.translate(bm, vec=(0, -5.2, 1.035), verts=g["verts"])
for f in {f for v in g["verts"] for f in v.link_faces}:
    f.material_index = DOOR
bm.to_mesh(fus.data); bm.free()

# ---------------------------------------------------------------- the crew under the canopy
# the canopy's glass: x -0.74..0.74, y -6.53..-4.15 (nose -Y), z 2.59..3.36; the crew sit under its rear half
CREW = [  # material, centre (x, y, z), radii (x, y, z), pitch (degrees, + the top aft)
    ("cockpit_seat", (0.0, -4.62, 2.62), (0.24, 0.07, 0.36), -12), ("pilot_suit", (0.0, -4.82, 2.52), (0.19, 0.13, 0.26), -12),
    ("pilot_suit", (0.16, -4.84, 2.72), (0.08, 0.09, 0.06), -12), ("pilot_suit", (-0.16, -4.84, 2.72), (0.08, 0.09, 0.06), -12),
    ("pilot_helmet", (0.0, -4.88, 2.92), (0.135, 0.15, 0.145), -8), ("pilot_visor", (0.0, -4.96, 2.9), (0.128, 0.11, 0.075), -8)]
me_ = bpy.data.meshes.new("crew"); bm = bmesh.new(); mats = []


def add(name, verts):
    if name not in mats:
        mats.append(name)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mats.index(name)


geom = bmesh.ops.create_cube(bm, size=1.0)                            # the cockpit's dark interior, inside the skin
bmesh.ops.scale(bm, vec=(1.25, 1.9, 0.6), verts=geom["verts"]); bmesh.ops.translate(bm, vec=(0, -5.25, 2.2), verts=geom["verts"])
add("cockpit_dark", geom["verts"])
for side in (0.37, -0.37):                                            # the pilot (left, +X) and the weapon systems officer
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
    me_.materials.append(bpy.data.materials.get(name) or bpy.data.materials.new(name))
me_.uv_layers.new(name="UVMap")
crew = bpy.data.objects.new("crew", me_); bpy.context.scene.collection.objects.link(crew)

def needle(f):
    """A face with no area to speak of: zero, or a needle whose corners all but line up (its normal undefined)."""
    a_ = f.calc_area()
    return a_ < 1e-9 or a_ < 1e-4 * max(e.calc_length() for e in f.edges) ** 2


for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:  # its needle faces out (unseen; their undefined
    bm = bmesh.new(); bm.from_mesh(o.data)                            # normals break the adoption's unwrap)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)           # the corners welded (each face had its own: an
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if needle(f)], context="FACES")   # island a face, a poor decimation)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(o.data); bm.free()


def export(path):
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_image_format="JPEG",
                              export_jpeg_quality=88)
    print("written", path)


def high_pass(im, r=5):
    """Its own paint job out (the camouflage, the tail codes, the tiger on the nose), its fine detail kept (the panel
    lines, the rivets): only what is distinctly darker than its neighbourhood (2r+1 texels) and thin (a stroke still
    there after a texel's erosion is a letter or a marking: it and its rim go), on a flat grey."""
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


WIPE = ((-8.8, -6.0), (1.2, 2.8))                                     # the nose art's places, both sides (y, z): the tiger
                                                                      # to port, the chief to starboard


def wipe_triangles():
    """{image: [uv triangles]}: the fuselage's faces over the nose art, in each face's texture."""
    out = {}
    fus = bpy.data.objects["fuselage"]; me = fus.data; uv = me.uv_layers[0].data
    me.calc_loop_triangles()
    for t in me.loop_triangles:
        c = sum((me.vertices[v].co for v in t.vertices), Vector()) / 3
        if not (WIPE[0][0] < c.y < WIPE[0][1] and WIPE[1][0] < c.z < WIPE[1][1]):
            continue
        m = me.materials[t.material_index]
        im = next((n.image for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image), None) if m and m.use_nodes else None
        if im:
            out.setdefault(im.name, []).append([tuple(uv[l].uv) for l in t.loops])
    return out


def wipe(im, tris):
    """The nose art's texels flat (their panel lines too: a small patch, plain): the high-pass leaves its outline."""
    w, h = im.size
    a = np.zeros(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    ys, xs = np.mgrid[0:h, 0:w]; px, py = (xs + 0.5) / w, (ys + 0.5) / h
    for (x0, y0), (x1, y1), (x2, y2) in tris:
        lo_x, hi_x = int(max(0, min(x0, x1, x2) * w - 2)), int(min(w, max(x0, x1, x2) * w + 3))
        lo_y, hi_y = int(max(0, min(y0, y1, y2) * h - 2)), int(min(h, max(y0, y1, y2) * h + 3))
        if lo_x >= hi_x or lo_y >= hi_y:
            continue
        X, Y = px[lo_y:hi_y, lo_x:hi_x], py[lo_y:hi_y, lo_x:hi_x]
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-12:
            continue
        l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / d; l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / d
        inside = (l0 >= -0.02) & (l1 >= -0.02) & (1 - l0 - l1 >= -0.02)
        a[lo_y:hi_y, lo_x:hi_x, :3][inside] = 0.6
    im.pixels.foreach_set(a.ravel())


WIPES = wipe_triangles()
TMP = tempfile.mkdtemp()
for im in list(bpy.data.images):                                      # its textures at 512, high-passed
    if im.size[0] == 0:
        continue
    if im.size[0] > 512:
        im.scale(512, int(512 * im.size[1] / im.size[0]))
    high_pass(im)
    if im.name in WIPES:
        wipe(im, WIPES[im.name])
    im.filepath_raw = os.path.join(TMP, bpy.path.clean_name(im.name) + ".jpg"); im.file_format = "JPEG"
    im.save()
    if im.packed_file:                                                # (the export takes a packed image's packed bytes:
        im.unpack(method="REMOVE"); im.filepath_raw = os.path.join(TMP, bpy.path.clean_name(im.name) + ".jpg")
        im.reload()                                                   # it reads the edited file instead)
export(OUT)
