"""The strike game's wall-foot kit atlas (a video game: 1985, the villages round Geisa): one 2048 set for the door
steps, the foundation shrubs, the climbers, the weeds at the walls' feet, and the tiling slab, kerb and gravel regions
Rendering lays along its streets. The owner's verdict: the walls met the ground too sharply. Made again with
assets/wallfoot/README.md.

    python assets/wallfoot/tools/build_atlas.py <folder of the CC0 sets> assets/wallfoot

Writes wallfoot_albedo.png (sRGB, its alpha the cut-out: soft-edged, colour bled into the clear texels),
wallfoot_normal.png (OpenGL), wallfoot_orm.png (R occlusion, G roughness, B 0), wallfoot_weather.png (the house trim
sheet's four masks, half the resolution, linear) and wallfoot_atlas.json (the regions in texels and uv from the
top-left, their sizes in metres, the weathering's formulas).
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
S = 2048
rng = np.random.default_rng(1985)
albedo = Image.new("RGBA", (S, S), (0, 0, 0, 0)); normal = Image.new("RGB", (S, S), (128, 128, 255))
orm = Image.new("RGB", (S, S), (255, 220, 0)); spec = {"about": "The wall-foot kit's atlas (a video game asset). rect: "
        "[x, y, width, height] in texels from the top-left; uv: [u0, v0, u1, v1] as glTF reads it; metres: the "
        "region's size where it lies.", "size": [S, S], "regions": {}}
KIND = {}


def find(folder, key):
    for base in (SRC, os.path.join(SRC, "houses")):
        d = os.path.join(base, folder)
        if os.path.isdir(d):
            return os.path.join(d, next(f for f in os.listdir(d) if key in f))
    raise FileNotFoundError(folder)


def tint(img, rgb):
    a = np.asarray(img.convert("RGB")).astype(np.float32)
    return Image.fromarray(np.uint8(np.clip(a * (np.array(rgb, np.float32) / a.reshape(-1, 3).mean(axis=0)), 0, 255)))


def hnormal(h, strength=3.0):
    a = np.asarray(h).astype(np.float32) / 255
    dx = np.roll(a, -1, 1) - np.roll(a, 1, 1); dy = np.roll(a, -1, 0) - np.roll(a, 1, 0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(a)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return Image.fromarray(np.uint8(np.dstack([(nx / l + 1) * 127.5, (ny / l + 1) * 127.5, (nz / l + 1) * 127.5])))


def put(name, x, y, c, n, rough, alpha=None, metres=None, kind="hard"):
    w, h = c.size
    ca = c.convert("RGBA"); ca.putalpha(alpha if alpha is not None else Image.new("L", (w, h), 255))
    albedo.paste(ca, (x, y)); normal.paste(n, (x, y))
    orm.paste(Image.merge("RGB", (Image.new("L", (w, h), 255), rough if isinstance(rough, Image.Image) else Image.new("L", (w, h), rough), Image.new("L", (w, h), 0))), (x, y))
    spec["regions"][name] = {"rect": [x, y, w, h], "uv": [x / S, y / S, (x + w) / S, (y + h) / S], "metres": metres}
    KIND[name] = kind


# ---- the single leaves of the CC0 leaf sets, cut out by their alpha
def leaves_of(folder):
    col = Image.open(find(folder, "_Color")).convert("RGB"); opa = Image.open(find(folder, "_Opacity")).convert("L")
    nrm = Image.open(find(folder, "_NormalGL")).convert("RGB")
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
    k = col.width / 256; out = []
    for i in range(1, n + 1):
        ys, xs = np.nonzero(lab == i)
        if len(ys) < 30:
            continue
        b = (int(xs.min() * k) - 4, int(ys.min() * k) - 4, int((xs.max() + 1) * k) + 4, int((ys.max() + 1) * k) + 4)
        out.append((col.crop(b), opa.crop(b), nrm.crop(b)))
    return out


BEECH = leaves_of("LeafSet024_2K-PNG"); OAK = leaves_of("LeafSet016_2K-PNG")


def cluster(size, leaves, count, leaf_px, colour, tip, seed, extra=None, round_=True, stems=(60, 52, 40)):
    """A rounded spray of leaves on a forked twig, in a size x size square: as the trees' clusters, smaller leaves,
    an outline kept round."""
    r = np.random.default_rng(seed)
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0)); nl = Image.new("RGB", (size, size), (128, 128, 255))
    d = ImageDraw.Draw(layer); c0 = size / 2
    for k in range(5):                                                 # twigs from the bottom middle, spreading
        a = math.radians(-90 + r.uniform(-55, 55)); L = size * r.uniform(0.3, 0.45)
        d.line((c0, size * 0.95, c0 + math.cos(a) * L, size * 0.95 + math.sin(a) * L), fill=stems + (255,), width=max(2, size // 160))
    for i in range(count):
        ang = r.uniform(0, 2 * math.pi); rad = size * 0.42 * math.sqrt(r.random())
        x, y = c0 + math.cos(ang) * rad, c0 + math.sin(ang) * rad * 0.9
        cimg, o, nn = leaves[r.integers(len(leaves))]
        s = leaf_px * r.uniform(0.75, 1.15) / max(cimg.size)
        cimg, o, nn = (im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS) for im in (cimg, o, nn))
        rot = r.uniform(0, 360)
        t = rad / (size * 0.42)
        a_ = np.asarray(cimg).astype(np.float32); lum = a_ @ np.array([0.3, 0.59, 0.11], np.float32)
        rel = lum / max(lum.mean(), 1)
        tc = np.array(colour, np.float32) * (1 - 0.5 * t) + np.array(tip, np.float32) * 0.5 * t
        cc = Image.fromarray(np.uint8(np.clip(rel[..., None] * tc * r.uniform(0.85, 1.1), 0, 255)))
        cc, o2, n2 = (im.rotate(rot, resample=Image.BICUBIC, expand=True) for im in (cc, o, nn))
        px, py = int(x - cc.width / 2), int(y - cc.height / 2)
        if px < 0 or py < 0 or px + cc.width > size or py + cc.height > size:
            continue
        leaf = cc.convert("RGBA"); leaf.putalpha(o2); layer.alpha_composite(leaf, (px, py)); nl.paste(n2, (px, py), o2)
    if extra:
        extra(layer, r)
    return layer, nl


def flowers(colour, n, rad):
    def f(layer, r):
        d = ImageDraw.Draw(layer); size = layer.width
        for _ in range(n):                                              # a lilac's panicles: small cones of dots
            cx, cy = r.uniform(0.2, 0.8) * size, r.uniform(0.15, 0.6) * size
            for k in range(40):
                x = cx + r.normal(0, rad * 0.35); y = cy + r.uniform(0, rad * 1.4); s = r.uniform(2, 4)
                col = tuple(int(v * r.uniform(0.85, 1.1)) for v in colour) + (255,)
                d.ellipse((x - s, y - s, x + s, y + s), fill=col)
    return f


def put_cluster(name, x, y, layer, nl, metres):
    al = layer.getchannel("A")
    put(name, x, y, layer.convert("RGB"), nl, 235, al, metres, "leaf")


# shrubs' leaf clusters, 512 each: box (small dark leaves), lilac (heart leaves with panicles), privet (small, loose)
l, n = cluster(512, BEECH, 460, 25, (40, 62, 28), (70, 96, 40), 11)
put_cluster("leaves_box", 0, 0, l, n, [0.6, 0.6])
l, n = cluster(512, BEECH, 230, 46, (52, 80, 34), (92, 120, 50), 12, flowers((150, 118, 170), 4, 50))
put_cluster("leaves_lilac", 512, 0, l, n, [0.9, 0.9])
l, n = cluster(512, OAK, 330, 29, (48, 72, 30), (88, 112, 46), 13)
put_cluster("leaves_privet", 1024, 0, l, n, [0.7, 0.7])
l, n = cluster(256, BEECH, 260, 20, (26, 40, 18), (38, 56, 26), 14)     # the crowns' shaded inside: dark, dense
put_cluster("leaves_core", 0, 800, l, n, [0.5, 0.5])


# ---- the climbers: ivy over a wall (2.0 x 3.0 m) and a vine on a wooden trellis (1.6 x 2.4 m)
def mat_mask(w, h, seed, fill_low=0.85, fill_top=0.35):
    """A climber's outline: a lobed mat, fuller toward its foot, ragged at its top and sides."""
    r = np.random.default_rng(seed)
    g = r.random((10, 7)).astype(np.float32)
    n = np.asarray(Image.fromarray(np.uint8(g * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255
    yy = np.linspace(0, 1, h)[:, None]; xx = np.abs(np.linspace(-1, 1, w))[None, :]
    want = fill_top + (fill_low - fill_top) * yy                       # how full, by height
    m = (n * 0.5 + (1 - xx ** 1.5) * 0.5) > (1 - want)
    m &= (xx < 0.93) & (yy > 0.03)                                     # never to the card's edge: no straight sides
    return m


def ivy_mask(w, h, seed):
    """Ivy as it climbs: solid from the foot to about a third of the way up, then thinning upward in a few fingers
    along the wall, its top edge ragged, its sides tapering in; no holes."""
    r = np.random.default_rng(seed)
    x = np.linspace(0, 1, w)
    ragged = np.asarray(Image.fromarray(np.uint8(r.random((1, 24)) * 255)).resize((w, 1), Image.BICUBIC)).astype(np.float32)[0] / 255
    top = 0.32 + 0.08 * ragged                                         # the solid part, as a share of the height
    for _ in range(5):                                                 # the fingers
        c, wd, t = r.uniform(0.12, 0.88), r.uniform(0.04, 0.09), r.uniform(0.55, 0.97)
        top = np.maximum(top, t * np.exp(-((x - c) / wd) ** 2) + 0.05 * ragged)
    top *= 1 - np.abs(2 * x - 1) ** 5                                  # tapering in at the sides
    top = top * (1 + 0.04 * (r.random(w) - 0.5))                       # a ragged edge, leaf by leaf
    up = (np.arange(h)[::-1] / h)[:, None]                             # 0 at the foot, 1 at the top
    m = up < top[None, :]
    m &= (x > 0.04)[None, :] & (x < 0.96)[None, :]
    return m


def ivy(w, h, m_w, m_h, seed, leaf_m=0.07, colour=(34, 58, 26), density=1.0, underfill=True, mask_fn=None):
    """A climber as a mat: leaves laid densely inside a lobed outline, the darker ones first and the lighter, outer ones
    over them, its stems showing only at the ragged edge."""
    r = np.random.default_rng(seed)
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0)); nl = Image.new("RGB", (w, h), (128, 128, 255)); d = ImageDraw.Draw(layer)
    px = w / m_w; mask = (mask_fn or mat_mask)(w, h, seed)
    ys, xs = np.nonzero(mask)
    if underfill:                                                       # the mat's shade: dark leaves under the lit ones
        inner = Image.fromarray(np.uint8(mask * 255)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.GaussianBlur(3))
        under = Image.new("RGBA", (w, h), tuple(int(v * 0.42) for v in colour) + (255,)); under.putalpha(inner.point(lambda v: 255 if v > 140 else 0))
        layer.alpha_composite(under)
    for _ in range(int(24 * density)):                                 # a few stems at the edge
        k = r.integers(len(xs)); x, y = xs[k], ys[k]
        d.line((x, y, x + r.normal(0, 20), y + r.uniform(10, 50)), fill=(70, 58, 44, 255), width=2)
    count = int(len(xs) / (leaf_m * px) ** 2 * 5.0 * density)
    for i in range(count):
        k = r.integers(len(xs)); x, y = xs[k] + r.normal(0, 2), ys[k] + r.normal(0, 2)
        cimg, o, nn = OAK[r.integers(len(OAK))] if r.random() < 0.3 else BEECH[r.integers(len(BEECH))]
        s = px * leaf_m * r.uniform(0.7, 1.25) / max(cimg.size)
        cimg, o, nn = (im.resize((max(1, int(im.width * s)), max(1, int(im.height * s))), Image.LANCZOS) for im in (cimg, o, nn))
        a_ = np.asarray(cimg).astype(np.float32); lum = a_ @ np.array([0.3, 0.59, 0.11], np.float32)
        light = 0.75 + 0.5 * i / count                                  # the later, outer leaves lighter
        cc = Image.fromarray(np.uint8(np.clip((lum / max(lum.mean(), 1))[..., None] * np.array(colour, np.float32) * light * r.uniform(0.85, 1.15), 0, 255)))
        rot = r.uniform(0, 360); cc, o2, n2 = (im.rotate(rot, expand=True) for im in (cc, o, nn))
        p_ = (int(x - cc.width / 2), int(y - cc.height / 2))
        if p_[0] < 0 or p_[1] < 0 or p_[0] + cc.width > w or p_[1] + cc.height > h:
            continue
        leaf = cc.convert("RGBA"); leaf.putalpha(o2); layer.alpha_composite(leaf, p_); nl.paste(n2, p_, o2)
    return layer, nl


l, n = ivy(512, 768, 2.0, 3.0, 21, mask_fn=ivy_mask)
put("ivy", 1536, 0, l.convert("RGB"), n, 220, l.getchannel("A"), [2.0, 3.0], "leaf")


def vine(w, h, m_w, m_h, seed):
    """A vine on a wooden trellis (laths every 30 cm both ways): its leaves larger and lighter than the ivy's, a mat
    that lets the trellis show in its gaps."""
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    hh = Image.new("L", (w, h), 0); dh = ImageDraw.Draw(hh)
    px = w / m_w; step = int(0.3 * px)
    for x in range(step // 2, w, step):
        d.rectangle((x - 3, 0, x + 3, h), fill=(150, 140, 120, 255)); dh.rectangle((x - 3, 0, x + 3, h), fill=200)
    for y in range(step // 2, h, step):
        d.rectangle((0, y - 3, w, y + 3), fill=(140, 130, 112, 255)); dh.rectangle((0, y - 3, w, y + 3), fill=220)
    l2, n2 = ivy(w, h, m_w, m_h, seed + 1, leaf_m=0.11, colour=(58, 92, 38), density=0.45, underfill=False)
    layer.alpha_composite(l2)
    return layer, Image.blend(n2, hnormal(hh.filter(ImageFilter.GaussianBlur(1)), 2), 0.3)


l, n = vine(384, 576, 1.6, 2.4, 31)
put("vine", 1536, 768, l.convert("RGB"), n, 210, l.getchannel("A"), [1.6, 2.4], "leaf")


# ---- the weeds at the walls' feet: four small cards, 256 each (0.4 m)
def weed(kind, seed):
    r = np.random.default_rng(seed); w = h = 256
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    if kind == "grass":
        for _ in range(90):
            x0 = w / 2 + r.normal(0, w * 0.12); a = math.radians(-90 + r.normal(0, 18)); L = h * r.uniform(0.35, 0.9)
            col = tuple(int(v) for v in np.array([70, 96, 40]) * r.uniform(0.7, 1.3)) + (255,)
            d.line((x0, h - 1, x0 + math.cos(a) * L, h - 1 + math.sin(a) * L), fill=col, width=2)
    elif kind == "nettle":
        for _ in range(6):
            x0 = w / 2 + r.normal(0, w * 0.1); top = h * r.uniform(0.1, 0.35)
            d.line((x0, h, x0 + r.normal(0, 8), top), fill=(60, 80, 36, 255), width=3)
            for j, y in enumerate(np.linspace(top + 8, h * 0.85, 5)):  # pointed leaves in opposite pairs, drooping
                for s in (-1, 1):
                    L = 26 - j * 2; a = math.radians(25 + r.normal(0, 8))
                    tipx, tipy = x0 + s * L * math.cos(a), y + L * math.sin(a)
                    bx, by = x0 + s * 3, y
                    nx, ny = -(tipy - by) * 0.3, (tipx - bx) * 0.3
                    d.polygon([(bx, by), ((bx + tipx) / 2 + nx, (by + tipy) / 2 + ny), (tipx, tipy), ((bx + tipx) / 2 - nx, (by + tipy) / 2 - ny)],
                              fill=tuple(int(v * r.uniform(0.85, 1.15)) for v in (48, 78, 30)) + (255,))
    elif kind == "dandelion":
        for _ in range(14):                                            # a rosette, and flowers on stalks
            a = r.uniform(0, math.pi); L = w * r.uniform(0.25, 0.45)
            d.line((w / 2, h - 6, w / 2 + math.cos(a) * L * 1.0, h - 6 - math.sin(a) * L * 0.35), fill=(66, 104, 40, 255), width=9)
        for _ in range(3):
            x = w / 2 + r.normal(0, 30); y = h * r.uniform(0.25, 0.5)
            d.line((w / 2, h - 6, x, y), fill=(90, 120, 60, 255), width=2); d.ellipse((x - 12, y - 12, x + 12, y + 12), fill=(232, 196, 40, 255))
    else:                                                              # moss cushions and a little grass
        for _ in range(30):
            x = r.uniform(30, w - 30); s = r.uniform(10, 26)
            d.ellipse((x - s, h - s * 1.2, x + s, h + s * 0.4), fill=tuple(int(v * r.uniform(0.8, 1.2)) for v in (68, 92, 40)) + (255,))
    al = layer.getchannel("A")
    hh = al.filter(ImageFilter.GaussianBlur(2))
    return layer.convert("RGB"), hnormal(hh, 2.0), al


for k, kind in enumerate(("grass", "nettle", "dandelion", "moss")):
    c, n, al = weed(kind, 40 + k)
    put("weed_" + kind, 1536 + (k % 2) * 256, 1344 + (k // 2) * 256, c, n, 230, al, [0.4, 0.4], "leaf")

# ---- the hard surfaces: the door steps' sandstone and concrete, the street's slabs, kerb and gravel (tiling)
sand = Image.open(find("PH_large_sandstone_blocks_01", "diff")).convert("RGB")
sandn = Image.open(find("PH_large_sandstone_blocks_01", "nor_gl")).convert("RGB")
conc = Image.open(find("Concrete017_1K-JPG", "_Color")).convert("RGB"); concn = Image.open(find("Concrete017_1K-JPG", "_NormalGL")).convert("RGB")


def worn_edge(c, top_m, m_h, width_m=0.04):
    """A step's nose worn rounder and lighter along its top edge."""
    a = np.asarray(c).astype(np.float32); h = a.shape[0]
    edge = np.clip(1 - (np.arange(h) / h * m_h) / width_m, 0, 1)[:, None, None]
    return Image.fromarray(np.uint8(np.clip(a * (1 + 0.15 * edge), 0, 255)))


put("step_sandstone", 0, 512, tint(sand.crop((0, 0, 1024, 512)).resize((512, 256)), (168, 142, 116)), sandn.crop((0, 0, 1024, 512)).resize((512, 256)),
    200, None, [1.4, 0.7])
put("step_concrete", 512, 512, worn_edge(tint(conc.resize((512, 256)), (150, 148, 142)), 0, 0.7), concn.resize((512, 256)), 215, None, [1.4, 0.7])
# slabs: 30 x 30 cm concrete slabs, a tile of 4 x 4 (1.2 m), the joints dark, a few cracked or sunk
w = 512; px = w / 1.2
sl = tint(conc.resize((w, w)), (156, 154, 148)); sd = ImageDraw.Draw(sl); hh = Image.new("L", (w, w), 180); hd = ImageDraw.Draw(hh)
for i in range(4):
    for j in range(4):
        x0, y0 = int(i * 0.3 * px), int(j * 0.3 * px); x1, y1 = int((i + 1) * 0.3 * px), int((j + 1) * 0.3 * px)
        t = rng.normal(0, 10)
        sd.rectangle((x0 + 2, y0 + 2, x1 - 2, y1 - 2), outline=None, fill=None)
        a_ = np.asarray(sl.crop((x0, y0, x1, y1))).astype(np.float32) + t
        sl.paste(Image.fromarray(np.uint8(np.clip(a_, 0, 255))), (x0, y0))
        if rng.random() < 0.15:                                        # a crack
            sd.line((x0 + rng.integers(5, 60), y0 + 3, x0 + rng.integers(40, 120), y1 - 3), fill=(70, 68, 64), width=2)
        sunk = 150 if rng.random() < 0.12 else 180
        hd.rectangle((x0 + 3, y0 + 3, x1 - 3, y1 - 3), fill=sunk)
        sd.rectangle((x0, y0, x1, y1), outline=(78, 76, 70), width=3); hd.rectangle((x0, y0, x1, y1), outline=60, width=3)
put("slabs", 1024, 512, sl, hnormal(hh.filter(ImageFilter.GaussianBlur(1.2)), 3), 225, None, [1.2, 1.2], "ground")
# kerb: the face (15 cm) above the top (15 cm), 2 m along: grey granite-like concrete, joints every 1 m
kc = tint(conc.resize((512, 76)), (138, 136, 132)); kd = ImageDraw.Draw(kc)
for x in (0, 256, 511):
    kd.line((x, 0, x, 76), fill=(70, 68, 64), width=2)
kd.line((0, 38, 512, 38), fill=(110, 108, 104), width=2)
put("kerb", 1024, 1024, kc, concn.resize((512, 76)), 220, None, [2.0, 0.3], "ground")
# gravel: 1 m tiling, round pebbles 1 to 3 cm, greys and browns, made periodic by drawing each pebble wrapped
w = 512; gc = Image.new("RGB", (w, w), (96, 92, 84)); gd = ImageDraw.Draw(gc); gh = Image.new("L", (w, w), 60); ghd = ImageDraw.Draw(gh)
for _ in range(9000):
    x, y = rng.uniform(0, w, 2); s = rng.uniform(2.5, 8)
    col = tuple(int(v) for v in np.array([150, 144, 132]) * rng.uniform(0.6, 1.15) * np.array([1, rng.uniform(0.95, 1.02), rng.uniform(0.88, 1.0)]))
    for dx in (-w, 0, w):
        for dy in (-w, 0, w):
            gd.ellipse((x + dx - s, y + dy - s * 0.8, x + dx + s, y + dy + s * 0.8), fill=col)
            ghd.ellipse((x + dx - s, y + dy - s * 0.8, x + dx + s, y + dy + s * 0.8), fill=int(140 + s * 10))
put("gravel", 1024, 1104, gc, hnormal(gh.filter(ImageFilter.GaussianBlur(1)), 4), 240, None, [1.0, 1.0], "ground")
# bark for the shrubs' stems
bk = tint(Image.open(find("Bark001_1K-PNG", "_Color")).resize((256, 128)), (86, 74, 62))
put("stems", 1536, 1856, bk, Image.open(find("Bark001_1K-PNG", "_NormalGL")).convert("RGB").resize((256, 128)), 230, None, [0.3, 0.6])


# ---- the wear: the trim sheet's masks (grime, patches, moss, tone), half resolution, linear
def nz(h, w, cells):
    return np.asarray(Image.fromarray(np.uint8(rng.random((max(2, h // cells), max(2, w // cells))) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255


Wm = np.zeros((S, S, 4), np.float32)
for name, r in spec["regions"].items():
    x, y, w, h = r["rect"]; k = KIND[name]
    grime = np.clip(nz(h, w, 24) * 1.4 - 0.5, 0, 1)
    if k == "ground":                                                  # dirt in the joints and toward the edges
        grime = np.clip(grime + 0.4 * (1 - np.asarray(Image.open(os.devnull) if False else Image.new("L", (w, h), 255)).astype(np.float32) / 255), 0, 1)
    moss = np.clip(nz(h, w, 12) * 1.5 - 0.8, 0, 1) * (0.0 if k == "leaf" else 1.0)
    var = nz(h, w, 6)
    Wm[y:y + h, x:x + w] = np.dstack([grime * (0.3 if k == "leaf" else 1.0), np.zeros((h, w)), moss, var])
Image.fromarray(np.uint8(np.clip(Wm * 255, 0, 255)), "RGBA").resize((S // 2, S // 2), Image.BOX).save(os.path.join(OUT, "wallfoot_weather.png"))
spec["weathering"] = {
    "texture": "wallfoot_weather.png", "size": [S // 2, S // 2], "colorSpace": "linear",
    "about": "The house trim sheet's weathering (assets/houses/trim.json), dialled by the house's `wear`.",
    "grime": {"channel": "r", "colour": [58, 52, 44], "strength": 0.5, "formula": "albedo = mix(albedo, colour, clamp(wear * strength * r, 0, 1))"},
    "patches": {"channel": "g", "note": "unused here (0)"},
    "moss": {"channel": "b", "colour": [70, 82, 46], "strength": 0.6, "appliesTo": "the steps, slabs, kerb and gravel",
             "formula": "albedo = mix(albedo, colour, wear * strength * b)"},
    "variation": {"channel": "a", "formula": "albedo *= 1 + toneStrength * (a - 0.5) * 2", "toneStrength": 0.1},
}

# ---- the alpha softened (2-3 texels), the colour bled into the clear texels; the hard regions stay opaque
alp = albedo.getchannel("A").filter(ImageFilter.GaussianBlur(1.0))
a = np.asarray(albedo).astype(np.float32); al = np.asarray(alp).astype(np.float32)[..., None] / 255
rgb = a[..., :3]; hard = a[..., 3:] / 255
blur = np.asarray(Image.fromarray(np.uint8(rgb * hard)).resize((128, 128), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)
wgt = np.asarray(Image.fromarray(np.uint8(hard[..., 0] * 255)).resize((128, 128), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)[..., None] / 255
rgb = np.where(hard > 0.5, rgb, np.where(wgt > 0.005, blur / np.maximum(wgt, 0.005), 90))
for name, r in spec["regions"].items():                               # the hard surfaces: fully opaque
    if KIND[name] != "leaf":
        x, y, w, h = r["rect"]; al[y:y + h, x:x + w] = 1.0
Image.fromarray(np.uint8(np.clip(np.dstack([rgb, al * 255]), 0, 255)), "RGBA").save(os.path.join(OUT, "wallfoot_albedo.png"))
normal.save(os.path.join(OUT, "wallfoot_normal.png")); orm.save(os.path.join(OUT, "wallfoot_orm.png"))
with open(os.path.join(OUT, "wallfoot_atlas.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1); f.write("\n")
print("regions", list(spec["regions"]))
