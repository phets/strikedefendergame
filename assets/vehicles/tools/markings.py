"""Decal markings for the strike video game's ground units, laid on the baked paint as the aircraft tool lays its own
(assets/aircraft/tools/adopt_aircraft.py): pure numpy over each texel's place and normal, so it is tested without
Blender. adopt_ground.py calls `lay` when an adopt.json has "markings".

The 1985 conventions it is written for:
- Soviet and Warsaw Pact armour: three-digit tactical numbers in white on the turret's sides (often its rear too),
  sometimes a small white tactical sign (a rhombus, a triangle, a circle) beside them;
- US Army Europe: bumper codes front and rear, the unit on the vehicle's left (division and battalion, e.g. "3AD 2-32")
  and the company and vehicle on its right (e.g. "B-23"), in black on the MERDC paint or white; the national star where
  a unit used it, small, black or white, often in a ring.

A marking (adopt.json "markings", a list):
    {"kind": "text" | "star" | "rhombus" | "triangle" | "circle" | "box",
     "face": "left" | "right" | "front" | "rear" | "top",
     "at": [a, b],           # metres on the face as seen from outside: a to the viewer's right, b up (top: a right, b forward)
     "text": "214", "height": 0.35, "stroke": 0.16, "align": "start" | "centre",   # text
     "r": 0.3, "ring": true, "filled": true, "stroke": 0.12,                       # the shapes (r: the outer radius, m)
     "size": [w, h],                                                                # box
     "colour": [r, g, b],    # sRGB 0-255, white by default
     "where": {"x": [lo, hi], "y": [..], "z": [..], "ax": [..]},                    # only texels inside (m, the vehicle's frame)
     "outermost": true}      # adopt_ground: the patch takes only the outermost layer of faces (a plate with a skirt behind it)

The vehicle's frame (Blender's, as the bake sees it): +x right, +y forward, +z up, metres, the origin on the ground under
the hull's middle.

    python markings.py --selftest     # lays each kind on a flat grid and prints what landed where, as JSON
"""
import json, math, sys
import numpy as np

GLYPHS = {  # segments on a 4 x 6 grid, (x0, y0, x1, y1), y up: the build's small stencil font (the aircraft tool's, more letters)
    "W": [(0, 6, 0.8, 0), (0.8, 0, 2, 4), (2, 4, 3.2, 0), (3.2, 0, 4, 6)], "R": [(0, 0, 0, 6), (0, 6, 3, 6), (3, 6, 4, 5), (4, 5, 4, 4), (4, 4, 3, 3), (3, 3, 0, 3), (2, 3, 4, 0)],
    "U": [(0, 6, 0, 1), (0, 1, 1, 0), (1, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 6)], "S": [(4, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 4), (0, 4, 1, 3), (1, 3, 3, 3), (3, 3, 4, 2), (4, 2, 4, 1), (4, 1, 3, 0), (3, 0, 0, 0)],
    "A": [(0, 0, 2, 6), (2, 6, 4, 0), (0.8, 2.4, 3.2, 2.4)], "F": [(0, 0, 0, 6), (0, 6, 4, 6), (0, 3, 3, 3)],
    "0": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)], "1": [(1, 5, 2, 6), (2, 6, 2, 0), (1, 0, 3, 0)],
    "2": [(0, 4.6, 0.6, 5.6), (0.6, 5.6, 1.5, 6), (1.5, 6, 2.8, 6), (2.8, 6, 3.6, 5.5), (3.6, 5.5, 4, 4.6), (4, 4.6, 3.8, 3.8), (3.8, 3.8, 0, 0), (0, 0, 4, 0)],   # a curved top: never a Z
    "3": [(0, 6, 4, 6), (4, 6, 1.8, 3.6), (1.8, 3.6, 3, 3.6), (3, 3.6, 4, 2.6), (4, 2.6, 4, 1), (4, 1, 3, 0), (3, 0, 0, 0)],   # its top angled: never a reversed E
    "4": [(0, 6, 0, 3), (0, 3, 4, 3), (3, 6, 3, 0)], "5": [(4, 6, 0, 6), (0, 6, 0, 3), (0, 3, 4, 3), (4, 3, 4, 0), (4, 0, 0, 0)],
    "6": [(4, 5.4, 3.2, 6), (3.2, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 1), (0, 1, 1, 0), (1, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 2.4), (4, 2.4, 3, 3.4), (3, 3.4, 0.4, 3.4)],   # rounded: never a Б
    "7": [(0, 6, 4, 6), (4, 6, 1.5, 0)],
    "8": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0), (0, 3, 4, 3)], "9": [(0, 0.6, 0.8, 0), (0.8, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 5), (4, 5, 3, 6), (3, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 3.6), (0, 3.6, 1, 2.6), (1, 2.6, 3.6, 2.6)],
    "H": [(0, 0, 0, 6), (4, 0, 4, 6), (0, 3, 4, 3)], "N": [(0, 0, 0, 6), (0, 6, 4, 0), (4, 0, 4, 6)], "O": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)],
    "M": [(0, 0, 0, 6), (0, 6, 2, 3), (2, 3, 4, 6), (4, 6, 4, 0)], "Y": [(0, 6, 2, 3), (4, 6, 2, 3), (2, 3, 2, 0)],
    "T": [(0, 6, 4, 6), (2, 6, 2, 0)], "E": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0), (0, 3, 3, 3)], "P": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 3), (4, 3, 0, 3)],
    "C": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0)], "-": [(0.5, 3, 3.5, 3)], " ": [],
    "B": [(0, 0, 0, 6), (0, 6, 3, 6), (3, 6, 4, 5), (4, 5, 3, 3), (0, 3, 3, 3), (3, 3, 4, 2), (4, 2, 4, 1), (4, 1, 3, 0), (3, 0, 0, 0)],
    "D": [(0, 0, 0, 6), (0, 6, 3, 6), (3, 6, 4, 5), (4, 5, 4, 1), (4, 1, 3, 0), (3, 0, 0, 0)],
    "G": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0), (4, 0, 4, 3), (4, 3, 2, 3)], "I": [(2, 0, 2, 6), (1, 6, 3, 6), (1, 0, 3, 0)],
    "K": [(0, 0, 0, 6), (4, 6, 0, 3), (0, 3, 4, 0)], "L": [(0, 6, 0, 0), (0, 0, 4, 0)], "V": [(0, 6, 2, 0), (2, 0, 4, 6)],
    "X": [(0, 0, 4, 6), (0, 6, 4, 0)], "Z": [(0, 6, 4, 6), (4, 6, 0, 0), (0, 0, 4, 0)], "/": [(0, 0, 4, 6)], ".": [(1.8, 0, 2.2, 0)],
}
WHITE = (232, 232, 226)


