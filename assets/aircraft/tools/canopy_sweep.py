"""The canopy's sweep (a video game asset check): does anything outside show through a packed aircraft's cockpit?

The game draws one side of every face. From 12 bearings round the cockpit at its height and 6 from above, rays are cast
through the canopy's glass (only rays whose first surface is the glass, seen from outside) and followed as the game
draws: the glass is see-through, a face seen from its back is not drawn, a face seen from its front stops the ray. A ray
that crosses a wall seen from its back (not drawn from that side) and then meets nothing is a leak: the game shows the
sky or the ground through the cockpit there. Seeing out through the far side's glass is not a leak, nor seeing a face
drawn behind a wall drawn only from outside (a tub's floor through its open top).

    blender -b --factory-startup -P canopy_sweep.py -- <packed .glb> <out folder> [level, near]

Writes <out>/sweep.png (each view: the rays into the canopy grey, the leaks red) and prints each view's count; the
exit code is 1 when any view leaks.
"""
import bpy, sys, os, math
import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = a[0], a[1]
LEVEL = a[2] if len(a) > 2 else "near"
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene


def level_of(o):
    while o is not None:
        if o.name.split(".")[0] in ("near", "middle", "far"):
            return o.name.split(".")[0]
        o = o.parent
    return None


for o in list(sc.objects):                                           # this level only; the rotor discs (hidden by default) out
    if o.type == "MESH" and (level_of(o) != LEVEL or "disc" in o.name):
        bpy.data.objects.remove(o)
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
glass = [o for o in sc.objects if o.type == "MESH" and "canopy" in o.name]
if not glass:
    sys.exit("canopy_sweep: no canopy node at level " + LEVEL)
pts = np.concatenate([np.array([o.matrix_world @ v.co for v in o.data.vertices]) for o in glass])
lo, hi = pts.min(0), pts.max(0)
C = Vector(((lo + hi) / 2).tolist()); R = float(np.linalg.norm(hi - lo)) * 1.1


CROSS = []                                                            # where the leaking rays crossed a wall's back (the last view's)


def trace(origin, d):
    """'out' (not into the canopy), 'ok' or 'leak'."""
    o_ = origin.copy(); first = True; crossed = False
    for _ in range(40):
        ok, loc, nrm, idx, ob, _m = sc.ray_cast(dg, o_, d)
        if not ok:
            return "out" if first else "leak" if crossed else "ok"
        is_glass = "canopy" in ob.name
        front = nrm.dot(d) < 0
        if first:
            if not (is_glass and front):
                return "out"
            first = False
        elif not is_glass:
            if front:
                return "ok"                                           # a face drawn: what the game shows there
            if not crossed:
                CROSS.append((ob.name, tuple(round(c, 2) for c in loc)))
            crossed = True
        o_ = loc + d * 1e-4
    return "ok"


VIEWS = [(math.radians(b), math.radians(8)) for b in range(0, 360, 30)] + \
        [(math.radians(b), math.radians(60)) for b in range(0, 360, 60)]
N = 96                                                                # rays across each view
tiles, worst = [], 0
for k, (az, el) in enumerate(VIEWS):
    eye = C + Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))) * R * 2.5
    fwd = (C - eye).normalized(); right = fwd.cross(Vector((0, 0, 1))).normalized(); up = right.cross(fwd)
    img = np.full((N, N, 3), 255, np.uint8); leaks = 0; inside = 0; CROSS.clear(); leaks_logged = [0]
    for i in range(N):
        for j in range(N):
            u, v = (j + 0.5) / N - 0.5, 0.5 - (i + 0.5) / N
            d = (C + right * u * R + up * v * R - eye).normalized()
            r = trace(eye, d)
            if r == "out":
                continue
            inside += 1
            img[i, j] = (160, 160, 160) if r == "ok" else (230, 20, 20)
            leaks += r == "leak"
            if r != "leak" and CROSS and len(CROSS) > leaks_logged[0]:
                CROSS.pop()                                           # (crossed, then met a drawn face: not a leak)
            leaks_logged[0] = len(CROSS)
    worst = max(worst, leaks)
    if os.environ.get("SWEEP_WHERE"):
        for c_ in CROSS[:: max(1, len(CROSS) // 6)]:
            print("   crossed", c_)
    print("view %2d bearing %3d elevation %2d: %4d rays into the canopy, %3d leaks" % (k, round(math.degrees(az)), round(math.degrees(el)), inside, leaks))
    tiles.append(img)
grid = np.concatenate([np.concatenate(tiles[r * 6:(r + 1) * 6], 1) for r in range(3)], 0)
im = bpy.data.images.new("sweep", grid.shape[1], grid.shape[0])
rgba = np.concatenate([grid[::-1].astype(np.float32) / 255, np.ones(grid.shape[:2] + (1,), np.float32)], 2)
im.pixels.foreach_set(rgba.ravel()); im.filepath_raw = os.path.join(OUT, "sweep.png"); im.file_format = "PNG"; im.save()
print("canopy_sweep:", "LEAKS" if worst else "closed", "(worst view", worst, "leaks)")
sys.exit(1 if worst else 0)
