"""The strike game's landmark (a video game: 1985, Geisa): the parish church St. Philippus und Jakobus's texture
atlas, built from CC0 sets. Made again with ../README.md.

    python assets/landmarks/geisa-church/tools/build_atlas.py <folder of the CC0 sets> <out dir>

As the house trim sheet (assets/houses), one 2048 sheet in two parts:
- strips across the full width at 64 texels a metre, each tiling left to right and repeating upward: the walls'
  sandstone rubble, the red sandstone ashlar of the buttresses, corners and dressings, the slate of the roofs, a finer
  slate for the tower's cap, the plinth, the eaves' cornice and the tower's balustrade;
- openings at 100 texels a metre, each painted over its own wall so its rectangle can lie on the wall: the nave's and
  choir's pointed windows (leaded glass, a mullion, simple tracery), a small window, the south portal, the tower's twin
  louvred openings, and the half-timbered octagonal clock storey's faces (with a clock and without).
Writes church_albedo.png (sRGB), church_normal.png (OpenGL), church_orm.png (occlusion, roughness, metalness 0) and
church_atlas.json (u, v from the top-left as glTF reads uvs; sizes in metres).
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
W, PX, OPX = 2048, 64, 100


def find(folder, *keys):
    d = os.path.join(SRC, folder)
    for k in keys:
        for f in os.listdir(d):
            if k.lower() in f.lower():
                return os.path.join(d, f)
    return None


def load(folder, c="_Color", n="_NormalGL", r="_Roughness", a="_AmbientOcclusion"):
    ci = Image.open(find(folder, c)).convert("RGB"); size = ci.size
    ni, ri, ai = find(folder, n), find(folder, r), find(folder, a)
    return {"c": ci, "n": Image.open(ni).convert("RGB").resize(size) if ni else Image.new("RGB", size, (128, 128, 255)),
            "r": Image.open(ri).convert("L").resize(size) if ri else Image.new("L", size, 220),
            "a": Image.open(ai).convert("L").resize(size) if ai else Image.new("L", size, 255)}


def tint(img, rgb):
    x = np.asarray(img).astype(np.float32)
    return Image.fromarray(np.uint8(np.clip(x * (np.array(rgb, np.float32) / x.reshape(-1, 3).mean(axis=0)), 0, 255)))


def strip(m, period_m, height_m, period_up=None):
    """As the trim sheet's: the tile `period_m` across (and `period_up` up), a whole number across the sheet."""
    p, pu = round(period_m * PX), round((period_up or period_m) * PX)
    n, h = max(1, round(W / p)), round(height_m * PX)
    out = {}
    for k, im in m.items():
        t = im.resize((p, pu), Image.LANCZOS)
        big = Image.new(t.mode, (p * n, pu * math.ceil(h / pu)))
        for i in range(n):
            for j in range(math.ceil(h / pu)):
                big.paste(t, (i * p, j * pu))
        out[k] = big.crop((0, 0, p * n, h)).resize((W, h), Image.LANCZOS)
    return out, n * period_m