def text_width(text, height):
    s = height / 6.0
    return max(len(text) * 5.2 * s - 1.2 * s, 0.0)


def segments(a_, b_, segs, w):
    """Texels within `w` of any of the segments ((a0, b0), (a1, b1))."""
    out = np.zeros(a_.shape, bool)
    for (x0, y0), (x1, y1) in segs:
        dx, dy = x1 - x0, y1 - y0; L2 = max(dx * dx + dy * dy, 1e-12)
        t = np.clip(((a_ - x0) * dx + (b_ - y0) * dy) / L2, 0, 1)
        out |= (a_ - (x0 + t * dx)) ** 2 + (b_ - (y0 + t * dy)) ** 2 < w * w
    return out


def text_mask(a_, b_, text, a0, b0, height, stroke=0.16, align="start"):
    """Texels where `text` is written, its baseline at b0, starting at a0 (or centred on it), letters `height` tall."""
    s = height / 6.0; adv = 5.2 * s; w = stroke * height / 2
    pos = a0 - (text_width(text, height) / 2 if align == "centre" else 0.0)
    segs = []
    for ch in text.upper():
        for x0, y0, x1, y1 in GLYPHS.get(ch, []):
            segs.append(((pos + x0 * s, b0 + y0 * s), (pos + x1 * s, b0 + y1 * s)))
        pos += adv
    return segments(a_, b_, segs, w)


def inside(a_, b_, poly):
    """Texels inside the convex polygon `poly` (counter-clockwise)."""
    out = np.ones(a_.shape, bool)
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        out &= ((x1 - x0) * (b_ - y0) - (y1 - y0) * (a_ - x0)) >= 0
    return out


def outline(a_, b_, poly, w):
    return segments(a_, b_, list(zip(poly, poly[1:] + poly[:1])), w)


def star_mask(a_, b_, ca, cb, r, filled=True, ring=False, stroke=0.12):
    """The five-point star, point up, radius `r`; filled (as the US Army's) or in outline; in a ring if asked."""
    pts = [(ca + (r if k % 2 == 0 else r * 0.382) * math.cos(math.pi / 2 + k * math.pi / 5),
            cb + (r if k % 2 == 0 else r * 0.382) * math.sin(math.pi / 2 + k * math.pi / 5)) for k in range(10)]
    w = stroke * r / 2
    if filled:                                                       # the star as its five triangles round its middle
        out = np.zeros(a_.shape, bool)
        for k in range(10):
            out |= inside(a_, b_, [(ca, cb), pts[k], pts[(k + 1) % 10]] if k % 2 == 0 else [(ca, cb), pts[k], pts[(k + 1) % 10]])
            out |= inside(a_, b_, [(ca, cb), pts[(k + 1) % 10], pts[k]])
    else:
        out = outline(a_, b_, pts, w)
    if ring:
        R = r * 1.25
        d = np.sqrt((a_ - ca) ** 2 + (b_ - cb) ** 2)
        out |= np.abs(d - R) < w
    return out


