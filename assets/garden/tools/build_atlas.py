"""The strike game's garden kit atlas (a video game: 1985, the villages round Geisa): one 1024 set for every fence,
wall and gate in assets/garden/garden_kit.glb. Made again with assets/garden/README.md.

    python assets/garden/tools/build_atlas.py <folder of the CC0 sets> assets/garden

Writes garden_albedo.png (sRGB, clean; its alpha the cut-out, soft-edged, the colour bled into the clear texels),
garden_normal.png (OpenGL), garden_orm.png (R occlusion, G roughness, B the paint mask: 1 where Rendering tints a
fence per instance, white, green, brown or weathered), garden_weather.png (the wear, as the house trim sheet's: four
masks in the same layout at half the resolution, linear) and garden_atlas.json (each region's rectangle in texels and
uv from the top-left, its size in metres, and the weathering's formulas).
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
spec = {"about": "The garden kit's atlas (a video game asset). rect: [x, y, width, height] in texels from the top-left; "
                 "uv: [u0, v0, u1, v1] as glTF reads it; metres: the region's size on the piece.",
        "size": [S, S], "regions": {}}

WOOD = load("Planks012_1K-JPG", "_Color"); WOOD_N = load("Planks012_1K-JPG", "_NormalGL"); WOOD_R = load("Planks012_1K-JPG", "_Roughness", "L")
CONC = load("Concrete017_1K-JPG", "_Color"); CONC_N = load("Concrete017_1K-JPG", "_NormalGL")
PLAS = load("Plaster003_1K-JPG", "_Color"); PLAS_N = load("Plaster003_1K-JPG", "_NormalGL")
STONE = load("Bricks066_1K-JPG", "_Color"); STONE_N = load("Bricks066_1K-JPG", "_NormalGL")
GREY_WOOD = (196, 192, 184)     # the paintable wood: a neutral light grey Rendering tints
RAW_WOOD = (112, 100, 86)       # the pasture fence's rails and posts: bare, weathered


KIND = {"picket": "wood", "gate_picket": "wood", "board": "wood", "wood_paint": "wood", "wood_raw": "wood",
        "wire": "wire", "concrete": "stone", "wall": "render", "wall_end": "render", "cap": "cap"}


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
put("wire", 512, 0, w, h, [2.5, 1.2], Image.fromarray(np.uint8(mc)), Image.new("RGB", (w, h), (128, 128, 255)),
    Image.new("L", (w, h), 120), Image.new("L", (w, h), 0), al)

# --- the close board fence, 2.0 x 1.6 m: upright boards 12 cm, a capping strip
w, h = 320, 256
c, n, r = wood_strip(w, h, GREY_WOOD)
hh = Image.new("L", (w, h), 160); dh = ImageDraw.Draw(hh)
for k in range(0, w, int(w / 2.0 * 0.12)):
    dh.line((k, 0, k, h), fill=60, width=2)
dh.rectangle((0, 0, w, 6), fill=220)
put("board", 0, 256, w, h, [2.0, 1.6], c, Image.blend(n, height_normal(hh.filter(ImageFilter.GaussianBlur(0.8)), 3), 0.6), r, Image.new("L", (w, h), 255))

# --- wood for posts, rails and gate frames: paintable grey, and bare weathered (the pasture fence)
c, n, r = wood_strip(128, 256, GREY_WOOD)
put("wood_paint", 320, 256, 128, 256, [0.5, 1.0], c, n, r, Image.new("L", (128, 256), 255))
c, n, r = wood_strip(128, 256, RAW_WOOD)
put("wood_raw", 448, 256, 128, 256, [0.5, 1.0], c, n, r, Image.new("L", (128, 256), 0))
# --- concrete for the mesh fence's posts
put("concrete", 576, 256, 64, 256, [0.25, 1.0], tint(CONC.resize((64, 256)), (150, 148, 140)), CONC_N.resize((64, 256)),
    Image.new("L", (64, 256), 225), Image.new("L", (64, 256), 0))

# --- the garden wall, 2.0 x 1.5 m (0.3 m below the ground): rendered over a rubble foot, its end 0.4 x 1.5 m, its cap
w, h = 512, 384
wall = tint(PLAS.resize((w, h)), (196, 188, 172))
foot = tint(STONE.resize((w, int(h * 0.4))), (122, 116, 104))
wall.paste(foot, (0, h - int(h * 0.4)))                                # the rubble foot shows below 0.3 m above ground
wn = PLAS_N.resize((w, h)); wn.paste(STONE_N.resize((w, int(h * 0.4))), (0, h - int(h * 0.4)))
put("wall", 0, 512, w, h, [2.0, 1.5], wall, wn, Image.new("L", (w, h), 230), Image.new("L", (w, h), 0))
end = wall.crop((0, 0, 128, h)); endn = wn.crop((0, 0, 128, h))
put("wall_end", 512, 512, 128, h, [0.5, 1.5], end, endn, Image.new("L", (128, h), 230), Image.new("L", (128, h), 0))
cap = tint(STONE.resize((256, 64)), (150, 120, 100))
put("cap", 640, 512, 256, 64, [2.0, 0.5], cap, STONE_N.resize((256, 64)), Image.new("L", (256, 64), 210), Image.new("L", (256, 64), 0))


# ---- the wear: garden_weather.png, the same layout at half the resolution, linear; four masks as the house trim
# sheet's (assets/houses/trim.json), dialled by the plot's house's `wear`. Each region's bottom row is the piece's
# foot, its top row the piece's top, so a mask band at the bottom sits at the ground.
def noise(h, w, cells):
    return np.asarray(Image.fromarray(np.uint8(rng.random((max(2, h // cells), max(2, w // cells))) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


Wm = np.zeros((S, S, 4), np.float32)
for name, r in spec["regions"].items():
    x, y, w, h = r["rect"]; kind = KIND[name]; m_h = r["metres"][1]
    z = ((np.arange(h)[::-1] + 0.5) / h * m_h)[:, None]                 # metres above the region's foot, per row
    foot = np.clip(1 - z / 0.5, 0, 1)
    streaks = smooth(noise(h, w, 6) * 0.5 + np.repeat(noise(4, w, 2)[:1], h, 0) * 0.5, 0.45, 0.8)
    grime = np.clip(0.6 * streaks + 0.7 * foot * noise(h, w, 10), 0, 1)
    patches = smooth(noise(h, w, 24), 0.6, 0.7) if kind == "render" else np.zeros((h, w))
    moss = smooth(noise(h, w, 8), 0.4, 0.75) * (foot if kind != "cap" else 1.0)
    if kind == "wire":
        moss = moss * 0
    if kind == "wood":                                                  # each board's or picket's own tone
        cols = max(1, round(r["metres"][0] / 0.13)); tone = rng.random(cols)
        var = np.repeat(tone[(np.arange(w) * cols // w)][None, :], h, 0)
    else:
        var = smooth(noise(h, w, 3), 0.1, 0.9)
    Wm[y:y + h, x:x + w] = np.dstack([grime, patches, moss, var])
Image.fromarray(np.uint8(np.clip(Wm * 255, 0, 255)), "RGBA").resize((S // 2, S // 2), Image.BOX).save(os.path.join(OUT, "garden_weather.png"))
spec["weathering"] = {
    "texture": "garden_weather.png", "size": [S // 2, S // 2], "colorSpace": "linear",
    "about": "The house trim sheet's weathering (assets/houses/trim.json), dialled by the plot's house's `wear` (0 new, "
             "1 the worst; most 1985 plots 0.4 to 0.8). The masks already sit at each piece's foot, so no gradient is "
             "needed from the piece's height.",
    "grime": {"channel": "r", "colour": [58, 52, 44], "strength": 0.6, "formula": "albedo = mix(albedo, colour, clamp(wear * strength * r, 0, 1))"},
    "patches": {"channel": "g", "lighter": [214, 208, 194], "darker": [150, 146, 138], "strength": 0.6,
                "appliesTo": "the wall's render only", "formula": "albedo = mix(albedo, hash(plot) < 0.5 ? lighter : darker, wear * strength * g)"},
    "moss": {"channel": "b", "colour": [70, 82, 46], "strength": 0.7, "appliesTo": "the feet of posts, boards and walls, the wall's cap",
             "formula": "albedo = mix(albedo, colour, wear * strength * b)"},
    "variation": {"channel": "a", "what": "each picket's or board's own tone on the wood; a mottle elsewhere",
                  "formula": "albedo *= 1 + toneStrength * (a - 0.5) * 2", "toneStrength": 0.12},
}

# --- the alpha softened (2-3 texels), the colour bled into the clear texels for the mipmaps
alp = albedo.getchannel("A").filter(ImageFilter.GaussianBlur(1.0))
wx, wy, ww, wh = spec["regions"]["wire"]["rect"]                       # the wire kept crisp: blurred, it fades to haze
alp.paste(albedo.getchannel("A").crop((wx, wy, wx + ww, wy + wh)), (wx, wy))
a = np.asarray(albedo).astype(np.float32); al = np.asarray(alp).astype(np.float32)[..., None] / 255
rgb = a[..., :3]; hard = a[..., 3:] / 255
blur = np.asarray(Image.fromarray(np.uint8(rgb * hard)).resize((64, 64), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)
wgt = np.asarray(Image.fromarray(np.uint8(hard[..., 0] * 255)).resize((64, 64), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)[..., None] / 255
rgb = np.where(hard > 0.5, rgb, np.where(wgt > 0.005, blur / np.maximum(wgt, 0.005), 128))
Image.fromarray(np.uint8(np.clip(np.dstack([rgb, al * 255]), 0, 255)), "RGBA").save(os.path.join(OUT, "garden_albedo.png"))
normal.save(os.path.join(OUT, "garden_normal.png")); orm.save(os.path.join(OUT, "garden_orm.png"))
with open(os.path.join(OUT, "garden_atlas.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1); f.write("\n")
print("regions", list(spec["regions"]))
