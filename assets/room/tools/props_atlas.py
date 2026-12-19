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
import os, json, sys, random, math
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
    # (The dressing round, 2026-12-19: the room staffed and in use.)
    "tote": (1024, 512, 512, 512), "roster": (1536, 512, 256, 256), "clock": (1792, 512, 256, 256), "sign": (1536, 768, 512, 128),
    "telex": (1024, 1024, 256, 512), "red": (1280, 1024, 256, 256), "coat": (1536, 1024, 256, 256), "ceramic": (1792, 1024, 256, 256),
    "galv": (1280, 1280, 256, 256), "felt": (0, 1280, 512, 256),
    "coffee": (512, 1280, 128, 128), "brushed": (640, 1280, 128, 128), "ash": (768, 1280, 128, 128),
    "brass": (896, 1280, 128, 128), "shade_green": (896, 1408, 128, 128), "cork": (1536, 1536, 512, 384),
    "deck_panel": (1536, 1920, 512, 128), "mon_strip": (0, 1880, 512, 64), "mon_plate": (512, 1880, 192, 48), "recess": (704, 1880, 32, 32),
}
# The worn twins (gen_ops_props.py WEAR: a bevel's faces sample them).
WEAR = ("steel", "metal", "wood", "black", "green", "red", "beige", "orange", "galv", "brushed", "gloss_black", "ceramic")
CELLS.update({f"{n}_e": (128 * k, 1536, 128, 128) for k, n in enumerate(WEAR)})
# Each cell's roughness where it has no SINNON map (0..1) and how much of a SINNON tile's own contrast is kept.
ROUGH = {"plot": 0.12, "paper_a": 0.9, "paper_b": 0.9, "keypad": 0.45, "plate_e": 0.5, "plate_t": 0.5, "wood": 0.55,
         "form_pink": 0.9, "form_white": 0.9, "diffuser": 0.6,
         "gloss_black": 0.45, "tote": 0.45, "roster": 0.9, "clock": 0.4, "sign": 0.5, "telex": 0.9, "red": 0.35,
         "coat": 0.95, "ceramic": 0.25, "galv": 0.5}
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
put("metal", np.repeat(grey, 3, -1) if grey.shape[-1] == 1 else grey, np.clip(0.2 + (r - r.mean()) * 0.4, 0, 1), ao, n)   # (an enamel's sheen: the owner's notes, 2026-12-19)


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


# The typed forms' tables (the lead's notes, 2026-12-19: "plausible typed entries", "a coherent table"): each its
# heading, its columns (their left edges, in characters) and its rows, typed one to a ruled line; the rest of the
# ruled lines left blank.
FORMS = {
    7: ("FORM 1270  PLOT LOG", ((0, "TIME"), (6, "TRK"), (11, "POSN"), (18, "HT"), (22, "CRS"), (27, "SPD")),
        (("1402", "T041", "NB4520", "12", "090", "420"), ("1405", "T041", "NB5218", "12", "095", "420"),
         ("1407", "T043", "NC0612", "02", "270", "380"), ("1409", "X117", "NB3307", "30", "240", "510"),
         ("1411", "T041", "NB6015", "10", "100", "440"), ("1413", "T043", "NB9809", "02", "265", "380"),
         ("1414", "X117", "NB1902", "28", "250", "500"), ("1416", "F202", "NA8830", "05", "045", "300"),
         ("1418", "T041", "NB6811", "10", "105", "440"))),
    11: ("MOVEMENT SUMMARY", ((0, "TIME"), (6, "C/S"), (14, "FROM"), (20, "TO"), (26, "TASK")),
         (("0715", "HOG 01", "SEM", "PT A", "CAS"), ("0715", "HOG 02", "SEM", "PT A", "CAS"),
          ("0740", "WSL 11", "SPG", "GEI", "SEAD"), ("0805", "HOG 03", "SEM", "RHN", "CAS"),
          ("0830", "BTL 21", "BRG", "FUL", "RECCE"), ("0910", "HOG 01", "PT A", "SEM", "RTB"),
          ("0925", "WSL 12", "SPG", "GEI", "SEAD"), ("0950", "HOG 04", "SEM", "PT A", "CAS"))),
    13: ("SECTOR STATE  RAG", ((0, "SECT"), (7, "RAG"), (13, "TIME"), (19, "REMARKS")),
         (("N1", "G", "0900", "QUIET"), ("N2", "A", "0915", "ARMR MOVG"), ("C1", "R", "0920", "SA-8 ACTIVE"),
          ("C2", "A", "0925", "ZSU SEEN"), ("S1", "G", "0930", "QUIET"), ("S2", "R", "0940", "BDR CROSSED"),
          ("E1", "A", "0945", "BRIDGE HELD"))),
    17: ("AIRFIELD STATE", ((0, "STN"), (4, "A/C"), (12, "TYPE"), (19, "STATE"), (26, "ETR")),
         (("1", "HOG 01", "A-10A", "READY", "-"), ("2", "HOG 02", "A-10A", "U/S", "1600"),
          ("3", "HOG 03", "A-10A", "AIRB", "-"), ("4", "HOG 04", "A-10A", "READY", "-"),
          ("5", "WSL 11", "F-4G", "AIRB", "-"), ("6", "WSL 12", "F-4G", "REARM", "1015"),
          ("7", "BTL 21", "OV-10A", "READY", "-"), ("8", "BTL 22", "OV-10A", "U/S", "1830"),
          ("9", "HOG 05", "A-10A", "REFUEL", "0955"))),
}