def shape_mask(a_, b_, kind, ca, cb, r, filled=False, stroke=0.12):
    """A tactical sign: a rhombus, a triangle (point up) or a circle, radius `r`, filled or in outline."""
    w = stroke * r / 2
    if kind == "circle":
        d = np.sqrt((a_ - ca) ** 2 + (b_ - cb) ** 2)
        return (d < r) if filled else (np.abs(d - r) < w)
    if kind == "rhombus":
        poly = [(ca, cb - r), (ca + r * 0.7, cb), (ca, cb + r), (ca - r * 0.7, cb)]
    else:
        poly = [(ca - r * 0.87, cb - r * 0.5), (ca + r * 0.87, cb - r * 0.5), (ca, cb + r)]
    return inside(a_, b_, poly) if filled else outline(a_, b_, poly, w)


def faces(XS, YS, ZS, NX, NY, NZ):
    """Each face's (a, b, facing): the face as seen from outside, a to the viewer's right, b up. A side is told by
    where the texel is (x < 0 the left, y > 0 the front) and by its normal along that axis, either way: downloaded
    models often carry mirrored parts whose normals point inward."""
    return {"right": (YS, ZS, (np.abs(NX) > 0.45) & (XS > 0)), "left": (-YS, ZS, (np.abs(NX) > 0.45) & (XS < 0)),
            "front": (-XS, ZS, (np.abs(NY) > 0.45) & (YS > 0)), "rear": (XS, ZS, (np.abs(NY) > 0.45) & (YS < 0)),
            "top": (XS, YS, NZ > 0.5)}


def where(spec, XS, YS, ZS):
    out = np.ones(XS.shape, bool)
    for k, arr in (("x", XS), ("y", YS), ("z", ZS), ("ax", np.abs(XS))):
        if k in spec:
            out &= (arr >= spec[k][0]) & (arr <= spec[k][1])
    return out


def masks(markings, POS, NRM, valid=None):
    """Each marking's texels, in order: [(mask, sRGB colour)]."""
    XS, YS, ZS = POS[..., 0], POS[..., 1], POS[..., 2]
    NX, NY, NZ = NRM[..., 0], NRM[..., 1], NRM[..., 2]
    F = faces(XS, YS, ZS, NX, NY, NZ)
    out = []
    for mk in markings:
        a_, b_, facing = F[mk["face"]]
        sel = facing & where(mk.get("where", {}), XS, YS, ZS)
        if valid is not None:
            sel &= valid
        ca, cb = mk["at"]
        k = mk["kind"]
        if k == "text":
            m = text_mask(a_, b_, mk["text"], ca, cb, mk["height"], mk.get("stroke", 0.16), mk.get("align", "start"))
        elif k == "star":
            m = star_mask(a_, b_, ca, cb, mk["r"], mk.get("filled", True), mk.get("ring", False), mk.get("stroke", 0.12))
        elif k in ("rhombus", "triangle", "circle"):
            m = shape_mask(a_, b_, k, ca, cb, mk["r"], mk.get("filled", False), mk.get("stroke", 0.12))
        elif k == "box":
            wa, wb = mk["size"]
            m = (np.abs(a_ - ca) < wa / 2) & (np.abs(b_ - cb) < wb / 2)
        else:
            raise ValueError(f"unknown marking kind {k}")
        out.append((sel & m, tuple(mk.get("colour", WHITE))))
    return out


def srgb_to_lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.clip(c, 0, None), 1 / 2.4) - 0.055)


def lay(albedo, POS, NRM, markings, valid=None, opacity=0.95):
    """Lays `markings` on `albedo` (H x W x 3 or 4, sRGB 0-1, in place): each marking's colour over the paint in linear
    light, a little of the paint's grain showing through (`opacity`). Returns how many texels each marking took."""
    lin_ = srgb_to_lin(albedo[..., :3])
    counts = []
    for m, col in masks(markings, POS, NRM, valid):
        c = srgb_to_lin(np.array(col, np.float32) / 255.0)
        lin_[m] = lin_[m] * (1 - opacity) + c * opacity
        counts.append(int(m.sum()))
    albedo[..., :3] = np.clip(lin_to_srgb(lin_), 0, 1)
    return counts