def height_normal(h, strength=3.0):
    a = np.asarray(h).astype(np.float32) / 255
    dx = np.roll(a, -1, 1) - np.roll(a, 1, 1); dy = np.roll(a, -1, 0) - np.roll(a, 1, 0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(a)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return Image.fromarray(np.uint8(np.dstack([(nx / l + 1) * 127.5, (ny / l + 1) * 127.5, (nz / l + 1) * 127.5])))


albedo = Image.new("RGB", (W, W), (128, 128, 128)); normal = Image.new("RGB", (W, W), (128, 128, 255))
orm = Image.new("RGB", (W, W), (255, 220, 0))
spec = {"about": "Geisa's parish church's atlas (a video game: 1985). u and v are fractions of the sheet from its "
                 "top-left corner, as glTF reads uvs. Strips tile left to right (u = metres / tileWidthMetres) and "
                 "repeat upward every repeatMetres; openings are single rectangles, their sizes in metres.",
        "size": [W, W], "pxPerMetre": PX, "openingPxPerMetre": OPX, "strips": [], "openings": []}
y = 0
regions = []                   # each strip's and opening's rectangle and repeat, for the weathering masks


def put(name, s, tw, h_m, rep_m, note):
    global y
    h = s["c"].size[1]
    albedo.paste(s["c"], (0, y)); normal.paste(s["n"], (0, y))
    orm.paste(Image.merge("RGB", (s["a"], s["r"], Image.new("L", (W, h), 0))), (0, y))
    spec["strips"].append({"name": name, "v0": y / W, "v1": (y + h) / W, "heightMetres": h_m, "tileWidthMetres": round(tw, 4),
                           "repeatMetres": rep_m, "note": note})
    regions.append(("strip", name, 0, y, W, h, round(rep_m * PX)))
    y += h


rubble = load("Bricks084_1K-JPG"); rubble["c"] = tint(rubble["c"], (138, 120, 96))
RUB, _ = strip(rubble, 3.0, 3.0)                  # stones 20 to 40 cm, as the photos show
put("rubble", RUB, _, 3.0, 3.0, "the walls' sandstone rubble, ochre-brown")
ph = "PH_large_sandstone_blocks_01"
ashlar = {"c": tint(Image.open(find(ph, "diff")).convert("RGB"), (146, 124, 106)), "n": Image.open(find(ph, "nor_gl")).convert("RGB"),
          "r": Image.open(find(ph, "rough")).convert("L"), "a": Image.open(find(ph, "_ao_")).convert("L")}
ASH, tw = strip(ashlar, 1.5, 3.0)
put("ashlar", ASH, tw, 3.0, 1.5, "red sandstone ashlar: buttresses, corners, dressings")
slate = load("RoofingTiles001_1K-JPG")
# the village's slate, as the house trim sheet's (assets/houses: the same source and tone), so the church sits in the
# village's palette; its contrast a little lowered, as the photos' roof is evener than a barn's
slate["c"] = tint(Image.blend(slate["c"], Image.new("RGB", slate["c"].size, tuple(int(v) for v in np.asarray(slate["c"]).reshape(-1, 3).mean(axis=0))), 0.35), (78, 82, 88))
s, tw = strip(slate, 3.0, 3.0)
put("slate", s, tw, 3.0, 3.0, "the roofs' slate, a row 19 cm")
cap = dict(slate); cap["c"] = tint(slate["c"], (58, 62, 66))
s, tw = strip(cap, 1.0, 2.0)
put("slate_fine", s, tw, 2.0, 1.0, "the tower cap's finer slate")
s, tw = strip({k: (v if k != "c" else tint(v, (120, 92, 80))) for k, v in ashlar.items()}, 1.0, 1.0)
put("plinth", s, tw, 1.0, 1.0, "the plinth: darker red ashlar")
# the eaves' cornice: a moulded stone band, 0.5 m, lit from above
h = 32; cc = ASH["c"].crop((0, 0, W, h)); hh = Image.new("L", (W, h)); d = ImageDraw.Draw(hh)
for yy in range(h):
    d.line((0, yy, W, yy), fill=int(127 + 120 * math.cos(math.pi * yy / h * 1.5)))
put("cornice", {"c": cc, "n": height_normal(hh, 4), "r": Image.new("L", (W, h), 200), "a": Image.new("L", (W, h), 230)}, W / PX, 0.5, 0.5,
    "the eaves' moulded stone cornice")
# the tower's balustrade: light sandstone posts and rails, its piercings dark (painted on solid stone)
h = 64; bc = tint(ASH["c"].crop((0, 0, W, h)), (200, 186, 166)); bd = ImageDraw.Draw(bc); bh = Image.new("L", (W, h), 180); bhd = ImageDraw.Draw(bh)
pitch = int(0.5 * PX)
for x in range(0, W, pitch):                                         # a pierced quatrefoil band between rails
    cx, cy, r = x + pitch // 2, h // 2, pitch * 0.32
    for dx, dy in ((0, -r * 0.5), (0, r * 0.5), (-r * 0.5, 0), (r * 0.5, 0)):
        bd.ellipse((cx + dx - r * 0.55, cy + dy - r * 0.55, cx + dx + r * 0.55, cy + dy + r * 0.55), fill=(52, 46, 40))
        bhd.ellipse((cx + dx - r * 0.55, cy + dy - r * 0.55, cx + dx + r * 0.55, cy + dy + r * 0.55), fill=60)
bd.rectangle((0, 0, W, 8), fill=(206, 192, 172)); bd.rectangle((0, h - 8, W, h), fill=(196, 182, 162))
put("balustrade", {"c": bc, "n": height_normal(bh.filter(ImageFilter.GaussianBlur(1)), 4), "r": Image.new("L", (W, h), 210), "a": Image.new("L", (W, h), 235)},
    W / PX, 1.0, 1.0, "the tower's pierced sandstone balustrade")

# ---- the openings
oy, ox = y + 8, 8
row_h = 0


def opening(name, w_m, h_m, paint, note):
    """Paints an opening over its own patch of rubble wall and records it."""
    global ox, oy, row_h
    w, h = round(w_m * OPX), round(h_m * OPX)
    if ox + w > W:
        ox, oy, row_h = 8, oy + row_h + 8, 0
    bg = RUB["c"].crop((0, 0, w, min(h, RUB["c"].size[1]))).resize((w, h)) if h > RUB["c"].size[1] else RUB["c"].crop((0, 0, w, h))
    c = bg.copy(); hh = Image.new("L", (w, h), 128); r = Image.new("L", (w, h), 220)
    paint(c, hh, r)
    albedo.paste(c, (ox, oy)); normal.paste(height_normal(hh.filter(ImageFilter.GaussianBlur(1.2))), (ox, oy))
    orm.paste(Image.merge("RGB", (Image.new("L", (w, h), 235), r, Image.new("L", (w, h), 0))), (ox, oy))
    spec["openings"].append({"name": name, "u0": ox / W, "v0": oy / W, "u1": (ox + w) / W, "v1": (oy + h) / W,
                             "widthMetres": w_m, "heightMetres": h_m, "note": note})
    regions.append(("opening", name, ox, oy, w, h, h))
    ox += w + 10; row_h = max(row_h, h)


def arch(w, h, inset, spring):
    """A pointed (equilateral) arch's outline: a polygon of the opening inset by `inset`, springing at `spring` (0-1
    from the top: where the arch begins)."""
    x0, x1, yb = inset, w - inset, h - inset
    ys = h * spring
    r = (x1 - x0)
    pts = [(x0, yb), (x0, ys)]
    for k in range(1, 12):                                          # the left arc, centred on the right springing
        a = math.pi - k * (math.pi / 3) / 12
        pts.append((x1 + r * math.cos(a), ys - r * math.sin(a)))
    apex = (w / 2, ys - r * math.sin(math.pi / 3))
    pts.append(apex)
    for k in range(11, 0, -1):
        a = k * (math.pi / 3) / 12
        pts.append((x0 + r * math.cos(a), ys - r * math.sin(a)))
    pts += [(x1, ys), (x1, yb)]
    return pts, apex[1]


def lancet(c, hh, r, mullions=1):
    w, h = c.size
    d, hd, rd = ImageDraw.Draw(c), ImageDraw.Draw(hh), ImageDraw.Draw(r)
    sur = int(0.22 * OPX)
    spring = (w * 0.87) / h + 0.02
    outer, top = arch(w, h, 0, spring)
    ash = ASH["c"].resize((W // 2, ASH["c"].size[1] // 2)).crop((0, 0, w, min(h, ASH["c"].size[1] // 2))).resize((w, h))
    m = Image.new("L", (w, h), 0); ImageDraw.Draw(m).polygon(outer, fill=255)
    c.paste(ash, (0, 0), m); hd.polygon(outer, fill=170)
    inner, _ = arch(w, h, sur, spring)
    d.polygon(inner, fill=(44, 52, 58)); hd.polygon(inner, fill=70); rd.polygon(inner, fill=40)
    gm = Image.new("L", (w, h), 0); ImageDraw.Draw(gm).polygon(inner, fill=255)
    lead = Image.new("RGB", (w, h), (44, 52, 58)); ld = ImageDraw.Draw(lead)
    q = max(8, int(0.16 * OPX))
    for k in range(-h, w + h, q):                                     # the leading's diamonds
        ld.line((k, 0, k + h, h), fill=(30, 34, 36), width=1); ld.line((k, h, k + h, 0), fill=(30, 34, 36), width=1)
    c.paste(Image.blend(lead, Image.new("RGB", (w, h), (70, 84, 96)), 0.25), (0, 0), gm)
    for k in range(1, mullions + 1):                                  # mullions up to the springing
        x = sur + (w - 2 * sur) * k / (mullions + 1)
        d.rectangle((x - 5, h * spring, x + 5, h - sur), fill=(160, 120, 104)); hd.rectangle((x - 5, h * spring, x + 5, h - sur), fill=170)
    cx, cy, rr = w / 2, h * spring - (w - 2 * sur) * 0.32, (w - 2 * sur) * 0.24   # the tracery's circle
    d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=(160, 120, 104), width=6); hd.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=170, width=6)


opening("window_nave", 1.8, 6.5, lambda c, hh, r: lancet(c, hh, r, 1), "the nave's pointed window: leaded glass, a mullion, tracery")
opening("window_choir", 2.0, 8.5, lambda c, hh, r: lancet(c, hh, r, 2), "the choir's tall pointed window, two mullions")
opening("window_small", 0.9, 1.6, lambda c, hh, r: lancet(c, hh, r, 0), "a small pointed window (tower, turret)")


def portal(c, hh, r):
    w, h = c.size
    d, hd = ImageDraw.Draw(c), ImageDraw.Draw(hh)
    outer, _ = arch(w, h, 0, 0.42)
    ash = ASH["c"].crop((0, 0, w, min(h, ASH["c"].size[1]))).resize((w, h))
    m = Image.new("L", (w, h), 0); ImageDraw.Draw(m).polygon(outer, fill=255); c.paste(ash, (0, 0), m); hd.polygon(outer, fill=180)
    for k, (col, hv) in enumerate((((150, 110, 96), 150), ((130, 96, 84), 120))):          # two orders of mouldings
        inn, _ = arch(w, h, int(0.12 * OPX) * (k + 1), 0.42)
        d.polygon(inn, fill=col); hd.polygon(inn, fill=hv)
    door, _ = arch(w, h, int(0.36 * OPX), 0.42)
    d.polygon(door, fill=(82, 56, 40)); hd.polygon(door, fill=90)
    xm = w // 2; d.line((xm, h * 0.3, xm, h), fill=(40, 28, 20), width=4)
    for k in range(1, 8):
        x = int(0.36 * OPX) + (w - 2 * int(0.36 * OPX)) * k / 8
        d.line((x, h * 0.42, x, h), fill=(66, 44, 32), width=2)


opening("portal", 2.4, 4.2, portal, "the south portal: a pointed arch in two orders, a board door")


def louvres(c, hh, r):
    w, h = c.size
    d, hd = ImageDraw.Draw(c), ImageDraw.Draw(hh)
    half = w // 2
    for k in range(2):
        sub = Image.new("RGB", (half, h)); sh = Image.new("L", (half, h)); sr = Image.new("L", (half, h))
        outer, _ = arch(half, h, 6, 0.3); inner, _ = arch(half, h, int(0.16 * OPX), 0.3)
        ImageDraw.Draw(sub).polygon(outer, fill=(150, 110, 96)); ImageDraw.Draw(sh).polygon(outer, fill=170)
        ImageDraw.Draw(sub).polygon(inner, fill=(30, 28, 26)); ImageDraw.Draw(sh).polygon(inner, fill=60)
        for yy in range(int(h * 0.3), h - 10, 14):
            ImageDraw.Draw(sub).line((14, yy, half - 14, yy + 6), fill=(70, 60, 50), width=5); ImageDraw.Draw(sh).line((14, yy, half - 14, yy + 6), fill=120, width=5)
        m = Image.new("L", (half, h), 0); ImageDraw.Draw(m).polygon(outer, fill=255)
        c.paste(sub, (k * half, 0), m); hh.paste(sh, (k * half, 0), m)


opening("louvres", 1.6, 2.6, louvres, "the tower's twin louvred openings (the bells)")


def lantern(c, hh, r, clock):
    """A face of the octagonal clock storey: black oak framing on white plaster, as the photos show it; a clock."""
    w, h = c.size
    pl = tint(load("Plaster003_1K-JPG")["c"].resize((w, h)), (226, 224, 216))
    c.paste(pl, (0, 0)); hh.paste(130, (0, 0, w, h))
    d, hd = ImageDraw.Draw(c), ImageDraw.Draw(hh)
    B = int(0.16 * OPX)
    beam = lambda box: (d.rectangle(box, fill=(34, 30, 28)), hd.rectangle(box, fill=190))
    beam((0, 0, B, h)); beam((w - B, 0, w, h)); beam((0, 0, w, B)); beam((0, h - B, w, h))
    for yy in (h * 0.28, h * 0.72):
        beam((0, yy - B / 2, w, yy + B / 2))
    if clock:                                                          # the clock: a white dial, black ring and hands
        cx, cy, R = w / 2, h * 0.5, min(w, h) * 0.3
        d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=(236, 234, 226), outline=(26, 26, 26), width=6)
        for k in range(12):
            a = k * math.pi / 6
            d.line((cx + math.cos(a) * R * 0.78, cy + math.sin(a) * R * 0.78, cx + math.cos(a) * R * 0.92, cy + math.sin(a) * R * 0.92), fill=(26, 26, 26), width=4)
        d.line((cx, cy, cx + R * 0.5, cy - R * 0.25), fill=(20, 20, 20), width=6); d.line((cx, cy, cx - R * 0.1, cy - R * 0.75), fill=(20, 20, 20), width=4)
        hd.ellipse((cx - R, cy - R, cx + R, cy + R), fill=150)
    else:                                                             # a small window in the middle field
        d.rectangle((w * 0.3, h * 0.36, w * 0.7, h * 0.64), fill=(44, 52, 58)); hd.rectangle((w * 0.3, h * 0.36, w * 0.7, h * 0.64), fill=80)
        beam((w * 0.48, h * 0.36, w * 0.52, h * 0.64))


