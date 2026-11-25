"""The strike game's house trim sheet (a video game: 1985, the villages round Geisa): one 2048 atlas every generated
house is cut from, with trim.json naming each strip and opening in metres. Made again with assets/houses/README.md.

    python assets/houses/tools/build_trim.py <folder of the CC0 sets> <out dir>

Horizontal strips across the full width, each tiling left to right and repeating every 1.5 m (or 1 m) upward, so a
wall of several storeys stacks without a seam; then a row of openings at a finer scale. Writes:
- trim_albedo.png: sRGB colour; its alpha the plaster's tint mask (255 where the generator may tint for village
  variety: the plaster and the half-timbering's infill; 0 elsewhere);
- trim_normal.png: tangent-space normal, OpenGL's convention (+Y up), as glTF reads it;
- trim_orm.png: R ambient occlusion, G roughness, B metalness (0);
- trim.json: each strip's and opening's rectangle (u, v from the image's top-left as glTF reads it), its size in
  metres, and how wide a strip's tile is in metres (the generator maps u = metres along the wall / tileWidth).
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
W = 2048                       # the sheet, square
PX = 64                        # texels a metre in the strips
OPX = 160                      # texels a metre in the openings


def find(folder, *keys):
    d = os.path.join(SRC, folder)
    for k in keys:
        for f in os.listdir(d):
            if k.lower() in f.lower():
                return os.path.join(d, f)
    return None


def load(folder, colour_key="_Color", normal_key="_NormalGL", rough_key="_Roughness", ao_key="_AmbientOcclusion"):
    """A material's maps as float arrays (colour 0-255 RGB, normal 0-255 RGB, roughness and occlusion 0-255)."""
    c = Image.open(find(folder, colour_key)).convert("RGB")
    n = find(folder, normal_key); r = find(folder, rough_key); a = find(folder, ao_key)
    size = c.size
    n = Image.open(n).convert("RGB").resize(size) if n else Image.new("RGB", size, (128, 128, 255))
    r = Image.open(r).convert("L").resize(size) if r else Image.new("L", size, 220)
    a = Image.open(a).convert("L").resize(size) if a else Image.new("L", size, 255)
    return {"c": c, "n": n, "r": r, "a": a}


def tint(img, rgb):
    """A colour image moved to a mean colour, its variation kept."""
    x = np.asarray(img).astype(np.float32)
    x = x * (np.array(rgb, np.float32) / x.reshape(-1, 3).mean(axis=0))
    return Image.fromarray(np.uint8(np.clip(x, 0, 255)))


def strip(m, period_m, height_m, turn=False, period_up=None):
    """A strip `height_m` high, tiling across the sheet: the material's tile as `period_m` metres across (and
    `period_up` up, the same unless given), repeated a whole number of times across (the strip's width in metres is
    then n * period_m, stretched to the sheet's width by at most a few per cent). The periods are measured from the
    source: its courses' spacing against the real one. Returns its four layers and its tile width in metres."""
    p = round(period_m * PX)
    pu = round((period_up or period_m) * PX)
    n = max(1, round(W / p))
    h = round(height_m * PX)
    out = {}
    for k, im in m.items():
        if turn:
            im = im.rotate(90, expand=True)
            if k == "n":                                  # a normal map turned: its vectors turned with it
                a = np.asarray(im).astype(np.float32) / 127.5 - 1
                x, y = a[..., 0].copy(), a[..., 1].copy(); a[..., 0], a[..., 1] = -y, x
                im = Image.fromarray(np.uint8(np.clip((a + 1) * 127.5, 0, 255)))
        t = im.resize((p, pu), Image.LANCZOS)
        rows = math.ceil(h / pu)
        big = Image.new(t.mode, (p * n, pu * rows))
        for i in range(n):
            for j in range(rows):
                big.paste(t, (i * p, j * pu))
        out[k] = big.crop((0, 0, p * n, h)).resize((W, h), Image.LANCZOS)
    return out, n * period_m