# The corkboard's typed sheets' lines (plausible signal text, the lead's notes of 2026-12-19: no random strings).
CORK_LINES = ("1. SITUATION. ENEMY ARMR", "MOVG W FROM GEISA AREA.", "2. FRIENDLY. 11 ACR HOLDS", "PT ALPHA. A-10 ON CALL.",
              "3. TGTS. BRIDGE NB5218", "SA-8 BTY NB6015 (EST)", "ZSU-23-4 X2 NB4520", "4. WX. VIS 8KM CLD 2500",
              "BASE 1200 FT. WIND 270/15", "5. ACTION. TOT 0915Z", "HOG 01-04 CAS PT ALPHA", "WSL 11-12 SEAD GEISA",
              "6. BDA REQD BY 1100Z", "AUTH: SOC/OPS 2", "DTG 140600Z DEC 85", "RECCE BTL 21 FULDA GAP",
              "NIL FURTHER", "ACK REQD", "COPY TO: WG CDR OPS", "READ AND SIGN")


def paper(seed, tint=(232, 228, 214)):
    """A typed form: off-white (or `tint`) paper, its heading, a ruled table of FORMS[seed]'s columns, typewritten
    rows (Courier), each on its ruled line, a little off true as a typewriter leaves them."""
    def draw(im, dr):
        W, H = im.size; rnd = random.Random(seed)
        head, cols, rows = FORMS[seed]
        dr.rectangle((0, 0, W, H), fill=tint)
        f, fb, fh = FONT("cour.ttf", 19), FONT("courbd.ttf", 19), FONT("courbd.ttf", 26)
        cw = f.getlength("M"); x0, top, step = 34, 92, 26
        ink, rule = (40, 38, 34), (150, 146, 136)
        dr.text((x0, 34), head, fill=ink, font=fh)
        n = (H - 40 - top) // step
        for k in range(n + 1):
            dr.line((x0 - 8, top + k * step, W - 26, top + k * step), fill=rule, width=1)
        for c, _ in cols[1:]:
            xx = x0 + c * cw - 6
            dr.line((xx, top - step, xx, top + n * step), fill=rule, width=1)
        dr.line((x0 - 8, top - step, W - 26, top - step), fill=rule, width=2)
        for c, t in cols:
            dr.text((x0 + c * cw, top - step + 3), t, fill=ink, font=fb)
        for k, row in enumerate(rows):
            dx, dy = rnd.uniform(-1.5, 1.5), rnd.uniform(-1, 1)
            for (c, _), t in zip(cols, row):
                dr.text((x0 + c * cw + dx, top + k * step + 3 + dy), t, fill=(46, 44, 40), font=f)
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