opening("lantern_clock", 2.4, 4.5, lambda c, hh, r: lantern(c, hh, r, True), "the octagonal clock storey's face with its clock")
opening("lantern_plain", 2.4, 4.5, lambda c, hh, r: lantern(c, hh, r, False), "the octagonal clock storey's face, a small window")

# ---- the weathering: church_weather.png, the atlas's layout, four masks as the house trim sheet's (assets/houses),
# made per strip so one formula serves the whole church (a single material cannot tell its roof from its walls):
# the stone's strips grime, stone-tone patches and moss on the plinth; the slate's moss and tile tone; the openings
# a little grime. Periodic across the sheet and upward every repeatMetres, so they tile with their strips.
rng = np.random.default_rng(1985)


def periodic_noise(h, w, across_m, up_m):
    ky = np.fft.fftfreq(h)[:, None] * PX * up_m
    kx = np.fft.rfftfreq(w)[None, :] * PX * across_m
    amp = np.exp(-(kx * kx + ky * ky) * 4)
    n = np.fft.irfft2(amp * np.exp(2j * np.pi * rng.random(amp.shape)), s=(h, w))
    return (n - n.min()) / (n.max() - n.min() + 1e-9)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cover(n, frac, soft=0.08):
    """A mask over about `frac` of the tile: the noise's own quantile as the edge, so every strip gets its share."""
    t = np.quantile(n, 1 - frac)
    return smooth(n, t - soft, t + soft)


