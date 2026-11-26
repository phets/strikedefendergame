"""The strike game's street vehicles (a video game: 1985, the villages round Geisa, on the GDR side): static props for
the village streets and farmyards. A Trabant 601, a Wartburg 353, a Barkas B 1000 van, a Fortschritt ZT 300 tractor and
a two-axle farm trailer, a Simson S51 moped, and a bicycle stand. One shared 2K set; the bodies take four colours by
tint (the paint mask in ORM's B, as the garden kit's); the usual wear (the trim sheet's masks); no interiors, dark
glass. Measures in sources.json and README.md. Made again with assets/streetcars/README.md.

    python assets/streetcars/tools/build_streetcars.py <folder of the CC0 sets> assets/streetcars

Every vehicle: its origin on the ground under its middle, its front toward +Z, +X its left... as glTF reads it: +Y up,
the length along Z, metres. Writes streetcars.glb, streetcars_albedo.png, _normal.png, _orm.png, _weather.png and
streetcars_atlas.json.
"""
import json, math, os, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
S = 2048; PXM = 128                                                      # the atlas, its texels a metre
rng = np.random.default_rng(1985)
PAINT = (205, 203, 198)                                                  # the body's neutral grey, tinted per instance
REG = {}                                                                 # name -> (image RGBA, height L, paint L, rough L, metres)


# ---------------------------------------------------------------- painting
def canvas(w_m, h_m):
    w, h = max(8, int(w_m * PXM)), max(8, int(h_m * PXM))
    c = Image.new("RGBA", (w, h), PAINT + (255,)); hh = Image.new("L", (w, h), 128); pm = Image.new("L", (w, h), 255)
    rr = Image.new("L", (w, h), 120)
    return c, hh, pm, rr


class Pen:
    """Draws on a region in metres: x from the left, y up from the bottom."""
    def __init__(self, w_m, h_m):
        self.w_m, self.h_m = w_m, h_m
        self.c, self.h, self.p, self.r = canvas(w_m, h_m)
        self.dc, self.dh, self.dp, self.dr = (ImageDraw.Draw(i) for i in (self.c, self.h, self.p, self.r))

    def P(self, pts):
        return [(x * PXM, (self.h_m - y) * PXM) for x, y in pts]

    def poly(self, pts, colour, paint=0, height=None, rough=None):
        if len(pts) < 3:
            return
        q = self.P(pts)
        self.dc.polygon(q, fill=colour + (255,) if len(colour) == 3 else colour); self.dp.polygon(q, fill=255 if paint else 0)
        if height is not None:
            self.dh.polygon(q, fill=height)
        if rough is not None:
            self.dr.polygon(q, fill=rough)

    def rect(self, x0, y0, x1, y1, *a, **k):
        self.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], *a, **k)

    def line(self, pts, colour, width_m=0.01, height=None):
        q = self.P(pts); wpx = max(1, int(width_m * PXM))
        self.dc.line(q, fill=colour + (255,), width=wpx)
        if height is not None:
            self.dh.line(q, fill=height, width=wpx)

    def ellipse(self, cx, cy, rx, ry, colour, paint=0, height=None):
        b = (int((cx - rx) * PXM), int((self.h_m - cy - ry) * PXM), int((cx + rx) * PXM), int((self.h_m - cy + ry) * PXM))
        self.dc.ellipse(b, fill=colour + (255,)); self.dp.ellipse(b, fill=255 if paint else 0)
        if height is not None:
            self.dh.ellipse(b, fill=height)

    def done(self, name):
        REG[name] = (self.c, self.h, self.p, self.r, [self.w_m, self.h_m])


GLASS, DARK, CHROME, BLACK, RUBBER = (34, 40, 46), (40, 40, 40), (176, 178, 180), (26, 26, 26), (30, 30, 30)
LAMP, AMBER, RED = (210, 210, 196), (200, 130, 40), (150, 30, 26)


def car_side(name, L, H, glass, doors, lights_front, lights_rear, bumper_y, wheels, trim_y):
    pen = Pen(L, H)
    pen.poly(glass, GLASS, rough=40)
    for g in doors:
        pen.line(g, (120, 120, 118), 0.008, height=60)
    pen.rect(0, bumper_y - 0.05, 0.12, bumper_y + 0.05, CHROME, rough=60); pen.rect(L - 0.12, bumper_y - 0.05, L, bumper_y + 0.05, CHROME, rough=60)
    pen.line([(0.2, trim_y), (L - 0.2, trim_y)], (150, 150, 148), 0.012)
    for z, r in wheels:                                                    # the arches' shade behind the wheels
        pen.ellipse(z, r, r + 0.04, r + 0.04, (24, 24, 24))
    pen.rect(L - 0.06, lights_front[0], L, lights_front[1], AMBER); pen.rect(0, lights_rear[0], 0.06, lights_rear[1], RED)
    pen.done(name + "_side")


