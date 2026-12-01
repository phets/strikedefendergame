"""HERK's source (the strike game's C-130, a video game asset): ioai25312's "FAB 2471 C-130 Hercules-Free" (Sketchfab,
CC BY 4.0) made into the adoption's source, its objects untouched but for these:

- the gear left out (the wheels and legs; the doors, drawn closed, stay; the wheel wells' openings in the sponsons
  filled flush): the game flies it gear up;
- the cockpit's window panes (the windscreen's and the other windows') joined as `canopy`
  (adopt.json makes it a see-through node); the cockpit's panels and consoles left out for a dark panel, floor and
  bulkhead; two pilots added in the cockpit's seats (the source has the cockpit but no crew);
- its four propellers named `prop_1`..`prop_4` from the left, each about its own hub (adopt.json makes them nodes);
- its textures high-passed: their own paint job (the Brazilian Air Force's) out, their panel lines and rivets kept for
  the adoption's bake;
- turned nose to +Y, scaled evenly by the span to the real 40.41 m, the origin on the fuselage's centre line at 0.4 of
  the height (the game's frame: adopt.json "inGameFrame").

    blender -b --factory-startup -P prep_source.py -- <the download's .glb> <out .glb>

Places here are the download's (Blender's import): the nose to -X, +Y the aircraft's right, +Z up.
"""
import bpy, bmesh, sys, math, os, tempfile
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
SPAN = 40.41
GEAR = ("Bir1", "Iki1", "Uc1", "Dort1", "Bes1", "Alti1", "Yedi1")    # the main wheels and legs, the nose wheel and leg
WINDOWS = ("Glass11.002", "Meshes5131")                             # the windscreen's panes, the other windows' panes
SKIN_UNDER_PANES, PANE_GAP = ("FrontHead1", "Meshes3191"), 0.06      # the skin cut away right behind a pane
INSIDE = tuple("Meshes%d" % n for n in (651, 661, 671, 681, 691, 701, 711, 721, 731, 741, 761, 771, 781, 791, 801, 811, 821,
                                       831, 841, 851, 861, 871, 6211)) + ("Meshesc212node1071", "Meshesc212node1072")
# the cockpit's panels, consoles, overhead and yokes (some 40,000 faces, hardly seen through the windows): left out,
# a dark panel, floor and bulkhead of the build's own in their place (the seats and the window frames kept)
OUTWARD = ("Meshes4721", "Meshes4721.001", "MainBody1")             # skins with faces drawn facing in
PILOTS_X, PILOTS_Y, PILOTS_Z = (-0.52, 0.52), 11.85, -1.32              # the helmets' centres (the game's frame)
SPONSONS = ("BackTail1", "Meshes3561")                              # the main gear's sponsons, the fairing behind
PROPS = {"Meshes2891": "prop_1", "Meshes2691": "prop_2", "Meshes2591": "prop_3", "Meshes2491": "prop_4"}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
bpy.context.view_layer.update()
MESHES = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in MESHES:                                                      # each its own copy, in place (some share a mesh)
    o.data = o.data.copy(); o.data.transform(o.matrix_world)
for o in MESHES:
    o.parent = None; o.matrix_world = Matrix.Identity(4)
for o in [o for o in bpy.context.scene.objects if o.type != "MESH"]:
    bpy.data.objects.remove(o)
for o in [o for o in MESHES if o.name.split("_")[0].split(".")[0] in GEAR]:
    print("left out", o.name); MESHES.remove(o); bpy.data.objects.remove(o)
for o in [o for o in MESHES if o.name.split("_")[0] in SPONSONS]:  # the wheel wells shut: with the wheels gone their
    bm = bmesh.new(); bm.from_mesh(o.data)                            # openings in the sponsons showed the dark inside;
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)           # each small hole filled (not the sponson's long
    made_ = bmesh.ops.holes_fill(bm, edges=bm.edges, sides=20)["faces"]   # seam to the fuselage), a door flush with it
    bmesh.ops.triangulate(bm, faces=made_)
    bm.to_mesh(o.data); bm.free(); print("filled", o.name, len(made_), "holes")


