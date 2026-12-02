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
W = 2048                       # the sheet's width
HS = 4096                      # its height: two squares, the second for the outbuildings, the ridge and the openings
PX = 64                        # texels a metre in the strips
OPX = 160                      # texels a metre in the openings
G = 16                         # the gutter round every strip and opening, its own edge texels extended (mips never
CW = W - 2 * G                 # bleed one into the next when the shader wraps a tile inside its rectangle); a strip's
                               # content is CW wide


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


albedo = Image.new("RGBA", (W, HS), (128, 128, 128, 0))
normal = Image.new("RGB", (W, HS), (128, 128, 255))
orm = Image.new("RGB", (W, HS), (255, 220, 0))
regions = []                   # each strip's and opening's rectangle and repeat, for the weathering masks
spec = {"about": "The strike game's house trim sheet (a video game: 1985, the villages round Geisa). u and v are "
                 "fractions of the sheet from its top-left corner, as glTF reads uvs; `rect` is the same in texels "
                 "[x, y, width, height]. Every strip and opening sits in a gutter of `gutter` texels, its edge texels "
                 "extended, so the shader may wrap inside the rectangle. A strip tiles left to right inside u0..u1: "
                 "u = u0 + fract(metres along the wall / tileWidthMetres) * (u1 - u0), and v by metres within the strip "
                 "(heightMetres from its bottom edge v1 to its top edge v0); a strip's content repeats every "
                 "repeatMetres upward, so storeys stack by starting a new strip at a repeat. An opening is one "
                 "rectangle, its size in metres as it is on the wall.",
        "version": 2, "size": [W, HS], "gutter": G, "pxPerMetre": PX, "openingPxPerMetre": OPX, "strips": [], "openings": []}
y = G


def padded(im):
    """An image with a gutter G wide on all four sides, its own edge texels extended."""
    a = np.asarray(im)
    pad = ((G, G), (G, G)) + (((0, 0),) if a.ndim == 3 else ())
    return Image.fromarray(np.pad(a, pad, mode="edge"))


def put(name, layers, tile_w, height_m, repeat_m, tintable, note):
    """Lays a strip at the next row down, its content CW wide inside a gutter, and records it."""
    global y
    h = layers["c"].size[1]
    fit = lambda im, how=Image.LANCZOS: im if im.size[0] == CW else im.resize((CW, h), how)
    c = fit(layers["c"]).convert("RGBA")
    c.putalpha(fit(layers["mask"], Image.NEAREST) if "mask" in layers else Image.new("L", (CW, h), 255 if tintable else 0))
    albedo.paste(padded(c), (0, y - G)); normal.paste(padded(fit(layers["n"])), (0, y - G))
    orm.paste(padded(Image.merge("RGB", (fit(layers["a"]), fit(layers["r"]), Image.new("L", (CW, h), 0)))), (0, y - G))
    spec["strips"].append({"name": name, "rect": [G, y, CW, h], "u0": G / W, "u1": (G + CW) / W, "v0": y / HS,
                           "v1": (y + h) / HS, "heightMetres": height_m, "tileWidthMetres": round(tile_w, 4),
                           "repeatMetres": repeat_m, "tintable": tintable, "note": note})
    regions.append({"kind": "strip", "name": name, "rect": (G, y, CW, h), "rep": round(repeat_m * PX), "tile": tile_w})
    y += h + 2 * G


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

# --- the roofs, drawn course by course (roofs.py: the owner's verdict was that the first sheet's roofs looked
# computer-made). Each strip is unique over its 31.5 m and about 6 m up the slope, so a house's roof (about 6 m of
# slope) shows no repeat, and neighbours take different windows of it: the `variants` in trim.json name three.
# v runs up the slope, the eaves at the strip's bottom.
import roofs
for name, fn, seed, note in (("roof_clay", roofs.clay, 1951, "interlocking clay tiles laid one by one: each its own red, "
                              "a few burnt or replaced, moss in the pans toward the eaves; tint it per house"),
                             ("roof_slate", roofs.slate, 1961, "slates laid one by one, 20 cm a course, each its own size "
                              "and tone, a few replaced or slipped, lichen and moss low down, streaks from the ridge; "
                              "tint it per house")):
    r_ = fn(CW, round(6.0 * PX), PX, seed)
    h_m = r_["c"].size[1] / PX
    put(name, {k: r_[k] for k in ("c", "n", "r", "a")}, CW / PX, round(h_m, 4), round(h_m, 4), True, note)
    spec["strips"][-1]["variants"] = [{"name": "a", "uOffsetMetres": 0.0}, {"name": "b", "uOffsetMetres": 10.5},
                                      {"name": "c", "uOffsetMetres": 21.0}]
