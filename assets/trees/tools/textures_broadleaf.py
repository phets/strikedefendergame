"""Scratch: a broadleaf species' textures from CC0 single leaves, for the strike game's trees.

python tex_broadleaf.py <leafset dir> <bark dir> <out dir> <prefix> <leaf rgb> <tip rgb> <bark rgb> [leaves per twig]

The leaf set's single leaves (each cut out by its alpha; stems toward the image's bottom) are composed into four twig
clusters, each in a 1024 square of a 2048 atlas: a thin twig, forked once or twice, with leaves set alternately along it,
each turned to the twig, scaled a little, its tangent-space normal turned with it, the inner leaves a touch darker (their
shade inside the cluster). Albedo with alpha, normal, ORM (R 1, G roughness 0.75 to 1, B 0). slots.json lists each
cluster's uv rectangle (v from the bottom) and aspect. The bark's colour moved to <bark rgb>, at 1K.
"""
import json, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ldir, bdir, out, prefix = sys.argv[1:5]
LEAF, TIP, BARK = ([float(v) for v in a.split(",")] for a in sys.argv[5:8])
PER = int(sys.argv[8]) if len(sys.argv) > 8 else 22
os.makedirs(out, exist_ok=True)
pick = lambda d, key: next(os.path.join(d, f) for f in os.listdir(d) if f.endswith(key))
col = Image.open(pick(ldir, "_Color.png")).convert("RGB")
opa = Image.open(pick(ldir, "_Opacity.png")).convert("L")
nrm = Image.open(pick(ldir, "_NormalGL.png")).convert("RGB")
rgh = Image.open(pick(ldir, "_Roughness.png")).convert("L")

