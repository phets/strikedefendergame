"""SNAKE's source (the strike game's AH-1, a video game asset): Gorgytz's "Ah-1s" (andrej.zapasnik on Sketchfab, CC BY
4.0, a 1/35 print model) made into the adoption's source. Its faces are regrouped, untouched, by their connected parts
into the game's nodes:

- `rotor`: the main rotor with its hub and mast (black, like the tail rotor), turned a quarter about the mast so its blades rest across;
- `tail_rotor`: the tail rotor (the print's rests along the boom);
- `tow_1`..`tow_8`: the TOW tubes of the two M65 launchers at the wing tips, four a side, 1 to 4 on the right (each tube
  the faces inside its circle in front view; the launchers' frames stay on the fuselage);
- `canopy`: the glazing, see-through: the solid canopy's wide flat panes (not the frames) and the kit's clear plates
  lying in the openings; the fragments of 1 to 29 faces on and behind the glass (dark slivers) are left out;
- `fuselage`: everything else fixed, with the crew added in tandem under the glass (a dark floor, two seats, the
  gunner in front and low, the pilot behind and higher);
- left out: the two spare launchers the print lays beside the wing tips.

It scales the print up to metres (35 to 1), turns the nose to +Y and puts the origin at the middle in plan and at 0.35
of the height (the game's frame: adopt.json "inGameFrame").

    blender -b --factory-startup -P prep_source.py -- <the download's .glb> <out .glb>

Places here are the download's (Blender's import): millimetres at 1/35, the nose to -Y, +X the aircraft's left, +Z up.
"""
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Matrix, Vector

SRC, OUT = sys.argv[sys.argv.index("--") + 1:][:2]
SCALE = 35 / 1000.0
TUBE_R = 3.6                                                          # a TOW tube's radius in front view, with its rim
TUBES = [(-39.7, 26.5), (-48.4, 26.5), (-39.7, 34.8), (-48.4, 34.8),    # the right launcher (x < 0): in, out; low, high
         (40.1, 26.5), (48.9, 26.5), (40.1, 34.8), (48.9, 34.8)]        # the left
ORDER = [2, 3, 0, 1, 6, 7, 4, 5]                                      # tow_n -> the tube: the high ones first, in then out
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
MESHES = [o for o in bpy.context.scene.objects if o.type == "MESH"]
bm = bmesh.new()
for o in MESHES:                                                      # welded each on its own: the two meshes' parts touch
    me = o.data.copy(); me.transform(o.matrix_world)                  # (in millimetres first: the weld's distance is theirs)
    b_ = bmesh.new(); b_.from_mesh(me); bmesh.ops.remove_doubles(b_, verts=b_.verts, dist=1e-3)
    b_.to_mesh(me); b_.free(); bm.from_mesh(me); bpy.data.meshes.remove(me)
bm.faces.ensure_lookup_table()


def parts():
    """The connected parts: lists of faces."""
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack, grp = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); grp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index); stack.append(h)
        out.append(grp)
    return out


def box(grp):
    p = np.array([v.co[:] for f in grp for v in f.verts])
    return p.min(0), p.max(0)


def in_launcher(lo, hi):
    return 36.0 < min(abs(lo[0]), abs(hi[0])) and max(abs(lo[0]), abs(hi[0])) < 53.0 and lo[1] > -7.5 and hi[1] < 47.5 \
        and lo[2] > 22.0 and hi[2] < 41.0


def tube_of(f):
    c = f.calc_center_median()
    for i, (x, z) in enumerate(TUBES):
        if (c.x - x) ** 2 + (c.z - z) ** 2 < TUBE_R ** 2:
            return i
    return None