def box(objs):
    v = np.concatenate([np.array([p.co[:] for p in o.data.vertices]) for o in objs])
    return v.min(0), v.max(0)


wings = [o for o in MESHES if "Wing" in o.name or "Wigh" in o.name]
wl, wh = box(wings)
body = [o for o in MESHES if o.name.startswith("MainBody1")]
bl, bh = box(body)
lo, hi = box(MESHES)
yc = (bl[1] + bh[1]) / 2                                              # the fuselage's centre line
half = max(yc - wl[1], wh[1] - yc)
S = SPAN / (2 * half)
c = Vector(((lo[0] + hi[0]) / 2, yc, lo[2] + 0.4 * (hi[2] - lo[2])))
G = Matrix.Diagonal((S, S, S, 1.0)) @ Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Translation(-c)
print("wings", wl.round(2), wh.round(2), "centre line", round(yc, 3), "scale", round(S, 4),
      "length", round((hi[0] - lo[0]) * S, 2), "height", round((hi[2] - lo[2]) * S, 2))
for o in MESHES:
    o.data.transform(G)
    base = o.name.split("_")[0].split(".")[0]
    if base in PROPS and "." not in o.name.split("_")[0]:
        v = np.array([p.co[:] for p in o.data.vertices]); hub = Vector((v.min(0) + v.max(0)) / 2)
        o.data.transform(Matrix.Translation(-hub)); o.location = hub; o.name = PROPS[base]
        print(o.name, "hub", hub)
for o in [o for o in MESHES if o.name.split("_")[0] in INSIDE]:
    MESHES.remove(o); bpy.data.objects.remove(o)
for o in [o for o in MESHES if o.name.split("_")[0] in OUTWARD]:      # skins with faces drawn facing in: the game
    bm = bmesh.new(); bm.from_mesh(o.data)                            # draws one side, so they showed the dark hold,
    axis_z = -1.6                                                     # and the occlusion's bake went black along them;
    flip = [f for f in bm.faces if f.normal.dot(Vector((f.calc_center_median().x, 0.0,   # each turned to face out from
                                                        f.calc_center_median().z - axis_z)).normalized()) < -0.05]
    bmesh.ops.reverse_faces(bm, faces=flip)                           # the fuselage's centre line
    bm.to_mesh(o.data); bm.free(); print("turned out:", o.name, len(flip), "of", len(o.data.polygons), "faces")
panes = [o for o in MESHES if o.name.split("_")[0] in WINDOWS]       # the cockpit's window panes (drawn black in the
bpy.ops.object.select_all(action="DESELECT")                          # source: opaque) joined: adopt.json's glass node
for o in panes:
    o.select_set(True)
bpy.context.view_layer.objects.active = panes[0]
MESHES = [o for o in MESHES if o not in panes[1:]]                    # (the others are gone into the first)
bpy.ops.object.join()
panes[0].name = "canopy"
print("canopy", len(panes[0].data.polygons), "faces from", len(panes), "objects")
# the nose's skin is closed behind the panes (they lie on it). Its faces across a pane's outline are cut finer (to
# edges under 3 cm),
# then every face lying right behind a pane is cut away: within PANE_GAP of it, along the pane's normal (a face beside
# a pane's outline has its nearest pane point on the outline, off the normal). The openings follow the panes' outlines
# to within a few centimetres, under the panes' edges, and the cockpit shows through them.
pane_bm = bmesh.new(); pane_bm.from_mesh(panes[0].data); pane_tree = BVHTree.FromBMesh(pane_bm)


def behind(co):
    loc, nrm, _, dist = pane_tree.find_nearest(co)
    if loc is None or dist > PANE_GAP:
        return False
    return dist < 0.004 or abs((co - loc).normalized().dot(nrm)) > 0.97