def tote(im, dr):
    """The status board as a slate blackboard (the owner's AAA notes, 2026-12-19: "a real framed slate ... chalk
    ghosting from old erasures, real hand-chalked columns and entries"): dark slate, the ghosts of wiped words and the
    duster's swirls, columns ruled by hand in chalk, a heading and the morning's rows chalked in, in white, a little
    yellow and one red; the chalk broken by the slate's grain."""
    from PIL import ImageChops
    W, H = im.size; rnd = random.Random(11); rs = np.random.default_rng(11)
    slate = np.clip(np.stack([34 + rs.normal(0, 3, (H, W)), 40 + rs.normal(0, 3, (H, W)), 38 + rs.normal(0, 3, (H, W))], -1), 0, 255)
    base = Image.fromarray(slate.astype(np.uint8))
    hand = lambda px: FONT("Inkfree.ttf", px)
    ghost = Image.new("L", (W, H), 0); gd = ImageDraw.Draw(ghost)              # the old erasures: swirls and wiped words
    for _ in range(14):
        cx, cy, rx, ry = rnd.randint(0, W), rnd.randint(0, H), rnd.randint(60, 220), rnd.randint(25, 80)
        gd.arc((cx - rx, cy - ry, cx + rx, cy + ry), rnd.randint(0, 180), rnd.randint(200, 360), fill=rnd.randint(18, 34), width=rnd.randint(18, 40))
    for _ in range(16):
        gd.text((rnd.randint(0, W - 200), rnd.randint(60, H - 60)), rnd.choice(["READY", "1340", "HOLD", "U/S", "TASKED", "2 x A-10", "WX"]), fill=rnd.randint(20, 40), font=hand(rnd.randint(40, 70)))
    ghost = ghost.filter(ImageFilter.GaussianBlur(5))
    chalk = Image.new("L", (W, H), 0); cd = ImageDraw.Draw(chalk); tint = Image.new("RGB", (W, H), (236, 234, 226)); td = ImageDraw.Draw(tint)
    cols = [0, 0.115, 0.3, 0.535, 0.67, 1.0]; head = ["STN", "A/C", "STATE", "ETA", "REMARKS"]
    top, step = 0.125 * H, (H - 0.125 * H - 12) / 10
    def wobbly(x0, y0, x1, y1, w):
        pts = [(x0 + (x1 - x0) * k / 12 + rnd.uniform(-2, 2), y0 + (y1 - y0) * k / 12 + rnd.uniform(-2, 2)) for k in range(13)]
        cd.line(pts, fill=230, width=w, joint="curve")
    for c in cols[1:-1]:
        wobbly(c * W, 12, c * W + rnd.uniform(-6, 6), H - 14, 5)
    wobbly(10, top, W - 10, top + rnd.uniform(-4, 4), 6)
    for k in range(1, 10):
        wobbly(10, top + k * step, W - 10, top + k * step + rnd.uniform(-3, 3), 2)
    for c, t in zip(cols, head):
        cd.text((c * W + 12, 22), t, fill=245, font=hand(44))
    rows = [("1", "HOG x2", "AIRBORNE", "1412", "TASKED BDR", (240, 236, 220)), ("2", "LIGHT", "READY", "1430", "", (240, 236, 220)),
            ("3", "VIPER", "ARMING", "1445", "AWAIT WX", (236, 206, 92)), ("4", "HEAVY", "READY", "", "PT ALPHA", (240, 236, 220)),
            ("5", "COBRA", "U/S", "", "SPARES", (222, 92, 74)), ("6", "HAWK", "RECCE", "1510", "PHOTOS > INT", (240, 236, 220))]
    for k, (*cells, col) in enumerate(rows):
        y = top + k * step + 12
        for c, t in zip(cols, cells):
            if t:
                xy = (c * W + 16 + rnd.randint(-4, 4), y + rnd.randint(-4, 4))
                cd.text(xy, t, fill=rnd.randint(215, 245), font=hand(40))
                td.text(xy, t, fill=col, font=hand(40))
    grain = Image.fromarray((rs.random((H, W)) > 0.3).astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(0.6))
    chalk = ImageChops.multiply(chalk, grain).filter(ImageFilter.GaussianBlur(0.7))
    out = Image.composite(Image.new("RGB", (W, H), (200, 202, 196)), base, ghost)
    out = Image.composite(tint, out, chalk)
    im.paste(out)


def roster(im, dr):
    """The duty roster: a typed sheet, DUTY ROSTER, the watch's names and times."""
    W, H = im.size; rnd = random.Random(5)
    dr.rectangle((0, 0, W, H), fill=(234, 230, 216))
    dr.text((W * 0.2, 24), "DUTY ROSTER", fill=(30, 30, 28), font=FONT("courbd.ttf", 38))
    f = FONT("cour.ttf", 22)
    for k in range(14):
        y = 90 + k * 28
        dr.line((24, y + 26, W - 24, y + 26), fill=(160, 156, 146), width=1)
        dr.text((30, y), f"{rnd.choice(['FLT LT', 'SGT', 'CPL', 'SAC', 'FG OFF'])} {rnd.choice(['HARRIS', 'MOORE', 'KHAN', 'WEBB', 'DAVIES', 'SHAW', 'PRICE'])}", fill=(40, 40, 36), font=f)
        dr.text((W * 0.66, y), f"{rnd.choice(['0600', '1400', '2200'])}-{rnd.choice(['1400', '2200', '0600'])}", fill=(40, 40, 36), font=f)