NODE = {}                                                             # face index -> node
PLATES = set()                                                        # the kit's clear plates (glass)
GLASS = set()
for grp in parts():
    lo, hi = box(grp)
    size = hi - lo
    if min(abs(lo[0]), abs(hi[0])) > 54.0:                            # the spare launchers beside the wing tips
        nd = None
    elif size[1] > 300.0 and lo[2] > 70.0:                            # (the fuselage is as long, but stands on the skids)
        nd = "rotor"
    elif lo[1] > 210.0 and hi[0] < -1.5 and size[1] > 60.0:
        nd = "tail_rotor"
    elif in_launcher(lo, hi):
        for f in grp:
            t = tube_of(f)
            NODE[f.index] = "tow_%d" % (ORDER.index(t) + 1) if t is not None else "fuselage"
        continue
    elif len(grp) < 20000 and -95.0 < (lo[1] + hi[1]) / 2 < -20.0 and (lo[2] + hi[2]) / 2 > 40.0 and             abs(lo[0] + hi[0]) / 2 < 16.0 and size[1] < 40.0:        # a loose part in the canopy (not a sill's strip)
        if len(grp) >= 30:                                            # the kit's clear plates in the openings, their
            PLATES.update(f.index for f in grp)                       # rims: glass
            nd = "fuselage"
        else:                                                         # fragments of 1 to 29 faces on and behind the
            nd = None                                                 # glass, too small to be any part: dark slivers
    else:
        nd = "fuselage"
    for f in grp:
        NODE[f.index] = nd


def in_canopy(f):
    c = f.calc_center_median()
    return -88.0 < c.y < -26.0 and c.z > 44.0 and abs(c.x) < 14.5 and f.normal.z > -0.2


def panels():
    """The canopy's glazing: in the print it is solid, each pane a flat face set a little into its raised frame. The
    flat regions (neighbours within 12 degrees) over 25 square mm and wider than 3.6 mm (twice their area over their
    rim) are the seven panes (3.8 to 6.3 mm); the frames' bands (3.0) and the sills' bulges (3.4, 3.5) stay painted."""
    seen = set()
    for f in bm.faces:
        if f.index in seen or NODE.get(f.index) != "fuselage" or not in_canopy(f):
            continue
        stack, grp = [f], []
        seen.add(f.index)
        while stack:
            g = stack.pop(); grp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen and in_canopy(h) and h.normal.angle(g.normal, 1.0) < math.radians(ANGLE):
                        seen.add(h.index); stack.append(h)
        area = sum(g.calc_area() for g in grp)
        ids = {g.index for g in grp}
        rim = sum(e.calc_length() for g in grp for e in g.edges if sum(1 for h in e.link_faces if h.index in ids) == 1)
        if area > MIN_AREA and 2 * area / max(rim, 1e-6) > MIN_WIDTH:  # wide: a pane; the frames (their bands round
            GLASS.update(ids)                                         # the side panes 3.0 mm wide) and the sills' bulges
    seen = set()                                                      # the specks a panel's curve left: small islands
    for f in bm.faces:                                                # wholly ringed by glass
        if f.index in seen or f.index in GLASS or NODE.get(f.index) != "fuselage" or not in_canopy(f):
            continue
        stack, grp, ringed = [f], [], True
        seen.add(f.index)
        while stack:
            g = stack.pop(); grp.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index in GLASS or h.index in seen:
                        continue
                    if not in_canopy(h):
                        ringed = False
                        continue
                    seen.add(h.index); stack.append(h)
        if ringed and sum(g.calc_area() for g in grp) < 8.0:
            GLASS.update(g.index for g in grp)


ANGLE, MIN_AREA, MIN_WIDTH = 12.0, 25.0, 3.6                         # degrees; square mm; mm (1/35)
panels()
GLASS |= PLATES
for i in GLASS:                                                       # the glazing its own node, a see-through material
    NODE[i] = "canopy"
print("faces by node", {n: sum(1 for v in NODE.values() if v == n) for n in sorted(set(NODE.values()), key=str)},
      "glass", len(GLASS))

made = {}
for nd in sorted({n for n in NODE.values() if n}):
    b = bm.copy(); b.faces.ensure_lookup_table()
    keep = {i for i, n in NODE.items() if n == nd}
    for f in b.faces:                                                 # skin; the canopy's glass; the rotors' black blades
        f.material_index = 1 if f.index in GLASS else 2 if nd in ("rotor", "tail_rotor") else 0
    bmesh.ops.delete(b, geom=[f for f in b.faces if f.index not in keep], context="FACES")
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context="VERTS")
    me = bpy.data.meshes.new(nd); b.to_mesh(me); b.free()
    made[nd] = me