# the single leaves: connected blobs in the alpha
small = np.array(opa.resize((256, 256))) > 100
lab = np.zeros(small.shape, int); n = 0
for y, x in zip(*np.nonzero(small)):
    if lab[y, x]:
        continue
    n += 1; st = [(y, x)]; lab[y, x] = n
    while st:
        cy, cx = st.pop()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                yy, xx = cy + dy, cx + dx
                if 0 <= yy < 256 and 0 <= xx < 256 and small[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n; st.append((yy, xx))
k = col.width / 256
leaves = []
for i in range(1, n + 1):
    ys, xs = np.nonzero(lab == i)
    if len(ys) < 30:
        continue
    b = (int(xs.min() * k) - 4, int(ys.min() * k) - 4, int((xs.max() + 1) * k) + 4, int((ys.max() + 1) * k) + 4)
    leaves.append(tuple(im.crop(b) for im in (col, opa, nrm, rgh)))

# the leaves' colour: each texel's brightness into LEAF
def recolour(c, o):
    a = np.asarray(c).astype(np.float32); m = np.asarray(o) > 128
    lum = a @ np.array([0.3, 0.59, 0.11], np.float32)
    rel = lum / max(lum[m].mean(), 1)
    return rel


def turn_normal(img, deg):
    """A normal map image turned by `deg` (anticlockwise, as PIL turns), its vectors turned with it."""
    a = np.asarray(img).astype(np.float32) / 127.5 - 1
    t = math.radians(deg); c, s = math.cos(t), math.sin(t)
    x, y = a[..., 0].copy(), a[..., 1].copy()
    a[..., 0], a[..., 1] = c * x - s * y, s * x + c * y
    im = Image.fromarray(np.clip((a + 1) * 127.5, 0, 255).astype(np.uint8))
    return im.rotate(deg, resample=Image.BICUBIC, expand=True, fillcolor=(128, 128, 255))


C = 1024
S = 2 * C
albedo = Image.new("RGBA", (S, S), (0, 0, 0, 0)); normal = Image.new("RGB", (S, S), (128, 128, 255))
orm = Image.new("RGB", (S, S), (255, 230, 0)); slots = []
rnd = random.Random(1985)
leaf_px = C * float(os.environ.get("LEAF_PX", "0.16"))  # a leaf's length in a cluster, a share of the square
for ci in range(4):
    ox, oy = (ci % 2) * C, (ci // 2) * C
    layer = Image.new("RGBA", (C, C), (0, 0, 0, 0)); nl = Image.new("RGB", (C, C), (128, 128, 255))
    rl = Image.new("L", (C, C), 230); shade = Image.new("L", (C, C), 255)
    d = ImageDraw.Draw(layer)
    # the twig: from the bottom middle up, bending a little, with one or two forks
    pts = [(C * 0.5, C * 0.98)]
    ang = -90 + rnd.uniform(-8, 8)
    for _ in range(9):
        ang += rnd.uniform(-9, 9)
        x, y = pts[-1]
        pts.append((x + math.cos(math.radians(ang)) * C * 0.095, y + math.sin(math.radians(ang)) * C * 0.095))
    twigs = [pts]
    for f in range(rnd.choice((2, 3))):                 # forks enough that the cluster fills a round outline
        i0 = rnd.randint(2, 5); a2 = ang + rnd.choice((-1, 1)) * rnd.uniform(28, 45)
        p2 = [pts[i0]]
        for _ in range(5):
            a2 += rnd.uniform(-8, 8); x, y = p2[-1]
            p2.append((x + math.cos(math.radians(a2)) * C * 0.085, y + math.sin(math.radians(a2)) * C * 0.085))
        twigs.append(p2)
    for tw in twigs:
        d.line(tw, fill=(78, 62, 48, 255), width=7)
    # leaves along the twigs, alternate sides, outermost drawn last (on top)
    spots = []
    for tw in twigs:
        for j in range(1, len(tw)):
            (x0, y0), (x1, y1) = tw[j - 1], tw[j]
            seg = math.degrees(math.atan2(y1 - y0, x1 - x0))
            for side in (-1, 1):
                for f_ in (0.5, 1.0):                    # two leaves a side a segment: a dense, rounded spray
                    if rnd.random() < 0.85:
                        xm, ym = x0 + (x1 - x0) * f_, y0 + (y1 - y0) * f_
                        spots.append((xm, ym, seg + side * rnd.uniform(35, 70), (j - 1 + f_) / len(tw)))
    rnd.shuffle(spots); spots = sorted(spots[:PER], key=lambda s: s[3])
    for (x, y, a, t) in spots:
        c, o, nn, r = leaves[rnd.randrange(len(leaves))]
        w, h = c.size
        s = leaf_px * rnd.uniform(0.75, 1.1) / max(w, h)
        c, o, nn, r = (im.resize((max(1, int(w * s)), max(1, int(h * s))), Image.LANCZOS) for im in (c, o, nn, r))
        rot = -(a + 90)                                  # the leaf's stem (its image's bottom) at the twig
        rel = recolour(c, o)
        tint = np.array(LEAF, np.float32) * (1 - 0.6 * t) + np.array(TIP, np.float32) * 0.6 * t   # outer leaves lighter
        cc = Image.fromarray(np.uint8(np.clip(rel[..., None] * tint, 0, 255)))
        cc, oo, rr = (im.rotate(rot, resample=Image.BICUBIC, expand=True) for im in (cc, o, r))
        nn = turn_normal(nn, rot)
        W, H = cc.size
        Ll = s * max(w, h) * 0.45                        # the leaf's centre half a leaf out from the twig
        px = int(x + math.cos(math.radians(a)) * Ll - W / 2)
        py = int(y + math.sin(math.radians(a)) * Ll - H / 2)
        if px < 0 or py < 0 or px + W > C or py + H > C:
            continue                                     # off the square: left out
        leaf = cc.convert("RGBA"); leaf.putalpha(oo)
        layer.alpha_composite(leaf, (px, py))
        nl.paste(nn, (px, py), oo); rl.paste(rr.point(lambda v: 191 + v * 64 // 255), (px, py), oo)
        shade.paste(int(255 * (0.8 + 0.2 * t)), (px, py, px + W, py + H), oo)
    # the inner leaves' shade
    a = np.asarray(layer).astype(np.float32); a[..., :3] *= (np.asarray(shade).astype(np.float32) / 255)[..., None]
    layer = Image.fromarray(np.uint8(a))
    # bleed colour into the clear texels for mipmaps
    # the alpha softened a little, so the alpha test cuts round edges at every mip rather than the leaves' corners
    soft = layer.getchannel("A").filter(ImageFilter.GaussianBlur(1.5)); layer.putalpha(soft)
    al = np.asarray(layer)[..., 3:].astype(np.float32) / 255
    rgb = np.asarray(layer)[..., :3].astype(np.float32)
    blur = np.asarray(Image.fromarray(np.uint8(rgb * al)).resize((32, 32), Image.BOX).resize((C, C), Image.BILINEAR)).astype(np.float32)
    wgt = np.asarray(Image.fromarray(np.uint8(al[..., 0] * 255)).resize((32, 32), Image.BOX).resize((C, C), Image.BILINEAR)).astype(np.float32)[..., None] / 255
    rgb = np.where(al > 0.5, rgb, np.where(wgt > 0.01, blur / np.maximum(wgt, 0.01), 0))
    layer = Image.fromarray(np.uint8(np.clip(np.dstack([rgb, al * 255]), 0, 255)), "RGBA")
    albedo.alpha_composite(layer, (ox, oy)); normal.paste(nl, (ox, oy)); orm.paste(Image.merge("RGB", (Image.new("L", (C, C), 255), rl, Image.new("L", (C, C), 0))), (ox, oy))
    bb = Image.fromarray(np.uint8(al[..., 0] * 255)).point(lambda v: 255 if v > 128 else 0).getbbox()
    x0, y0, x1, y1 = bb
    slots.append({"u0": (ox + x0) / S, "u1": (ox + x1) / S, "v0": 1 - (oy + y1) / S, "v1": 1 - (oy + y0) / S,
                  "aspect": (x1 - x0) / (y1 - y0)})
albedo.save(os.path.join(out, prefix + "_leaves_albedo.png"))
normal.save(os.path.join(out, prefix + "_leaves_normal.jpg"), quality=92)
orm.save(os.path.join(out, prefix + "_leaves_orm.jpg"), quality=92)
json.dump({"slots": slots, "source": os.path.basename(ldir)}, open(os.path.join(out, prefix + "_leaves_slots.json"), "w"), indent=1)

bc = Image.open(pick(bdir, "_Color.png")).convert("RGB").resize((1024, 1024), Image.LANCZOS)
ba = np.asarray(bc).astype(np.float32)
Image.fromarray(np.uint8(np.clip(ba * (np.array(BARK, np.float32) / ba.reshape(-1, 3).mean(axis=0)), 0, 255))).save(os.path.join(out, prefix + "_bark_albedo.jpg"), quality=90)
Image.open(pick(bdir, "_NormalGL.png")).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(os.path.join(out, prefix + "_bark_normal.jpg"), quality=92)
print(prefix, "leaves", len(leaves), "clusters", [round(s["aspect"], 2) for s in slots])
