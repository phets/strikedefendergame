"""In the strike video game: the ops room's see-through plotting map (the owner's York round, 2026-12-18): 1985 Germany,
the FRG, the GDR and West Berlin, drawn as RAF Holmpton / York's backlit perspex map is (the photo in the lead's notes,
planning-room/york/york-photo.webp): a white grid with sector codes, pale coast and country lines, the
inner-German border bold, and small lights at the game's mission places. Python with numpy and
Pillow:

    python assets/room/tools/paint_york_map.py <folder of the Natural Earth 10m files> <absolute path of assets/room>

Geography: Natural Earth 1:10m (public domain, naturalearthdata.com; assets/room/sources.json): ne_10m_coastline,
ne_10m_admin_0_countries (the country lines) and ne_10m_admin_1_states_provinces_lines. The inner-German border is the
state lines between a former GDR state (Mecklenburg-West Pomerania, Brandenburg, Sachsen-Anhalt, Thuringia, Saxony) and an
FRG one; West Berlin's border is Berlin's own line west of the Wall, the Wall drawn from a few points (WALL) at this
board's scale (a kilometre is under a centimetre on it).

Writes york-map.png (W x H below, the board's two panes side by side: the pane's mullion is drawn by the model, not
here) and york-map-lights.json (each light's place on the map, u and v from its top left, for the model's beads).
"""
import os, sys, json, struct, random, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

NE = os.path.abspath(sys.argv[1]); OUT = os.path.abspath(sys.argv[2])
W, H = 4096, 2016                                         # the texture, px (the pane's 3.86 x 1.90 m between the frame's bars)
K = 2                                                     # drawn at K times the size, then halved (smooth lines)
LAT0, LON0 = 52.25, 11.0                                  # the map's middle: the inner-German border, Lübeck to Geisa
LAT_SPAN = 4.275                                          # degrees of latitude top to bottom (zoomed in 1.6x: the owner, 2026-12-19,
                                                          # "make the glass map more zoomed in": the two Germanys; the pane
                                                          # shortened from 2.40 to 1.90 m, 2026-12-19: the same scale, the
                                                          # far north and south cropped, Lübeck to Geisa still inside)
COS0 = math.cos(math.radians(LAT0))
LON_SPAN = LAT_SPAN * (W / H) / COS0
FONT = lambda name, px: ImageFont.truetype(os.path.join("C:/Windows/Fonts", name), px)
GDR = {"Mecklenburg-West Pomerania", "Brandenburg", "Saxony-Anhalt", "Thuringia", "Saxony", "Berlin"}
# (The grid as York's: fine and faint, its major lines a thin pale blue, the coast, the borders and the marks over it.)
NAVY, LAND, GRID, GRID_MAJOR = (14, 24, 44), (19, 32, 58), (28, 44, 72), (74, 96, 132)
COAST, COUNTRY, STATE, IGB = (126, 196, 214), (156, 178, 204), (70, 98, 136), (236, 240, 244)
# The Berlin Wall's line across the city, north to south (lon, lat): the sector boundary between West Berlin and East
# Berlin, by eye from the 1985 sector maps at this scale.
WALL = [(13.335, 52.655), (13.367, 52.62), (13.398, 52.556), (13.388, 52.536), (13.377, 52.516), (13.380, 52.507),
        (13.402, 52.506), (13.430, 52.500), (13.452, 52.489), (13.478, 52.462), (13.497, 52.441), (13.528, 52.410),
        (13.505, 52.385)]
# The game's places, for the lights: (name, lon, lat). The chapter's missions all lie round Point Alpha / Geisa; the
# lights there are set apart a little so they read as four.
LIGHTS = [("geisa", 10.0, 50.70, 4), ("harz", 10.62, 51.78, 1), ("luebeck", 10.78, 53.86, 1)]
# The lights' look on the board, m (the owner, 2026-12-19: each place a clearly seen lamp from the gallery, no label): a
# bright warm dot this wide, its glow's halo this far out, and Geisa's four (a tight square) this far apart; the pane
# is PANE_M wide (the props' york_board_map: gen_ops_props.py YB, between its stiles).
LAMP = {"dot": 0.025, "halo": 0.045, "apart": 0.045}
PANE_M = 4.1 - 0.08 - 0.16


def xy(lon, lat):
    """Map px (drawn size) of a place."""
    return ((lon - LON0) / LON_SPAN + 0.5) * W * K, (0.5 - (lat - LAT0) / LAT_SPAN) * H * K