# the pivots, in the download's frame: the main rotor about its mast, at its blades' plane; the tail rotor at its hub
v = np.array([p.co[:] for p in made["rotor"].vertices])
lo, hi = v.min(0), v.max(0)
yc = (lo[1] + hi[1]) / 2
hub = v[np.abs(v[:, 1] - yc) < 8.0]
blade = v[np.abs(v[:, 1] - yc) > 120.0]
ROTOR = Vector((hub[:, 0].mean(), hub[:, 1].mean(), float(np.median(blade[:, 2]))))
made["rotor"].transform(Matrix.Translation(ROTOR) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Translation(-ROTOR))
v = np.array([p.co[:] for p in made["tail_rotor"].vertices])
lo, hi = v.min(0), v.max(0)
yc, zc = (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2
hub = v[(np.abs(v[:, 1] - yc) < 4.0) & (np.abs(v[:, 2] - zc) < 4.0)]
TAIL = Vector((hub[:, 0].mean(), yc, zc))
print("rotor hub", ROTOR, "tail rotor hub", TAIL)

# the game's frame: nose to +Y (a half turn), metres, centred in plan, the origin at 0.35 of the height
pts = np.concatenate([np.array([p.co[:] for p in me.vertices]) for me in made.values()])
lo, hi = pts.min(0), pts.max(0)
c = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2] + 0.35 * (hi[2] - lo[2])))
G = Matrix.Diagonal((SCALE, SCALE, SCALE, 1.0)) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Translation(-c)
print("frame: length", round((hi[1] - lo[1]) * SCALE, 3), "span", round((hi[0] - lo[0]) * SCALE, 3),
      "height", round((hi[2] - lo[2]) * SCALE, 3))
skin = bpy.data.materials.new("skin"); glass_m = bpy.data.materials.new("glass"); black = bpy.data.materials.new("black")
skin.diffuse_color = (0.25, 0.28, 0.2, 1); glass_m.diffuse_color = (0.05, 0.08, 0.12, 1); black.diffuse_color = (0.02, 0.02, 0.02, 1)
for nd, me in made.items():
    me.materials.append(skin); me.materials.append(glass_m); me.materials.append(black)
    origin = {"rotor": ROTOR, "tail_rotor": TAIL}.get(nd)
    me.transform(G)
    ob = bpy.data.objects.new(nd, me); bpy.context.scene.collection.objects.link(ob)
    if origin is not None:
        o_ = G @ origin
    elif nd.startswith("tow_"):
        o_ = Vector(np.array([p.co[:] for p in me.vertices]).mean(0))
    else:
        continue
    me.transform(Matrix.Translation(-o_)); ob.location = o_
# the nose's sides below the canopy: the fragments left out there were pieces of its skin, so their small gaps (loops
# of at most 16 edges, below the glass) are filled flush with the skin
fb = bmesh.new(); fb.from_mesh(made["fuselage"]); bmesh.ops.remove_doubles(fb, verts=fb.verts, dist=1e-5)
gaps, seen_ = [], set()
for e in [e for e in fb.edges if e.is_boundary]:
    if e in seen_:
        continue
    st, g = [e], []
    seen_.add(e)
    while st:
        x_ = st.pop(); g.append(x_)
        for v in x_.verts:
            for h in v.link_edges:
                if h.is_boundary and h not in seen_:
                    seen_.add(h); st.append(h)
    pts = np.array([v.co[:] for x_ in g for v in x_.verts])
    if len(g) <= 16 and pts[:, 1].max() > 5.4 and pts[:, 2].max() < 0.35:
        gaps += g
filled = bmesh.ops.holes_fill(fb, edges=gaps, sides=16)["faces"]
bmesh.ops.triangulate(fb, faces=filled)
fb.to_mesh(made["fuselage"]); fb.free(); print("nose gaps filled:", len(filled))

