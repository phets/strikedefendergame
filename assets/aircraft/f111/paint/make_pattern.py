"""The F-111's pattern maps (the strike game's F-111E, a video game asset): the source's own South-East Asia camouflage,
as mgg8 painted it, taken as the adoption lays a pattern (adopt.json "pattern"; assets/aircraft/tools/adopt_aircraft.py).
Its paint copy (prep_source.py's third output, the source's own textures) is drawn unlit from above, below and both
sides in the game's frame (the adoption's own: the nose to +Y, scaled and centred as adopt.json's length and axis say),
and each texel is set to the nearest of the scheme's key colours, so the codes, the tiger and the stencils drop into the
camouflage around them (the adoption lays its own markings).

    blender -b --factory-startup -P make_pattern.py -- <paint .glb> <adopt.json> <out folder>
"""
import bpy, sys, os, json, math
import numpy as np
from mathutils import Matrix, Vector

GLB, CFG_PATH, OUT = sys.argv[sys.argv.index("--") + 1:][:3]
CFG = json.load(open(CFG_PATH, encoding="utf-8"))
KEYS = CFG["pattern"]["colours"]                                      # the scheme's key colours, sRGB 0..255
PX = 50                                                               # pixels a metre
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
bpy.context.view_layer.update()
MESHES = [o for o in bpy.context.scene.objects if o.type == "MESH"]

# the adoption's frame (adopt_aircraft.py): turned so the nose is +Y, scaled to the length, centred in plan, the origin
# at `axis` of the height
turn = Matrix.Rotation(math.pi, 4, "Z") if CFG.get("nose", "-z") == "+z" else Matrix.Identity(4)
pts = [turn @ o.matrix_world @ Vector(c) for o in MESHES for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
S_ = CFG["length"] / (hi.y - lo.y)
cz = lo.z + CFG.get("axis", 0.35) * (hi.z - lo.z)
W = Matrix.Diagonal((S_, S_, S_, 1.0)) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -cz)) @ turn
for o in MESHES:
    if o.parent is None:
        o.matrix_world = W @ o.matrix_world
bpy.context.view_layer.update()
HALF = CFG["length"] / 2
Z0, Z1 = (lo.z - cz) * S_ - 0.1, (hi.z - cz) * S_ + 0.1
print("frame: scale", round(S_, 4), "z", round(Z0, 2), round(Z1, 2))

sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"
sc.display.shading.light = "FLAT"; sc.display.shading.color_type = "TEXTURE"
sc.view_settings.view_transform = "Standard"
sc.render.film_transparent = True
sc.render.image_settings.file_format = "PNG"; sc.render.image_settings.color_mode = "RGBA"
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.clip_start = 0.1; cam.data.clip_end = 200
key_names = list(KEYS); key_rgb = np.array([KEYS[k] for k in key_names], np.float32)

BLACK = key_names.index("black")
NOSE_Y, TAIL_Y = float(os.environ.get("NOSE_Y", 8.6)), float(os.environ.get("TAIL_Y", -10.3))   # the radome, the tail's end