def solid_normal(h, strength=2.0):
    """A tangent-space normal map (OpenGL) from a height image (L, 0-255)."""
    a = np.asarray(h).astype(np.float32) / 255
    dx = np.roll(a, -1, axis=1) - np.roll(a, 1, axis=1)
    dy = np.roll(a, -1, axis=0) - np.roll(a, 1, axis=0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(a)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return Image.fromarray(np.uint8(np.dstack([(nx / l + 1) * 127.5, (ny / l + 1) * 127.5, (nz / l + 1) * 127.5])))


albedo = Image.new("RGBA", (W, W), (128, 128, 128, 0))
normal = Image.new("RGB", (W, W), (128, 128, 255))
orm = Image.new("RGB", (W, W), (255, 220, 0))
spec = {"about": "The strike game's house trim sheet (a video game: 1985, the villages round Geisa). u and v are "
                 "fractions of the sheet from its top-left corner, as glTF reads uvs. A strip tiles left to right: the "
                 "generator maps u = metres along the wall / tileWidthMetres, and v by metres within the strip "
                 "(heightMetres from its bottom edge v1 to its top edge v0); a strip's content repeats every "
                 "repeatMetres upward, so storeys stack by starting a new strip at a repeat. An opening is one "
                 "rectangle, its size in metres as it is on the wall.",
        "size": [W, W], "pxPerMetre": PX, "openingPxPerMetre": OPX, "strips": [], "openings": []}
y = 0


def put(name, layers, tile_w, height_m, repeat_m, tintable, note):
    """Lays a strip at the next row down and records it."""
    global y
    h = layers["c"].size[1]
    c = layers["c"].convert("RGBA"); c.putalpha(255 if tintable else 0)
    if "mask" in layers:
        c.putalpha(layers["mask"])
    albedo.paste(c, (0, y)); normal.paste(layers["n"], (0, y))
    orm.paste(Image.merge("RGB", (layers["a"], layers["r"], Image.new("L", (W, h), 0))), (0, y))
    spec["strips"].append({"name": name, "v0": y / W, "v1": (y + h) / W, "heightMetres": height_m,
                           "tileWidthMetres": round(tile_w, 4), "repeatMetres": repeat_m, "tintable": tintable,
                           "note": note})
    y += h


# --- the walls (3 m: one storey)
plaster = load("Plaster003_1K-JPG"); plaster["c"] = tint(plaster["c"], (226, 220, 206))
s, tw = strip(plaster, 1.5, 3.0)
put("wall_plaster", s, tw, 3.0, 1.5, True, "light lime plaster; tint it per house for village variety (Geisa's "
    "photos: off-white, pale pink, ochre, pale yellow, pale grey)")

# half-timbering, as the Rhön's 18th- and 19th-century houses have it (checked against Bybbisch94's Hilders house,
# CC BY-SA 4.0, and Geisa's old town on Wikimedia Commons): posts every 1.2 m; a breast rail at 0.9 m (the windows'
# sill) and a lintel rail at 2.1 m (their heads); a sill beam 0.25 m at the foot and a plate 0.2 m at the top; in each
# 3.6 m bay a brace in its first and last panel between sill and breast rail, and above the lintel rail, rising toward
# the bay's middle; oak beams 0.18 m, the infill the plaster (tintable)
oak = load("Wood051_1K-JPG"); oak["c"] = tint(oak["c"], (62, 46, 34))
fw, _ = strip(plaster, 1.5, 3.0)
beam, _ = strip(oak, 1.0, 3.0)
bay = 3.6; nb = round(W / (bay * PX)); bw = W / nb                    # bays across the sheet, each bw texels
H3 = 192
mask = Image.new("L", (W, H3), 255); md = ImageDraw.Draw(mask)
hmap = Image.new("L", (W, H3), 110); hd = ImageDraw.Draw(hmap)
B = 0.18 * PX


def beam_at(shape, line=False):
    if line:
        md.line(shape, fill=0, width=int(B)); hd.line(shape, fill=200, width=int(B))
    else:
        md.rectangle(shape, fill=0); hd.rectangle(shape, fill=200)


sill, plate, rail, lintel = H3 - 0.25 * PX, 0.2 * PX, H3 - 0.9 * PX, H3 - 2.1 * PX
for i in range(nb):
    x0 = i * bw
    for k in range(3):                                                 # posts every 1.2 m (a third of the bay)
        x = x0 + k * bw / 3
        beam_at((x - B / 2, 0, x + B / 2, H3))
    beam_at((x0, rail - B / 2, x0 + bw, rail + B / 2)); beam_at((x0, lintel - B / 2, x0 + bw, lintel + B / 2))
    for (ya, yb) in ((sill, rail), (lintel, plate)):                   # braces in the outer panels, toward the middle
        beam_at([(x0 + B / 2, ya), (x0 + bw / 3 - B / 2, yb)], line=True)
        beam_at([(x0 + bw - B / 2, ya), (x0 + 2 * bw / 3 + B / 2, yb)], line=True)
beam_at((0, sill, W, H3)); beam_at((0, 0, W, plate))
hmap = hmap.filter(ImageFilter.GaussianBlur(1.2))
m3 = mask.point(lambda v: 255 if v > 128 else 0)
fwc = Image.composite(fw["c"], beam["c"], m3)
fwn = Image.composite(fw["n"], Image.blend(beam["n"], solid_normal(hmap), 0.5), m3)
fwr = Image.composite(fw["r"], beam["r"], m3)
edge = m3.filter(ImageFilter.MinFilter(5))                              # the infill darkened at the beams' edges
fwa = Image.composite(fw["a"], beam["a"], m3)
fwa = Image.fromarray(np.uint8(np.asarray(fwa) * (0.75 + 0.25 * np.asarray(edge) / 255)))
put("wall_halftimber", {"c": fwc, "n": fwn, "r": fwr, "a": fwa, "mask": m3}, nb * bay, 3.0, 3.0, True,
    "one storey of half-timbering: oak posts every 1.2 m, rails at 0.9 m (sills) and 2.1 m (lintels), braces in each "
    "3.6 m bay's outer panels; sill and plate beams at foot and top; the infill tintable")

brick = load("Bricks085_1K-JPG")
s, tw = strip(brick, 1.0, 3.0)                       # 14 courses a tile: a course 7 cm
put("wall_brick", s, tw, 3.0, 1.0, False, "red brick")

grey = load("Concrete017_1K-JPG"); grey["c"] = tint(grey["c"], (150, 148, 140))
s, tw = strip(grey, 1.5, 3.0)
put("wall_roughcast_grey", s, tw, 3.0, 1.5, False, "grey rough-cast render (the GDR side)")

boards = load("Planks012_1K-JPG"); boards["c"] = tint(boards["c"], (104, 86, 66))
s, tw = strip(boards, 1.5, 3.0, turn=True)
put("wall_barn_boards", s, tw, 3.0, 1.5, False, "weathered barn boards, upright")

# --- the roofs (3 m of slope; v runs up the slope, the eaves at the strip's bottom)
clay = {"c": tint(Image.open(find("PH_roof_tiles", "diff")).convert("RGB"), (132, 70, 50)),
        "n": Image.open(find("PH_roof_tiles", "nor_gl")).convert("RGB"), "r": Image.open(find("PH_roof_tiles", "rough")).convert("L"),
        "a": Image.open(find("PH_roof_tiles", "_ao_")).convert("L")}
s, tw = strip(clay, 3.0, 3.0)                        # 12 rows a tile: a row 25 cm
put("roof_clay", s, tw, 3.0, 3.0, False, "red-brown clay tiles, weathered")

slate = load("RoofingTiles001_1K-JPG"); slate["c"] = tint(slate["c"], (78, 82, 88))
s, tw = strip(slate, 3.0, 3.0)                       # 16 rows a tile: a row 19 cm
put("roof_slate", s, tw, 3.0, 3.0, False, "slate")

sheet = load("CorrugatedSteel005_1K-JPG"); sheet["c"] = tint(Image.fromarray(np.uint8(np.asarray(sheet["c"].convert("L"))[..., None].repeat(3, 2))), (150, 150, 144))
sheet["r"] = sheet["r"].point(lambda v: max(v, 200))
s, tw = strip(sheet, 8.0, 2.0, period_up=2.0)          # 51 corrugations a tile: one every 16 cm
put("roof_corrugated", s, tw, 2.0, 2.0, False, "corrugated fibre-cement for sheds, grey")

# --- the plinth and the eaves
stone = load("Bricks066_1K-JPG"); stone["c"] = tint(stone["c"], (118, 114, 106))
s, tw = strip(stone, 1.0, 1.0)
put("plinth", s, tw, 1.0, 1.0, False, "the socle: dressed stone blocks")

# the eaves: a zinc half-round gutter (top 0.15 m) over a painted fascia board
h = 32
ec = Image.new("RGB", (W, h), (96, 72, 52)); ed = ImageDraw.Draw(ec)
eh = Image.new("L", (W, h), 120); ehd = ImageDraw.Draw(eh)
g = round(0.15 * PX)
for yy in range(g):                                                   # the gutter's round, lit from above
    k = math.sin(math.pi * (yy + 0.5) / g)
    ed.line((0, yy, W, yy), fill=tuple(int(v) for v in (110 + 70 * k, 114 + 70 * k, 116 + 70 * k)))
    ehd.line((0, yy, W, yy), fill=int(120 + 120 * k))
ed.line((0, g, W, g), fill=(40, 34, 28))
er = Image.new("L", (W, h), 200); ImageDraw.Draw(er).rectangle((0, 0, W, g), fill=110)
put("eaves", {"c": ec, "n": solid_normal(eh.filter(ImageFilter.GaussianBlur(1)), 3), "r": er, "a": Image.new("L", (W, h), 235)},
    W / PX, 0.5, 0.5, False, "the eaves: a zinc gutter (top 0.15 m) over a fascia board")

# --- the openings, at OPX texels a metre, in the row below
oy = y + 8
ox = 8


def opening(name, w_m, h_m, draw, note):
    """Paints an opening (draw(colour, height, roughness) paints on the three images it is given) and records it."""
    global ox
    w, h = round(w_m * OPX), round(h_m * OPX)
    c = Image.new("RGB", (w, h)); hh = Image.new("L", (w, h), 128); r = Image.new("L", (w, h), 200)
    draw(c, hh, r)
    a = Image.fromarray(np.uint8(140 + np.asarray(hh.filter(ImageFilter.GaussianBlur(4))).astype(np.float32) * 115 / 255))
    albedo.paste(c.convert("RGBA"), (ox, oy))
    normal.paste(solid_normal(hh.filter(ImageFilter.GaussianBlur(1.5)), 4), (ox, oy))
    orm.paste(Image.merge("RGB", (a, r, Image.new("L", (w, h), 0))), (ox, oy))
    spec["openings"].append({"name": name, "u0": ox / W, "v0": oy / W, "u1": (ox + w) / W, "v1": (oy + h) / W,
                             "widthMetres": w_m, "heightMetres": h_m, "note": note})
    ox += w + 12


FRAME, GLASS, SHUTTER = (226, 224, 214), (46, 56, 64), (58, 84, 58)


def glass(cd, hd, rd, box):
    x0, y0, x1, y1 = box
    for yy in range(int(y0), int(y1)):                               # the sky's gradient in the pane
        k = (yy - y0) / max(1, y1 - y0)
        cd.line((x0, yy, x1, yy), fill=(int(70 - 30 * k), int(84 - 30 * k), int(96 - 30 * k)))
    hd.rectangle(box, fill=70); rd.rectangle(box, fill=30)


def window(c, hh, r, shutters=True, leaves=2, transom=True):
    cd, hd, rd = ImageDraw.Draw(c), ImageDraw.Draw(hh), ImageDraw.Draw(r)
    w, h = c.size
    sw = w // 4 if shutters else 0
    fx0, fx1 = sw, w - sw
    cd.rectangle((fx0, 0, fx1, h), fill=FRAME); hd.rectangle((fx0, 0, fx1, h), fill=190); rd.rectangle((fx0, 0, fx1, h), fill=150)
    t = max(5, w // 40)
    inner = (fx0 + t, t, fx1 - t, h - t)
    glass(cd, hd, rd, inner)
    ty = int(h * 0.32) if transom else None
    for k in range(1, leaves):
        x = fx0 + (fx1 - fx0) * k // leaves
        for d, v in ((cd, FRAME), (hd, 190), (rd, 150)):
            d.rectangle((x - t, 0, x + t, h), fill=v)
    if transom:
        for d, v in ((cd, FRAME), (hd, 190), (rd, 150)):
            d.rectangle((fx0, ty - t // 2, fx1, ty + t // 2), fill=v)
    if shutters:                                                      # louvred shutters, open, either side
        for sx in (0, w - sw):
            cd.rectangle((sx, 0, sx + sw - 1, h), fill=SHUTTER); hd.rectangle((sx, 0, sx + sw - 1, h), fill=170)
            rd.rectangle((sx, 0, sx + sw - 1, h), fill=170)
            for yy in range(t * 2, h - t * 2, max(6, h // 22)):
                cd.line((sx + t, yy, sx + sw - t, yy), fill=(40, 62, 42), width=2); hd.line((sx + t, yy, sx + sw - t, yy), fill=120, width=2)
            cd.rectangle((sx, 0, sx + sw - 1, h), outline=(36, 54, 38), width=t); hd.rectangle((sx, 0, sx + sw - 1, h), outline=210, width=t)


opening("window_shutters", 2.0, 1.3, lambda c, hh, r: window(c, hh, r, True, 2, True),
        "a two-leaf casement window 1.0 m wide with a transom, louvred shutters open either side (the whole 2.0 m)")
opening("window_small", 0.8, 1.0, lambda c, hh, r: window(c, hh, r, False, 1, False),
        "a small single window (stair, bath, stable)")
opening("window_wide", 1.4, 1.4, lambda c, hh, r: window(c, hh, r, False, 3, True),
        "a three-leaf window of the 1960s and 70s, no shutters")


def front_door(c, hh, r):
    """ambientCG's Door001 cut to its opacity, toned a darker wood; its height map and roughness with it."""
    w, h = c.size
    o = Image.open(find("Door001_1K-JPG", "_Opacity")).convert("L")
    bb = o.point(lambda v: 255 if v > 128 else 0).getbbox()
    part = lambda key, mode: Image.open(find("Door001_1K-JPG", key)).convert(mode).crop(bb).resize((w, h), Image.LANCZOS)
    c.paste(tint(part("_Color", "RGB"), (120, 84, 56)), (0, 0))
    hh.paste(part("_Displacement", "L"), (0, 0))
    r.paste(part("_Roughness", "L"), (0, 0))


opening("door_front", 1.0, 2.1, front_door, "a panelled wooden front door with glazing (ambientCG Door001)")


def plank_door(c, hh, r, colour, braces=True, panels=1):
    cd, hd, rd = ImageDraw.Draw(c), ImageDraw.Draw(hh), ImageDraw.Draw(r)
    w, h = c.size
    p = load("Planks012_1K-JPG")
    pc = tint(p["c"].rotate(90, expand=True), colour).resize((w // panels, h), Image.LANCZOS)
    for k in range(panels):
        c.paste(pc, (k * (w // panels), 0))
    for k in range(int(w / (0.16 * OPX))):                            # the boards' joints
        x = int(k * 0.16 * OPX)
        cd.line((x, 0, x, h), fill=tuple(int(v * 0.6) for v in colour), width=2); hd.line((x, 0, x, h), fill=90, width=2)
    if braces:                                                       # a Z of braces on each leaf
        for k in range(2):
            x0, x1 = k * w // 2 + 10, (k + 1) * w // 2 - 10
            for yy in (int(h * 0.15), int(h * 0.85)):
                cd.rectangle((x0, yy - 10, x1, yy + 10), fill=tuple(int(v * 0.85) for v in colour)); hd.rectangle((x0, yy - 10, x1, yy + 10), fill=190)
            cd.line((x0, int(h * 0.85), x1, int(h * 0.15)), fill=tuple(int(v * 0.85) for v in colour), width=18); hd.line((x0, int(h * 0.85), x1, int(h * 0.15)), fill=190, width=18)
        cd.line((w // 2, 0, w // 2, h), fill=(30, 24, 18), width=4); hd.line((w // 2, 0, w // 2, h), fill=60, width=4)
    rd.rectangle((0, 0, w, h), fill=220)


opening("door_barn", 2.8, 2.8, lambda c, hh, r: plank_door(c, hh, r, (96, 74, 54)),
        "a two-leaf barn door of boards with Z braces")
opening("door_garage", 2.5, 2.2, lambda c, hh, r: plank_door(c, hh, r, (104, 72, 46), braces=False),
        "an up-and-over garage door of upright boards")

albedo.save(os.path.join(OUT, "trim_albedo.png"))
normal.save(os.path.join(OUT, "trim_normal.png"))
orm.save(os.path.join(OUT, "trim_orm.png"))
with open(os.path.join(OUT, "trim.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1, ensure_ascii=False); f.write("\n")
print("strips", len(spec["strips"]), "to row", y, "; openings", len(spec["openings"]), "to", ox)
