"""The strike game's Observation Post Alpha of 1985 (a video game asset): the camp's atlas, one 1024 sheet for every
building of it, painted here (no download). Each region is drawn at its own metres, so a wall bay, a door or the hall's
ribbed steel reads the same size on every building.

    python assets/landmarks/op-alpha/tools/paint_camp.py assets/landmarks/op-alpha

Writes camp_albedo.png (sRGB), camp_normal.png (OpenGL), camp_orm.png (R occlusion, G roughness, B metalness) and
camp_atlas.json (each region's rect in texels from the top-left, its uv as glTF reads it, and the metres it covers).

**The finishes are parameters** (FINISH below): the walls', the fascia's, the roofs', the hall's steel and the tower's
concrete colours and roughness. The art direction of the case and table is still open (the owner, 2026-12-11), so a
finish is changed here and the sheet painted again; the geometry (build_camp.py) does not change.

@module
"""
import json, os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
N = 1024
rng = np.random.default_rng(1985)

# The finishes (sRGB 0..1 as painted; roughness 0..1; metalness 0..1): the field kit's 1985 army materials (the owner's
# look direction of 2026-12-11, its exact palette still being fixed): painted concrete, galvanised and olive-drab steel,
# off-white trim; no wood, no brass.
FINISH = {
    "wall": ((0.47, 0.48, 0.42), 0.82, 0.0),       # the barracks' panels, a pale army grey-green paint
    "trim": ((0.80, 0.80, 0.76), 0.6, 0.0),        # fascia, window frames: off-white
    "glass": ((0.10, 0.12, 0.13), 0.15, 0.0),
    "door": ((0.27, 0.29, 0.21), 0.7, 0.0),        # olive drab
    "plinth": ((0.46, 0.46, 0.44), 0.92, 0.0),     # concrete
    "roof": ((0.20, 0.20, 0.21), 0.95, 0.0),       # flat roofs' bitumen felt
    "hall": ((0.55, 0.57, 0.58), 0.5, 0.5),        # the vehicle hall's galvanised ribbed steel
    "hall_roof": ((0.49, 0.51, 0.52), 0.5, 0.5),
    "concrete": ((0.64, 0.64, 0.60), 0.9, 0.0),    # the tower's painted concrete
    "steel": ((0.27, 0.29, 0.22), 0.6, 0.4),       # railings, aerials: olive-drab steel
    "dark": ((0.07, 0.07, 0.07), 0.95, 0.0),       # the hall's open bay, undersides
    "container": ((0.30, 0.32, 0.22), 0.6, 0.3),   # olive drab
}

# Regions: rect [x, y, w, h] in texels, the metres they cover [w, h].
R = {
    "bay_window": ([0, 0, 256, 288], [3.0, 3.4]),
    "bay_plain": ([256, 0, 256, 288], [3.0, 3.4]),
    "bay_door": ([512, 0, 256, 288], [3.0, 3.4]),
    "fascia": ([768, 0, 256, 32], [3.0, 0.4]),
    "plinth": ([768, 32, 256, 64], [3.0, 0.8]),
    "roof_flat": ([768, 96, 256, 256], [6.0, 6.0]),
    "hall_wall": ([0, 288, 192, 320], [3.0, 5.0]),
    "hall_door": ([192, 288, 320, 256], [6.0, 4.8]),
    "hall_roof": ([512, 288, 192, 320], [3.0, 8.0]),
    "dark": ([192, 544, 64, 64], [1.0, 1.0]),
    "concrete": ([704, 352, 256, 256], [3.0, 3.0]),
    "cabin": ([0, 608, 512, 312], [4.6, 2.8]),
    "steel": ([512, 608, 128, 128], [1.0, 1.0]),
    "container": ([512, 736, 256, 160], [6.4, 2.6]),
    "shelter_roof": ([768, 736, 256, 128], [6.0, 3.0]),
}

alb = np.zeros((N, N, 3), np.float32)
hgt = np.zeros((N, N), np.float32)                 # relief for the normal map, m-ish
rough = np.ones((N, N), np.float32)
metal = np.zeros((N, N), np.float32)
occ = np.ones((N, N), np.float32)


