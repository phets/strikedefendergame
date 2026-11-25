"""The strike game's fence kit atlas (a video game: 1985, the villages round Geisa): one 1024 set for every fence, wall
and gate in assets/fences/kit.glb. Made again with assets/fences/README.md.

    python assets/fences/tools/build_atlas.py <folder of the CC0 sets> assets/fences

Writes fence_albedo.png (sRGB; its alpha the cut-out, soft-edged, the colour bled into the clear texels),
fence_normal.png (OpenGL), fence_orm.png (R occlusion, G roughness, B the paint mask: 1 where Rendering tints a fence
per instance, white, green, brown or weathered) and atlas.json (each region's rectangle in texels and uv from the
top-left, and its size in metres). Light weathering is painted in: grime and moss near the ground, a greyer top.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
S = 1024
rng = np.random.default_rng(1985)


def load(folder, key, mode="RGB"):
    d = os.path.join(SRC, folder)
    return Image.open(os.path.join(d, next(f for f in os.listdir(d) if key in f))).convert(mode)


def tint(img, rgb):
    a = np.asarray(img).astype(np.float32)
    return Image.fromarray(np.uint8(np.clip(a * (np.array(rgb, np.float32) / a.reshape(-1, 3).mean(axis=0)), 0, 255)))


def height_normal(h, strength=3.0):
    a = np.asarray(h).astype(np.float32) / 255
    dx = np.roll(a, -1, 1) - np.roll(a, 1, 1); dy = np.roll(a, -1, 0) - np.roll(a, 1, 0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(a)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return Image.fromarray(np.uint8(np.dstack([(nx / l + 1) * 127.5, (ny / l + 1) * 127.5, (nz / l + 1) * 127.5])))


albedo = Image.new("RGBA", (S, S), (0, 0, 0, 0))
normal = Image.new("RGB", (S, S), (128, 128, 255))
orm = Image.new("RGB", (S, S), (255, 200, 0))
spec = {"about": "The fence kit's atlas (a video game asset). rect: [x, y, width, height] in texels from the top-left; "
                 "uv: [u0, v0, u1, v1] as glTF reads it; metres: the region's size on the piece.",
        "size": [S, S], "regions": {}}

WOOD = load("Planks012_1K-JPG", "_Color"); WOOD_N = load("Planks012_1K-JPG", "_NormalGL"); WOOD_R = load("Planks012_1K-JPG", "_Roughness", "L")
CONC = load("Concrete017_1K-JPG", "_Color"); CONC_N = load("Concrete017_1K-JPG", "_NormalGL")
PLAS = load("Plaster003_1K-JPG", "_Color"); PLAS_N = load("Plaster003_1K-JPG", "_NormalGL")
STONE = load("Bricks066_1K-JPG", "_Color"); STONE_N = load("Bricks066_1K-JPG", "_NormalGL")
GREY_WOOD = (196, 192, 184)     # the paintable wood: a neutral light grey Rendering tints
RAW_WOOD = (112, 100, 86)       # the pasture fence's rails and posts: bare, weathered


def weather(c, h_m, foot_m=0.35, top=True):
    """Grime and moss toward the foot of a face `h_m` metres tall (its bottom row the ground), a greyer weathered top."""
    a = np.asarray(c).astype(np.float32)
    h, w = a.shape[:2]
    z = (np.arange(h)[::-1] + 0.5) / h * h_m                          # metres above the face's foot, per row
    foot = np.clip(1 - z / foot_m, 0, 1)[:, None]
    n = np.asarray(Image.fromarray(np.uint8(rng.random((max(2, h // 16), max(2, w // 16))) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255
    grime = np.clip(foot * (0.6 + 0.6 * n), 0, 1)[..., None]
    a = a * (1 - 0.45 * grime) + np.array([62, 66, 40], np.float32) * 0.45 * grime    # moss-green grime at the foot
    if top:
        streak = np.asarray(Image.fromarray(np.uint8(rng.random((4, max(2, w // 6))) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255
        a = a * (1 - 0.12 * streak[..., None])
    return Image.fromarray(np.uint8(np.clip(a, 0, 255)))


def put(name, x, y, w, h, metres, c, n, rough, paint, alpha=None):
    a = Image.new("L", (w, h), 255) if alpha is None else alpha
    ca = c.convert("RGBA"); ca.putalpha(a)
    albedo.paste(ca, (x, y)); normal.paste(n, (x, y))
    orm.paste(Image.merge("RGB", (Image.new("L", (w, h), 255), rough, paint)), (x, y))
    spec["regions"][name] = {"rect": [x, y, w, h], "uv": [x / S, y / S, (x + w) / S, (y + h) / S], "metres": metres}


def wood_strip(w, h, colour, vertical=True):
    """Wood with its grain along the region's height (vertical) or width: one plank of the CC0 set cut out and
    stretched, so no floorboard joints show; its colour moved to `colour`."""
    box = (0, 14, 1024, 70)                                            # one plank's length in the source
    c, n = WOOD.crop(box), WOOD_N.crop(box); r = WOOD_R.crop(box)
    if vertical:
        c, n, r = c.rotate(90, expand=True), n.rotate(90, expand=True), r.rotate(90, expand=True)
    tiles = max(1, round((w if vertical else h) / (56 if vertical else 56)))
    def fit(im):
        one = im.resize((max(1, w // tiles), h) if vertical else (w, max(1, h // tiles)), Image.LANCZOS)
        out = Image.new(im.mode, (w, h))
        for k in range(tiles + 1):
            out.paste(one, (k * one.size[0], 0) if vertical else (0, k * one.size[1]))
        return out
    return tint(fit(c), colour), fit(n), fit(r).point(lambda v: 160 + v * 80 // 255)


# --- the picket fence's face, 2.0 x 1.0 m: pickets 9 cm wide every 13 cm with pointed tops, two rails behind
def pickets(w, h, m_w, m_h, pitch=0.13, width=0.09, rails=(0.2, 0.75), point=0.06):
    px = w / m_w
    al = Image.new("L", (w, h), 0); d = ImageDraw.Draw(al); hh = Image.new("L", (w, h), 0); dh = ImageDraw.Draw(hh)
    for r in rails:                                                     # the rails, 6 cm, behind the pickets
        y0 = h - (r + 0.03) * px; d.rectangle((0, y0, w, y0 + 0.06 * px), fill=255); dh.rectangle((0, y0, w, y0 + 0.06 * px), fill=90)
    x = pitch / 2 * px
    while x < w:
        x0, x1 = x - width / 2 * px, x + width / 2 * px
        top = h - m_h * px
        d.polygon([(x0, h), (x1, h), (x1, top + point * px), (x, top), (x0, top + point * px)], fill=255)
        dh.polygon([(x0, h), (x1, h), (x1, top + point * px), (x, top), (x0, top + point * px)], fill=200)
        x += pitch * px
    c, _, r = wood_strip(w, h, GREY_WOOD)
    c = weather(c, m_h)
    return c, height_normal(hh.filter(ImageFilter.GaussianBlur(1)), 2.5), r, al


c, n, r, al = pickets(512, 256, 2.0, 1.0)
put("picket", 0, 0, 512, 256, [2.0, 1.0], c, n, r, Image.new("L", (512, 256), 255), al)
c, n, r, al = pickets(256, 256, 1.0, 1.0, rails=(0.15, 0.8))
put("gate_picket", 640, 256, 256, 256, [1.0, 1.0], c, n, r, Image.new("L", (256, 256), 255), al)

# --- the wire mesh, 2.5 x 1.2 m: a diamond mesh of galvanised wire, its top and foot wires heavier, a little rust; drawn
# at 10 cm (twice the real 5 cm), as at this texel size a finer mesh is an even grey haze
w, h = 512, 246
px = w / 2.5
al = Image.new("L", (w, h), 0); d = ImageDraw.Draw(al)
step = 0.10 * px
for k in range(-int(h / step) - 2, int(w / step) + int(h / step) + 2):
    x = k * step
    d.line((x, h, x + h, 0), fill=255, width=2); d.line((x, 0, x + h, h), fill=255, width=2)
for yy in (2, h - 3):
    d.line((0, yy, w, yy), fill=255, width=3)
mesh_c = Image.new("RGB", (w, h), (150, 152, 148))
rust = np.asarray(Image.fromarray(np.uint8(rng.random((8, 20)) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255
mc = np.asarray(mesh_c).astype(np.float32) * (1 - 0.4 * rust[..., None]) + np.array([120, 70, 40], np.float32) * 0.4 * rust[..., None]
put("wire", 512, 0, w, h, [2.5, 1.2], weather(Image.fromarray(np.uint8(mc)), 1.2, 0.25, False), Image.new("RGB", (w, h), (128, 128, 255)),
    Image.new("L", (w, h), 120), Image.new("L", (w, h), 0), al)

# --- the close board fence, 2.0 x 1.6 m: upright boards 12 cm, a capping strip
w, h = 320, 256
c, n, r = wood_strip(w, h, GREY_WOOD)
hh = Image.new("L", (w, h), 160); dh = ImageDraw.Draw(hh)
for k in range(0, w, int(w / 2.0 * 0.12)):
    dh.line((k, 0, k, h), fill=60, width=2)
dh.rectangle((0, 0, w, 6), fill=220)
put("board", 0, 256, w, h, [2.0, 1.6], weather(c, 1.6), Image.blend(n, height_normal(hh.filter(ImageFilter.GaussianBlur(0.8)), 3), 0.6), r, Image.new("L", (w, h), 255))

# --- wood for posts, rails and gate frames: paintable grey, and bare weathered (the pasture fence)
c, n, r = wood_strip(128, 256, GREY_WOOD)
put("wood_paint", 320, 256, 128, 256, [0.5, 1.0], weather(c, 1.0), n, r, Image.new("L", (128, 256), 255))
c, n, r = wood_strip(128, 256, RAW_WOOD)
put("wood_raw", 448, 256, 128, 256, [0.5, 1.0], weather(c, 1.0), n, r, Image.new("L", (128, 256), 0))
# --- concrete for the mesh fence's posts
put("concrete", 576, 256, 64, 256, [0.25, 1.0], weather(tint(CONC.resize((64, 256)), (150, 148, 140)), 1.0), CONC_N.resize((64, 256)),
    Image.new("L", (64, 256), 225), Image.new("L", (64, 256), 0))

# --- the garden wall, 2.0 x 1.5 m (0.3 m below the ground): rendered over a rubble foot, its end 0.4 x 1.5 m, its cap
w, h = 512, 384
wall = tint(PLAS.resize((w, h)), (196, 188, 172))
foot = tint(STONE.resize((w, int(h * 0.4))), (122, 116, 104))
wall.paste(foot, (0, h - int(h * 0.4)))                                # the rubble foot shows below 0.3 m above ground
wn = PLAS_N.resize((w, h)); wn.paste(STONE_N.resize((w, int(h * 0.4))), (0, h - int(h * 0.4)))
put("wall", 0, 512, w, h, [2.0, 1.5], weather(wall, 1.5, 0.6), wn, Image.new("L", (w, h), 230), Image.new("L", (w, h), 0))
end = wall.crop((0, 0, 128, h)); endn = wn.crop((0, 0, 128, h))
put("wall_end", 512, 512, 128, h, [0.5, 1.5], weather(end, 1.5, 0.6), endn, Image.new("L", (128, h), 230), Image.new("L", (128, h), 0))
cap = tint(STONE.resize((256, 64)), (150, 120, 100))
put("cap", 640, 512, 256, 64, [2.0, 0.5], cap, STONE_N.resize((256, 64)), Image.new("L", (256, 64), 210), Image.new("L", (256, 64), 0))

# --- the alpha softened (2-3 texels), the colour bled into the clear texels for the mipmaps
alp = albedo.getchannel("A").filter(ImageFilter.GaussianBlur(1.0))
wx, wy, ww, wh = spec["regions"]["wire"]["rect"]                       # the wire kept crisp: blurred, it fades to haze
alp.paste(albedo.getchannel("A").crop((wx, wy, wx + ww, wy + wh)), (wx, wy))
a = np.asarray(albedo).astype(np.float32); al = np.asarray(alp).astype(np.float32)[..., None] / 255
rgb = a[..., :3]; hard = a[..., 3:] / 255
blur = np.asarray(Image.fromarray(np.uint8(rgb * hard)).resize((64, 64), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)
wgt = np.asarray(Image.fromarray(np.uint8(hard[..., 0] * 255)).resize((64, 64), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)[..., None] / 255
rgb = np.where(hard > 0.5, rgb, np.where(wgt > 0.005, blur / np.maximum(wgt, 0.005), 128))
Image.fromarray(np.uint8(np.clip(np.dstack([rgb, al * 255]), 0, 255)), "RGBA").save(os.path.join(OUT, "fence_albedo.png"))
normal.save(os.path.join(OUT, "fence_normal.png")); orm.save(os.path.join(OUT, "fence_orm.png"))
with open(os.path.join(OUT, "atlas.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1); f.write("\n")
print("regions", list(spec["regions"]))