def car_end(name, W, H, glass, lamps, grille, plate_y, bumper_y, rear=False):
    pen = Pen(W, H)
    pen.poly(glass, GLASS, rough=40)
    if grille:
        pen.poly(grille, DARK, height=60)
    for cx, cy, r in lamps:
        if rear:
            pen.rect(cx - r, cy - r * 0.7, cx + r, cy + r * 0.7, RED, rough=40)
        else:
            pen.ellipse(cx, cy, r, r, LAMP, height=200); pen.ellipse(cx, cy, r * 0.7, r * 0.7, (236, 236, 226))
    pen.rect(W / 2 - 0.26, plate_y - 0.06, W / 2 + 0.26, plate_y + 0.06, (230, 230, 226)); pen.line([(W / 2 - 0.24, plate_y), (W / 2 + 0.24, plate_y)], BLACK, 0.03)
    pen.rect(0.05, bumper_y - 0.05, W - 0.05, bumper_y + 0.05, CHROME, rough=60)
    pen.done(name + ("_rear" if rear else "_front"))


def car_top(name, L, W, glass_spans):
    pen = Pen(L, W)
    for z0, z1, inset in glass_spans:                                      # windscreen and rear screen seen from above
        pen.rect(z0, inset, z1, W - inset, GLASS, rough=40)
    pen.line([(0.05, W / 2), (L - 0.05, W / 2)], (190, 188, 184), 0.004)
    pen.done(name + "_top")


def wheel_face(name, r, rim, hub, colour=(170, 172, 174)):
    pen = Pen(2 * r, 2 * r)
    pen.ellipse(r, r, r, r, RUBBER, height=170)
    pen.ellipse(r, r, rim, rim, colour, height=140)
    pen.ellipse(r, r, hub, hub, (200, 202, 204), height=200)
    for k in range(4):
        a = k * math.pi / 2 + 0.3
        pen.ellipse(r + math.cos(a) * hub * 1.5, r + math.sin(a) * hub * 1.5, 0.012, 0.012, DARK)
    pen.done(name)


def tread(name, w_m, circ_m, lug=False):
    pen = Pen(w_m, circ_m); pen.rect(0, 0, w_m, circ_m, RUBBER, height=150, rough=230)
    n = int(circ_m / (0.12 if lug else 0.05))
    for k in range(n):
        y = circ_m * k / n
        if lug:                                                            # a tractor's chevron lugs
            pen.poly([(0.0, y), (w_m / 2, y + 0.1), (w_m, y), (w_m, y + 0.05), (w_m / 2, y + 0.15), (0, y + 0.05)], (40, 40, 40), height=230)
        else:
            pen.line([(0.02, y), (w_m - 0.02, y)], (18, 18, 18), 0.01, height=90)
    pen.done(name)


# ---- the Trabant 601 (L 3.555, W 1.504, H 1.44, wheelbase 2.02; the ADAC's figures)
TRA = dict(L=3.555, W=1.504, Wc=1.32, H=1.44, wheels=[(0.90, 0.28), (2.92, 0.28)])
car_side("trabant", 3.555, 1.44, [(0.75, 0.93), (2.42, 0.93), (2.05, 1.36), (0.92, 1.36)],
         [[(1.55, 0.3), (1.55, 1.36)], [(2.42, 0.3), (2.42, 0.93)]], (0.55, 0.62), (0.55, 0.65), 0.42, TRA["wheels"], 0.62)
car_end("trabant", 1.504, 1.44, [(0.22, 0.95), (1.28, 0.95), (1.18, 1.36), (0.32, 1.36)], [(0.28, 0.66, 0.08), (1.22, 0.66, 0.08)],
        [(0.45, 0.45), (1.05, 0.45), (1.05, 0.58), (0.45, 0.58)], 0.36, 0.28)
car_end("trabant", 1.504, 1.44, [(0.28, 0.95), (1.22, 0.95), (1.12, 1.30), (0.38, 1.30)], [(0.25, 0.7, 0.07), (1.25, 0.7, 0.07)], None, 0.55, 0.3, True)
car_top("trabant", 3.555, 1.504, [(2.05, 2.55, 0.18), (0.62, 0.85, 0.22)])
# ---- the Wartburg 353 (L 4.22, W 1.64, H 1.46; wheelbase 2.45)
WAR = dict(L=4.22, W=1.64, Wc=1.44, H=1.46, wheels=[(0.97, 0.29), (3.42, 0.29)])
car_side("wartburg", 4.22, 1.46, [(1.10, 0.93), (2.95, 0.93), (2.50, 1.40), (1.42, 1.40)],
         [[(1.70, 0.3), (1.70, 1.40)], [(2.62, 0.3), (2.62, 1.40)], [(1.0, 0.3), (1.0, 0.9)]], (0.62, 0.70), (0.66, 0.78), 0.40, WAR["wheels"], 0.70)
car_end("wartburg", 1.64, 1.46, [(0.2, 0.95), (1.44, 0.95), (1.32, 1.40), (0.32, 1.40)], [(0.22, 0.66, 0.09), (1.42, 0.66, 0.09)],
        [(0.36, 0.56), (1.28, 0.56), (1.28, 0.76), (0.36, 0.76)], 0.40, 0.34)