def sign(im, dr):
    """SMOKING STRICTLY PROHIBITED: red capitals on a white enamel plate, as in the York photo."""
    W, H = im.size
    dr.rectangle((0, 0, W, H), fill=(236, 234, 228)); dr.rectangle((6, 6, W - 6, H - 6), outline=(170, 30, 26), width=6)
    f = FONT("arialbd.ttf", 64)
    for t, y in (("SMOKING", 0.12), ("STRICTLY PROHIBITED", 0.55)):
        px_ = 64 if t == "SMOKING" else 50
        f = FONT("arialbd.ttf", px_)
        dr.text(((W - dr.textlength(t, font=f)) / 2, y * H), t, fill=(178, 30, 26), font=f)


def clock(im, dr):
    """The wall clock's dial (Zulu): white, black minute ticks, hour bars and numerals, ZULU under 12."""
    W, H = im.size; c = W / 2
    dr.ellipse((0, 0, W, H), fill=(238, 236, 230))
    for k in range(60):
        a = math.radians(k * 6); r0 = c * (0.84 if k % 5 else 0.76)
        dr.line((c + r0 * math.sin(a), c - r0 * math.cos(a), c + c * 0.92 * math.sin(a), c - c * 0.92 * math.cos(a)), fill=(20, 20, 20), width=8 if k % 5 == 0 else 3)
    f = FONT("arialbd.ttf", 52)
    for h in range(1, 13):
        a = math.radians(h * 30); r = c * 0.62; t = str(h)
        dr.text((c + r * math.sin(a) - dr.textlength(t, font=f) / 2, c - r * math.cos(a) - 30), t, fill=(20, 20, 20), font=f)
    fz = FONT("arialbd.ttf", 30)
    dr.text((c - dr.textlength("ZULU", font=fz) / 2, c * 0.55), "ZULU", fill=(170, 30, 26), font=fz)


def telex(im, dr):
    """The teleprinter's paper: off-white, typed upper-case signal lines (a 1985 signal's look, nothing real)."""
    W, H = im.size; rnd = random.Random(1985)
    dr.rectangle((0, 0, W, H), fill=(232, 228, 210))
    f = FONT("cour.ttf", 24)
    words = ["ZZ", "FM", "RAF", "TO", "OPS", "SECRET", "FLASH", "TASK", "BORDER", "GRID", "TOT", "WILCO", "ACK", "STATUS", "REF"]
    for k in range(int(H / 30)):
        dr.text((16, 10 + k * 30), " ".join(rnd.choice(words) for _ in range(rnd.randint(2, 6))) + " " + str(rnd.randint(10, 99)) + str(rnd.randint(1000, 2359)), fill=(36, 36, 40), font=f)


canvas("tote", tote, ROUGH["tote"]); canvas("roster", roster, ROUGH["roster"]); canvas("sign", sign, ROUGH["sign"])
canvas("clock", clock, ROUGH["clock"]); canvas("telex", telex, ROUGH["telex"])
canvas("red", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(150, 24, 22)), ROUGH["red"])
canvas("ceramic", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(232, 228, 218)), ROUGH["ceramic"])
a, r, ao, n = tile("green", "coat")                                       # (the coat: the office chair's cloth, an olive drab)
put("coat", np.clip(a * np.array([1.05, 0.95, 0.62], np.float32) + np.array([0.06, 0.05, 0.0], np.float32), 0, 1), r, ao, n)
a, r, ao, n = tile("steel", "galv")                                       # (galvanised duct steel: the cream steel greyed)
put("galv", np.repeat(a.mean(-1, keepdims=True), 3, -1) * 0.85, r * 0.8, ao, n)
# The board's felt (the owner, 2026-12-19): the chairs' cloth tile made a navy felt, matt (its light is the wash
# behind the board: roomLiveLights.ts); the cell spans the whole cloth (its UVs its bounds).
a, r, ao, n = tile("green", "felt")
lum = a.mean(-1, keepdims=True); lum = 0.6 + 0.4 * lum / max(1e-6, float(lum.mean()))
put("felt", np.clip(lum * np.array([0.055, 0.085, 0.21], np.float32), 0, 1), np.clip(r + 0.35, 0, 1), ao, soften(n, 0.6))
# The mug's coffee (glossy dark brown), the ashtray's brushed steel (a light grey, fine streaks round it) and its ash.
canvas("coffee", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(46, 26, 14)), 0.18)
rs = np.random.default_rng(1985)
x, y, w, h = CELLS["brushed"]
streak = np.repeat(rs.normal(0, 1, (h, 1)).astype(np.float32), w, 1) * 0.035 + rs.normal(0, 1, (h, w)).astype(np.float32) * 0.01
put("brushed", np.clip(0.75 + streak, 0, 1)[..., None] * np.array([1.0, 1.01, 1.04], np.float32), np.full((h, w), 0.32, np.float32),
    np.ones((h, w), np.float32), np.tile(np.array([0.5, 0.5, 1.0], np.float32), (h, w, 1)))
