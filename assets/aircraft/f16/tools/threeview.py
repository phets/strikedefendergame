"""The F-16's three-view (a video game asset's reference): reference/f16_threeview.svg, the public-domain line drawing on
Wikimedia Commons, read into polylines and split into its plan, side and front views.

    python assets/aircraft/f16/tools/threeview.py [--png <out folder>]

Writes reference/f16_threeview.json: each view's polylines in the drawing's units, with whether each was filled black,
filled white or only stroked, and its stroke width; each view's box. With --png, each view drawn alone at 8 px a unit
(a check, outside the repo).
"""
import json, math, os, re, sys
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
SVG = os.path.join(HERE, "..", "reference", "f16_threeview.svg")
OUT = os.path.join(HERE, "..", "reference", "f16_threeview.json")
NS = "{http://www.w3.org/2000/svg}"
TOKEN = re.compile(r"[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?")


def cubic(p0, p1, p2, p3, n=10):
    """A cubic Bezier sampled at n steps (p0 not repeated)."""
    out = []
    for k in range(1, n + 1):
        t = k / n; s = 1 - t
        out.append(tuple(s * s * s * p0[i] + 3 * s * s * t * p1[i] + 3 * s * t * t * p2[i] + t * t * t * p3[i] for i in (0, 1)))
    return out


def parse_path(d):
    """The path's subpaths as polylines (absolute), each with whether it was closed."""
    toks = TOKEN.findall(d)
    i, cmd, cur, start, prev_c2 = 0, None, (0.0, 0.0), (0.0, 0.0), None
    subs, pts = [], []

    def num():
        nonlocal i
        v = float(toks[i]); i += 1
        return v
    while i < len(toks):
        if re.match(r"[a-zA-Z]", toks[i]):
            cmd = toks[i]; i += 1
        rel = cmd.islower(); c = cmd.lower()
        ox, oy = cur if rel else (0.0, 0.0)
        if c == "m":
            if pts:
                subs.append((pts, False))
            cur = (ox + num(), oy + num()); start = cur; pts = [cur]
            cmd = "l" if rel else "L"; prev_c2 = None
        elif c == "l":
            cur = (ox + num(), oy + num()); pts.append(cur); prev_c2 = None
        elif c == "h":
            cur = ((cur[0] if rel else 0.0) + num(), cur[1]); pts.append(cur); prev_c2 = None
        elif c == "v":
            cur = (cur[0], (cur[1] if rel else 0.0) + num()); pts.append(cur); prev_c2 = None
        elif c == "c":
            c1 = (ox + num(), oy + num()); c2 = (ox + num(), oy + num()); p = (ox + num(), oy + num())
            pts += cubic(cur, c1, c2, p); prev_c2 = c2; cur = p
        elif c == "s":
            c1 = (2 * cur[0] - prev_c2[0], 2 * cur[1] - prev_c2[1]) if prev_c2 else cur
            c2 = (ox + num(), oy + num()); p = (ox + num(), oy + num())
            pts += cubic(cur, c1, c2, p); prev_c2 = c2; cur = p
        elif c == "z":
            pts.append(start); subs.append((pts, True)); pts = []; cur = start; prev_c2 = None
        else:
            raise ValueError(f"path command {cmd}")
    if pts:
        subs.append((pts, False))
    return subs


def walk(el, style, out):
    st = dict(style)
    for k in ("fill", "stroke", "stroke-width"):
        if el.get(k) is not None:
            st[k] = el.get(k)
    if el.tag == NS + "path":
        for pts, closed in parse_path(el.get("d")):
            fill = st.get("fill", "#000")
            kind = "black" if fill == "#000" and st.get("stroke-width") == "0" else "white" if fill == "#fff" else "line"
            if kind == "line" and fill != "none":
                kind = "black"
            out.append({"kind": kind, "width": float(st.get("stroke-width", 1)), "closed": closed, "pts": [[round(x, 3), round(y, 3)] for x, y in pts]})
    for ch in el:
        walk(ch, st, out)


def main():
    root = ET.parse(SVG).getroot()
    polys = []
    walk(root, {}, polys)
    # the views by place on the sheet: the plan on the left, the front at the upper right, the side at the lower right
    views = {"plan": [], "front": [], "side": []}
    for p in polys:
        xs = [q[0] for q in p["pts"]]; ys = [q[1] for q in p["pts"]]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        # (the views' boxes overlap: the side's canopy sits beside the plan's lower wing; the plan ends at y 502)
        v = "side" if cy > 505 or (cy > 450 and cx > 180) or (cx > 400 and cy > 400) else "front" if cx > 290 and cy < 360 else "plan"
        views[v].append(p)
    box = {}
    for v, ps in views.items():
        xs = [q[0] for p in ps for q in p["pts"]]; ys = [q[1] for p in ps for q in p["pts"]]
        box[v] = [min(xs), min(ys), max(xs), max(ys)]
        print(v, len(ps), "polylines, box", [round(b, 2) for b in box[v]])
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"about": "The F-16's three-view (Wikimedia Commons, public domain; reference/f16_threeview.svg) as polylines, in the drawing's units, by view (a video game asset's reference).",
                   "box": box, "views": views}, f)
    if "--png" in sys.argv:
        from PIL import Image, ImageDraw
        od = sys.argv[sys.argv.index("--png") + 1]; os.makedirs(od, exist_ok=True)
        K = 8
        for v, ps in views.items():
            x0, y0, x1, y1 = box[v]
            im = Image.new("RGB", (int((x1 - x0) * K) + 20, int((y1 - y0) * K) + 20), "white"); dr = ImageDraw.Draw(im)
            for p in ps:
                q = [((x - x0) * K + 10, (y - y0) * K + 10) for x, y in p["pts"]]
                if len(q) > 1:
                    col = {"black": (200, 0, 0), "white": (0, 140, 0), "line": (0, 0, 0)}[p["kind"]]
                    dr.line(q, fill=col, width=max(1, int(p["width"] * K * 0.5)))
            im.save(os.path.join(od, f"{v}.png"))


main()