# ---------------------------------------------------------------- the crew in tandem under the glass (the game's frame)
# the print's cockpit is solid: under the glazing, now its own node, a dark floor at the sills, two seats and the crew,
# the gunner in front and low, the pilot behind and higher; each helmet's top 0.1 m under the glass above it
gl = np.array([p.co[:] for p in made["canopy"].vertices])
SILL = float(gl[:, 2].min()) + 0.04
SEATS = [("gunner", 5.15), ("pilot", 4.15)]                           # the heads' places along (y): under the two top panels


def roof(y):
    near = gl[(np.abs(gl[:, 1] - y) < 0.2) & (np.abs(gl[:, 0]) < 0.2)]
    return float(near[:, 2].max())


CREW = [  # material, centre (x, y, z) from the helmet's centre, radii (x, y, z), pitch (degrees, + the top aft)
    ("pilot_suit", (0.0, -0.04, -0.42), (0.22, 0.15, 0.3), 12), ("pilot_suit", (0.19, -0.06, -0.2), (0.09, 0.11, 0.07), 12),
    ("pilot_suit", (-0.19, -0.06, -0.2), (0.09, 0.11, 0.07), 12), ("pilot_helmet", (0.0, 0.0, 0.0), (0.16, 0.18, 0.17), 8),
    ("pilot_visor", (0.0, 0.1, -0.02), (0.15, 0.12, 0.09), 8)]
cm = bpy.data.meshes.new("crew"); bm = bmesh.new(); mats = []


def add(name, verts):
    if name not in mats:
        mats.append(name)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mats.index(name)


def box(name, lo_, hi_):
    g = bmesh.ops.create_cube(bm, size=1.0); vs = g["verts"]
    bmesh.ops.scale(bm, vec=[h - l for l, h in zip(lo_, hi_)], verts=vs)
    bmesh.ops.translate(bm, vec=[(l + h) / 2 for l, h in zip(lo_, hi_)], verts=vs)
    add(name, vs)


ys = gl[:, 1]
# the cabin closed from inside (the game draws one side: from inside, the skin's faces are their backs and the far side
# showed through): every skin face round the cockpit (the frames, the sills, the sides above the floor) gets a twin
# facing in, dark; and the tub below the sills is a box drawn inside out (its floor and walls face in)
fb = bmesh.new(); fb.from_mesh(made["fuselage"]); fb.faces.ensure_lookup_table()
round_ = [f for f in fb.faces if float(ys.min()) - 0.15 < f.calc_center_median().y < float(ys.max()) + 0.8   # (the nose's well)
          and f.calc_center_median().z > SILL - 1.3 and abs(f.calc_center_median().x) < 0.6]   # down to the belly
twins = bmesh.ops.duplicate(fb, geom=round_)["geom"]
twins = [g for g in twins if isinstance(g, bmesh.types.BMFace)]
bmesh.ops.reverse_faces(fb, faces=twins); fb.normal_update()
for v in {v for f in twins for v in f.verts}:                         # 0.6 mm in: not welded to the skin by the adoption
    v.co += v.normal * 0.0006
for f in twins:
    f.material_index = 3                                              # cockpit_dark (appended below)