x, y, w, h = CELLS["ash"]
put("ash", np.clip(0.42 + rs.normal(0, 1, (h, w)).astype(np.float32) * 0.08, 0, 1)[..., None] * np.array([1.0, 0.98, 0.95], np.float32),
    np.full((h, w), 0.95, np.float32), np.ones((h, w), np.float32), np.tile(np.array([0.5, 0.5, 1.0], np.float32), (h, w, 1)))
def cork(im, dr):
    """The corkboard (the AAA pass, gap 8; ref3's boards): cork, dense with typed sheets pinned askew, a few
    black-and-white photographs, yellow notes, red and white pins, a strip of tape; nothing real, all 1985's look."""
    W, H = im.size; rnd = random.Random(1985)
    base = np.asarray(im, np.uint8).copy()
    n_ = np.array([rnd.random() for _ in range(W * H)], np.float32).reshape(H, W)
    cork_ = np.clip(np.stack([150 + 50 * n_, 104 + 38 * n_, 62 + 24 * n_], -1), 0, 255).astype(np.uint8)
    im.paste(Image.fromarray(cork_).filter(ImageFilter.GaussianBlur(1.2)))
    f = FONT("cour.ttf", 13); fb = FONT("courbd.ttf", 16)
    def sheet(cx, cy, w, h, ang, tint, lines=True, photo=False):
        sh = Image.new("RGBA", (w, h), tint + (255,)); d = ImageDraw.Draw(sh)
        if photo:
            ph = Image.new("L", (w - 16, h - 30)); pd = ImageDraw.Draw(ph)
            for _ in range(40):
                x0, y0 = rnd.randint(0, w), rnd.randint(0, h); g = rnd.randint(40, 200)
                pd.rectangle((x0, y0, x0 + rnd.randint(6, 60), y0 + rnd.randint(4, 30)), fill=g)
            sh.paste(Image.merge("RGBA", (ph, ph, ph, Image.new("L", ph.size, 255))).filter(ImageFilter.GaussianBlur(1.5)), (8, 8))
        elif lines:
            d.text((10, 8), rnd.choice(["SECRET  UK EYES", "SITREP 0600Z", "TASKING  RECCE", "AIR TASKING ORDER", "INTSUM 14/85", "BDA  GEISA"]), fill=(30, 28, 26), font=fb)
            for k in range(int((h - 40) / 15)):
                d.text((10, 32 + k * 15), CORK_LINES[rnd.randrange(len(CORK_LINES))], fill=(48, 46, 42), font=f)
        sh = sh.rotate(ang, expand=True, resample=Image.BICUBIC)
        shadow = Image.new("RGBA", sh.size, (0, 0, 0, 0)); shadow.putalpha(sh.getchannel("A").point(lambda v: int(v * 0.45)))
        im.paste((20, 14, 8), (int(cx - sh.width / 2 + 5), int(cy - sh.height / 2 + 6)), shadow.getchannel("A").filter(ImageFilter.GaussianBlur(4)))
        im.paste(sh, (int(cx - sh.width / 2), int(cy - sh.height / 2)), sh)
        pin = (int(cx + rnd.randint(-8, 8)), int(cy - h / 2 + 12)); col = rnd.choice([(200, 30, 26), (230, 230, 225), (40, 90, 170)])
        dr.ellipse((pin[0] - 7, pin[1] - 7, pin[0] + 7, pin[1] + 7), fill=col); dr.ellipse((pin[0] - 3, pin[1] - 5, pin[0] + 1, pin[1] - 1), fill=(255, 255, 255))
    dr = ImageDraw.Draw(im)
    for k in range(13):                                       # the typed sheets, layered
        sheet(rnd.randint(110, W - 110), rnd.randint(130, H - 130), rnd.randint(170, 230), rnd.randint(230, 300), rnd.uniform(-9, 9),
              rnd.choice([(236, 232, 220), (228, 224, 208), (240, 238, 232), (226, 216, 196)]))
    for k in range(4):                                        # photographs
        sheet(rnd.randint(140, W - 140), rnd.randint(140, H - 140), 200, 160, rnd.uniform(-12, 12), (238, 236, 230), photo=True)
    for k in range(6):                                        # yellow notes
        sheet(rnd.randint(80, W - 80), rnd.randint(80, H - 80), 90, 90, rnd.uniform(-15, 15), (238, 214, 92), lines=False)
    dr.rectangle((W * 0.62, H * 0.08, W * 0.7, H * 0.12), fill=(220, 214, 190))   # a strip of tape