weather = np.zeros((W, W, 4), np.float32)
for kind, name, x0, y0, w, h, rep in regions:
    rep = max(8, min(rep, h))
    roof = name.startswith("slate")
    streaks = cover(periodic_noise(rep, w, 0.12, 1.8), 0.35, 0.12)          # rain's long streaks down the stone
    blotch = cover(periodic_noise(rep, w, 0.8, 0.8), 0.3, 0.15)
    grime = np.clip(0.7 * streaks + 0.6 * blotch, 0, 1)
    patches = cover(periodic_noise(rep, w, 0.45, 0.35), 0.28, 0.05)          # stones of another tone, here and there
    moss = cover(periodic_noise(rep, w, 0.3, 0.3), 0.4 if name == "plinth" else 0.18, 0.12)
    var = periodic_noise(rep, w, 1.2 if roof else 2.5, 1.0 if roof else 2.0)  # the slate's tone in patches of a metre
    var = smooth(var, np.quantile(var, 0.05), np.quantile(var, 0.95))
    if kind == "opening":
        grime, patches, moss, var = grime * 0.4, patches * 0, moss * 0, var * 0 + 0.5
    elif roof:
        grime, patches = grime * 0.6, patches * 0
    elif name != "plinth":
        moss = moss * 0
    tile = np.stack([grime, patches, moss, var], axis=-1)
    weather[y0:y0 + h, x0:x0 + w] = np.tile(tile, (math.ceil(h / rep), 1, 1))[:h]