def dbf(path):
    b = open(path, "rb").read(); n, hl, rl = struct.unpack("<xxxxIHH", b[:12])
    fields, o = [], 32
    while b[o] != 0x0D:
        fields.append((b[o:o + 11].split(b"\0")[0].decode(), b[o + 16])); o += 32
    out = []
    for i in range(n):
        r, d, p = b[hl + i * rl + 1:hl + (i + 1) * rl], {}, 0
        for f, ln in fields:
            d[f] = r[p:p + ln].decode("utf8", "replace").strip(); p += ln
        out.append(d)
    return out


def shp(path):
    """Each record's parts (lists of (lon, lat)) of a polyline or polygon shapefile."""
    b = open(path, "rb").read(); o, out = 100, []
    while o < len(b):
        ln = struct.unpack(">I", b[o + 4:o + 8])[0] * 2; rec = b[o + 8:o + 8 + ln]; o += 8 + ln
        kind = struct.unpack("<i", rec[:4])[0]
        if kind not in (3, 5):
            out.append([]); continue
        nparts, npts = struct.unpack("<ii", rec[36:44])
        parts = list(struct.unpack(f"<{nparts}i", rec[44:44 + 4 * nparts])) + [npts]
        pts = struct.unpack(f"<{2 * npts}d", rec[44 + 4 * nparts:44 + 4 * nparts + 16 * npts])
        out.append([[(pts[2 * k], pts[2 * k + 1]) for k in range(parts[j], parts[j + 1])] for j in range(nparts)])
    return out


def near(part):
    """Whether a line comes near the map (a margin round it)."""
    return any(abs(lon - LON0) < LON_SPAN * 0.6 and abs(lat - LAT0) < LAT_SPAN * 0.6 for lon, lat in part[::4] + part[-1:])


def wall_lon(lat):
    """The Wall's longitude at latitude `lat` (its ends' beyond them)."""
    pts = sorted(WALL, key=lambda p: p[1])
    if lat <= pts[0][1]:
        return pts[0][0]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if y0 <= lat <= y1:
            return x0 + (x1 - x0) * (lat - y0) / max(1e-9, y1 - y0)
    return pts[-1][0]


# (Clear perspex since 2026-12-19, the owner: "it should actually be transparent and the blue should come from the wall
# behind". Drawn on black: black is clear, the lines' light is added over the blue felt behind the pane (roomLights.ts
# litFace: the pane drawn additive), so they glow, as the backlit lines at York.)
im = Image.new("RGB", (W * K, H * K), (0, 0, 0)); dr = ImageDraw.Draw(im)
rnd = random.Random(1985)
path = lambda name: os.path.join(NE, name, f"{name}")
countries = shp(path("ne_10m_admin_0_countries") + ".shp"), dbf(path("ne_10m_admin_0_countries") + ".dbf")
# The grid: fine squares, major lines every fourth, a sector code in each major square (York's lettered squares).
step = W * K / 64
for k in range(65):
    c = GRID_MAJOR if k % 4 == 0 else GRID
    dr.line((k * step, 0, k * step, H * K), fill=c, width=2 if k % 4 == 0 else 1)
for k in range(int(H * K / step) + 1):
    c = GRID_MAJOR if k % 4 == 0 else GRID
    dr.line((0, k * step, W * K, k * step), fill=c, width=2 if k % 4 == 0 else 1)
