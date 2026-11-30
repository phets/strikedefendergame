"""HOG's silhouette check (the strike game's A-10A, a video game asset): the model against the three-view, side and
top. Blender renders the near level's silhouette (orthographic, 100 px a metre, the stores hidden: the drawing has
none; the gear up, as the drawing's gear legs are lines that don't fill); then the drawing's outlines (the three-view's render, refs) are filled, its main shape kept, scaled to the same
pixels by the aircraft's length and laid on the model's by its bounds; the gear's and the rails' zones masked from
both (MASK); the agreement is the overlap over the union.

    blender -b --factory-startup -P assets/aircraft/a10/tools/silhouette.py -- <a10.glb> <out folder>
    python assets/aircraft/a10/tools/silhouette.py <out folder> <three-view render .png>

(Blender renders; Python, with PIL, compares.)
"""
import os, sys
import numpy as np

PX = 100                                                              # pixels a metre
LENGTH = 16.26
# the drawing's views in its render's pixels (x0, y0, x1, y1): the side (gear down, nose right) and the plan (nose right)
VIEWS = {"side": (470, 20, 1900, 350), "top": (470, 470, 1900, 2010)}
# masked from both in the side view (stations aft of the muzzle, and from this many metres below the top down): the
# gear, drawn down in the three-view (its wheel's outline fills into the pod), the nose gear's open doors, and the
# AGM-65's rails under the outer pylons (the drawing's pylons are clean)
MASK = {"side": [(6.25, 7.45, 2.95), (2.45, 3.40, 2.92), (7.25, 9.05, 3.05)]}


def render(GLB, OUT):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=GLB)
    black = bpy.data.materials.new("k"); black.use_nodes = True
    nt = black.node_tree; nt.nodes.clear(); em = nt.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (0, 0, 0, 1)
    out = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(em.outputs[0], out.inputs[0])
    near = next(o for o in sc.objects if o.name == "near")

    def under(o, e):
        while o is not None:
            if o == e:
                return True
            o = o.parent
        return False
    import math
    for o in sc.objects:                                              # the gear up, its doors shut (as in the portrait)
        lim = o.get("hingeLimits")
        if o.name.split(".")[0].startswith("gear_") and lim is not None:
            o.rotation_mode = "XYZ"; o.rotation_euler.rotate_axis("X", math.radians(lim[1]))
    for o in sc.objects:
        if o.type == "MESH":
            o.hide_render = not under(o, near) or any(k in o.name for k in ("agm65", "mk20", "ecm", "flash"))
            o.data.materials.clear(); o.data.materials.append(black)
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    sc.render.engine = "BLENDER_EEVEE"; sc.view_settings.view_transform = "Standard"; sc.render.film_transparent = False
    cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
    # glTF +Y up, -Z forward; imported to Blender: Z up, +Y forward. Side: from +X (the right side: nose to the right)
    for name, loc, rot, w_m, h_m in (("side", (30, 0, 0.3), (math.pi / 2, 0, math.pi / 2), 18.0, 6.0),
                                     ("top", (0, 0, 30), (0, 0, math.pi / 2), 18.0, 19.0)):
        cam.ortho_scale = max(w_m, h_m); co.location = loc; co.rotation_euler = rot
        sc.render.resolution_x, sc.render.resolution_y = int(w_m * PX), int(h_m * PX)
        sc.render.filepath = os.path.join(OUT, f"sil_{name}.png"); bpy.ops.render.render(write_still=True)


def largest(m):
    """The largest 4-connected region of a mask."""
    lab = np.zeros(m.shape, np.int32); best, best_n, n_ = 0, 0, 0
    for sy, sx in zip(*np.nonzero(m)):
        if lab[sy, sx]:
            continue
        n_ += 1; stack = [(sy, sx)]; lab[sy, sx] = n_; cnt = 0
        while stack:
            y, x = stack.pop(); cnt += 1
            for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= yy < m.shape[0] and 0 <= xx < m.shape[1] and m[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n_; stack.append((yy, xx))
        if cnt > best_n:
            best, best_n = n_, cnt
    return lab == best


def compare(OUT, DRAWING):
    from PIL import Image
    im = Image.open(DRAWING).convert("LA")
    a = np.asarray(im).astype(np.float32)
    lines = (a[..., 1] > 128) & (a[..., 0] < 160)
    for name, (x0, y0, x1, y1) in VIEWS.items():
        ln = lines[y0:y1, x0:x1]
        thick = ln.copy()                                             # the lines thickened a pixel, so the fill can't leak
        for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
            thick |= np.roll(np.roll(ln, dy, 0), dx, 1)
        outside = largest(~thick)                                     # the paper round it
        draw = largest(~outside)                                      # the aircraft: what the paper doesn't reach
        ys, xs = np.nonzero(draw)
        k = LENGTH * PX / (xs.max() - xs.min() + 1)                   # its scale: the length
        dimg = Image.fromarray((draw[ys.min():ys.max() + 1, xs.min():xs.max() + 1] * 255).astype(np.uint8))
        dimg = dimg.resize((round(dimg.width * k), round(dimg.height * k)), Image.NEAREST)
        dm = np.asarray(dimg) > 127
        mm = np.asarray(Image.open(os.path.join(OUT, f"sil_{name}.png")).convert("L")) < 128
        ys, xs = np.nonzero(mm)
        mm = mm[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        H, W = max(mm.shape[0], dm.shape[0]), max(mm.shape[1], dm.shape[1])
        A = np.zeros((H, W), bool); B = np.zeros((H, W), bool)
        A[:mm.shape[0], W - mm.shape[1]:] = mm                       # both by their noses (right) and their tops
        B[:dm.shape[0], W - dm.shape[1]:] = dm
        for st0, st1, below in MASK.get(name, []):                    # (the nose at the right edge: st 0)
            A[int(below * PX):, max(W - 1 - int(st1 * PX), 0):W - 1 - int(st0 * PX)] = False
            B[int(below * PX):, max(W - 1 - int(st1 * PX), 0):W - 1 - int(st0 * PX)] = False
        inter, union = (A & B).sum(), (A | B).sum()
        rgb = np.full((H, W, 3), 255, np.uint8)
        rgb[A & B] = (150, 150, 150); rgb[A & ~B] = (60, 90, 200); rgb[B & ~A] = (210, 60, 50)
        Image.fromarray(rgb).save(os.path.join(OUT, f"silhouette_{name}.png"))
        print(f"{name}: agreement {inter / union:.3f}  (drawing only {(B & ~A).sum()} px, model only {(A & ~B).sum()} px)")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    if "bpy" in sys.modules or len(args) == 2 and args[0].endswith(".glb"):
        render(*args)
    else:
        compare(*args)