canvas("cork", cork, 0.85)
def deck_panel(im, dr):
    """The video deck's faceplate (the owner's AAA notes, 2026-12-19): brushed silver, its maker's plate (nothing real),
    two VU meters with their needles, the tape counter's window, the transport keys' legends over where the keys stand
    (gen_ops_props.py DECK)."""
    W, H = im.size; rs = np.random.default_rng(3)
    a_ = np.clip(170 + np.repeat(rs.normal(0, 5, (H, 1)), W, 1) + rs.normal(0, 2, (H, W)), 0, 255)
    im.paste(Image.fromarray(np.stack([a_, a_ + 2, a_ + 5], -1).clip(0, 255).astype(np.uint8)))
    dr = ImageDraw.Draw(im); f, fb, fs = FONT("arialbd.ttf", 22), FONT("arialbd.ttf", 30), FONT("arial.ttf", 16)
    dr.text((24, 18), "ARGUS", fill=(20, 20, 22), font=fb); dr.text((24, 58), "VIDEOCASSETTE RECORDER  VR-2860", fill=(40, 40, 44), font=fs)
    dr.line((24, 86, 300, 86), fill=(60, 60, 64), width=2)
    for k, x in enumerate((330, 440)):                                             # the VU meters
        dr.rectangle((x, 26, x + 96, 106), fill=(232, 222, 190), outline=(30, 30, 30), width=3)
        dr.arc((x + 10, 46, x + 86, 130), 210, 330, fill=(30, 30, 30), width=2); dr.arc((x + 10, 46, x + 86, 130), 300, 330, fill=(200, 40, 30), width=4)
        ang = math.radians(240 + 35 * k); cx, cy = x + 48, 98
        dr.line((cx, cy, cx + 44 * math.cos(ang), cy + 44 * math.sin(ang)), fill=(20, 20, 20), width=2)
        dr.text((x + 34, 84), "VU", fill=(30, 30, 30), font=fs)
    dr.rectangle((560, 40, 680, 92), fill=(16, 16, 18))                             # the tape counter
    for k, dgt in enumerate("0427"):
        dr.rectangle((568 + k * 28, 46, 590 + k * 28, 86), fill=(236, 236, 230)); dr.text((571 + k * 28, 50), dgt, fill=(16, 16, 18), font=fb)
    fk = FONT("arialbd.ttf", 14)
    for k, lab in enumerate(("EJ", "REW", "PLAY", "FF", "STOP", "PAU", "REC")):   # the keys' legends (DECK keys: 44 px apart from 734)
        x = 734 + k * 44
        dr.text((x - dr.textlength(lab, font=fk) / 2, 22), lab, fill=(200, 30, 26) if lab == "REC" else (24, 24, 26), font=fk)


def mon_strip(im, dr):
    """The monitor's control strip's printed legends over its knobs and switches (gen_ops_props.py MON)."""
    W, H = im.size; dr.rectangle((0, 0, W, H), fill=(26, 26, 28)); fs = FONT("arial.ttf", 18)
    for x, lab in ((70, "POWER"), (250, "UNDERSCAN"), (380, "A/B"), (560, "PHASE"), (660, "CHROMA"), (760, "BRIGHT"), (880, "CONTRAST")):
        dr.text((x - dr.textlength(lab, font=fs) / 2, 8), lab, fill=(196, 196, 190), font=fs)


def mon_plate(im, dr):
    """The monitor's brand plate: a brushed badge, its maker and model (nothing real)."""
    W, H = im.size; dr.rectangle((0, 0, W, H), fill=(184, 186, 190)); dr.rectangle((2, 2, W - 3, H - 3), outline=(90, 90, 96), width=2)
    dr.text((14, 12), "ARGUS", fill=(18, 18, 20), font=FONT("arialbd.ttf", 34)); dr.text((170, 22), "PM-1440", fill=(40, 40, 44), font=FONT("arial.ttf", 22))


