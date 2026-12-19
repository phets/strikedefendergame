"""In the strike video game: the operations room's props atlas (ops-props_{albedo,normal,orm}.png, 2048), the cells
gen_ops_props.py maps its props onto (its CELL). Swatch cells from the local SINNON generator's seamless tiles
(assets/room/sinnon/<name>/, their assets in assets/room/sources.json); drawn cells painted here by code: the plotting
board's plot, the DISPLAY plates' lettering, the papers' printed forms, the phones' keypad. Python with numpy and Pillow:

    python assets/room/tools/props_atlas.py <absolute path of assets/room>

Cells, (x, y, w, h) px from the image's top left (CELLS below; gen_ops_props.py CELL mirrors them):
- swatches, 256 a side: orange (the shell chair), green (the office chair's cloth), beige (the phones), black (the bins,
  the chair's base, castors), screen (the roller screens' fabric, softened), board (the whiteboard's face), steel (cream
  enamel, the plotting board's frame and the railing), metal (grey painted steel: the screens' cases, the legs);
- drawn: plot (512, the dark perspex plotting board: a grid, sector lines, three-letter codes, pins), plate_e and
  plate_t (256 x 128: DISPLAY E and DISPLAY T, white on the red plate), paper_a and paper_b (256: typed forms), keypad
  (256: a phone's twelve keys);
- the York round's (2026-12-18), right of the first 1024: wood (512, the cabinets' brown veneer and the board's
  ledge rails, its grain painted here), form_pink and form_white (256: the clipboards' typed state sheets, pink and
  white as at York), diffuser (256: a fluorescent trough's opal cover, near white).
"""
import os, sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
S = 2048
CELLS = {
    "orange": (0, 0, 256, 256), "green": (256, 0, 256, 256), "beige": (512, 0, 256, 256), "black": (768, 0, 256, 256),
    "screen": (0, 256, 256, 256), "board": (256, 256, 256, 256), "steel": (512, 256, 256, 256), "metal": (768, 256, 256, 256),
    "plot": (0, 512, 512, 512),
    "plate_e": (512, 512, 256, 128), "plate_t": (512, 640, 256, 128), "keypad": (768, 512, 256, 256),
    "paper_a": (512, 768, 256, 256), "paper_b": (768, 768, 256, 256),
    "wood": (1024, 0, 512, 512), "form_pink": (1536, 0, 256, 256), "form_white": (1792, 0, 256, 256),
    "diffuser": (1536, 256, 256, 256), "gloss_black": (1792, 256, 256, 256),
}
# Each cell's roughness where it has no SINNON map (0..1) and how much of a SINNON tile's own contrast is kept.
ROUGH = {"plot": 0.12, "paper_a": 0.9, "paper_b": 0.9, "keypad": 0.45, "plate_e": 0.5, "plate_t": 0.5, "wood": 0.55,
         "form_pink": 0.9, "form_white": 0.9, "diffuser": 0.6,
         "gloss_black": 0.45}
FONT = lambda name, px: ImageFont.truetype(os.path.join("C:/Windows/Fonts", name), px)
albedo = np.zeros((S, S, 3), np.float32); orm = np.zeros((S, S, 3), np.float32); normal = np.zeros((S, S, 3), np.float32)
normal[...] = (0.5, 0.5, 1.0); orm[..., 0] = 1.0


def tile(name, sub=None):
    """A SINNON tile's maps (0..1) at its cell's size: albedo, roughness, ao, normal."""
    x, y, w, h = CELLS[sub or name]
    d = os.path.join(ROOT, "sinnon", name)
    rd = lambda f, mode: np.asarray(Image.open(os.path.join(d, f)).convert(mode).resize((w, h), Image.LANCZOS), np.float32) / 255.0
    return rd("albedo.png", "RGB"), rd("roughness.png", "L"), rd("ao.png", "L"), rd("normal.png", "RGB")


def put(name, a, r, ao, n):
    x, y, w, h = CELLS[name]
    albedo[y:y + h, x:x + w] = a; orm[y:y + h, x:x + w, 0] = ao; orm[y:y + h, x:x + w, 1] = r; normal[y:y + h, x:x + w] = n


def soften(a, keep):
    """`a` pulled toward its own mean: only `keep` of its variation kept (a projection screen is even)."""
    m = a.reshape(-1, a.shape[-1]).mean(0) if a.ndim == 3 else a.mean()
    return m + (a - m) * keep


for name in ("orange", "green", "black", "board"):
    put(name, *tile(name))