fb.to_mesh(made["fuselage"]); fb.free(); print("cabin: inner twins", len(twins))
made["fuselage"].materials.append(bpy.data.materials.new("cockpit_dark"))
tb = bmesh.new()
g = bmesh.ops.create_cube(tb, size=1.0)
lo_, hi_ = (-0.32, float(ys.min()) + 0.05, SILL - 0.3), (0.32, float(ys.max()) - 0.45, SILL)   # inside the nose's skin
bmesh.ops.scale(tb, vec=[h - l for l, h in zip(lo_, hi_)], verts=g["verts"])                  # where it narrows
bmesh.ops.translate(tb, vec=[(l + h) / 2 for l, h in zip(lo_, hi_)], verts=g["verts"])
bmesh.ops.recalc_face_normals(tb, faces=tb.faces); bmesh.ops.reverse_faces(tb, faces=tb.faces)   # inside out
tm = bpy.data.meshes.new("cabin"); tb.to_mesh(tm); tb.free(); tm.materials.append(bpy.data.materials.get("cockpit_dark") or bpy.data.materials.new("cockpit_dark"))
bpy.context.scene.collection.objects.link(bpy.data.objects.new("cabin", tm))
# the cabin's ends closed: the aft bulkhead behind the pilot's seat (the owner saw the light through the gaps behind
# it) and the gunner's instrument panel under the windscreen
def wall(name, yb, z_top):
    """A dark wall across the cabin at yb: the fuselage's and canopy's section there, 5 mm in from the skin, from the
    belly to z_top (the roof's when None), a closed slab (drawn from both sides)."""
    sec = np.concatenate([np.array([p_.co[:] for p_ in made[n_].vertices]) for n_ in ("fuselage", "canopy")])
    sec = sec[np.abs(sec[:, 1] - yb) < 0.06]
    z0, z1 = float(sec[:, 2].min()) + 0.01, (float(sec[:, 2].max()) - 0.01) if z_top is None else z_top
    rows = []
    for z in np.linspace(z0, z1, 48):                                 # (fine: a coarse outline leaves slits at the sides)
        band = sec[(np.abs(sec[:, 2] - z) < 0.03) & (np.abs(sec[:, 0]) < 0.55)]   # the cabin's skin (not the wings' roots)
        if len(band):
            rows.append((z, max(0.02, float(np.abs(band[:, 0]).max()) - 0.005)))   # to the skin's twins
    bb = bmesh.new()
    f_ = bb.faces.new([bb.verts.new((w, yb, z)) for z, w in rows] + [bb.verts.new((-w, yb, z)) for z, w in reversed(rows)])
    bmesh.ops.triangulate(bb, faces=[f_]); bb.normal_update()
    bmesh.ops.reverse_faces(bb, faces=[f for f in bb.faces if f.normal.y < 0])   # its front faces forward
    bmesh.ops.solidify(bb, geom=list(bb.faces), thickness=0.002)      # a closed slab 2 mm thick, its rims too: no open
    bmesh.ops.recalc_face_normals(bb, faces=bb.faces)                 # edge for a grazing ray to slip past
    me_ = bpy.data.meshes.new(name); bb.to_mesh(me_); bb.free(); me_.materials.append(bpy.data.materials.get("cockpit_dark"))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, me_))
    print(name, "at y", round(yb, 3), "rows", len(rows), "z", round(z0, 3), round(z1, 3))


wall("bulkhead", float(ys.min()) - 0.02, None)                        # behind the glass's aft edge, belly to roof
wall("panel", SEATS[0][1] + 0.47, 0.45)                                # the gunner's instrument panel, below his view
front_ = gl[gl[:, 1] > float(ys.max()) - 0.12]                        # the nose's well closed under the windscreen's foot
wall("well", float(ys.max()) - 0.06, float(front_[:, 2].min()) - 0.005)
for who, y in SEATS:
    hz = roof(y) - 0.1 - 0.17
    print("crew", who, "head at y", y, "z", round(hz, 3), "glass above", round(roof(y), 3), "sill", round(SILL, 3))
    box("cockpit_seat", (-0.25, y - 0.34, SILL), (0.25, y - 0.22, hz - 0.08))
    for name, c_, r_, pitch in CREW:
        g = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1.0); vs = g["verts"]
        bmesh.ops.scale(bm, vec=r_, verts=vs)
        bmesh.ops.rotate(bm, verts=vs, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(-pitch), 3, "X"))
        bmesh.ops.translate(bm, verts=vs, vec=(c_[0], y + c_[1], hz + c_[2]))
        add(name, vs)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(cm); bm.free()
for name in mats:
    cm.materials.append(bpy.data.materials.new(name))
crew = bpy.data.objects.new("crew", cm); bpy.context.scene.collection.objects.link(crew)
for o in MESHES:
    bpy.data.objects.remove(o)
for o in [o for o in bpy.context.scene.objects if o.type != "MESH"]:
    bpy.data.objects.remove(o)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True)
print("written", OUT)