r_ = roofs.verge(CW, 20, PX, 1971)
put("roof_verge", r_, CW / PX, 20 / PX, 20 / PX, False,
    "the gable's verge: a row of narrow verge slates over a mortar fillet, 0.31 m across; lay it along each verge, "
    "its top edge outward")

sheet = load("CorrugatedSteel005_1K-JPG"); sheet["c"] = tint(Image.fromarray(np.uint8(np.asarray(sheet["c"].convert("L"))[..., None].repeat(3, 2))), (150, 150, 144))
sheet["r"] = sheet["r"].point(lambda v: max(v, 200))
s, tw = strip(sheet, 8.0, 2.0, period_up=2.0)          # 51 corrugations a tile: one every 16 cm
put("roof_corrugated", s, tw, 2.0, 2.0, False, "corrugated fibre-cement for sheds, grey")

# --- the plinths (the owner: the walls met the ground too sharply): three base courses, 0.8 m from the ground up,
# each with damp rising from its foot (a ragged tide line 0.25 to 0.55 m up) and the rain's splash dirt in the lowest
# 0.3 m; Rendering's generator stands the band 3 to 4 cm proud with a bevelled drip edge. Their strip's bottom row is
# the ground; below the ground the generator repeats the bottom row.
DAMP = {}


def wrapped_noise(h, w, cells, seed):
    g = np.random.default_rng(seed).random((max(2, h // cells), max(2, w // cells))).astype(np.float32)
    g = np.concatenate([g, g[:, :3]], axis=1)
    im = Image.fromarray(np.uint8(g * 255)).resize((int(w * (g.shape[1]) / (g.shape[1] - 3)), h), Image.BICUBIC)
    return np.asarray(im).astype(np.float32)[:, :w] / 255


def plinth(name, layers, tile_w, seed, note):
    layers = {k: (v.resize((CW, v.size[1]), Image.LANCZOS) if v.size[0] != CW else v) for k, v in layers.items()}
    c = np.asarray(layers["c"]).astype(np.float32); h, w = c.shape[:2]
    z = ((np.arange(h)[::-1] + 0.5) / PX)[:, None]                     # metres above the ground, per row
    tide = 0.25 + 0.22 * wrapped_noise(4, w, 40, seed)[0][None, :] + 0.06 * wrapped_noise(4, w, 6, seed + 9)[0][None, :]   # the damp's ragged top
    damp = np.clip((tide - z) / 0.08 + 0.5, 0, 1) * (0.7 + 0.3 * wrapped_noise(h, w, 6, seed + 1))
    splash = np.clip(1 - z / 0.3, 0, 1) * smooth_(wrapped_noise(h, w, 2, seed + 2), 0.45, 0.75)
    c = c * (1 - 0.32 * damp[..., None])
    c = c * (1 - 0.55 * splash[..., None]) + np.array([96, 84, 66], np.float32) * 0.55 * splash[..., None]
    layers = dict(layers); layers["c"] = Image.fromarray(np.uint8(np.clip(c, 0, 255)))
    layers["r"] = Image.fromarray(np.uint8(np.clip(np.asarray(layers["r"]).astype(np.float32) - 30 * damp, 0, 255)))
    DAMP[name] = np.clip(0.8 * damp + 0.6 * splash, 0, 1)
    put(name, layers, tile_w, 0.8, 0.8, False, note)


def smooth_(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


stone = load("Bricks066_1K-JPG"); stone["c"] = tint(stone["c"], (118, 114, 106))
s, tw_ = strip(stone, 1.0, 0.8, period_up=0.8)
plinth("plinth_stone", s, tw_, 101, "the socle of dressed stone blocks, damp rising and splash dirt at its foot")
rend = dict(grey); rend["c"] = tint(grey["c"], (124, 122, 116))
s, twr = strip(rend, 1.5, 0.8)
s = {k: (v.resize((CW, s["c"].size[1]), Image.LANCZOS) if v.size[0] != CW else v) for k, v in s.items()}
plinth("plinth_render", s, twr, 102, "a darker grey render base course, damp rising and splash dirt at its foot")
tar = dict(s); flake = wrapped_noise(s["c"].size[1], CW, 3, 103)
tc = np.asarray(s["c"]).astype(np.float32)
tarc = np.array([38, 36, 34], np.float32) * (0.9 + 0.2 * wrapped_noise(s["c"].size[1], CW, 8, 104))[..., None]
gone = smooth_(flake, 0.86, 0.9)[..., None] * 0.7                     # the tar flaked off here and there, the render beneath
tar["c"] = Image.fromarray(np.uint8(np.clip(tarc * (1 - gone) + tc * 0.7 * gone, 0, 255)))
tar["r"] = Image.fromarray(np.uint8(np.clip(120 + 100 * gone[..., 0], 0, 255)))                  # tar has a dull sheen
plinth("plinth_tar", tar, twr, 105, "a black tar band over the render (the villages' damp-proofing), flaking here and there")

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

# --- the second square: what the outbuildings and the roofs from above need
# the ridge: half-round clay ridge tiles 0.4 m long, each lapping the next; tintable as the roof
h = 32
rc = Image.new("RGB", (W, h)); rcd = ImageDraw.Draw(rc); rh = Image.new("L", (W, h)); rhd = ImageDraw.Draw(rh)
for yy in range(h):                                                   # the round, lit from above
    k = math.sin(math.pi * (yy + 0.5) / h)
    rcd.line((0, yy, W, yy), fill=(int(98 + 52 * k), int(50 + 28 * k), int(36 + 20 * k)))
    rhd.line((0, yy, W, yy), fill=int(90 + 150 * k))
tile_px = round(0.4 * PX)
for x in range(0, W, tile_px):                                        # each tile's lapped end
    rcd.line((x, 0, x, h), fill=(60, 34, 26), width=2); rhd.line((x, 0, x, h), fill=60, width=2)
put("roof_ridge", {"c": rc, "n": solid_normal(rh.filter(ImageFilter.GaussianBlur(1)), 3), "r": Image.new("L", (W, h), 190),
                   "a": Image.new("L", (W, h), 230)}, W / PX, 0.5, 0.5, True,
    "half-round clay ridge tiles 0.4 m long: the generator lays a cap along each ridge, about 0.25 m across, v across "
    "it; tint it as the roof")

# grey concrete blocks (GDR garages, sheds and byres): 0.5 x 0.25 m, the joints painted on the rough-cast's grain
blk = dict(grey); blk["c"] = tint(grey["c"], (142, 140, 134))
s, tw = strip(blk, 1.5, 3.0)
bc = s["c"].copy(); bcd = ImageDraw.Draw(bc); bh = Image.new("L", (W, 192), 150); bhd = ImageDraw.Draw(bh)
course, block = round(0.25 * PX), round(0.5 * PX)
for row in range(12):
    yy = row * course
    bcd.line((0, yy, W, yy), fill=(96, 94, 90), width=2); bhd.line((0, yy, W, yy), fill=80, width=2)
    for x in range(0 if row % 2 == 0 else course, W, block):
        bcd.line((x, yy, x, yy + course), fill=(96, 94, 90), width=2); bhd.line((x, yy, x, yy + course), fill=80, width=2)
s["c"] = bc; s["n"] = Image.blend(s["n"], solid_normal(bh.filter(ImageFilter.GaussianBlur(0.8)), 3), 0.5)
put("wall_concrete_block", s, tw, 3.0, 1.5, False, "grey concrete blocks 0.5 x 0.25 m: GDR garages, sheds and byres")

s, tw = strip(sheet, 8.0, 3.0, period_up=3.0)
put("wall_corrugated", s, tw, 3.0, 3.0, False, "corrugated fibre-cement cladding, the ribs upright: sheds")

rough = load("Planks012_1K-JPG"); rough["c"] = tint(rough["c"], (96, 80, 62))
s, tw = strip(rough, 1.5, 3.0)
put("wall_planks_rough", s, tw, 3.0, 1.5, False, "rough horizontal boards: sheds and lean-tos")

felt = {"c": tint(Image.open(find("PH_bitumen", "diff")).convert("RGB"), (52, 52, 54)),
        "n": Image.open(find("PH_bitumen", "nor_gl")).convert("RGB"), "r": Image.open(find("PH_bitumen", "rough")).convert("L"),
        "a": Image.new("L", (1024, 1024), 245)}
s, tw = strip(felt, 2.0, 2.0)
put("roof_felt", s, tw, 2.0, 2.0, False, "bitumen roofing felt in rolls: the flat and pent roofs of garages and sheds")

# --- the openings, at OPX texels a metre, in rows below
oy = y
ox = G
row_h = 0
SHELVES = []                   # [top, height, next x]: each opening goes on the first shelf it fits


JOBS = []


def opening(name, w_m, h_m, draw, note):
    """Records an opening; they are laid out together, tallest first, so the shelves pack (place_opening)."""
    JOBS.append((name, w_m, h_m, draw, note))


def place_opening(name, w_m, h_m, draw, note):
    """Paints an opening (draw(colour, height, roughness) paints on the three images it is given) inside its gutter,
    and records it."""
    global ox, oy, row_h
    w, h = round(w_m * OPX), round(h_m * OPX)
    for sh in SHELVES:                                                 # the first shelf with room
        if sh[2] + w <= W - G and h <= sh[1]:
            ox, oy = sh[2], sh[0]; sh[2] += w + 2 * G; break
    else:                                                              # a new shelf, as tall as this opening
        top = (SHELVES[-1][0] + SHELVES[-1][1] + 2 * G) if SHELVES else y
        SHELVES.append([top, h, G + w + 2 * G]); ox, oy = G, top
    c = Image.new("RGB", (w, h)); hh = Image.new("L", (w, h), 128); r = Image.new("L", (w, h), 200)
    draw(c, hh, r)
    a = Image.fromarray(np.uint8(140 + np.asarray(hh.filter(ImageFilter.GaussianBlur(4))).astype(np.float32) * 115 / 255))
    ca = c.convert("RGBA"); ca.putalpha(0)                           # an opening is never tinted
    albedo.paste(padded(ca), (ox - G, oy - G))
    normal.paste(padded(solid_normal(hh.filter(ImageFilter.GaussianBlur(1.5)), 4)), (ox - G, oy - G))
    orm.paste(padded(Image.merge("RGB", (a, r, Image.new("L", (w, h), 0)))), (ox - G, oy - G))
    spec["openings"].append({"name": name, "rect": [ox, oy, w, h], "u0": ox / W, "v0": oy / HS, "u1": (ox + w) / W,
                             "v1": (oy + h) / HS, "widthMetres": w_m, "heightMetres": h_m, "note": note})
    regions.append({"kind": "opening", "name": name, "rect": (ox, oy, w, h), "rep": h, "tile": w_m})
    row_h = max(row_h, h)
    assert oy + h + G <= HS, ("the openings overflow the sheet", name, oy, h)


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



def shed_door(c, hh, r):
    """A single board door with one Z of braces and a latch."""
    plank_door(c, hh, r, (92, 76, 58), braces=False)
    cd, hd = ImageDraw.Draw(c), ImageDraw.Draw(hh)
    w, h = c.size
    for yy in (int(h * 0.15), int(h * 0.85)):
        cd.rectangle((8, yy - 9, w - 8, yy + 9), fill=(78, 64, 50)); hd.rectangle((8, yy - 9, w - 8, yy + 9), fill=190)
    cd.line((8, int(h * 0.85), w - 8, int(h * 0.15)), fill=(78, 64, 50), width=16)
    hd.line((8, int(h * 0.85), w - 8, int(h * 0.15)), fill=190, width=16)
    cd.ellipse((w - 30, h // 2 - 6, w - 18, h // 2 + 6), fill=(40, 40, 40))


opening("door_shed", 1.0, 2.0, shed_door, "a single board door with a Z brace: sheds and byres")


def garage_metal(c, hh, r):
    """The GDR up-and-over garage door: ribbed sheet metal painted a pale green-grey, a little rusty at its foot."""
    cd, hd, rd = ImageDraw.Draw(c), ImageDraw.Draw(hh), ImageDraw.Draw(r)
    w, h = c.size
    cd.rectangle((0, 0, w, h), fill=(150, 160, 146)); rd.rectangle((0, 0, w, h), fill=120)
    for x in range(0, w, 14):
        cd.line((x, 0, x, h), fill=(122, 132, 120), width=4); hd.line((x, 0, x, h), fill=170, width=4)
    for yy in range(h - 40, h):                                       # rust at the foot
        k = (yy - (h - 40)) / 40
        cd.line((0, yy, w, yy), fill=(int(150 - 40 * k), int(160 - 80 * k), int(146 - 96 * k)))
    cd.rectangle((0, 0, w - 1, h - 1), outline=(90, 96, 88), width=8); hd.rectangle((0, 0, w - 1, h - 1), outline=200, width=8)
    cd.rectangle((w // 2 - 20, h // 2 - 6, w // 2 + 20, h // 2 + 6), fill=(60, 60, 60))


opening("door_garage_metal", 2.4, 2.1, garage_metal, "the GDR up-and-over garage door of ribbed sheet metal")
opening("window_stable", 0.8, 0.6, lambda c, hh, r: window(c, hh, r, False, 2, False), "a small low stable window, two panes")


def vent(c, hh, r):
    """A louvred board vent over a dark opening."""
    plank_door(c, hh, r, (88, 72, 56), braces=False)
    cd, hd = ImageDraw.Draw(c), ImageDraw.Draw(hh)
    w, h = c.size
    for yy in range(10, h - 10, 16):
        cd.rectangle((8, yy, w - 8, yy + 6), fill=(26, 22, 18)); hd.rectangle((8, yy, w - 8, yy + 6), fill=40)


opening("vent_barn", 0.6, 0.9, vent, "a louvred board vent: barns and haylofts")


for job in sorted(JOBS, key=lambda j: -round(j[2] * OPX)):
    place_opening(*job)

# --- the weathering: trim_weather.png, the same layout, four masks the generator dials per house (trim.json's
# `weathering`). Each strip's masks repeat across exactly as its pattern (periodic noise the sheet's width wide) and
# upward every repeatMetres, so they tile with it.
rng = np.random.default_rng(1985)


def periodic_noise(h, w, across_m, up_m):
    """Smooth noise that repeats every w texels across and h up: random phases, its spectrum falling off past blobs
    `across_m` by `up_m` metres; 0 to 1."""
    ky = np.fft.fftfreq(h)[:, None] * PX * up_m
    kx = np.fft.rfftfreq(w)[None, :] * PX * across_m
    amp = np.exp(-(kx * kx + ky * ky) * 4)
    spec_ = amp * np.exp(2j * np.pi * rng.random(amp.shape))
    n = np.fft.irfft2(spec_, s=(h, w))
    n = (n - n.min()) / (n.max() - n.min() + 1e-9)
    return n


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# channel A: the tone of each tile, brick, block or sheet (a cell grid that tiles with its strip: cell width and
# height in metres, every other row offset by half a cell); elsewhere a fine mottle. Large soft patches (fade,
# sun-bleach, retiled areas) are the shader's, in world space, since a strip repeats every few metres.
CELLS = {"wall_brick": (0.25, 1 / 14, True),
         "plinth_stone": (0.5, 0.25, True), "wall_concrete_block": (0.5, 0.25, True), "roof_ridge": (0.4, None, False),
         "roof_corrugated": (1.0, None, False), "wall_corrugated": (1.0, None, False), "roof_felt": (None, 1.0, False),
         "wall_planks_rough": (None, 0.2, False), "wall_barn_boards": (0.2, None, False)}


def cell_tone(name, rep, w, tile_m):
    cw_m, ch_m, offset = CELLS[name]
    nx = 1 if cw_m is None else max(1, round(tile_m / cw_m))            # cells across the tile, a whole number
    ny = 1 if ch_m is None else max(1, round(rep / (ch_m * PX)))        # rows in a repeat, a whole number
    vals = rng.random((ny, nx))
    ys = (np.arange(rep) * ny // rep)[:, None]
    xs = np.arange(w)[None, :] * nx / w
    xs = (xs + np.where(ys % 2 == 1, 0.5 if offset else 0, 0)).astype(int) % nx
    return 0.15 + 0.7 * vals[ys, xs]


weather = np.zeros((HS, W, 4), np.float32)
for reg in regions:
    x0, y0, w, h = reg["rect"]; name = reg["name"]
    rep = max(8, min(reg["rep"], h)) if reg["kind"] == "strip" else h
    streaks = periodic_noise(rep, w, 0.15, 1.6)                       # grime: upright streaks and blotches
    blots = periodic_noise(rep, w, 0.6, 0.6)
    grime = np.clip(0.65 * smooth(streaks, 0.55, 0.85) + 0.5 * smooth(blots, 0.6, 0.9), 0, 1)
    patches = smooth(periodic_noise(rep, w, 0.5, 0.4), 0.7, 0.82)     # patched and flaking plaster: small, soft-edged
    moss = smooth(periodic_noise(rep, w, 0.25, 0.25), 0.5, 0.8)        # moss and lichen: small clumps
    if reg["kind"] == "opening":
        var = np.full((rep, w), 0.5)
    elif name in CELLS:
        var = cell_tone(name, rep, w, reg["tile"])
    else:                                                              # plaster and render: a fine mottle
        m = periodic_noise(rep, w, 0.06, 0.06)
        var = smooth(m, np.quantile(m, 0.03), np.quantile(m, 0.97))
    if name in DAMP:                                                  # the plinths: their damp and splash as grime
        grime = np.maximum(grime[:DAMP[name].shape[0]], DAMP[name][:rep]); moss = moss * 0.6
    tile = np.stack([grime, patches, moss, var], axis=-1)
    full = np.tile(tile, (math.ceil(h / rep), 1, 1))[:h]
    weather[y0 - G:y0 + h + G, x0 - G:x0 + w + G] = np.pad(full, ((G, G), (G, G), (0, 0)), mode="edge")
# half the sheet's resolution, the same layout: the masks are soft
Image.fromarray(np.uint8(np.clip(weather * 255, 0, 255)), "RGBA").resize((W // 2, HS // 2), Image.BOX).save(
    os.path.join(OUT, "trim_weather.png"))

spec["weathering"] = {
    "texture": "trim_weather.png", "size": [W // 2, HS // 2], "colorSpace": "linear",
    "about": "Half the sheet's resolution, its layout the same (the rects scale by 0.5; the gutters are 8 texels). "
             +"Four masks in the same layout as the sheet, each 0 to 1, dialled per house by `wear` (0 new, 1 a border "
             "village of 1985 at its worst; most houses 0.4 to 0.8). The generator computes two gradients itself from "
             "each wall's own height, since a tiling strip cannot know where its eaves are.",
    "wear": {"new": 0.0, "typical1985": [0.4, 0.8], "worst": 1.0},
    "grime": {"channel": "r", "colour": [58, 52, 44], "strength": 0.55,
              "underEavesMetres": 1.2, "atFootMetres": 0.8, "gradientStrength": 0.6,
              "formula": "albedo = mix(albedo, colour, clamp(wear * (strength * r + gradientStrength * max(eaves, foot)), 0, 1)), "
                         "eaves = 1 - clamp((wallTop - z) / underEavesMetres), foot = 1 - clamp(z / atFootMetres)"},
    "patches": {"channel": "g", "lighter": [214, 208, 194], "darker": [150, 146, 138], "strength": 0.3,
                "appliesTo": "the tintable walls (albedo alpha 1): plaster and the half-timbering's infill",
                "formula": "albedo = mix(albedo, hash(house) < 0.5 ? lighter : darker, wear * strength * g * alpha)"},
    "moss": {"channel": "b", "colour": [70, 82, 46], "strength": 0.7,
             "appliesTo": "roofs fully; the plinth and the foot of walls through the foot gradient",
             "formula": "albedo = mix(albedo, colour, wear * strength * b * (isRoof ? 1 : foot))"},
    "variation": {"channel": "a",
                  "what": "the tone of each roof tile, slate, brick, block, board or sheet; a fine mottle on plaster "
                          "and render; 0.5 on openings. Large fades and sun-bleach are the shader's, in world space.",
                  "formula": "albedo *= 1 + toneStrength * (a - 0.5) * 2", "toneStrength": 0.12},
}
spec["tints"] = {
    "about": "Per-house colours for the tintable strips (albedo alpha 1): the shader moves the strip's mean colour "
             "(baseMean) to the picked tint, in linear light: albedo * linear(tint) / linear(baseMean), the colours "
             "given in sRGB. From Geisa's photos and the region's roofs. "
             "Pick by `weights`: Geisa's plaster is mostly pale pink, ochre, pale yellow and pale grey; white is the "
             "exception.",
    "wall_plaster": {"baseMean": [226, 220, 206],
                     "palette": [[228, 186, 172], [216, 176, 116], [232, 210, 138], [192, 192, 188], [224, 172, 136],
                                 [204, 184, 146], [216, 204, 178], [228, 222, 208]],
                     "names": ["pale pink", "ochre", "pale yellow", "pale grey", "apricot", "sand", "cream", "off-white"],
                     "weights": [0.2, 0.17, 0.17, 0.14, 0.1, 0.1, 0.07, 0.05]},
    "wall_halftimber": {"baseMean": [226, 220, 206],
                        "palette": [[222, 202, 172], [230, 208, 150], [226, 192, 178], [214, 206, 188], [228, 222, 208]],
                        "names": ["warm cream", "pale yellow", "pale pink", "cream", "off-white"],
                        "weights": [0.3, 0.25, 0.2, 0.15, 0.1]},
    "roof_clay": {"baseMean": [132, 70, 50], "palette": [[132, 70, 50], [118, 62, 46], [146, 82, 58], [104, 66, 52], [124, 78, 60]]},
    "roof_slate": {"baseMean": [78, 82, 88], "palette": [[84, 88, 94], [76, 80, 86], [92, 95, 100]]},  # mid-step of the painted look (#439)
    "roof_ridge": {"baseMean": [140, 74, 52], "palette": "the roof's own tint"},
}
spec["looks"] = {
    "about": "Recipes for the generator, picked by the map's tags and the footprint's area (m²): the first look whose "
             "`tags` holds the building's building=* value wins; an untagged building (building=yes) takes the look "
             "whose `untaggedArea` holds its area. `areaM2` is the range the look is drawn for; outside it the "
             "generator still uses it, clamped.",
    "house": {"tags": ["house", "detached", "semidetached_house", "terrace", "residential", "farm"], "untaggedArea": [60, 400],
              "areaM2": [50, 400],
              "walls": ["wall_plaster", "wall_halftimber"], "roof": ["roof_clay", "roof_slate"], "plinth": ["plinth_stone", "plinth_render", "plinth_tar"],
              "openings": ["window_shutters", "window_wide", "window_small", "door_front"], "chimneys": [1, 2]},
    "house_gdr": {"tags": ["apartments"], "untaggedArea": None, "areaM2": [80, 600], "side": "east of the border only",
                  "walls": ["wall_roughcast_grey", "wall_plaster"], "roof": ["roof_clay"], "plinth": ["plinth_stone", "plinth_render", "plinth_tar"],
                  "openings": ["window_wide", "window_small", "door_front"], "chimneys": [1, 1]},
    "barn": {"tags": ["barn", "farm_auxiliary", "cowshed", "stable", "agricultural"], "untaggedArea": [400, 5000],
             "areaM2": [60, 1500],
             "walls": ["wall_barn_boards"], "lower": "wall_plaster or wall_concrete_block to 1 m", "roof": ["roof_clay", "roof_corrugated"],
             "plinth": ["plinth_stone", "plinth_render", "plinth_tar"], "openings": ["door_barn", "vent_barn", "window_stable"], "chimneys": [0, 0]},
    "shed": {"tags": ["shed", "hut", "roof", "carport"], "untaggedArea": [0, 25], "areaM2": [4, 40],
             "walls": ["wall_planks_rough", "wall_corrugated"], "roof": ["roof_corrugated", "roof_felt"], "roofForm": "pent",
             "openings": ["door_shed", "window_stable"], "chimneys": [0, 0]},
    "garage": {"tags": ["garage", "garages"], "untaggedArea": [25, 60], "areaM2": [12, 300],
               "walls": ["wall_concrete_block", "wall_roughcast_grey"], "roof": ["roof_felt"], "roofForm": "flat or pent",
               "openings": ["door_garage_metal", "door_garage"], "chimneys": [0, 0]},
}
spec["pieces"] = {"chimneys": "chimneys.glb: nodes chimney_brick and chimney_plaster; the pivot at the base's middle, "
                              "1.5 m below it to sink into the roof; on this sheet and its material"}

albedo.save(os.path.join(OUT, "trim_albedo.png"))
normal.save(os.path.join(OUT, "trim_normal.png"))
orm.save(os.path.join(OUT, "trim_orm.png"))
with open(os.path.join(OUT, "trim.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1, ensure_ascii=False); f.write("\n")
print("strips", len(spec["strips"]), "to row", y, "; openings", len(spec["openings"]), "to", ox)