for o in [o for o in MESHES if o.name.split("_")[0].split(".")[0] in SKIN_UNDER_PANES]:
    bm = bmesh.new(); bm.from_mesh(o.data); n0 = len(bm.faces)
    for _ in range(6):
        near = set()                                                  # the faces across a pane's outline only (some
        for f in bm.faces:                                            # corners behind it, some not): the rest stays as
            b_ = [behind(v.co) for v in f.verts]                       # drawn, its shading untouched
            if any(b_) and not all(b_):
                near.update(f.edges)
        long_ = [e for e in near if e.calc_length() > 0.03]
        if not long_:
            break
        bmesh.ops.subdivide_edges(bm, edges=long_, cuts=1, use_grid_fill=True)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    cut = [f for f in bm.faces if behind(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=cut, context="FACES")
    bm.to_mesh(o.data); bm.free()
    if cut:
        print("cut behind the panes:", o.name, n0, "faces, then", len(cut), "cut of the finer")
pane_bm.free()
# the nose-gear doors shut: their panels faced up into the well, so the game (one side drawn) showed the well open
# from below; every face low on the nose's underside over the well (1.1 m wide, y 9.6 to 13.5) facing up is turned over
def over_well(c):
    return abs(c.x) < 0.55 and 9.6 < c.y < 13.5


flipped = 0
zmin = min(min((o.data.vertices[i].co.z for p_ in o.data.polygons if over_well(p_.center) for i in p_.vertices),
               default=9.9) for o in MESHES if o.name not in ("canopy", "cockpit_inside"))
for o in [o for o in MESHES if o.name not in ("canopy", "cockpit_inside")]:
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update()
    turn = [f for f in bm.faces if over_well(f.calc_center_median()) and f.calc_center_median().z < zmin + 0.35
            and f.normal.z > 0.2]
    if turn:
        bmesh.ops.reverse_faces(bm, faces=turn); bm.to_mesh(o.data); flipped += len(turn)
    bm.free()
print("nose-gear doors turned:", flipped, "faces")
# and the whole well shut flush: its doors sat at odd depths up inside it and the skin was open between them; one
# plate over both doors (y 9.6 to 13.55, 1.2 m wide) in the nose skin's own part follows the keel's line as measured
# and its slight curve across, 5 mm proud of it, facing down, each corner's uv the nearest skin face's (its paint)
skin_ = [o for o in MESHES if o.name.startswith("FrontHead1.001")][0]
KEEL = [(9.6, -4.53), (10.5, -4.51), (11.0, -4.43), (12.25, -4.27), (13.0, -4.10), (13.55, -3.95)]
tree_ = BVHTree.FromObject(skin_, bpy.context.evaluated_depsgraph_get())
bm = bmesh.new(); bm.from_mesh(skin_.data); bm.faces.ensure_lookup_table()
uvl_ = bm.loops.layers.uv.active
NY, NX = 16, 6
ys = np.linspace(9.6, 13.55, NY + 1); xs = np.linspace(-0.6, 0.6, NX + 1)
grid = [[bm.verts.new((x, y, float(np.interp(y, *zip(*KEEL))) + 0.05 * x * x - 0.005)) for x in xs] for y in ys]
bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()
src_faces = list(bm.faces)
for j in range(NY):
    for i in range(NX):
        f = bm.faces.new([grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]])   # facing down
        if uvl_ is not None:
            for l in f.loops:
                hit = tree_.find_nearest(l.vert.co + Vector((0, 0, 0.3)))
                if hit[2] is not None and hit[2] < len(src_faces):
                    l[uvl_].uv = src_faces[hit[2]].loops[0][uvl_].uv