Image.fromarray(np.uint8(np.clip(weather * 255, 0, 255)), "RGBA").save(os.path.join(OUT, "church_weather.png"))
spec["weathering"] = {
    "texture": "church_weather.png",
    "about": "As the house trim sheet's weathering (assets/houses/trim.json), its masks made per strip so one formula "
             "serves the whole church: no roof-or-wall flag is needed. Dial it by wear like a house; the church of 1985 "
             "about 0.6.",
    "wear": {"new": 0.0, "church1985": 0.6},
    "formula": ["albedo = mix(albedo, grime, clamp(wear * (0.55 * r + 0.6 * foot), 0, 1)), foot = 1 - clamp(z / 0.8)",
                "albedo = mix(albedo, albedo * 0.7, wear * 0.8 * g)",
                "albedo = mix(albedo, moss, wear * 0.7 * b)",
                "albedo *= 0.8 + 0.4 * a"],
    "grime": [58, 52, 44], "moss": [70, 82, 46],
}

albedo.save(os.path.join(OUT, "church_albedo.png")); normal.save(os.path.join(OUT, "church_normal.png")); orm.save(os.path.join(OUT, "church_orm.png"))
with open(os.path.join(OUT, "church_atlas.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1, ensure_ascii=False); f.write("\n")
print("strips to", y, "openings", len(spec["openings"]), "rows to", oy + row_h)
