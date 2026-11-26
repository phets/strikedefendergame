"""The SA-9's detail maps (a video game: the strike game's 1985 Soviet wheeled missile launcher), painted by script for the
bake: the road wheel's face, the idler's, the drive sprocket's and one track link (the T-72's tools, its road wheel
redrawn as a tyre on its rim). Each is RGB: R the height (for the bump), G where
it is rubber, B where it is bare steel; the rest is painted. They are bake inputs, not shipped.

    python assets/vehicles/sa9/tools/detail_maps.py <out dir>

Shapes from the Commons photos in sources.json: the wheel's deep tyre with its lugs showing on the shoulder, the
steel rim's disc with its bolts and the tyre-pressure hub; the idler's eight round holes; the sprocket's twelve teeth; the link's
two pinned shoes, the grouser across them and the guide horn between.
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
N = 512


def layers():
    return [Image.new("L", (N, N), v) for v in (128, 0, 0)]


def save(name, h, rub, steel, blur=1.5):
    h = h.filter(ImageFilter.GaussianBlur(blur))
    Image.merge("RGB", (h, rub, steel)).save(os.path.join(OUT, name + ".png"))


def ring(d, r0, r1, fill):
    c = N / 2
    d.ellipse((c - r1, c - r1, c + r1, c + r1), fill=fill)
    if r0 > 0:
        d.ellipse((c - r0, c - r0, c + r0, c + r0), fill=None)


def road_wheel():
    """The face: a deep tyre (the outer half of the radius) with its shoulder lugs, the steel rim's lip, a dished disc
    with eight bolts and the central hub of the tyre-pressure system."""
    h, rub, st = layers(); dh, dr = ImageDraw.Draw(h), ImageDraw.Draw(rub)
    c, R = N / 2, N / 2 - 2
    dh.ellipse((c - R, c - R, c + R, c + R), fill=150); dr.ellipse((c - R, c - R, c + R, c + R), fill=255)
    for k in range(28):                                                 # the lugs on the shoulder, a step proud
        a0 = 2 * math.pi * k / 28
        pts = [(c + r * math.cos(a0 + d), c + r * math.sin(a0 + d)) for r, d in
               [(R * 0.86, -0.05), (R, -0.07), (R, 0.04), (R * 0.86, 0.06)]]
        dh.polygon(pts, fill=185)
    ds = R * 0.70
    dh.ellipse((c - ds, c - ds, c + ds, c + ds), fill=140)               # the sidewall's smooth band
    rt = R * 0.52                                                       # the tyre's bead: steel inside it
    dr.ellipse((c - rt, c - rt, c + rt, c + rt), fill=0)
    dh.ellipse((c - rt, c - rt, c + rt, c + rt), fill=190)               # the rim's lip
    rd = R * 0.46
    dh.ellipse((c - rd, c - rd, c + rd, c + rd), fill=120)               # the disc, dished in
    for k in range(8):                                                  # the bolts
        a = k * 2 * math.pi / 8; x, y = c + R * 0.30 * math.cos(a), c + R * 0.30 * math.sin(a)
        dh.ellipse((x - 9, y - 9, x + 9, y + 9), fill=220)
    rh = R * 0.17
    dh.ellipse((c - rh, c - rh, c + rh, c + rh), fill=210)               # the hub
    dh.ellipse((c - rh * 0.5, c - rh * 0.5, c + rh * 0.5, c + rh * 0.5), fill=235)
    save("wheel", h, rub, st)


def idler():
    """The front idler: a dished steel wheel with eight round holes, no tyre."""
    h, rub, st = layers(); dh = ImageDraw.Draw(h)
    c, R = N / 2, N / 2 - 2
    dh.ellipse((c - R, c - R, c + R, c + R), fill=170)
    dh.ellipse((c - R * 0.86, c - R * 0.86, c + R * 0.86, c + R * 0.86), fill=140)
    for k in range(8):
        a = k * math.pi / 4; x, y = c + R * 0.56 * math.cos(a), c + R * 0.56 * math.sin(a); r = R * 0.15
        dh.ellipse((x - r, y - r, x + r, y + r), fill=25)
    dh.ellipse((c - R * 0.22, c - R * 0.22, c + R * 0.22, c + R * 0.22), fill=210)
    save("idler", h, rub, st)


def sprocket():
    """The rear drive sprocket: twelve teeth (bare steel, worn bright), a dished disc with six holes."""
    h, rub, st = layers(); dh, ds = ImageDraw.Draw(h), ImageDraw.Draw(st)
    c, R = N / 2, N / 2 - 2
    pts = []
    for k in range(48):                                                 # twelve teeth round the rim
        a = k * 2 * math.pi / 48
        r = R if k % 4 in (1, 2) else R * 0.86
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    dh.polygon(pts, fill=175); ds.polygon(pts, fill=255)
    rr = R * 0.8
    dh.ellipse((c - rr, c - rr, c + rr, c + rr), fill=145); ds.ellipse((c - rr, c - rr, c + rr, c + rr), fill=0)
    for k in range(6):
        a = k * math.pi / 3; x, y = c + R * 0.5 * math.cos(a), c + R * 0.5 * math.sin(a); r = R * 0.13
        dh.ellipse((x - r, y - r, x + r, y + r), fill=30)
    dh.ellipse((c - R * 0.2, c - R * 0.2, c + R * 0.2, c + R * 0.2), fill=210)
    save("sprocket", h, rub, st)


def link():
    """One link, u along the track (its pitch), v across its width (0 the inner edge, 1 the outer): two shoes with
    the pins' ends, the grouser across, the guide horn in the middle (on the inner face it rises, here a raised block)."""
    h, rub, st = layers(); dh, ds = ImageDraw.Draw(h), ImageDraw.Draw(st)
    dh.rectangle((0, 0, N, N), fill=40)                                 # the gap between links
    dh.rectangle((N * 0.06, 0, N * 0.94, N), fill=140)                  # the shoe
    dh.rectangle((N * 0.30, 0, N * 0.70, N), fill=180)                  # the grouser bar across
    ds.rectangle((N * 0.30, 0, N * 0.70, N), fill=200)                  # worn bright where it meets the ground
    for y0 in (0.0, 0.92):                                              # the pins' ends at both edges
        dh.rectangle((0, N * y0, N, N * (y0 + 0.08)), fill=110)
    dh.rectangle((N * 0.12, N * 0.42, N * 0.88, N * 0.58), fill=210)    # the guide horn's base
    save("link", h, rub, st, blur=2)


road_wheel(); idler(); sprocket(); link()
print("detail maps in", OUT)