canvas("recess", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(196, 192, 182)), 0.6)  # a socket's shadowed recess
canvas("deck_panel", deck_panel, 0.35); canvas("mon_strip", mon_strip, 0.5); canvas("mon_plate", mon_plate, 0.3)
# The desk lamp's brass and its green glass shade (the AAA pass, gap 3).
canvas("brass", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(204, 162, 88)), 0.3)
canvas("shade_green", lambda im, dr: dr.rectangle((0, 0, *im.size), fill=(18, 92, 52)), 0.12)
# The AAA pass (2026-12-19, the audit's gap 6): directed wear, never blotches (the owner read low-frequency mottling as
# mould). Each worn twin is its cell at an edge: painted steel chipped to bare metal in small flecks, varnish worn pale
# and matt on wood, plastic and board scuffed lighter and rougher; the steel and wood cells get a darker scuffed band
# at their foot (a floor-standing prop's kick height: the cells span each prop's height); and every cell a fine
# roughness grain, a texel or two across.
from PIL import ImageFilter as _F
rw = np.random.default_rng(1985)


def fine(h, w, px):
    """Fine noise, 0..1, its grain `px` texels across."""
    im = Image.fromarray((rw.random((h, w)) * 255).astype(np.uint8)).filter(_F.GaussianBlur(px))
    a_ = np.asarray(im, np.float32) / 255.0
    return (a_ - a_.min()) / max(1e-6, a_.max() - a_.min())


PAINT = {"steel", "metal", "green", "red", "orange", "galv"}
for n in WEAR:
    x, y, w, h = CELLS[n]; ex, ey, ew, eh = CELLS[f"{n}_e"]
    a_ = np.asarray(Image.fromarray((albedo[y:y + h, x:x + w] * 255).astype(np.uint8)).resize((ew, eh), Image.LANCZOS), np.float32) / 255.0
    r_ = np.asarray(Image.fromarray((orm[y:y + h, x:x + w, 1] * 255).astype(np.uint8)).resize((ew, eh), Image.LANCZOS), np.float32) / 255.0
    chip = (fine(eh, ew, 1.2) > (0.72 if n in PAINT else 0.78)).astype(np.float32)[..., None]
    if n in PAINT:                                          # chipped paint: flecks of bare steel, the rest worn lighter
        bare = np.array([0.5, 0.5, 0.52], np.float32)
        a_ = a_ * (1 - chip) * 1.12 + bare * chip; r_ = r_ * (1 - chip[..., 0]) + 0.35 * chip[..., 0]
        orm[ey:ey + eh, ex:ex + ew, 2] = chip[..., 0]       # (the flecks are bare steel: metal)
    elif n == "wood":                                       # varnish worn: paler, matt
        a_ = a_ * 0.75 + np.array([0.62, 0.5, 0.38], np.float32) * 0.25 + chip * 0.05; r_ = np.clip(r_ + 0.25, 0, 1)
    else:                                                   # plastic, board, ceramic: scuffed lighter, rougher
        a_ = a_ * 1.1 + chip * 0.08; r_ = np.clip(r_ + 0.15 + chip[..., 0] * 0.1, 0, 1)
    albedo[ey:ey + eh, ex:ex + ew] = np.clip(a_, 0, 1); orm[ey:ey + eh, ex:ex + ew, 1] = np.clip(r_, 0, 1); orm[ey:ey + eh, ex:ex + ew, 0] = 1
    normal[ey:ey + eh, ex:ex + ew] = np.array([0.5, 0.5, 1.0], np.float32)
# Metalness (the ORM's blue; the room has reflections since 2026-12-19, the lead: "the chrome handles, label holders,
# brass lamp and bare-steel chips reflect like plastic"): the bare-metal cells whole and their worn twins, the painted
# cells' chips (above); everything painted, printed or plastic stays 0.
for n in ("brushed", "brass", "galv", "brushed_e", "galv_e"):
    x, y, w, h = CELLS[n]; orm[y:y + h, x:x + w, 2] = 1.0