def paint_rect(albedo, rect, text, colour=WHITE, height=0.62, stroke=0.17, bottom_up=False, opacity=0.95):
    """A number painted straight into an atlas rectangle (the T-72 family's blank number panels): `rect` (x, y, w, h)
    in texels from the image's top left, the text centred, reading along +u, `height` of the rectangle tall. The image
    is sRGB 0-1, rows from the top (PIL) or, with `bottom_up`, from the bottom (Blender's pixels). In place."""
    x, y, w, h = rect
    H_ = albedo.shape[0]
    rows = slice(H_ - (y + h), H_ - y) if bottom_up else slice(y, y + h)
    sub = albedo[rows, x:x + w, :3]
    cols, rws = np.meshgrid(np.arange(w) + 0.5, np.arange(h) + 0.5)
    b_ = rws if bottom_up else (h - rws)                                 # up the rectangle, in texels
    th = height * h
    m = text_mask(cols, b_, text, w / 2.0, (h - th) / 2.0, th, stroke, "centre")
    lin_ = srgb_to_lin(sub)
    c = srgb_to_lin(np.array(colour, np.float32) / 255.0)
    lin_[m] = lin_[m] * (1 - opacity) + c * opacity
    albedo[rows, x:x + w, :3] = np.clip(lin_to_srgb(lin_), 0, 1)
    return int(m.sum())


def selftest():
    """Lays each kind on flat grids (1 cm texels) facing each way, and reports where each landed; and an "L" on each
    face, its foot's side (the foot must run to the viewer's right as seen from outside on every face)."""
    n = 400; g = (np.arange(n) - n / 2 + 0.5) * 0.01                     # 4 m square, 1 cm texels
    A, B = np.meshgrid(g, g + 1.5)                                        # b from -0.5 to 3.5 m
    grids = {                                                             # each laid so its face's own (a, b) is (A, B)
        "left": (np.stack([np.full_like(A, -1.5), -A, B], -1), (-1, 0, 0)),
        "right": (np.stack([np.full_like(A, 1.5), A, B], -1), (1, 0, 0)),
        "front": (np.stack([-A, np.full_like(A, 3.0), B], -1), (0, 1, 0)),
        "rear": (np.stack([A, np.full_like(A, -3.0), B], -1), (0, -1, 0)),
        "top": (np.stack([A, B, np.full_like(A, 2.5)], -1), (0, 0, 1)),
    }
    res = {}
    for face, (pos, nrm) in grids.items():
        NRM = np.broadcast_to(np.array(nrm, np.float32), pos.shape).copy()
        mk = [{"kind": "text", "face": face, "text": "214", "at": [0.3, 2.0], "height": 0.4, "align": "centre"},
              {"kind": "star", "face": face, "at": [-1.0, 1.0], "r": 0.3, "ring": True},
              {"kind": "rhombus", "face": "top" if face != "top" else "left", "at": [0.0, 0.0], "r": 0.3},
              {"kind": "text", "face": face, "text": "L", "at": [1.2, 0.0], "height": 0.6, "stroke": 0.2}]
        alb = np.full(A.shape + (3,), 0.25, np.float32)
        counts = lay(alb, pos, NRM, mk)
        out = {}
        for (m, _), spec in zip(masks(mk, pos, NRM), mk):
            key = spec["kind"] if spec.get("text") != "L" else "L"
            out[key] = {"count": int(m.sum())}
            if m.any():
                out[key].update(a=[round(float(A[m].min()), 3), round(float(A[m].max()), 3)],
                                b=[round(float(B[m].min()), 3), round(float(B[m].max()), 3)])
            if key == "L" and m.any():                                # the foot (its low fifth) right of the stem (the rest)?
                low = m & (B < 0.12)
                out[key]["footRight"] = bool(A[low].mean() > A[m & (B > 0.2)].mean() + 0.05)
        out["white"] = bool((alb.max(-1) > 0.85).sum() == counts[0] + counts[1] + counts[3])
        res[face] = out
    return res


if __name__ == "__main__" and "--selftest" in sys.argv:
    print(json.dumps(selftest()))
if __name__ == "__main__" and "--panels" in sys.argv:              # python markings.py --panels <albedo.png> '{"x,y,w,h": "512"}'
    from PIL import Image
    path, spec = sys.argv[sys.argv.index("--panels") + 1:][:2]
    im = np.asarray(Image.open(path).convert("RGB"), np.float32) / 255.0
    im = im.copy()
    for rect, text in json.loads(spec).items():
        print(rect, text, paint_rect(im, [int(v) for v in rect.split(",")], text))
    Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB").save(path)