car_end("wartburg", 1.64, 1.46, [(0.3, 0.97), (1.34, 0.97), (1.22, 1.36), (0.42, 1.36)], [(0.24, 0.72, 0.1), (1.40, 0.72, 0.1)], None, 0.5, 0.36, True)
car_top("wartburg", 4.22, 1.64, [(2.50, 2.95, 0.2), (1.05, 1.42, 0.24)])
# ---- the Barkas B 1000 van (L 4.52, W 1.86, H 1.93 as museum-digital; wheelbase 2.40 as Autobild)
BAR = dict(L=4.52, W=1.86, H=1.93, wheels=[(1.37, 0.32), (3.77, 0.32)])
car_side("barkas", 4.52, 1.93, [(0.35, 1.12), (4.30, 1.12), (4.24, 1.70), (0.35, 1.70)],
         [[(3.50, 0.32), (3.50, 1.80)], [(2.2, 0.32), (2.2, 1.80)], [(1.2, 1.05), (1.2, 1.80)], [(0.05, 0.32), (0.05, 1.80)]], (0.62, 0.72), (0.48, 0.66), 0.42, BAR["wheels"], 1.00)
car_end("barkas", 1.86, 1.93, [(0.12, 1.06), (1.74, 1.06), (1.66, 1.74), (0.20, 1.74)], [(0.30, 0.78, 0.09), (1.56, 0.78, 0.09)],
        [(0.62, 0.62), (1.24, 0.62), (1.24, 0.96), (0.62, 0.96)], 0.46, 0.40)
car_end("barkas", 1.86, 1.93, [], [(0.16, 0.6, 0.06), (1.70, 0.6, 0.06)], None, 0.5, 0.38, True)
car_top("barkas", 4.52, 1.86, [(4.1, 4.4, 0.12)])
wheel_face("car_wheel", 0.30, 0.2, 0.1)
tread("car_tread", 0.18, 1.9)
# ---- the tractor's and the trailer's parts
pen = Pen(2.2, 1.0); pen.rect(0, 0, 2.2, 1.0, PAINT, paint=1); pen.line([(0.2, 0.75), (1.9, 0.75)], (230, 230, 226), 0.04)
pen.rect(1.9, 0.2, 2.2, 0.7, DARK, height=60); pen.done("tractor_hood_side")
pen = Pen(0.9, 1.0); pen.rect(0, 0, 0.9, 1.0, PAINT, paint=1)
pen.rect(0.12, 0.2, 0.78, 0.9, (150, 152, 150), height=80); pen.ellipse(0.12, 0.35, 0.07, 0.07, LAMP); pen.ellipse(0.78, 0.35, 0.07, 0.07, LAMP)
pen.done("tractor_hood_front")
pen = Pen(1.3, 1.4); pen.rect(0, 0, 1.3, 1.4, (206, 208, 206), rough=120)
pen.rect(0.08, 0.5, 1.22, 1.32, GLASS, rough=40); pen.line([(0.65, 0.5), (0.65, 1.32)], (206, 208, 206), 0.04); pen.done("tractor_cab")
pen = Pen(1.0, 1.0); pen.rect(0, 0, 1.0, 1.0, (120, 124, 128), rough=170); pen.done("chassis_grey")
wheel_face("tractor_rear_wheel", 0.79, 0.45, 0.18, (196, 64, 52))
wheel_face("tractor_front_wheel", 0.47, 0.3, 0.1, (196, 64, 52))
tread("tractor_tread", 0.46, 5.0, lug=True)
pen = Pen(4.4, 0.6); pen.rect(0, 0, 4.4, 0.6, (128, 112, 88), paint=0, rough=200)
for k in range(9):
    pen.line([(0.0, 0.6 * k / 8), (4.4, 0.6 * k / 8)], (90, 78, 62), 0.012, height=80)
for k in range(6):
    pen.rect(4.4 * k / 5 - 0.03, 0, 4.4 * k / 5 + 0.03, 0.6, (88, 96, 92), height=200)
