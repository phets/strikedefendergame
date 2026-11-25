"""The strike game's yard kit atlas (a video game: 1985, the villages round Geisa): one 2048 set for the garden shed,
the woodpile, the hand cart, the washing line, the rabbit hutch and the water butt in assets/yard/yard_kit.glb. Made
again with assets/yard/README.md.

    python assets/yard/tools/build_atlas.py <folder of the CC0 sets> assets/yard

Writes yard_albedo.png (sRGB, its alpha the cut-out: soft-edged, colour bled into the clear texels), yard_normal.png
(OpenGL), yard_orm.png (R occlusion, G roughness, B metalness), yard_weather.png (the house trim sheet's four masks,
half the resolution, linear) and yard_atlas.json (the regions in texels and uv from the top-left, their sizes in
metres, the weathering's formulas).
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
S = 2048
rng = np.random.default_rng(1985)
albedo = Image.new("RGBA", (S, S), (0, 0, 0, 0)); normal = Image.new("RGB", (S, S), (128, 128, 255))
orm = Image.new("RGB", (S, S), (255, 220, 0))
spec = {"about": "The yard kit's atlas (a video game asset). rect: [x, y, width, height] in texels from the top-left; uv: "
                 "[u0, v0, u1, v1] as glTF reads it; metres: the region's size where it lies.", "size": [S, S], "regions": {}}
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


def put(name, x, y, c, n, rough, alpha=None, metres=None, kind="hard", metal=0):
    w, h = c.size
    ca = c.convert("RGBA"); ca.putalpha(alpha if alpha is not None else Image.new("L", (w, h), 255))
    albedo.paste(ca, (x, y)); normal.paste(n, (x, y))
    r_ = rough if isinstance(rough, Image.Image) else Image.new("L", (w, h), rough)
    m_ = metal if isinstance(metal, Image.Image) else Image.new("L", (w, h), metal)
    orm.paste(Image.merge("RGB", (Image.new("L", (w, h), 255), r_, m_)), (x, y))
    spec["regions"][name] = {"rect": [x, y, w, h], "uv": [x / S, y / S, (x + w) / S, (y + h) / S], "metres": metres}
    KIND[name] = kind


PL_C = Image.open(find("Planks012_1K-JPG", "_Color")).convert("RGB"); PL_N = Image.open(find("Planks012_1K-JPG", "_NormalGL")).convert("RGB")
BK_C = Image.open(find("Bark001_1K-PNG", "_Color")).convert("RGB"); BK_N = Image.open(find("Bark001_1K-PNG", "_NormalGL")).convert("RGB")
FELT = Image.open(find("PH_bitumen", "diff")).convert("RGB"); FELT_N = Image.open(find("PH_bitumen", "nor_gl")).convert("RGB")
CONC = Image.open(find("Concrete017_1K-JPG", "_Color")).convert("RGB")


def boards(w, h, colour, board_px, upright=True, seed=0):
    """Boards with their own tones and dark joints, the grain along each board (one plank of the CC0 set stretched)."""
    r = np.random.default_rng(seed)
    plank = PL_C.crop((0, 14, 1024, 70)); plankn = PL_N.crop((0, 14, 1024, 70))
    if upright:
        plank, plankn = plank.rotate(90, expand=True), plankn.rotate(90, expand=True)
    c = Image.new("RGB", (w, h)); n = Image.new("RGB", (w, h)); hh = Image.new("L", (w, h), 160); d = ImageDraw.Draw(hh)
    span = w if upright else h
    k = 0
    while k * board_px < span:
        off = int(r.integers(0, 200)); f_ = r.uniform(0.86, 1.1)      # each board its own tone, not its own hue
        if upright:
            pc = tint(plank.crop((0, off, plank.width, plank.height)).resize((board_px, h)), tuple(v * f_ for v in colour))
            c.paste(pc, (k * board_px, 0)); n.paste(plankn.resize((board_px, h)), (k * board_px, 0)); d.line((k * board_px, 0, k * board_px, h), fill=40, width=2)
        else:
            pc = tint(plank.crop((off, 0, plank.width, plank.height)).resize((w, board_px)), tuple(v * f_ for v in colour))
            c.paste(pc, (0, k * board_px)); n.paste(plankn.resize((w, board_px)), (0, k * board_px)); d.line((0, k * board_px, w, k * board_px), fill=40, width=2)
        k += 1
    jc = np.asarray(c).astype(np.float32) * (0.45 + 0.55 * np.asarray(hh.filter(ImageFilter.GaussianBlur(0.8)))[..., None] / 160).clip(0, 1)
    return Image.fromarray(np.uint8(jc)), Image.blend(n, hnormal(hh.filter(ImageFilter.GaussianBlur(1)), 2.5), 0.5)


# the shed: its walls of upright weathered boards (2.5 x 2.1 m), its door (0.8 x 1.8 m), its felt roof, a small window
c, n = boards(640, 512, (104, 88, 70), 32, True, 1)
put("shed_wall", 0, 0, c, n, 225, None, [2.5, 2.0])
c, n = boards(192, 432, (78, 92, 66), 24, True, 2)                     # the door painted a faded green
d = ImageDraw.Draw(c)
for y in (40, 380):
    d.rectangle((6, y, 186, y + 20), fill=(70, 82, 58))
d.line((10, 380, 180, 60), fill=(70, 82, 58), width=18); d.ellipse((160, 210, 176, 226), fill=(40, 40, 40))
put("shed_door", 640, 0, c, n, 220, None, [0.8, 1.8])
put("felt", 832, 0, tint(FELT.resize((512, 512)), (46, 46, 48)), FELT_N.resize((512, 512)), 200, None, [2.0, 2.0])
win = Image.new("RGB", (128, 96), (226, 224, 214)); dw = ImageDraw.Draw(win)
dw.rectangle((8, 8, 120, 88), fill=(46, 56, 64)); dw.line((64, 8, 64, 88), fill=(226, 224, 214), width=6)
put("shed_window", 1344, 0, win, Image.new("RGB", (128, 96), (128, 128, 255)), 120, None, [0.5, 0.4])

# the woodpile: its face of sawn log ends (1.5 x 1.0 m), and bark for its sides and top
w, h = 384, 256
face = Image.new("RGB", (w, h), (60, 50, 40)); df = ImageDraw.Draw(face); hf = Image.new("L", (w, h), 40); dh = ImageDraw.Draw(hf)
y = h
while y > 0:
    x = rng.uniform(-10, 0)
    rr = rng.uniform(9, 16)
    while x < w + 10:
        r_ = rr * rng.uniform(0.75, 1.2)
        cx, cy = x + r_, y - r_
        col = tuple(int(v * rng.uniform(0.85, 1.12)) for v in (176, 146, 106))
        df.ellipse((cx - r_, cy - r_, cx + r_, cy + r_), fill=(84, 66, 50)); dh.ellipse((cx - r_, cy - r_, cx + r_, cy + r_), fill=150)
        df.ellipse((cx - r_ + 3, cy - r_ + 3, cx + r_ - 3, cy + r_ - 3), fill=col); dh.ellipse((cx - r_ + 3, cy - r_ + 3, cx + r_ - 3, cy + r_ - 3), fill=200)
        for k in range(1, 4):                                          # its rings
            rk = (r_ - 3) * k / 4
            df.ellipse((cx - rk, cy - rk, cx + rk, cy + rk), outline=tuple(int(v * 0.85) for v in col), width=1)
        x += 2 * r_ + rng.uniform(0, 2)
    y -= 2 * rr * 0.92
put("logs_face", 0, 512, face, hnormal(hf.filter(ImageFilter.GaussianBlur(1)), 3), 230, None, [1.5, 1.0])
put("bark", 384, 512, tint(BK_C.resize((256, 256)), (96, 82, 68)), BK_N.resize((256, 256)), 235, None, [1.0, 1.0])

# the hand cart: its bed of boards, its wheel (spoked, iron-tyred), its iron (the axle, the handle's fittings)
c, n = boards(384, 192, (120, 100, 76), 32, False, 3)
put("cart_boards", 640, 512, c, n, 220, None, [1.2, 0.6])
wh = Image.new("RGBA", (256, 256), (0, 0, 0, 0)); dwh = ImageDraw.Draw(wh); hw = Image.new("L", (256, 256), 0); dhw = ImageDraw.Draw(hw)
dwh.ellipse((4, 4, 252, 252), fill=(70, 66, 62, 255)); dhw.ellipse((4, 4, 252, 252), fill=200)        # the iron tyre
dwh.ellipse((18, 18, 238, 238), fill=(112, 92, 70, 255)); dhw.ellipse((18, 18, 238, 238), fill=170)   # the felloe
dwh.ellipse((40, 40, 216, 216), fill=(0, 0, 0, 0)); dhw.ellipse((40, 40, 216, 216), fill=0)
for k in range(10):                                                     # its spokes
    a = k * math.pi / 5
    dwh.line((128, 128, 128 + math.cos(a) * 100, 128 + math.sin(a) * 100), fill=(118, 98, 74, 255), width=10)
    dhw.line((128, 128, 128 + math.cos(a) * 100, 128 + math.sin(a) * 100), fill=170, width=10)
dwh.ellipse((104, 104, 152, 152), fill=(96, 80, 62, 255)); dwh.ellipse((118, 118, 138, 138), fill=(60, 58, 56, 255))
put("cart_wheel", 1024, 512, wh.convert("RGB"), hnormal(hw.filter(ImageFilter.GaussianBlur(1.5)), 3), 210, wh.getchannel("A"), [0.6, 0.6], "cut")
put("iron", 1280, 512, tint(CONC.resize((128, 128)), (64, 62, 60)), Image.new("RGB", (128, 128), (128, 128, 255)), 150, None, [0.3, 0.3], metal=200)

# the washing line: its line (a thin card), its T-posts (grey iron), and the laundry hanging (a strip of shapes)
w, h = 768, 192
ln = Image.new("RGBA", (w, h), (0, 0, 0, 0)); dl = ImageDraw.Draw(ln)
x = 10
colours = [(226, 224, 216), (208, 214, 222), (172, 104, 94), (116, 126, 150), (226, 224, 216), (214, 200, 150), (150, 164, 150)]   # faded: never louder than the roofs
while x < w - 60:
    kind = rng.choice(["sheet", "shirt", "towel", "sock"]); col = colours[rng.integers(len(colours))] + (255,)
    if kind == "sheet":
        ww = rng.integers(130, 180); dl.rectangle((x, 6, x + ww, 6 + rng.integers(120, 170)), fill=col)
    elif kind == "shirt":
        ww = 70; dl.polygon([(x, 6), (x + ww, 6), (x + ww + 14, 40), (x + ww - 6, 46), (x + ww - 6, 110), (x + 6, 110), (x + 6, 46), (x - 14, 40)], fill=col)
    elif kind == "towel":
        ww = rng.integers(50, 80); dl.rectangle((x, 6, x + ww, 6 + rng.integers(80, 110)), fill=col)
    else:
        ww = 18; dl.rectangle((x, 6, x + ww, 46), fill=col)
    for px_ in (x + 2, x + ww - 4):                                     # its pegs
        dl.rectangle((px_, 0, px_ + 4, 12), fill=(170, 140, 100, 255))
    x += ww + rng.integers(8, 30)
dl.line((0, 4, w, 4), fill=(200, 200, 196, 255), width=2)               # the line itself
sh = np.asarray(ln).astype(np.float32); sh[..., :3] *= (0.85 + 0.15 * np.linspace(1, 0.7, h))[:, None, None]
put("laundry", 0, 768, Image.fromarray(np.uint8(sh)).convert("RGB"), Image.new("RGB", (w, h), (128, 128, 255)), 240, ln.getchannel("A"), [4.0, 1.0], "cut")

# the rabbit hutch: its boards, its wire-mesh front (a card), its felt lid shares the shed's felt
c, n = boards(384, 256, (132, 110, 84), 32, False, 4)
put("hutch_boards", 768, 768, c, n, 220, None, [1.2, 0.8])
w, h = 256, 192
mesh = Image.new("RGBA", (w, h), (0, 0, 0, 0)); dm = ImageDraw.Draw(mesh)
for xx in range(0, w, 8):
    dm.line((xx, 0, xx, h), fill=(150, 150, 146, 255), width=1)
for yy in range(0, h, 8):
    dm.line((0, yy, w, yy), fill=(150, 150, 146, 255), width=1)
dm.rectangle((0, 0, w - 1, h - 1), outline=(120, 100, 76, 255), width=10)   # its wooden frame
put("hutch_mesh", 1152, 768, mesh.convert("RGB"), Image.new("RGB", (w, h), (128, 128, 255)), 160, mesh.getchannel("A"), [0.6, 0.45], "cut", metal=80)

# the water butt: a green plastic butt of the 1970s and 80s (its ribs in the normal), its lid
w, h = 512, 192
bt = Image.new("RGB", (w, h), (52, 86, 58)); hb = Image.new("L", (w, h), 128); db = ImageDraw.Draw(hb)
for yy in (30, 80, 130, 175):
    db.rectangle((0, yy, w, yy + 8), fill=200)
bc = np.asarray(bt).astype(np.float32) * (0.9 + 0.2 * np.asarray(hb).astype(np.float32)[..., None] / 255)
bc = bc * (0.92 + 0.08 * np.asarray(Image.fromarray(np.uint8(rng.random((8, 32)) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32)[..., None] / 255)
put("butt", 1408, 768, Image.fromarray(np.uint8(bc)), hnormal(hb.filter(ImageFilter.GaussianBlur(2)), 3), 110, None, [1.9, 0.9])
put("butt_lid", 1408, 960, Image.new("RGB", (128, 128), (44, 74, 50)), Image.new("RGB", (128, 128), (128, 128, 255)), 120, None, [0.6, 0.6])


# ---- the wear: the trim sheet's masks, half resolution, linear
def nz(h, w, cells):
    return np.asarray(Image.fromarray(np.uint8(rng.random((max(2, h // cells), max(2, w // cells))) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255


Wm = np.zeros((S, S, 4), np.float32)
for name, r in spec["regions"].items():
    x, y, w, h = r["rect"]
    z = np.linspace(1, 0, h)[:, None]                                  # 1 at the region's foot
    grime = np.clip(nz(h, w, 20) * 1.3 - 0.45 + 0.5 * z ** 3, 0, 1)
    moss = np.clip(nz(h, w, 10) * 1.6 - 0.9, 0, 1) * (0.5 + 0.5 * z)
    if KIND[name] == "cut":
        moss = moss * 0
    Wm[y:y + h, x:x + w] = np.dstack([grime, np.zeros((h, w)), moss, nz(h, w, 6)])
Image.fromarray(np.uint8(np.clip(Wm * 255, 0, 255)), "RGBA").resize((S // 2, S // 2), Image.BOX).save(os.path.join(OUT, "yard_weather.png"))
spec["weathering"] = {
    "texture": "yard_weather.png", "size": [S // 2, S // 2], "colorSpace": "linear",
    "about": "The house trim sheet's weathering (assets/houses/trim.json), dialled by the plot's house's `wear`.",
    "grime": {"channel": "r", "colour": [58, 52, 44], "strength": 0.5, "formula": "albedo = mix(albedo, colour, clamp(wear * strength * r, 0, 1))"},
    "patches": {"channel": "g", "note": "unused here (0)"},
    "moss": {"channel": "b", "colour": [70, 82, 46], "strength": 0.6, "formula": "albedo = mix(albedo, colour, wear * strength * b)"},
    "variation": {"channel": "a", "formula": "albedo *= 1 + toneStrength * (a - 0.5) * 2", "toneStrength": 0.1},
}

# ---- the alpha softened (2-3 texels) and the colour bled, on the cut-out regions only; the rest opaque
alp = albedo.getchannel("A").filter(ImageFilter.GaussianBlur(0.8))
a = np.asarray(albedo).astype(np.float32); al = np.asarray(alp).astype(np.float32)[..., None] / 255
rgb = a[..., :3]; hard = a[..., 3:] / 255
blur = np.asarray(Image.fromarray(np.uint8(rgb * hard)).resize((128, 128), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)
wgt = np.asarray(Image.fromarray(np.uint8(hard[..., 0] * 255)).resize((128, 128), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)[..., None] / 255
rgb = np.where(hard > 0.5, rgb, np.where(wgt > 0.005, blur / np.maximum(wgt, 0.005), 90))
for name, r in spec["regions"].items():
    x, y, w, h = r["rect"]
    if KIND[name] != "cut":
        al[y:y + h, x:x + w] = 1.0
    elif name == "hutch_mesh":                                         # the mesh kept crisp, as the garden kit's wire
        al[y:y + h, x:x + w] = hard[y:y + h, x:x + w]
Image.fromarray(np.uint8(np.clip(np.dstack([rgb, al * 255]), 0, 255)), "RGBA").save(os.path.join(OUT, "yard_albedo.png"))
normal.save(os.path.join(OUT, "yard_normal.png")); orm.save(os.path.join(OUT, "yard_orm.png"))
with open(os.path.join(OUT, "yard_atlas.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1); f.write("\n")
print("regions", list(spec["regions"]))