# (Beige: the phones' warm, slightly yellow matt plastic, the owner's phone of 2026-12-19.)
a, r, ao, n = tile("beige")
put("beige", np.clip(soften(a, 0.5) * np.array([1.03, 0.97, 0.74], np.float32), 0, 1), np.clip(r + 0.1, 0, 1), ao, soften(n, 0.5))
a, r, ao, n = tile("screen")
put("screen", soften(a, 0.25), soften(r, 0.3), soften(ao, 0.3), soften(n, 0.3))
# cream steel: the room's own enamel (its sheet's tile); metal: the same tile, grey and darker (painted steel)
a, r, ao, n = tile("steel")
put("steel", a, r, ao, n)
grey = a.mean(-1, keepdims=True) * np.array([0.52, 0.53, 0.55], np.float32)
put("metal", np.repeat(grey, 3, -1) if grey.shape[-1] == 1 else grey, np.clip(r - 0.1, 0, 1), ao, n)


def canvas(name, draw, rough):
    """Cell `name` painted by `draw(image, drawing)` at twice its size (then halved: smooth edges), flat normal."""
    x, y, w, h = CELLS[name]
    im = Image.new("RGB", (w * 2, h * 2)); dr = ImageDraw.Draw(im)
    draw(im, dr)
    a = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255.0
    put(name, a, np.full((h, w), rough, np.float32), np.ones((h, w), np.float32), np.tile(np.array([0.5, 0.5, 1.0], np.float32), (h, w, 1)))


def plot(im, dr):
    """The perspex plotting board: dark navy, a fine grid, sector boundaries in white grease pencil, three-letter codes,
    red and orange pins in clusters (the York room's board, by eye: no real map)."""
    W, H = im.size; rnd = random.Random(1985)
    dr.rectangle((0, 0, W, H), fill=(16, 26, 46))
    for k in range(0, W, 32):
        dr.line((k, 0, k, H), fill=(34, 56, 88), width=1)
    for k in range(0, H, 32):
        dr.line((0, k, W, k), fill=(34, 56, 88), width=1)
    for k in range(0, W, 128):
        dr.line((k, 0, k, H), fill=(52, 84, 122), width=2)
    pts = [(rnd.randint(60, W - 60), rnd.randint(60, H - 60)) for _ in range(14)]
    for a_ in pts:
        for b_ in sorted(pts, key=lambda q: (q[0] - a_[0]) ** 2 + (q[1] - a_[1]) ** 2)[1:3]:
            dr.line((*a_, *b_), fill=(196, 206, 214), width=4)
    f = FONT("arialbd.ttf", 34)
    for _ in range(16):
        code = "".join(rnd.choice("ABCDEFGHKLMNPRSTVWY") for _ in range(3))
        dr.text((rnd.randint(20, W - 100), rnd.randint(20, H - 50)), code, fill=(150, 168, 190), font=f)
    for _ in range(5):
        cx, cy = rnd.randint(80, W - 80), rnd.randint(80, H - 80)
        for _ in range(rnd.randint(3, 9)):
            px, py, c = cx + rnd.randint(-40, 40), cy + rnd.randint(-40, 40), rnd.choice([(200, 40, 30), (230, 110, 30)])
            dr.ellipse((px - 7, py - 7, px + 7, py + 7), fill=c)


def plate(letter):
    """A DISPLAY plate: white sans capitals on the red plate (its SINNON paint beneath), centred."""
    def draw(im, dr):
        W, H = im.size
        red = Image.open(os.path.join(ROOT, "sinnon", "red", "albedo.png")).convert("RGB").resize((W, H), Image.LANCZOS)
        im.paste(red)
        t, px = f"DISPLAY {letter}", int(H * 0.5)
        # (The largest letters that fit 86 % of the plate's width, as a sign-writer would set them.)
        while dr.textlength(t, font=FONT("arialbd.ttf", px)) > W * 0.86:
            px -= 2
        f = FONT("arialbd.ttf", px); bw = dr.textlength(t, font=f); top, bottom = f.getbbox(t)[1], f.getbbox(t)[3]
        dr.text(((W - bw) / 2, (H - (bottom - top)) / 2 - top), t, fill=(240, 236, 228), font=f)
    return draw