pen.done("trailer_side")
# ---- the moped's and the bicycles' side cards (cut out)
def cut_card(name, w_m, h_m, draw):
    im = Image.new("RGBA", (int(w_m * PXM * 2), int(h_m * PXM * 2)), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    s = PXM * 2; Hp = h_m * s
    draw(d, s, Hp)
    im = im.resize((int(w_m * PXM), int(h_m * PXM)), Image.LANCZOS)
    pm = im.getchannel("A").point(lambda v: 0)
    REG[name] = (im, Image.new("L", im.size, 128), pm, Image.new("L", im.size, 140), [w_m, h_m])


def moped(d, s, Hp):                                                     # the Simson S51: 16-inch wheels, its tank, seat, engine
    Y = lambda y: Hp - y * s
    for cx in (0.3, 1.55):
        d.ellipse((cx * s - 0.3 * s, Y(0.6), cx * s + 0.3 * s, Y(0.0)), outline=(25, 25, 25, 255), width=int(0.06 * s))
        d.ellipse((cx * s - 0.05 * s, Y(0.35), cx * s + 0.05 * s, Y(0.25)), fill=(170, 170, 170, 255))
    d.polygon([(0.55 * s, Y(0.55)), (1.25 * s, Y(0.75)), (1.4 * s, Y(0.55)), (0.75 * s, Y(0.4))], fill=(160, 160, 158, 255))
    d.polygon([(1.05 * s, Y(0.82)), (1.4 * s, Y(0.86)), (1.45 * s, Y(0.72)), (1.1 * s, Y(0.7))], fill=(200, 60, 50, 255))   # the tank
    d.polygon([(0.45 * s, Y(0.8)), (1.05 * s, Y(0.82)), (1.05 * s, Y(0.74)), (0.45 * s, Y(0.72))], fill=(30, 30, 30, 255))    # the seat
    d.line((1.55 * s, Y(0.3), 1.42 * s, Y(1.0)), fill=(170, 170, 170, 255), width=int(0.04 * s))
    d.line((1.3 * s, Y(1.02), 1.6 * s, Y(1.0)), fill=(40, 40, 40, 255), width=int(0.03 * s))
    d.rectangle((0.75 * s, Y(0.5), 1.1 * s, Y(0.25)), fill=(110, 110, 108, 255))                                             # the engine
    d.line((0.3 * s, Y(0.3), 0.75 * s, Y(0.42)), fill=(150, 150, 150, 255), width=int(0.04 * s))
    d.line((0.25 * s, Y(0.62), 0.65 * s, Y(0.66)), fill=(200, 60, 50, 255), width=int(0.04 * s))                             # the mudguard


def bicycle(d, s, Hp):                                                   # a sit-up bicycle: 28-inch wheels, its frame, saddle, bars
    Y = lambda y: Hp - y * s
    for cx in (0.36, 1.42):
        d.ellipse((cx * s - 0.35 * s, Y(0.7), cx * s + 0.35 * s, Y(0.0)), outline=(25, 25, 25, 255), width=int(0.025 * s))
        for k in range(12):
            a = k * math.pi / 6
            d.line((cx * s, Y(0.35), cx * s + math.cos(a) * 0.33 * s, Y(0.35) + math.sin(a) * 0.33 * s), fill=(150, 150, 150, 255), width=2)
    col = (40, 70, 120, 255); w = int(0.03 * s)
    for a, b in (((0.36, 0.35), (0.85, 0.35)), ((0.85, 0.35), (0.72, 0.85)), ((0.72, 0.85), (1.32, 0.85)), ((1.32, 0.85), (1.42, 0.35)),
                 ((0.85, 0.35), (1.32, 0.85)), ((0.36, 0.35), (0.72, 0.85))):
        d.line((a[0] * s, Y(a[1]), b[0] * s, Y(b[1])), fill=col, width=w)
    d.line((0.65 * s, Y(0.95), 0.85 * s, Y(0.95)), fill=(30, 30, 30, 255), width=int(0.05 * s))
    d.line((1.32 * s, Y(0.85), 1.3 * s, Y(1.05)), fill=(170, 170, 170, 255), width=w); d.line((1.2 * s, Y(1.05), 1.42 * s, Y(1.08)), fill=(170, 170, 170, 255), width=w)


cut_card("moped_side", 1.9, 1.08, moped)
cut_card("bicycle_side", 1.8, 1.1, bicycle)
pen = Pen(0.5, 0.5); pen.rect(0, 0, 0.5, 0.5, (140, 142, 140), rough=110); pen.done("steel")

# ---------------------------------------------------------------- packing the atlas (shelves, tallest first)
GUT = 6
items = sorted(REG.items(), key=lambda kv: -kv[1][0].size[1])
albedo = Image.new("RGBA", (S, S), (0, 0, 0, 0)); normal = Image.new("RGB", (S, S), (128, 128, 255)); orm = Image.new("RGB", (S, S), (255, 160, 0))
spec = {"about": "The street vehicles' atlas (a video game asset). rect: [x, y, width, height] in texels from the top-left; uv: "
                 "[u0, v0, u1, v1] as glTF reads it; metres: the region's size on the vehicle.", "size": [S, S], "regions": {}}
shelves = []; Wm = np.zeros((S, S, 4), np.float32)


def hnormal(h, strength=3.0):
    a = np.asarray(h).astype(np.float32) / 255
    dx = np.roll(a, -1, 1) - np.roll(a, 1, 1); dy = np.roll(a, -1, 0) - np.roll(a, 1, 0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(a)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return Image.fromarray(np.uint8(np.dstack([(nx / l + 1) * 127.5, (ny / l + 1) * 127.5, (nz / l + 1) * 127.5])))


def nz(h, w, cells):
    return np.asarray(Image.fromarray(np.uint8(rng.random((max(2, h // cells), max(2, w // cells))) * 255)).resize((w, h), Image.BICUBIC)).astype(np.float32) / 255


for name, (c, hh, pm, rr, metres) in items:
    w, h = c.size
    for sh in shelves:
        if sh[2] + w + GUT <= S and h <= sh[1]:
            x, y = sh[2], sh[0]; sh[2] += w + GUT; break
    else:
        top = shelves[-1][0] + shelves[-1][1] + GUT if shelves else GUT
        shelves.append([top, h, GUT + w + GUT]); x, y = GUT, top
    assert y + h <= S, ("the atlas overflows", name)
    # the paint's grain and a little wear in the albedo itself (the masks carry the rest)
    a = np.asarray(c).astype(np.float32); g = 0.96 + 0.05 * nz(h, w, 24)
    a[..., :3] *= g[..., None]
    albedo.paste(Image.fromarray(np.uint8(np.clip(a, 0, 255)), "RGBA"), (x, y))
    normal.paste(hnormal(hh.filter(ImageFilter.GaussianBlur(1)), 2.5), (x, y))
    orm.paste(Image.merge("RGB", (Image.new("L", (w, h), 255), rr, pm)), (x, y))
    z = np.linspace(1, 0, h)[:, None]
    grime = np.clip(nz(h, w, 40) * 0.8 - 0.4 + 0.8 * z ** 2.5, 0, 1); dust = np.clip(nz(h, w, 48) * 1.0 - 0.5, 0, 1) * 0.6   # soft: a film, not blotches
    Wm[y:y + h, x:x + w] = np.dstack([grime, dust, np.zeros((h, w)), nz(h, w, 6)])
    spec["regions"][name] = {"rect": [x, y, w, h], "uv": [x / S, y / S, (x + w) / S, (y + h) / S], "metres": metres}
# alpha: the cut cards soft-edged, the colour bled; everything else opaque
al = albedo.getchannel("A")
a = np.asarray(albedo).astype(np.float32); hard = a[..., 3:] / 255; rgb = a[..., :3]
blur = np.asarray(Image.fromarray(np.uint8(rgb * hard)).resize((128, 128), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)
wgt = np.asarray(Image.fromarray(np.uint8(hard[..., 0] * 255)).resize((128, 128), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)[..., None] / 255
rgb = np.where(hard > 0.5, rgb, np.where(wgt > 0.005, blur / np.maximum(wgt, 0.005), 90))
alp = np.asarray(al.filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32)[..., None]
Image.fromarray(np.uint8(np.clip(np.dstack([rgb, alp]), 0, 255)), "RGBA").save(os.path.join(OUT, "streetcars_albedo.png"))
normal.save(os.path.join(OUT, "streetcars_normal.png")); orm.save(os.path.join(OUT, "streetcars_orm.png"))
Image.fromarray(np.uint8(np.clip(Wm * 255, 0, 255)), "RGBA").resize((S // 2, S // 2), Image.BOX).save(os.path.join(OUT, "streetcars_weather.png"))
spec["weathering"] = {
    "texture": "streetcars_weather.png", "size": [S // 2, S // 2], "colorSpace": "linear",
    "about": "The house trim sheet's weathering (assets/houses/trim.json), dialled per vehicle by `wear`.",
    "grime": {"channel": "r", "colour": [72, 62, 50], "strength": 0.5, "formula": "albedo = mix(albedo, colour, clamp(wear * strength * r, 0, 1))"},
    "dust": {"channel": "g", "colour": [150, 140, 118], "strength": 0.3, "formula": "albedo = mix(albedo, colour, wear * strength * g)"},
    "moss": {"channel": "b", "note": "unused here (0)"},
    "variation": {"channel": "a", "formula": "albedo *= 1 + toneStrength * (a - 0.5) * 2", "toneStrength": 0.08},
}
spec["paint"] = {"mask": "streetcars_orm.png's B (metallicFactor 0): 1 where Rendering tints the body per instance",
                 "palette1985": {"trabant": [[180, 184, 168], [96, 140, 170], [210, 196, 150], [140, 40, 36]],
                                 "wartburg": [[196, 150, 70], [120, 140, 110], [170, 170, 172], [70, 90, 120]],
                                 "barkas": [[180, 50, 40], [214, 212, 204], [70, 110, 80], [80, 110, 150]],
                                 "tractor": [[190, 60, 48], [70, 120, 180]]}}
with open(os.path.join(OUT, "streetcars_atlas.json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(spec, f, indent=1); f.write("\n")
A = spec["regions"]


# ---------------------------------------------------------------- geometry
def ear_clip(poly):
    """Triangles of a simple polygon (2D, either winding)."""
    pts = list(range(len(poly)))
    area = sum(poly[i][0] * poly[(i + 1) % len(poly)][1] - poly[(i + 1) % len(poly)][0] * poly[i][1] for i in range(len(poly)))
    ccw = area > 0; out = []
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    def inside(p, a, b, c):
        d1, d2, d3 = cross(a, b, p), cross(b, c, p), cross(c, a, p)
        return (d1 >= 0 and d2 >= 0 and d3 >= 0) or (d1 <= 0 and d2 <= 0 and d3 <= 0)
    guard = 0
    while len(pts) > 3 and guard < 10000:
        guard += 1
        for k in range(len(pts)):
            i0, i1, i2 = pts[k - 1], pts[k], pts[(k + 1) % len(pts)]
            a, b, c = poly[i0], poly[i1], poly[i2]
            cv = cross(a, b, c)
            if (cv > 1e-12) != ccw:
                continue
            if any(inside(poly[j], a, b, c) for j in pts if j not in (i0, i1, i2)):
                continue
            out.append((i0, i1, i2)); pts.pop(k); break
    out.append(tuple(pts))
    return out


class Mesh:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.idx = [], [], [], []

    def tri_list(self, P, uvs, tris, normal):
        base = len(self.pos)
        for p, t in zip(P, uvs):
            self.pos.append(tuple(float(v) for v in p)); self.nrm.append(tuple(normal)); self.uv.append(t)
        for a, b, c in tris:
            self.idx += [base + a, base + b, base + c]

    def face(self, P, region, mapping):
        """A planar face, its uvs by projection onto `region`: mapping(p) -> (s, t) in 0..1 from the region's
        bottom-left."""
        P = [np.array(p, float) for p in P]
        n = np.zeros(3)
        for i in range(len(P)):
            n += np.cross(P[i], P[(i + 1) % len(P)])
        n = n / (np.linalg.norm(n) or 1)
        u0, v0, u1, v1 = A[region]["uv"]
        uvs = []
        for p in P:
            s, t = mapping(p)
            uvs.append((u0 + min(1, max(0, s)) * (u1 - u0), v1 - min(1, max(0, t)) * (v1 - v0)))
        # triangulate in the face's own plane
        ax = np.argmax(np.abs(n)); keep = [k for k in range(3) if k != ax]
        tris = ear_clip([(p[keep[0]], p[keep[1]]) for p in P])
        self.tri_list(P, uvs, tris, n)

    def tris(self):
        return len(self.idx) // 3


def prism(m, prof, hw, name, L, H, W, z_off=0.0, regions=None):
    """A profile (z, y) extruded from -hw to +hw; sides on <name>_side, the loop's faces on its front, rear or top
    images by their facing; regions overrides the images' names."""
    rg = regions or {"side": name + "_side", "front": name + "_front", "rear": name + "_rear", "top": name + "_top"}
    side_map = lambda p: ((p[2] - z_off) / L, p[1] / H)
    side_mapL = side_map                                                  # not mirrored: each painted arch over its own wheel
    end_map = lambda p: ((p[0] + W / 2) / W, p[1] / H)
    top_map = lambda p: ((p[2] - z_off) / L, (p[0] + W / 2) / W)
    n = len(prof)
    m.face([(hw, y, z) for z, y in prof], rg["side"], side_map)
    m.face([(-hw, y, z) for z, y in reversed(prof)], rg["side"], side_mapL)
    for i in range(n):
        (za, ya), (zb, yb) = prof[i], prof[(i + 1) % n]
        P = [(hw, ya, za), (-hw, ya, za), (-hw, yb, zb), (hw, yb, zb)]
        dz, dy = zb - za, yb - ya
        nzv, nyv = dy, -dz                                                # the loop's outward normal (profile counter-clockwise)
        if abs(nyv) >= abs(nzv):
            m.face(P, rg["top"], top_map)
        else:
            m.face(P, rg["front"] if nzv > 0 else rg["rear"], end_map)


def ccw(prof):
    a = sum(prof[i][0] * prof[(i + 1) % len(prof)][1] - prof[(i + 1) % len(prof)][0] * prof[i][1] for i in range(len(prof)))
    return prof if a > 0 else list(reversed(prof))


def arch(z, r, steps=5):
    """The arch's points over a wheel, rear to front along the body's foot."""
    rr = r + 0.05
    return [(z - rr * math.cos(math.pi * k / steps), r + rr * math.sin(math.pi * k / steps)) for k in range(steps + 1)][::-1][::-1]


def wheel(m, x, z, r, w, face_region, tread_region, n=8, outward=1):
    ring = [(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    xo, xi = x + outward * w / 2, x - outward * w / 2
    cap = [(xo, r + b, z + a) for a, b in ring]
    m.face(cap if outward > 0 else cap[::-1], face_region, lambda p: (0.5 + (p[2] - z) / (2 * r), 0.5 + (p[1] - r) / (2 * r)))
    for k in range(n):
        (a0, b0), (a1, b1) = ring[k], ring[(k + 1) % n]
        P = [(xo, r + b0, z + a0), (xo, r + b1, z + a1), (xi, r + b1, z + a1), (xi, r + b0, z + a0)]
        if outward < 0:
            P = P[::-1]
        m.face(P, tread_region, lambda p, k=k: (0.5, (k + 0.5) / n))


def box(m, x0, x1, y0, y1, z0, z1, region, sides=("front", "back", "left", "right", "top")):
    F = {"front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
         "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
         "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
         "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
         "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)]}
    mp = {"front": lambda p: ((p[0] - x0) / (x1 - x0), (p[1] - y0) / (y1 - y0)), "back": lambda p: ((x1 - p[0]) / (x1 - x0), (p[1] - y0) / (y1 - y0)),
          "left": lambda p: ((p[2] - z0) / (z1 - z0), (p[1] - y0) / (y1 - y0)), "right": lambda p: ((z1 - p[2]) / (z1 - z0), (p[1] - y0) / (y1 - y0)),
          "top": lambda p: ((p[2] - z0) / (z1 - z0), (p[0] - x0) / (x1 - x0))}
    for k in sides:
        reg = region[k] if isinstance(region, dict) else region
        m.face(F[k], reg, mp[k])


def card(m, x, z0, z1, y0, y1, region, flip=False):
    P = [(x, y0, z0), (x, y0, z1), (x, y1, z1), (x, y1, z0)]
    m.face(P if not flip else P[::-1], region, lambda p: (((p[2] - z0) / (z1 - z0)) if not flip else ((p[2] - z0) / (z1 - z0)), (p[1] - y0) / (y1 - y0)))


pieces, info = {}, {}


def car(name, d, body, cabin, Wc):
    m = Mesh(); L, W, H = d["L"], d["W"], d["H"]
    prism(m, ccw(body), W / 2, name, L, H, W)
    if cabin:
        prism(m, ccw(cabin), Wc / 2, name, L, H, W)
    for z, r in d["wheels"]:
        for s in (-1, 1):
            wheel(m, s * (W / 2 - 0.13), z, r, 0.18, "car_wheel", "car_tread", 8, s)
    for p in m.pos:                                                       # the origin under the middle: z from -L/2
        pass
    m.pos = [(p[0], p[1], p[2] - L / 2) for p in m.pos]
    pieces[name] = m; info[name] = {"length": L, "width": W, "height": H, "triangles": m.tris(), "paintable": True}


def profile(L, foot, wheels, top_pts):
    """A body's outline: along its foot from the rear, up over each wheel arch, then its upper line from the front back."""
    pts = [(0.0, foot)]
    for z, r in sorted(wheels):
        pts += arch(z, r)
    pts += [(L, foot)]
    return pts + top_pts


tw = TRA["wheels"]
car("trabant", TRA, profile(3.555, 0.26, tw, [(3.555, 0.62), (3.45, 0.84), (2.55, 0.90), (0.62, 0.90), (0.0, 0.74)]),
    [(2.55, 0.90), (2.05, 1.42), (0.85, 1.44), (0.62, 0.92), (0.62, 0.90)], TRA["Wc"])
ww = WAR["wheels"]
car("wartburg", WAR, profile(4.22, 0.27, ww, [(4.22, 0.62), (4.12, 0.86), (2.95, 0.92), (1.05, 0.95), (0.02, 0.95), (0.0, 0.86)]),
    [(2.95, 0.92), (2.50, 1.44), (1.42, 1.46), (1.05, 0.97), (1.05, 0.95)], WAR["Wc"])
bw = BAR["wheels"]
car("barkas", BAR, profile(4.52, 0.30, bw, [(4.48, 0.42), (4.52, 0.62), (4.52, 1.04), (4.44, 1.42), (4.32, 1.74), (4.16, 1.88), (3.95, 1.93),
                                               (0.2, 1.93), (0.05, 1.88), (0.0, 1.76)]), None, 0)

# ---- the ZT 300: a hood over the engine, a cab behind it, the big rear wheels, the front wheels, an exhaust stack
m = Mesh()
box(m, -0.45, 0.45, 0.95, 1.85, 0.6, 2.75, {"front": "tractor_hood_front", "back": "chassis_grey", "left": "tractor_hood_side", "right": "tractor_hood_side", "top": "tractor_hood_side"})
box(m, -0.4, 0.4, 0.55, 0.95, -0.9, 2.95, "chassis_grey", ("front", "left", "right", "top"))
box(m, -0.65, 0.65, 0.95, 2.65, -1.35, 0.25, "tractor_cab")
for s in (-1, 1):
    wheel(m, s * 0.86, -0.95, 0.79, 0.46, "tractor_rear_wheel", "tractor_tread", 12, s)
    wheel(m, s * 0.76, 2.05, 0.47, 0.20, "tractor_front_wheel", "tractor_tread", 10, s)
    box(m, s * 0.86 - 0.26, s * 0.86 + 0.26, 1.62, 1.68, -1.75, -0.15, "tractor_hood_side", ("top", "front", "back"))   # the fenders
box(m, 0.3, 0.38, 1.8, 2.95, 1.6, 1.68, "steel", ("front", "back", "left", "right", "top"))                          # the exhaust stack
pieces["tractor_zt300"] = m; info["tractor_zt300"] = {"length": 4.65, "width": 2.2, "height": 2.65, "triangles": m.tris(), "paintable": True,
                                                     "hitch": [0, 0.55, -1.45]}

# ---- the two-axle farm trailer: a board body on a frame, four wheels, a drawbar to the front
m = Mesh(); TL, TW_ = 4.4, 2.2
box(m, -TW_ / 2, TW_ / 2, 1.0, 1.6, -TL / 2, TL / 2, {"front": "trailer_side", "back": "trailer_side", "left": "trailer_side", "right": "trailer_side", "top": "trailer_side"},
    ("front", "back", "left", "right"))
box(m, -TW_ / 2 + 0.05, TW_ / 2 - 0.05, 1.0, 1.04, -TL / 2 + 0.05, TL / 2 - 0.05, "trailer_side", ("top",))
box(m, -0.5, 0.5, 0.82, 1.0, -TL / 2 + 0.2, TL / 2 - 0.2, "chassis_grey", ("left", "right", "front", "back"))
for z in (-1.3, 1.3):
    for s in (-1, 1):
        wheel(m, s * 0.85, z, 0.45, 0.24, "tractor_front_wheel", "tractor_tread", 8, s)
for s in (-1, 1):
    box(m, s * 0.5 - 0.04, s * 0.5 + 0.04, 0.6, 0.68, TL / 2, TL / 2 + 1.45, "chassis_grey", ("left", "right", "top"))
pieces["trailer_2axle"] = m; info["trailer_2axle"] = {"length": TL + 1.45, "width": TW_, "height": 1.6, "triangles": m.tris(), "paintable": False,
                                                      "eye": [0, 0.64, TL / 2 + 1.45], "note": "its drawbar eye on the tractor's hitch"}

# ---- the Simson S51: two side cards a hand apart, its bars across
m = Mesh()
for x in (-0.06, 0.06):
    card(m, x, -0.95, 0.95, 0.0, 1.08, "moped_side")
box(m, -0.34, 0.34, 0.99, 1.02, 0.5, 0.53, "steel")
pieces["moped_s51"] = m; info["moped_s51"] = {"length": 1.9, "width": 0.68, "height": 1.08, "triangles": m.tris(), "paintable": False}

# ---- a bicycle stand with three bicycles: an iron rack and the bicycles as side cards
m = Mesh()
box(m, -1.3, 1.3, 0.3, 0.34, -0.3, -0.26, "steel", ("front", "back", "top"))
for xs in (-1.3, 1.3):
    box(m, xs - 0.02, xs + 0.02, 0.0, 0.34, -0.32, -0.24, "steel", ("front", "back", "left", "right"))
for k, xs in enumerate((-0.8, 0.0, 0.8)):
    for d in (-0.03, 0.03):
        card(m, xs + d, -0.9, 0.9, 0.0, 1.1, "bicycle_side")
pieces["bicycle_stand"] = m; info["bicycle_stand"] = {"length": 2.6, "width": 1.8, "height": 1.1, "triangles": m.tris(), "paintable": False,
                                                      "note": "three bicycles across a rack, their rear wheels in it"}
for k, v in info.items():
    assert v["triangles"] <= 400, (k, v["triangles"])

# ---------------------------------------------------------------- the glTF binary
chunks, views, accessors, off = [], [], [], 0


def acc(vals, typ, kind=5126, target=34962, minmax=False):
    global off
    flat = [x for v in vals for x in (v if isinstance(v, (tuple, list)) else (v,))]
    buf = struct.pack(f"<{len(flat)}{'f' if kind == 5126 else 'H'}", *flat); pad = (4 - len(buf) % 4) % 4
    views.append({"buffer": 0, "byteOffset": off, "byteLength": len(buf), "target": target}); chunks.append(buf + b"\0" * pad); off += len(buf) + pad
    a = {"bufferView": len(views) - 1, "componentType": kind, "count": len(vals), "type": typ}
    if minmax:
        a["min"] = [min(v[i] for v in vals) for i in range(3)]; a["max"] = [max(v[i] for v in vals) for i in range(3)]
    accessors.append(a); return len(accessors) - 1


meshes, nodes = [], []
for k, m in pieces.items():
    at = {"POSITION": acc(m.pos, "VEC3", minmax=True), "NORMAL": acc(m.nrm, "VEC3"), "TEXCOORD_0": acc(m.uv, "VEC2")}
    meshes.append({"name": k, "primitives": [{"attributes": at, "indices": acc(m.idx, "SCALAR", 5123, 34963), "material": 0}]})
    nodes.append({"name": k, "mesh": len(meshes) - 1, "extras": info[k]})
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/streetcars/tools/build_streetcars.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "streetcars", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2},
                                                                  "metallicFactor": 0.0},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True, "extras": {"paintMask": "ORM's B", "weather": "streetcars_weather.png"}}],
     "images": [{"uri": "streetcars_albedo.png"}, {"uri": "streetcars_normal.png"}, {"uri": "streetcars_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "streetcars.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
