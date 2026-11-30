"""The F-16's silhouette check (a video game asset): the generated shape against the three-view, in the side and top
views. Blender renders the shape's silhouette (orthographic, the stores and the AIM-9s hidden; the drawing has none),
then the drawing's silhouette (tools/measure.py) is laid on the same pixels and their agreement is the overlap over the
union. The drawing's gear, its centreline box and its pitot are masked out of both.

    blender -b --factory-startup -P assets/aircraft/f16/tools/silhouette.py -- <shape .glb> <out folder>
    python assets/aircraft/f16/tools/silhouette.py <out folder>

(Blender renders the shape's silhouettes; Python, with PIL, compares them.)
"""
import math, os, sys
import numpy as np

PX = 100                                                              # pixels a metre
S0, H0 = 7.515, 1.86


def render(GLB, OUT):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=GLB)
    black = bpy.data.materials.new("k"); black.use_nodes = True
    nt = black.node_tree; nt.nodes.clear(); em = nt.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (0, 0, 0, 1)
    out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(em.outputs[0], out.inputs[0])
    for o in sc.objects:
        if o.type == "MESH":
            o.hide_render = any(k in o.name for k in ("aim9", "tanks", "pitot"))
            o.data.materials.clear(); o.data.materials.append(black)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "Standard"; sc.render.film_transparent = False
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co


    def shot(name, loc, rot, w_m, h_m):
        """An orthographic picture `w_m` x `h_m` metres at PX a metre."""
        cam.ortho_scale = max(w_m, h_m); co.location = loc; co.rotation_euler = rot
        sc.render.resolution_x, sc.render.resolution_y = int(w_m * PX), int(h_m * PX)
        p = os.path.join(OUT, f"sil_{name}.png"); sc.render.filepath = p; bpy.ops.render.render(write_still=True)


    # side: s 0 to 15.03 left to right is the nose on the left; the camera on +X looking -X, the nose (+Y) to the left
    shot("side", (30, S0 - 7.515, 2.6 - H0), (math.radians(90), 0, math.radians(90)), 15.03 + 0.4, 5.4)
    shot("top", (0, S0 - 7.515, 20), (0, 0, math.radians(90)), 15.03 + 0.4, 10.0)


def drawing(view, W, H, x_of, y_of):
    """The drawing's silhouette rasterised onto the render's pixels: x_of, y_of map a pixel's centre to metres."""
    import measure as M
    Ms, x0, y0 = M.silhouette(view)
    mu, mv = M.unit(view)
    box = M.J["box"][view]
    out = np.zeros((H, W), bool)
    ys, xs = np.mgrid[0:H, 0:W]
    sm, vm = x_of(xs + 0.5), y_of(ys + 0.5)                           # station s, and the across/height in metres
    if view == "side":
        ux = box[0] + sm / mu; uy = box[3] - vm / mv
    else:
        ux = box[2] - sm / mu; uy = (box[1] + box[3]) / 2 + vm / mv
    ci = np.round((ux - x0) * M.K + 20).astype(int); ri = np.round((uy - y0) * M.K + 20).astype(int)
    ok = (ci >= 0) & (ci < Ms.shape[1]) & (ri >= 0) & (ri < Ms.shape[0])
    out[ok] = Ms[ri[ok], ci[ok]]
    return out, sm, vm


def compare(name, mine, view, mask_fn, OUT):
    H, W = mine.shape
    span = 15.03 + 0.4
    x_of = lambda x: (x / W) * span - 0.2                             # the render's left edge at s -0.2
    if view == "side":
        y_of = lambda y: 2.6 + 2.7 - (y / H) * 5.4                    # heights: the render's middle at h 2.6
    else:
        y_of = lambda y: 5.0 - (y / H) * 10.0                         # across: the top of the picture +5 (the left wing)
    ref, sm, vm = drawing(view, W, H, x_of, y_of)
    keep = ~mask_fn(sm, vm)
    m, r = mine & keep, ref & keep
    agree = (m & r).sum() / max((m | r).sum(), 1)
    vis = np.full((H, W, 3), 255, np.uint8)
    vis[r & ~m] = (220, 60, 60); vis[m & ~r] = (60, 90, 220); vis[m & r] = (70, 70, 70); vis[~keep] = (235, 235, 200)
    from PIL import Image
    Image.fromarray(vis).save(os.path.join(OUT, f"agree_{name}.png"))
    print(f"{name}: agreement {agree:.3f}  (drawing only {int((r & ~m).sum())} px, model only {int((m & ~r).sum())} px)")


def check(OUT):
    from PIL import Image
    side = (np.array(Image.open(os.path.join(OUT, "sil_side.png")).convert("L")) < 128)[:, ::-1]   # (the camera sees the nose on the right)
    top = (np.array(Image.open(os.path.join(OUT, "sil_top.png")).convert("L")) < 128)[:, ::-1]
    # masked: the gear, the centreline box (s 7.96 to 9.53 under h 1.36) and the pitot
    compare("side", side, "side", lambda s, h: (h < 0.93) & ~((s > 10.7) & (s < 12.3)) | ((s > 7.9) & (s < 9.6) & (h < 1.0)) | (s < 0.93), OUT)
    compare("top", top, "plan", lambda s, y: (s < 0.93), OUT)


if "--" in sys.argv:
    render(*sys.argv[sys.argv.index("--") + 1:][:2])
else:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    check(sys.argv[1])