f_code = FONT("arialbd.ttf", 30 * K // 2)
letters = "ABCDEFGHJKLMNPQRSTUVWXYZ"
for i in range(16):
    for j in range(int(H * K / step / 4) + 1):
        code = f"{letters[i % 24]}{letters[(j * 5 + i) % 24]}"
        dr.text((i * 4 * step + 10, j * 4 * step + 6), code, fill=(92, 112, 142), font=f_code)
# The state lines (thin), the country lines, the coast.
for parts, rec in zip(shp(path("ne_10m_admin_1_states_provinces_lines") + ".shp"), dbf(path("ne_10m_admin_1_states_provinces_lines") + ".dbf")):
    if rec.get("ADM0_NAME") != "Germany":
        continue
    l, r = rec.get("NAME_ALT_L") or rec.get("NAME_L"), rec.get("NAME_ALT_R") or rec.get("NAME_R")
    is_igb = (l in GDR) != (r in GDR) and "Berlin" not in (l, r)
    for part in parts:
        if not is_igb:
            dr.line([xy(*p) for p in part], fill=STATE, width=3, joint="curve")
for parts, rec in zip(*countries):
    for part in parts:
        if len(part) > 2 and near(part):
            dr.line([xy(*p) for p in part] + [xy(*part[0])], fill=COUNTRY, width=6, joint="curve")
for parts in shp(path("ne_10m_coastline") + ".shp"):
    for part in parts:
        if near(part):
            dr.line([xy(*p) for p in part], fill=COAST, width=6, joint="curve")
# The inner-German border, bold; West Berlin's, bold (Berlin's own line west of the Wall, and the Wall).
for parts, rec in zip(shp(path("ne_10m_admin_1_states_provinces_lines") + ".shp"), dbf(path("ne_10m_admin_1_states_provinces_lines") + ".dbf")):
    if rec.get("ADM0_NAME") != "Germany":
        continue
    l, r = rec.get("NAME_ALT_L") or rec.get("NAME_L"), rec.get("NAME_ALT_R") or rec.get("NAME_R")
    for part in parts:
        if (l in GDR) != (r in GDR) and "Berlin" not in (l, r):
            dr.line([xy(*p) for p in part], fill=IGB, width=16, joint="curve")
        elif "Berlin" in (l, r):
            west = [p for p in part if p[0] < wall_lon(p[1]) + 0.002]
            run = []
            for p in part:
                if p[0] < wall_lon(p[1]) + 0.002:
                    run.append(xy(*p))
                elif run:
                    if len(run) > 1:
                        dr.line(run, fill=IGB, width=12, joint="curve")
                    run = []
            if len(run) > 1:
                dr.line(run, fill=IGB, width=12, joint="curve")
dr.line([xy(*p) for p in WALL], fill=IGB, width=12, joint="curve")
# A few place codes, stencilled small (the photo's three-letter codes by the places).
f_place = FONT("arialbd.ttf", 26 * K // 2)
for code, lon, lat in (("HAM", 10.0, 53.55), ("BER", 13.4, 52.52), ("FFM", 8.68, 50.11), ("MUC", 11.58, 48.14),
                       ("CGN", 6.96, 50.94), ("HAJ", 9.73, 52.37), ("LEJ", 12.37, 51.34), ("DRS", 13.74, 51.05),
                       ("NUE", 11.08, 49.45), ("KSF", 9.49, 51.31), ("ERF", 11.03, 50.98), ("ROS", 12.10, 54.09)):
    x, y = xy(lon, lat)
    dr.ellipse((x - 7, y - 7, x + 7, y + 7), fill=COUNTRY)
    dr.text((x + 14, y - 34), code, fill=(170, 190, 214), font=f_place)
# (No grease-pencil marks: the owner, 2026-12-19, could not tell what they stood for.)
# The lights: a bright warm lamp with a glow's halo at each of the game's places (LAMP).
glow = Image.new("RGB", im.size, (0, 0, 0)); gd = ImageDraw.Draw(glow)
lights = []
px_m = W * K / PANE_M                                                   # drawn px a metre of the board
lamps = []
for name, lon, lat, n in LIGHTS:
    cx, cy = xy(lon, lat)
    d = LAMP["apart"] / 2 * px_m
    for k in range(n):
        x, y = (cx, cy) if n == 1 else (cx + (d if k % 2 else -d), cy + (d if k // 2 else -d))
        lamps.append((x, y))
        lights.append({"name": name if n == 1 else f"{name} {k + 1}", "u": round(x / (W * K), 5), "v": round(y / (H * K), 5)})
halo, dot = LAMP["halo"] * px_m, LAMP["dot"] / 2 * px_m
# (A soft amber halo, blurred, added over the map; then each lamp painted on top of everything, the border too: a warm
# amber ring round a near-white core.)
for x, y in lamps:
    gd.ellipse((x - halo * 0.55, y - halo * 0.55, x + halo * 0.55, y + halo * 0.55), fill=(190, 110, 30))
glow = glow.filter(ImageFilter.GaussianBlur(halo * 0.35))
im = Image.fromarray(np.maximum(np.asarray(im), np.asarray(glow)))
dr = ImageDraw.Draw(im)
for x, y in lamps:
    dr.ellipse((x - dot, y - dot, x + dot, y + dot), fill=(255, 176, 70))
    dr.ellipse((x - dot * 0.65, y - dot * 0.65, x + dot * 0.65, y + dot * 0.65), fill=(255, 238, 200))
im = im.resize((W, H), Image.LANCZOS)
im.save(os.path.join(OUT, "york-map.png"), optimize=True)
json.dump({"about": "the ops room's see-through map's lights (tools/paint_york_map.py): u, v from the texture's top left",
           "lights": lights}, open(os.path.join(OUT, "york-map-lights.json"), "w"), indent=1)
print("york map written", OUT, W, H)