def clean(name, lab, solid, a, ext):
    """The black kept only where the scheme has it: the belly (below the camouflage, in the side views), the radome
    and the tail's end; elsewhere black is a code, a stencil or a stripe's edge, and takes the nearest camouflage."""
    h, w = lab.shape
    y_of_col = np.linspace(ext[0], ext[2], w) * (-1 if a == "-y" else 1) if a in ("y", "-y") else None
    keep = np.zeros_like(solid)
    if y_of_col is not None:                                          # a side view: the belly is black from the bottom up
        camo = solid & (lab != BLACK)
        rows = np.arange(h)[:, None]
        floor = np.where(camo.any(0), (camo * rows).max(0), -1)       # the lowest camouflage texel of each column
        keep |= rows > floor[None]
        keep |= ((y_of_col > NOSE_Y) | (y_of_col < TAIL_Y))[None]
    elif name == "top":                                               # rows top down: +Y (the nose) at the top
        y_of_row = np.linspace(ext[3], ext[1], h)[:, None]
        keep |= (y_of_row > NOSE_Y) | (y_of_row < TAIL_Y)
    else:                                                             # the underside: all black (FS 37038)
        return np.where(solid, BLACK, lab)
    bad = solid & (lab == BLACK) & ~keep
    lab = lab.copy()
    for _ in range(400):                                              # the nearest camouflage grows into them
        if not bad.any():
            break
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nb = np.roll(np.roll(lab, dy, 0), dx, 1); nbad = np.roll(np.roll(bad, dy, 0), dx, 1)
            ok = bad & ~nbad & (nb != BLACK)
            lab[ok] = nb[ok]; bad &= ~ok
    r = int(os.environ.get("MODE_R", 6)); k = 2 * r + 1               # each texel the majority round it: thin strokes
    votes = []                                                        # (a letter, a stencil, a panel line) go
    for li in range(len(key_names)):
        q = np.pad(((lab == li) & solid).astype(np.float32), r + 1).cumsum(0).cumsum(1)
        votes.append((q[k:, k:] - q[:-k, k:] - q[k:, :-k] + q[:-k, :-k])[:h, :w])
    return np.where(solid, np.argmax(np.stack(votes), 0), lab)


# name, camera place, its look direction, its up, the map's a and b axes and extent (a0, b0, a1, b1)
VIEWS = [("top", (0, 0, 50), (0, 0, -1), (0, 1, 0), "x", "y", (-HALF, -HALF, HALF, HALF)),
         ("bottom", (0, 0, -50), (0, 0, 1), (0, 1, 0), "-x", "y", (-HALF, -HALF, HALF, HALF)),
         ("left", (-50, 0, (Z0 + Z1) / 2), (1, 0, 0), (0, 0, 1), "-y", "z", (-HALF, Z0, HALF, Z1)),
         ("right", (50, 0, (Z0 + Z1) / 2), (-1, 0, 0), (0, 0, 1), "y", "z", (-HALF, Z0, HALF, Z1))]
for name, at, look, up, a, b, (a0, b0, a1, b1) in VIEWS:
    w_px, h_px = int(round((a1 - a0) * PX)), int(round((b1 - b0) * PX))
    sc.render.resolution_x, sc.render.resolution_y = w_px, h_px
    cam.data.ortho_scale = max(a1 - a0, b1 - b0)
    cam.location = at if name in ("top", "bottom") else (at[0], (a0 + a1) / 2 * 0, at[2])
    cam.rotation_euler = Vector(look).to_track_quat("-Z", "Y").to_euler()
    # the track quaternion's up may differ from the wanted one: turn about the look axis till the camera's +Y is `up`
    m = cam.rotation_euler.to_matrix(); cy = m.col[1]; u = Vector(up)
    ang = math.atan2(cy.cross(u).dot(Vector(look)), cy.dot(u))
    cam.rotation_euler = (Matrix.Rotation(ang, 3, Vector(look)) @ m).to_euler()
    path = os.path.join(OUT, f"_raw_{name}.png")
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path); px = np.zeros(w_px * h_px * 4, np.float32); im.pixels.foreach_get(px)
    px = px.reshape(h_px, w_px, 4)[::-1] * 255.0                      # rows top down
    lab = ((px[..., None, :3] - key_rgb[None, None]) ** 2).sum(-1).argmin(-1)
    lab = clean(name, lab, px[..., 3] > 127, a, (a0, b0, a1, b1))
    rgba = np.concatenate([key_rgb[lab], np.where(px[..., 3:] > 127, 255.0, 0.0)], -1).astype(np.uint8)
    out = bpy.data.images.new(name, w_px, h_px, alpha=True)
    out.pixels.foreach_set((rgba[::-1].astype(np.float32) / 255.0).ravel())
    out.filepath_raw = os.path.join(OUT, f"f111_{name}.png"); out.file_format = "PNG"; out.save()
    if not os.environ.get("KEEP_RAW"):
        os.remove(path)
    print(name, w_px, "x", h_px, "a", a, "b", b, "extent", [round(v, 2) for v in (a0, b0, a1, b1)],
          {k: int((lab == i).sum()) for i, k in enumerate(key_names)})
