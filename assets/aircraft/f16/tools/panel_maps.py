"""The F-16's panel maps (a video game asset): the three-view's own panel lines (reference/f16_threeview.json) drawn in
the game's frame, for the adoption's bake to project onto the skin (adopt.json "panelMaps"): the plan view's onto the
faces looking up or down, the side view's onto the faces looking sideways.

    python assets/aircraft/f16/tools/panel_maps.py

Writes f16_panels_plan.png and f16_panels_side.png beside adopt.json, PPM pixels a metre (row 0 the far +y or +z
edge), each RGB:
- R the panel lines (white on black), LINE metres wide, each as strong as it is long (SHORTEST, MIDDLE, LONG);
- G the rivet rows: dots every RIVET metres, OFFSET metres either side of each long seam;
- B each panel's own tone, a random value per region the lines enclose (the touch-up paint's patchiness).
Their extents in the game's frame are printed for adopt.json.
"""
import json, math, os, random
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
J = json.load(open(os.path.join(HERE, "..", "reference", "f16_threeview.json"), encoding="utf-8"))
PPM = 400                                                            # pixels a metre
LINE, RIVET, OFFSET = 0.012, 0.032, 0.02
# each line's strength by its length (the lead, 2026-11-30: the grid too heavy and too even): the long seams full, the
# middling half, the short ones faint, those under SHORTEST left out; rivets along the long seams only
SHORTEST, MIDDLE, LONG = 0.3, 1.0, 3.0
LENGTH, SPAN, HEIGHT = 15.03, 9.45, 5.09
S0, H0 = 7.515, 1.86
# the side view's parts that are not on the skin's sides: the gear, its wheels and doors (under h 0.93 outside the
# ventral fins), the canopy's glazing, the centreline box
SIDE_SKIP = {21, 23, 24, 41, 42, 43, 44, 68, 69}                       # (21 the tailplane, 41 to 44 the wing, a pylon, a tip store seen edge on)


def plan_lines():
    b = J["box"]["plan"]; su = LENGTH / (b[2] - b[0]); sv = SPAN / (b[3] - b[1]); yc = (b[1] + b[3]) / 2
    out = []
    for p in J["views"]["plan"]:
        if p["kind"] != "line":
            continue
        out.append([((y - yc) * sv, S0 - (b[2] - x) * su) for x, y in p["pts"]])  # (game x, game y)
    return out


def side_lines():
    b = J["box"]["side"]; su = LENGTH / (b[2] - b[0]); sv = HEIGHT / (b[3] - b[1])
    out = []
    for i, p in enumerate(J["views"]["side"]):
        if p["kind"] != "line" or i in SIDE_SKIP:
            continue
        pts = [((x - b[0]) * su, (b[3] - y) * sv) for x, y in p["pts"]]
        if min(h for s, h in pts) < 0.93 and not (10.7 < pts[0][0] < 12.3):
            continue
        out.append([(S0 - s, h - H0) for s, h in pts])                 # (game y, game z)
    return out


def draw(lines, ext, name, mirror_x=False):
    a0, b0, a1, b1 = ext
    W, H = int((a1 - a0) * PPM), int((b1 - b0) * PPM)
    px = lambda a, b: ((a - a0) * PPM, (b1 - b) * PPM)
    L = Image.new("L", (W, H), 0); dl = ImageDraw.Draw(L)
    R = Image.new("L", (W, H), 0); dr = ImageDraw.Draw(R)
    for pl in lines:
        length = sum(math.hypot(c - a, d - b) for (a, b), (c, d) in zip(pl, pl[1:]))
        if length < SHORTEST:
            continue
        strength = 255 if length >= LONG else 165 if length >= MIDDLE else 90
        for q in ([pl] + ([[(-a, b) for a, b in pl]] if mirror_x else [])):
            dl.line([px(a, b) for a, b in q], fill=strength, width=max(1, round(LINE * PPM)))
            if length < LONG:
                continue
            for (a, b), (c, d) in zip(q, q[1:]):                      # the rivets either side, along each segment
                seg = math.hypot(c - a, d - b)
                if seg < 1e-6:
                    continue
                ux, uy = (c - a) / seg, (d - b) / seg; nx, ny = -uy, ux
                n = int(seg / RIVET)
                for k in range(n + 1):
                    t = k * RIVET
                    for sgn in (-1, 1):
                        x, y = px(a + ux * t + nx * OFFSET * sgn, b + uy * t + ny * OFFSET * sgn)
                        dr.ellipse((x - 1.0, y - 1.0, x + 1.0, y + 1.0), fill=255)
    # each region the lines enclose, its own tone: flood-filled one by one with new values
    T = L.point(lambda v: 255 if v > 0 else 0).convert("RGB")
    rnd = random.Random(16)
    step = max(4, PPM // 40)
    seen = 0
    for y in range(0, H, step):
        for x in range(0, W, step):
            if T.getpixel((x, y)) == (0, 0, 0):
                v = (rnd.randrange(1, 254), rnd.randrange(1, 254), 1)
                ImageDraw.floodfill(T, (x, y), v, thresh=0)
                seen += 1
    tone = T.split()[0]
    Image.merge("RGB", (L, R, tone)).save(os.path.join(HERE, "..", f"f16_panels_{name}.png"), optimize=True)
    print(name, W, "x", H, "px,", seen, "regions, extent", [round(e, 3) for e in ext])


if __name__ == "__main__":
    pl, sl = plan_lines(), side_lines()
    draw(pl, (-4.85, -7.6, 4.85, 7.6), "plan")                        # game x, game y
    draw(sl, (-7.6, -1.4, 7.6, 3.3), "side")                          # game y, game z