bm.to_mesh(skin_.data); bm.free()
print("nose-gear well shut:", NY * NX, "faces")
# the cockpit closed from inside (the game draws one side: from inside, the nose's skin shows its backs, so the sky
# showed through the windows): its skin round the cockpit gets twins facing in, 1.5 cm in (clear of its occlusion), dark
def in_cockpit(o):
    """Whether a part lies wholly in the cockpit (its frames, seats, consoles): those are drawn from both sides below."""
    v_ = np.array([p_.co[:] for p_ in o.data.vertices])
    if not len(v_):
        return True
    lo_, hi_ = v_.min(0), v_.max(0)
    return abs(lo_[0]) < 2.2 and abs(hi_[0]) < 2.2 and lo_[1] > 9.3 and hi_[1] < 14.2 and lo_[2] > -4.6 and hi_[2] < 0.0


tw = bmesh.new()                                                      # the skin under the panes (twinning the main skin too
for o in [o for o in MESHES if o.name.split("_")[0].split(".")[0] in SKIN_UNDER_PANES]:   # put its twins outside the nose's
    # own skin, which sits a little inside it: they darkened its baked shading in triangles)
    b_ = bmesh.new(); b_.from_mesh(o.data)
    bmesh.ops.delete(b_, geom=[f for f in b_.faces if not (9.9 < f.calc_center_median().y < 13.9
                                                          and f.calc_center_median().z > -4.6)], context="FACES")
    me_ = bpy.data.meshes.new("t"); b_.to_mesh(me_); b_.free(); tw.from_mesh(me_); bpy.data.meshes.remove(me_)
bmesh.ops.remove_doubles(tw, verts=tw.verts, dist=1e-4)             # welded: only true edges are open
bmesh.ops.reverse_faces(tw, faces=tw.faces); tw.normal_update()
glass_ = [o for o in bpy.context.scene.objects if o.name == "canopy"][0]
gl_bvh = BVHTree.FromObject(glass_, bpy.context.evaluated_depsgraph_get())
def near_glass(e):                                                    # an open edge round a pane's opening
    hit = gl_bvh.find_nearest((e.verts[0].co + e.verts[1].co) / 2)
    return hit[0] is not None and hit[3] < 0.08
rim = [(e.verts[0], e.verts[1]) for e in tw.edges if e.is_boundary and near_glass(e) and not os.environ.get("NORIMS")]
was = {v: v.co.copy() for e in rim for v in e}
for v in tw.verts:
    v.co += v.normal * 0.015
# a rim from each open edge back to its skin's edge, drawn from both sides: rays from inside slipped sideways into the
# gap between a frame and its twin at the openings (the sweep's last leaks)
back = {v: tw.verts.new(c) for v, c in was.items()}
for a, b in rim:
    for q in ([a, b, back[b], back[a]], [back[a], back[b], b, a]):
        try:
            tw.faces.new(q)
        except ValueError:
            pass
for f in tw.faces:
    f.material_index = 0
tm = bpy.data.meshes.new("cockpit_inside"); tw.to_mesh(tm); tw.free()
tm.materials.clear(); tm.materials.append(bpy.data.materials.get("cockpit_dark") or bpy.data.materials.new("cockpit_dark"))
inside = bpy.data.objects.new("cockpit_inside", tm); bpy.context.scene.collection.objects.link(inside)
print("cockpit inside:", len(tm.polygons), "faces")
# the cockpit's own parts (its frames, seats, consoles: panels drawn one side in the source) drawn from both sides:
# each face gets a twin facing the other way, 0.6 mm behind it
both = 0
for o in [o for o in MESHES if o.name not in ("canopy",) and o.name.split("_")[0].split(".")[0] not in SKIN_UNDER_PANES]:
    if not in_cockpit(o) or not len(o.data.vertices):
        continue
    b_ = bmesh.new(); b_.from_mesh(o.data)
    tw_ = [g for g in bmesh.ops.duplicate(b_, geom=list(b_.faces))["geom"] if isinstance(g, bmesh.types.BMFace)]
    bmesh.ops.reverse_faces(b_, faces=tw_); b_.normal_update()
    for v in {v for f in tw_ for v in f.verts}:
        v.co += v.normal * 0.0006
    b_.to_mesh(o.data); b_.free(); both += 1