def wood(im, dr):
    """Brown cabinet veneer (York's mid teak, light enough to read under the dim working light): long wavy grain
    lines along the cell's width on a warm brown, a few darker streaks."""
    W, H = im.size; rnd = random.Random(42)
    dr.rectangle((0, 0, W, H), fill=(138, 88, 54))
    for _ in range(260):
        y0, amp, ph, c = rnd.uniform(0, H), rnd.uniform(2, 9), rnd.uniform(0, 6.3), rnd.randint(-22, 18)
        pts = [(x, y0 + amp * np.sin(x / rnd.uniform(60, 160) + ph)) for x in range(0, W + 8, 8)]
        dr.line(pts, fill=(138 + c, 88 + c // 2, 54 + c // 3), width=rnd.choice((1, 2, 2, 3)))


def paper(seed, tint=(232, 228, 214)):
    """A typed form: off-white (or `tint`) paper, a ruled table, typewritten rows (Courier), a heading."""
    def draw(im, dr):
        W, H = im.size; rnd = random.Random(seed)
        dr.rectangle((0, 0, W, H), fill=tint)
        f, fh = FONT("cour.ttf", 18), FONT("courbd.ttf", 24)
        dr.text((30, 26), {7: "FORM 1270  PLOT LOG", 11: "MOVEMENT SUMMARY", 13: "SECTOR STATE  RAG", 17: "AIRFIELD STATE"}.get(seed, "STATE BOARD  E"), fill=(40, 38, 34), font=fh)
        for k in range(18):
            yy = 70 + k * 23
            dr.line((24, yy, W - 24, yy), fill=(150, 146, 136), width=1)
            line = " ".join("".join(rnd.choice("0123456789ABCDEFGH") for _ in range(rnd.randint(2, 5))) for _ in range(rnd.randint(3, 6)))
            dr.text((30, yy + 2), line, fill=(46, 44, 40), font=f)
        for xx in (110, 260, 380):
            dr.line((xx, 66, xx, H - 40), fill=(150, 146, 136), width=1)
    return draw


def keypad(im, dr):
    """The owner's phone's keypad panel (2026-12-19; gen_ops_props.py PH_PANEL: the panel's and its keys' tops take this
    cell by their place on it): the dark panel, 6 x 5 keys as on his phone: the line keys L1, L2, L3, ICM and TRF; a
    column of red lamp windows; a column of dark keys (three blank, the bell, CONF); the cream 1-9, *, 0, #; and M, -
    and R dark along the front. Row 0 is the panel's front, at the cell's foot."""
    W, H = im.size
    dr.rectangle((0, 0, W, H), fill=(13, 13, 15))
    cols, rows, key, lamp = 6, 5, 0.0155, 0.0065                        # (PH_PANEL's)
    pw, ph = 0.122 / cols, 0.106 / rows                                # (its pitch, m: the panel's 0.122 x 0.106 m)
    labels = {(0, 4): "L1", (0, 3): "L2", (0, 2): "L3", (0, 1): "ICM", (0, 0): "TRF", (2, 1): "BELL", (2, 0): "CONF",
              (3, 0): "M", (4, 0): "-", (5, 0): "R"}
    digits = ["123", "456", "789", "*0#"]
    for col in range(cols):
        for row in range(rows):
            cx, cy = (col + 0.5) * W / cols, (1 - (row + 0.5) / rows) * H
            size = lamp if col == 1 else key
            hw, hh = size / pw / 2 * W / cols, size * 0.84 / ph / 2 * H / rows
            cream = col >= 3 and row >= 1
            if col == 1:                                                  # a red lamp window
                dr.rectangle((cx - hw, cy - hh, cx + hw, cy + hh), fill=(112, 16, 14))
                continue
            dr.rectangle((cx - hw, cy - hh, cx + hw, cy + hh), fill=(226, 214, 180) if cream else (22, 22, 25))
            t = digits[4 - row][col - 3] if cream else labels.get((col, row), "")
            if t:
                f = FONT("arialbd.ttf", 40 if cream else (18 if len(t) > 2 else 24))
                dr.text((cx - dr.textlength(t, font=f) / 2, cy - f.getbbox(t)[3] / 2 - 2), t, fill=(28, 28, 28) if cream else (210, 210, 205), font=f)


canvas("plot", plot, ROUGH["plot"])
canvas("plate_e", plate("E"), ROUGH["plate_e"]); canvas("plate_t", plate("T"), ROUGH["plate_t"])
canvas("paper_a", paper(7), ROUGH["paper_a"]); canvas("paper_b", paper(11), ROUGH["paper_b"])
canvas("keypad", keypad, ROUGH["keypad"])
canvas("wood", wood, ROUGH["wood"])
canvas("form_pink", paper(13, (236, 206, 204)), ROUGH["form_pink"]); canvas("form_white", paper(17), ROUGH["form_white"])
canvas("diffuser", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(238, 236, 228)), ROUGH["diffuser"])
# (The phones' glossy black: the cord, the keypad's panel and its dark keys, as in the owner's photo.)
canvas("gloss_black", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(13, 13, 15)), ROUGH["gloss_black"])
save = lambda a, name: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(ROOT, name))
save(albedo, "ops-props_albedo.png"); save(orm, "ops-props_orm.png"); save(normal, "ops-props_normal.png")
print("props atlas written", ROOT)