def noise(h, w, scale, octaves=3):
    """Smooth value noise, h x w, features about `scale` texels."""
    out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0.0
    for o in range(octaves):
        s = max(1, int(scale / (2 ** o)))
        g = rng.random((h // s + 2, w // s + 2)).astype(np.float32)
        img = Image.fromarray((g * 255).astype(np.uint8)).resize(((w // s + 2) * s, (h // s + 2) * s), Image.BICUBIC)
        out += amp * (np.asarray(img, np.float32)[:h, :w] / 255.0); tot += amp; amp *= 0.5
    return out / tot


def fill(region, finish, vary=0.06, grain=24):
    (x, y, w, h), _ = R[region]
    col, r, m = FINISH[finish]
    n = noise(h, w, grain)
    alb[y:y + h, x:x + w] = np.array(col, np.float32) * (1 - vary + 2 * vary * n)[..., None]
    rough[y:y + h, x:x + w] = r; metal[y:y + h, x:x + w] = m
    return x, y, w, h


def px(region):
    """Texels a metre across and down in `region`."""
    (x, y, w, h), (mw, mh) = R[region]
    return w / mw, h / mh


def rect(region, x0, y0, x1, y1, finish=None, colour=None, relief=None, r=None, m=None):
    """A rectangle in `region`'s metres (x from the left, y from the bottom) painted."""
    (x, y, w, h), (mw, mh) = R[region]
    a, b = int(x + x0 / mw * w), int(x + x1 / mw * w)
    c, d = int(y + h - y1 / mh * h), int(y + h - y0 / mh * h)
    if finish:
        col, rr, mm = FINISH[finish]
        alb[c:d, a:b] = np.array(col, np.float32) * (0.95 + 0.1 * noise(d - c, b - a, 8))[..., None]
        rough[c:d, a:b] = rr; metal[c:d, a:b] = mm
    if colour is not None:
        alb[c:d, a:b] = colour
    if r is not None:
        rough[c:d, a:b] = r
    if m is not None:
        metal[c:d, a:b] = m
    if relief is not None:
        hgt[c:d, a:b] += relief
    return a, b, c, d


def window(region, x0, x1, y0, y1):
    """A two-light window: its white frame, the glass with the sky's gradient, its sill's shadow below."""
    rect(region, x0, y0, x1, y1, "trim", relief=-0.02)
    a, b, c, d = rect(region, x0 + 0.07, y0 + 0.07, x1 - 0.07, y1 - 0.07, "glass", relief=-0.03)
    grad = np.linspace(1.6, 0.8, d - c, dtype=np.float32)[:, None, None]
    alb[c:d, a:b] *= grad
    mid = (x0 + x1) / 2
    rect(region, mid - 0.035, y0, mid + 0.035, y1, "trim")
    rect(region, x0 - 0.05, y0 - 0.06, x1 + 0.05, y0, colour=np.array(FINISH["trim"][0]) * 0.9, relief=0.03)
    _, _, c2, d2 = rect(region, x0, y0 - 0.5, x1, y0 - 0.06)
    alb[c2:d2, a:b] *= np.linspace(0.9, 1.0, d2 - c2, dtype=np.float32)[:, None, None]   # a little dirt below the sill
    occ[c2:c2 + 3, a:b] *= 0.8


def panel_wall(region):
    x, y, w, h = fill(region, "wall", 0.05, 40)
    # The prefab panels' joints, 1.0 m apart, and grime runs down from the fascia.
    ppm, _ = px(region)
    for k in range(0, 4):
        j = int(x + k * ppm * 1.0)
        if x <= j < x + w:
            hgt[y:y + h, max(x, j - 1):j + 1] -= 0.015; alb[y:y + h, max(x, j - 1):j + 1] *= 0.82; occ[y:y + h, max(x, j - 1):j + 1] *= 0.8
    runs = noise(h, w, 6, 1) * np.linspace(1, 0, h, dtype=np.float32)[:, None] ** 2
    alb[y:y + h, x:x + w] *= (1 - 0.12 * runs)[..., None]
    rect(region, 0, 3.2, 3.0, 3.4, colour=np.array(FINISH["wall"][0]) * 0.7)            # the fascia's shadow


# ---- the barracks' bays: 3 m of wall, 3.4 m from the plinth's top to the fascia
for reg in ("bay_window", "bay_plain", "bay_door"):
    panel_wall(reg)
window("bay_window", 0.6, 2.4, 1.0, 2.25)
rect("bay_door", 0.95, 0.0, 2.05, 2.25, "trim", relief=-0.02)
rect("bay_door", 1.03, 0.0, 1.97, 2.17, "door", relief=-0.04)
rect("bay_door", 1.75, 1.0, 1.85, 1.08, colour=np.array((0.6, 0.6, 0.58)))                # the handle
rect("bay_door", 0.85, 2.25, 2.15, 2.4, "trim", relief=0.06)                              # the canopy's edge
window("bay_door", 2.25, 2.85, 1.3, 2.1)

x, y, w, h = fill("fascia", "trim", 0.04, 16)
alb[y + h - 4:y + h, x:x + w] *= 0.75
x, y, w, h = fill("plinth", "plinth", 0.1, 10)
alb[y:y + 3, x:x + w] *= 0.8
x, y, w, h = fill("roof_flat", "roof", 0.12, 30)
hgt[y:y + h, x:x + w] += 0.01 * noise(h, w, 4)
for k in range(1, 6):                                                                    # the felt's laps
    j = y + k * h // 6; alb[j:j + 2, x:x + w] *= 0.8; hgt[j:j + 2, x:x + w] += 0.01

# ---- the vehicle hall: ribbed steel, 0.25 m pitch; its big doors; the roof's ribs run down the slope
for reg, fin in (("hall_wall", "hall"), ("hall_door", "hall"), ("hall_roof", "hall_roof")):
    x, y, w, h = fill(reg, fin, 0.05, 30)
    ppm, _ = px(reg)
    xs = np.arange(w, dtype=np.float32) / ppm
    rib = (np.abs(((xs / 0.25) % 1.0) - 0.5) < 0.12).astype(np.float32)
    hgt[y:y + h, x:x + w] += 0.02 * rib[None, :]
    alb[y:y + h, x:x + w] *= (1 + 0.08 * rib)[None, :, None]
    streak = noise(h, w, 5, 1) * np.linspace(0, 1, h, dtype=np.float32)[:, None]
    alb[y:y + h, x:x + w] *= (1 - 0.1 * streak)[..., None]
rect("hall_door", 0, 4.55, 6.0, 4.8, colour=np.array(FINISH["hall"][0]) * 0.6, relief=0.04)   # the door's track
rect("hall_door", 2.97, 0, 3.03, 4.55, colour=np.array(FINISH["hall"][0]) * 0.5, relief=-0.02)  # the leaves' meeting
rect("hall_door", 0, 0, 6.0, 0.3, colour=np.array(FINISH["hall"][0]) * 0.65)               # the kick strip's dirt
fill("dark", "dark", 0.1, 8)

# ---- the observation tower: painted concrete, its cabin's window band
x, y, w, h = fill("concrete", "concrete", 0.08, 40)
hgt[y:y + h, x:x + w] += 0.01 * noise(h, w, 3)
stain = noise(h, w, 12, 2)
alb[y:y + h, x:x + w] *= (1 - 0.07 * np.clip(stain - 0.45, 0, 1) * 2)[..., None]
x, y, w, h = fill("cabin", "concrete", 0.06, 40)
for k in range(3):                                                                       # three lights in a row
    window("cabin", 0.55 + k * 1.2, 0.55 + (k + 1) * 1.2 - 0.05, 1.0, 2.2)
rect("cabin", 0, 2.6, 4.6, 2.8, colour=np.array(FINISH["concrete"][0]) * 0.8, relief=0.04)

fill("steel", "steel", 0.1, 12)
x, y, w, h = fill("container", "container", 0.06, 30)
ppm, _ = px("container")
xs = np.arange(w, dtype=np.float32) / ppm
rib = (np.abs(((xs / 0.3) % 1.0) - 0.5) < 0.2).astype(np.float32)
hgt[y:y + h, x:x + w] += 0.02 * rib[None, :]
alb[y:y + h, x:x + w] *= (1 + 0.06 * rib)[None, :, None]
rect("container", 0.2, 0.15, 1.3, 2.45, colour=np.array(FINISH["container"][0]) * 0.85, relief=-0.01)   # its doors
x, y, w, h = fill("shelter_roof", "hall_roof", 0.08, 20)
ppm, _ = px("shelter_roof")
xs = np.arange(w, dtype=np.float32) / ppm
hgt[y:y + h, x:x + w] += 0.02 * (np.sin(xs / 0.2 * np.pi * 2) * 0.5 + 0.5)[None, :]

# ---- the gutters: every texel outside the regions takes its nearest region's colour (8 passes), so the mip levels do
# not pull black into a region's edge
used = np.zeros((N, N), bool)
for (x, y, w, h), _ in R.values():
    used[y:y + h, x:x + w] = True
for _ in range(8):
    grow = used.copy()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        src = np.roll(np.roll(used, dy, 0), dx, 1) & ~grow
        for a in (alb, rough, metal, occ):
            a[src] = np.roll(np.roll(a, dy, 0), dx, 1)[src]
        grow |= src
    used = grow

# ---- the maps
gy, gx = np.gradient(hgt * 40.0)
nrm = np.stack([-gx, gy, np.ones_like(hgt)], -1)
nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
blur = sum(np.roll(np.roll(hgt, i, 0), j, 1) for i in range(-3, 4) for j in range(-3, 4)) / 49.0
cav = np.clip(1 - np.maximum(0, blur - hgt) * 8, 0.6, 1)            # a recess darker than its surround
Image.fromarray((np.clip(alb, 0, 1) * 255).astype(np.uint8)).save(os.path.join(OUT, "camp_albedo.png"))
Image.fromarray(((nrm * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(OUT, "camp_normal.png"))
Image.fromarray((np.stack([np.clip(occ * cav, 0, 1), rough, metal], -1) * 255).astype(np.uint8)).save(os.path.join(OUT, "camp_orm.png"))
json.dump({"about": "Observation Post Alpha's atlas (a video game asset): rect [x, y, width, height] in texels from the top-left; uv [u0, v0, u1, v1] as glTF reads it; metres: what the region covers.",
           "size": N, "regions": {k: {"rect": r, "uv": [r[0] / N, r[1] / N, (r[0] + r[2]) / N, (r[1] + r[3]) / N], "metres": m} for k, (r, m) in R.items()}},
          open(os.path.join(OUT, "camp_atlas.json"), "w", encoding="utf-8", newline="\n"), indent=1)
print("painted", len(R), "regions")