print("cockpit parts drawn from both sides:", both)

# ---------------------------------------------------------------- the two pilots in the cockpit's seats (the game's frame)
# the source has the cockpit (its panel, consoles, walls) but no crew: the pilot on the left, the co-pilot on the right,
# behind the windscreen, their helmets at its middle's height
CREW = [  # material, centre (x, y, z) from the helmet's centre, radii (x, y, z), pitch (degrees, + the top aft)
    ("pilot_suit", (0.0, -0.04, -0.42), (0.22, 0.15, 0.3), 12), ("pilot_suit", (0.19, 0.08, -0.25), (0.08, 0.2, 0.07), 0),
    ("pilot_suit", (-0.19, 0.08, -0.25), (0.08, 0.2, 0.07), 0), ("pilot_helmet", (0.0, 0.0, 0.0), (0.16, 0.18, 0.17), 8),
    ("pilot_visor", (0.0, 0.1, -0.02), (0.15, 0.12, 0.09), 8)]
cm = bpy.data.meshes.new("crew"); bm = bmesh.new(); mats = []
for sx in PILOTS_X:
    for name, c_, r_, pitch in CREW:
        g = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1.0); vs = g["verts"]
        bmesh.ops.scale(bm, vec=r_, verts=vs)
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-pitch), 3, "X"))
        bmesh.ops.translate(bm, verts=vs, vec=(sx + c_[0], PILOTS_Y + c_[1], PILOTS_Z + c_[2]))
        if name not in mats:
            mats.append(name)
        for f in {f for v_ in vs for f in v_.link_faces}:
            f.material_index = mats.index(name)
for lo_, hi_ in (((-0.9, 12.45, -2.4), (0.9, 12.8, -1.72)), ((-1.0, 10.3, -2.7), (1.0, 12.6, -2.4)),    # panel, floor,
                 ((-1.1, 10.1, -2.7), (1.1, 10.3, -1.0))):                                         # bulkhead (inside
    # the nose's skin where it narrows)
    g = bmesh.ops.create_cube(bm, size=1.0); vs = g["verts"]
    bmesh.ops.scale(bm, vec=[h - l for l, h in zip(lo_, hi_)], verts=vs)
    bmesh.ops.translate(bm, vec=[(l + h) / 2 for l, h in zip(lo_, hi_)], verts=vs)
    if "cockpit_dark" not in mats:
        mats.append("cockpit_dark")
    for f in {f for v_ in vs for f in v_.link_faces}:
        f.material_index = mats.index("cockpit_dark")
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(cm); bm.free()
for name in mats:
    cm.materials.append(bpy.data.materials.new(name))
bpy.context.scene.collection.objects.link(bpy.data.objects.new("crew", cm))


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
for im in list(bpy.data.images):                                      # its textures high-passed (at most 512: the atlas has fewer)
    if im.size[0] < 16:
        continue
    if im.size[0] > 512:
        im.scale(512, int(512 * im.size[1] / im.size[0]))
    high_pass(im)
    path = os.path.join(TMP, bpy.path.clean_name(im.name) + ".jpg")
    im.filepath_raw = path; im.file_format = "JPEG"; im.save()
    if im.packed_file:                                                # (the export takes a packed image's packed bytes:
        im.unpack(method="REMOVE"); im.filepath_raw = path; im.reload()   # it reads the edited file instead)
bpy.ops.object.select_all(action="SELECT")
# the source's own normals dropped (they stayed pointing in where its skin was turned out, so the adoption baked the
# fuselage's occlusion black and the game lit it from inside, pale and shiny): the export takes them from the faces
cleared = 0
for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.has_custom_normals]:
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]):
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    cleared += 1
print("custom normals cleared on", cleared, "parts")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_image_format="JPEG",
                          export_jpeg_quality=85)
print("written", OUT)