for n in ("steel", "metal", "wood", "galv"):                # the kick band: the cell's lowest eighth, scuffed darker
    x, y, w, h = CELLS[n]; b = h // 8
    streak = fine(b, w, 0.8) * np.linspace(1, 0, b, dtype=np.float32)[::-1, None]
    albedo[y + h - b:y + h, x:x + w] *= (1 - 0.12 * streak)[..., None]; orm[y + h - b:y + h, x:x + w, 1] = np.clip(orm[y + h - b:y + h, x:x + w, 1] + 0.1 * streak, 0, 1)
for n, (x, y, w, h) in CELLS.items():                        # a fine roughness grain on every cell
    if n.endswith("_e") or n in ("plot", "tote", "felt"):
        continue
    orm[y:y + h, x:x + w, 1] = np.clip(orm[y:y + h, x:x + w, 1] + (fine(h, w, 0.7) - 0.5) * 0.1, 0, 1)
# The labels (the owner, 2026-12-19: "the filing cabinets and folders have labels with nothing written on"): each its
# own small cell of real period text, typed or lettered, in a sheet along the atlas's foot; their places written to
# prop_labels.json for gen_ops_props.py (one list, read by both). `|` breaks a line.
LABELS = [
    # the filing cabinets' drawers (two cabinets, four drawers each)
    ("drawer_a0", "OPORD 1985|A - F", 128, 56), ("drawer_a1", "SIGINT|INTERCEPTS", 128, 56),
    ("drawer_a2", "LOGISTICS|POL", 128, 56), ("drawer_a3", "MAPS|1:50 000", 128, 56),
    ("drawer_b0", "PERSONNEL|RESTRICTED", 128, 56), ("drawer_b1", "SITREPS|1984", 128, 56),
    ("drawer_b2", "NBC|WARNING", 128, 56), ("drawer_b3", "CRYPTO|KEYLISTS", 128, 56),
    # the hanging folders' tabs
    ("tab0", "OPS 1", 64, 28), ("tab1", "INT", 64, 28), ("tab2", "LOG", 64, 28), ("tab3", "COMMS", 64, 28), ("tab4", "MET", 64, 28),
    ("tab5", "OPS 2", 64, 28), ("tab6", "NBC", 64, 28), ("tab7", "ENG", 64, 28), ("tab8", "ADMIN", 64, 28),
    # the binders' spines (German and NATO), and the one lying flat
    ("spine0", "VS-NfD|OPLAN|33001", 64, 152), ("spine1", "LAGE|OST|1985", 64, 152), ("spine2", "FERN-|MELDE|VERB.", 64, 152),
    ("spine3", "NATO|STANAG|2019", 64, 152), ("spine_flat", "ALARMPLAN  GEISA", 160, 40),
]
lab_at, lx, ly, row_h = {}, 0, 1664, 0
for name, text, w, h in LABELS:
    if lx + w > 1536:
        lx, ly, row_h = 0, ly + row_h, 0
    lab_at[name] = (lx, ly, w, h); lx += w; row_h = max(row_h, h)
CELLS.update(lab_at)
json.dump({"about": "the props' label cells (props_atlas.py LABELS: x, y, w, h in the 2048 atlas), read by gen_ops_props.py",
           "cells": lab_at}, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "prop_labels.json"), "w"), indent=1)


def label(text, typed=True):
    """A label card: off-white, a thin border, `text` (lines at `|`) in bold typewriter capitals, as large as fits."""
    def draw(im, dr):
        W, H = im.size; lines = text.split("|")
        dr.rectangle((0, 0, W, H), fill=(236, 230, 212)); dr.rectangle((3, 3, W - 4, H - 4), outline=(120, 112, 96), width=2)
        size = 80
        while size > 8:
            f = FONT("courbd.ttf" if typed else "arialbd.ttf", size)
            ws = [dr.textbbox((0, 0), ln, font=f) for ln in lines]
            if max(b[2] - b[0] for b in ws) < W - 16 and sum(b[3] - b[1] for b in ws) + 6 * (len(lines) - 1) < H - 12:
                break
            size -= 2
        total = sum(b[3] - b[1] for b in ws) + 6 * (len(lines) - 1); y = (H - total) / 2
        for ln, b in zip(lines, ws):
            dr.text(((W - (b[2] - b[0])) / 2 - b[0], y - b[1]), ln, fill=(28, 26, 24), font=f); y += b[3] - b[1] + 6
    return draw


for name, text, w, h in LABELS:
    canvas(name, label(text), 0.85)
save = lambda a, name: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(ROOT, name))
save(albedo, "ops-props_albedo.png"); save(orm, "ops-props_orm.png"); save(normal, "ops-props_normal.png")
print("props atlas written", ROOT)
