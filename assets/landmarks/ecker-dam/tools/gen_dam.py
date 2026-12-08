"""The Ecker dam (Eckertalsperre, 1939-42) for the strike video game's DAM mission (harz-1985, patch-eckerdam,
src/missions/harz/m2.json): a concrete gravity dam, 65 m high over its foundation (57 m over the valley), 235 m along
its straight crest, its valley face battered 1:0.68 and curving into the crest, its lake face nearly upright
(1:0.02). Measures: the German and English Wikipedia (Eckertalsperre); its look from Wikimedia Commons photos
(README.md, Sources): plain grey concrete in horizontal lifts, a narrow walkway between thick parapets with
pilasters and a corbelled valley cornice, two ribs framing the spillway's chute down the middle of the valley face,
under the walkway on the lake side a cornice over the drum gates, the intake tower in the lake at the crest's middle
with its white house and brown hipped roof, and at the foot the white valve house by the stilling basin.

The game's crest is the patch's drawn one (src/render/areaSpecials.ts patch-eckerdam: 197.5 m, slightly bent, its
road at 557 m NN), so the model is built in the crest's own frame and bent onto it by its loader
(src/render/dam/damModel.ts): X metres along the crest from its first point, Y metres up from the road (557 m NN),
Z metres across, +Z downstream. The real dam's features stand at their share of its length.

- Node `dam`: the wall, one mesh, in BLOCKS blocks along the crest, each with its broken ends (shown when the block
  beside it is gone in the breach). Vertex attributes for the loader: COLOR_0 (the surface's colour over the tiling
  concrete), _BLOCK (the block's middle, m along; -1 for none), _CAP (on a block's broken end: the middle of the block
  across it, else -1), _LIFTZ (on the valley face: the face's Z under the vertex, by which the loader lifts it clear of
  the drawn bank; -999 elsewhere).
- Node `valve_house`: the valve house at the foot (one storey, white, a brown hipped roof, its door to the valley),
  its origin on the ground at its middle, +Z downstream; the loader stands it at the foot of the face's middle, where
  the bank levels out, in place of the map's building there.
- Textures: concrete_albedo.png and concrete_normal.png, a 6 m tile of the concrete (its lifts every 1.5 m, the
  boards' marks, rain streaks), repeated (TEXCOORD_0 in tiles).

    python assets/landmarks/ecker-dam/tools/gen_dam.py assets/landmarks/ecker-dam

@module
"""
import io, json, math, os, struct, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]
L = 197.5                                   # the game's crest (areaSpecials.ts), the real 235 m
REAL = 235.0
BLOCKS = 22                                 # the wall's blocks (about 9 m: the breach opens at 9 m/s)
TILE = 6.0                                  # the concrete texture's tile, m
DEEP = -62.0                                # the wall's foot under the road (the valley floor 506 m NN; the bank hides it)
LAKE_DEEP = -24.0                           # the lake face's depth drawn
WALK = 1.5                                  # half the walkway's width (the crest 2.2 m footway between thick parapets)
PARA = {"high": 1.2, "thick": 0.6}
SRGB = lambda r, g, b: ((r / 255) ** 2.2, (g / 255) ** 2.2, (b / 255) ** 2.2)   # glTF vertex colours are linear
C = {"concrete": SRGB(168, 166, 160), "walk": SRGB(120, 116, 108), "coping": SRGB(176, 170, 158), "broken": SRGB(196, 188, 172), "rib": SRGB(196, 194, 186), "rib_side": SRGB(110, 108, 104),
     "plaster": SRGB(236, 232, 220), "roof": SRGB(118, 66, 46), "gate": SRGB(46, 48, 50), "window": SRGB(52, 58, 66), "basin": SRGB(70, 74, 72)}
NONE = -1.0
NOLIFT = -999.0
MID = L / 2
RIBS = (MID - 6.5, MID + 6.5)               # the spillway's ribs (the chute between them, about 12 m)
RIB = {"wide": 2.6, "out": 1.8}                # broad: in the photos they frame the chute from afar


def zv(y):
    """The valley face's Z at height y (y < 0): upright under the corbel, curving into the 1:0.68 batter."""
    if y >= -3.0:
        return WALK + PARA["thick"] - 0.15
    d = -3.0 - y
    curve = 5.0                                                         # the curve's run, m down
    z0 = WALK + PARA["thick"] - 0.15
    if d < curve:
        return z0 + 0.68 * d * d / (2 * curve)
    return z0 + 0.68 * curve / 2 + 0.68 * (d - curve)


def zl(y):
    """The lake face's Z at height y: 1:0.02 under the lake parapet."""
    return -WALK - PARA["thick"] + 0.02 * min(0.0, y)


class Mesh:
    def __init__(self):
        self.pos, self.nrm, self.uv, self.col, self.blk, self.cap, self.lift, self.idx = [], [], [], [], [], [], [], []

    def poly(self, P, colour, uv, block=NONE, cap=NONE, lift=None):
        P = [np.array(p, float) for p in P]
        n = np.zeros(3)
        for k in range(1, len(P) - 1):
            n += np.cross(P[k] - P[0], P[k + 1] - P[0])
        n = n / (np.linalg.norm(n) or 1)
        base = len(self.pos)
        for k, p in enumerate(P):
            self.pos.append(tuple(p)); self.nrm.append(tuple(n)); self.uv.append(uv(p)); self.col.append(C[colour])
            self.blk.append(block); self.cap.append(cap); self.lift.append(NOLIFT if lift is None else lift[k])
        for k in range(1, len(P) - 1):
            self.idx += [base, base + k, base + k + 1]

    def tris(self, P, T, colour, uv, block=NONE, cap=NONE):
        base = len(self.pos)
        n = np.cross(np.array(P[T[0][1]]) - np.array(P[T[0][0]]), np.array(P[T[0][2]]) - np.array(P[T[0][0]]))
        n = n / (np.linalg.norm(n) or 1)
        for p in P:
            self.pos.append(tuple(map(float, p))); self.nrm.append(tuple(n)); self.uv.append(uv(np.array(p))); self.col.append(C[colour])
            self.blk.append(block); self.cap.append(cap); self.lift.append(NOLIFT)
        for t in T:
            self.idx += [base + t[0], base + t[1], base + t[2]]

    def box(self, x0, x1, y0, y1, z0, z1, colour, block=NONE, sides="fbudlr"):
        uvx = lambda p: (p[0] / TILE, p[1] / TILE)
        uvz = lambda p: (p[2] / TILE, p[1] / TILE)
        uvt = lambda p: (p[0] / TILE, p[2] / TILE)
        F = {"f": ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], uvx), "b": ([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], uvx),
             "u": ([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], uvt), "d": ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], uvt),
             "l": ([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)], uvz), "r": ([(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)], uvz)}
        for k in sides:
            q, f = F[k]
            self.poly(q, colour, f, block)

    def hipped(self, x0, x1, z0, z1, y0, rise, colour, block=NONE, over=0.5):
        """A hipped roof over the box x0..x1, z0..z1 at y0, overhanging `over`, its ridge `rise` up."""
        x0 -= over; x1 += over; z0 -= over; z1 += over
        w = min(x1 - x0, z1 - z0) / 2
        if x1 - x0 >= z1 - z0:
            r0, r1, zm = (x0 + w, y0 + rise, (z0 + z1) / 2), (x1 - w, y0 + rise, (z0 + z1) / 2), None
            a, b = (r0[0], r0[1], r0[2]), (r1[0], r1[1], r1[2])
            uv = lambda p: (p[0] / 3, p[2] / 3)
            self.poly([(x0, y0, z1), (x1, y0, z1), b, a], colour, uv, block)
            self.poly([(x1, y0, z0), (x0, y0, z0), a, b], colour, uv, block)
            self.poly([(x0, y0, z0), (x0, y0, z1), a], colour, uv, block)
            self.poly([(x1, y0, z1), (x1, y0, z0), b], colour, uv, block)
        else:
            a, b = ((x0 + x1) / 2, y0 + rise, z0 + w), ((x0 + x1) / 2, y0 + rise, z1 - w)
            uv = lambda p: (p[2] / 3, p[0] / 3)
            self.poly([(x1, y0, z0), (x1, y0, z1), b, a], colour, uv, block)
            self.poly([(x0, y0, z1), (x0, y0, z0), a, b], colour, uv, block)
            self.poly([(x0, y0, z0), (x1, y0, z0), a], colour, uv, block)
            self.poly([(x1, y0, z1), (x0, y0, z1), b], colour, uv, block)

    def house(self, x0, x1, z0, z1, y0, high, rise, block=NONE, windows=2):
        """A plastered house: its walls, a row of windows each side, its hipped roof."""
        self.box(x0, x1, y0, y0 + high, z0, z1, "plaster", block, sides="fblr")
        for k in range(windows):
            t = (k + 0.5) / windows
            for side in (z1 + 0.02, z0 - 0.02):
                x = x0 + (x1 - x0) * t
                q = [(x - 0.5, y0 + high * 0.4, side), (x + 0.5, y0 + high * 0.4, side), (x + 0.5, y0 + high * 0.78, side), (x - 0.5, y0 + high * 0.78, side)]
                self.poly(q if side > z0 else q[::-1], "window", lambda p: (0, 0), block)
        self.hipped(x0, x1, z0, z1, y0 + high, rise, "roof", block)


def profile():
    """The wall's section, (Z, Y) round it: up the lake face, over the parapets and the walkway, down the valley face,
    and back along the foot. Each point's surface and whether it is the valley face."""
    P = []
    for y in np.arange(DEEP, -1.4 + 1e-6, 6.0):
        P.append((zl(y), y, "concrete", False))
    zo = zl(0)
    P += [(zo, -0.2, "concrete", False), (zo, PARA["high"], "concrete", False), (zo + PARA["thick"], PARA["high"] + 0.08, "coping", False),
          (-WALK, PARA["high"], "concrete", False), (-WALK, 0.0, "walk", False), (WALK, 0.0, "walk", False), (WALK, PARA["high"], "concrete", False),
          (WALK + PARA["thick"] + 0.25, PARA["high"] + 0.1, "coping", False), (WALK + PARA["thick"] + 0.25, 0.25, "concrete", False),
          (WALK + PARA["thick"] - 0.15, -0.5, "concrete", False)]
    y = -1.5
    while y > DEEP + 1e-6:
        P.append((zv(y), y, "concrete", True)); y -= 1.5
    P.append((zv(DEEP), DEEP, "concrete", True))
    return P


def earcut(ring):
    """A simple polygon's triangles by ear clipping (ring: [(z, y)])."""
    n = len(ring); idx = list(range(n))
    area = sum(ring[i][0] * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * ring[i][1] for i in range(n))
    if area < 0:
        idx.reverse()
    X = lambda i: ring[i][0]; Y = lambda i: ring[i][1]
    out, guard = [], 0
    while len(idx) > 3 and guard < n * n:
        guard += 1
        for k in range(len(idx)):
            a, b, c = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            if (X(b) - X(a)) * (Y(c) - Y(a)) - (X(c) - X(a)) * (Y(b) - Y(a)) <= 1e-9:
                continue
            def inside(p):
                d = lambda x1, y1, x2, y2, x3, y3: (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3)
                return d(X(p), Y(p), X(a), Y(a), X(b), Y(b)) >= 0 and d(X(p), Y(p), X(b), Y(b), X(c), Y(c)) >= 0 and d(X(p), Y(p), X(c), Y(c), X(a), Y(a)) >= 0
            if any(inside(p) for p in idx if p not in (a, b, c)):
                continue
            out.append((a, b, c)); idx.pop(k); break
    if len(idx) == 3:
        out.append(tuple(idx))
    return out


def build():
    dam = Mesh()
    P = profile()
    ring = [(p[0], p[1]) for p in P]
    T = earcut(ring)
    edges = [L * k / BLOCKS for k in range(BLOCKS + 1)]
    mids = [(a + b) / 2 for a, b in zip(edges, edges[1:])]
    rng = np.random.default_rng(1942)
    for b, (xa, xb) in enumerate(zip(edges, edges[1:])):
        m = mids[b]
        xs = [xa, (xa + xb) / 2, xb]
        # the section swept along the block: a quad strip per profile segment, per half block
        for x0, x1 in zip(xs, xs[1:]):
            for k in range(len(P)):
                (za, ya, sa, fa), (zb, yb, sb, fb) = P[k], P[(k + 1) % len(P)]
                if k == len(P) - 1:
                    continue                                            # the foot (under the ground) is not drawn
                colour = sa if sa == sb else ("walk" if "walk" in (sa, sb) and ya == yb == 0 else "concrete")
                if abs(ya - yb) < 1e-6 and ya > 0:
                    colour = "coping"
                flat = abs(ya - yb) < 0.3
                uv = (lambda p: (p[0] / TILE, p[2] / TILE)) if flat else (lambda p: (p[0] / TILE, p[1] / TILE))
                lift = [za if fa else NOLIFT, za if fa else NOLIFT, zb if fb else NOLIFT, zb if fb else NOLIFT]
                dam.poly([(x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb)], colour, uv, m, NONE, [lift[0], lift[1], lift[3], lift[2]])
        # its broken ends: the section, facing out of the block, shown when the block across is gone
        for x, other, sign in ((xa, mids[b - 1] if b > 0 else NONE, -1), (xb, mids[b + 1] if b + 1 < BLOCKS else NONE, 1)):
            if other == NONE:
                continue
            j = rng.uniform(-0.25, 0.25, len(ring))                    # a rough break, not a sawn face
            pts = [(x + sign * j[i], ring[i][1], ring[i][0]) for i in range(len(ring))]
            tri = [(t[0], t[2], t[1]) if sign > 0 else t for t in T]
            # (the winding: earcut gives the ring's own turn in (z, y); the end faces +x or -x)
            dam.tris(pts, tri, "broken", lambda p: (p[2] / TILE, p[1] / TILE), m, other)
        # the parapets' pilasters, every third of a block, on both sides
        for t in (1 / 6, 1 / 2, 5 / 6):
            x = xa + (xb - xa) * t
            dam.box(x - 0.3, x + 0.3, -0.4, PARA["high"] + 0.05, WALK + PARA["thick"] + 0.1, WALK + PARA["thick"] + 0.45, "concrete", m, sides="fudlr")
            dam.box(x - 0.3, x + 0.3, -1.2, PARA["high"] + 0.05, zl(0) - 0.35, zl(0), "concrete", m, sides="budlr")
    # the spillway: the ribs down the valley face, the cornice and the drum gates under the walkway on the lake side
    for xr in RIBS:
        b = min(range(BLOCKS), key=lambda i: abs(mids[i] - xr))
        y = -0.5
        while y > DEEP + 1e-6:
            y1 = max(DEEP, y - 3.0)
            za, zb = zv(y), zv(y1)
            w, o = RIB["wide"] / 2, RIB["out"]
            nz = lambda yy: (0.68 if yy < -8 else 0.3)
            for (x0, x1, za0, za1, zb0, zb1) in ((xr - w, xr + w, za + o, za + o, zb + o, zb + o),):
                lift = [za, za, zb, zb]
                dam.poly([(x0, y, za0), (x1, y, za1), (x1, y1, zb1), (x0, y1, zb0)][::-1], "rib", lambda p: (p[0] / TILE, p[1] / TILE), mids[b], NONE, lift[::-1])
                dam.poly([(x0, y, za), (x0, y, za + o), (x0, y1, zb + o), (x0, y1, zb)], "rib_side", lambda p: (p[2] / TILE, p[1] / TILE), mids[b], NONE, [za, za, zb, zb])
                dam.poly([(x1, y, za + o), (x1, y, za), (x1, y1, zb), (x1, y1, zb + o)], "rib_side", lambda p: (p[2] / TILE, p[1] / TILE), mids[b], NONE, [za, za, zb, zb])
            y = y1
    zo = zl(0)
    for b in range(BLOCKS):
        x0, x1 = edges[b], edges[b + 1]
        a, c = max(x0, RIBS[0]), min(x1, RIBS[1])
        if a >= c:
            continue
        dam.box(a, c, -1.6, -0.2, zo - 1.0, zo, "concrete", mids[b], sides="budlr")
        n = 10
        for k in range(n):                                              # the drum gate, half a cylinder along x
            t0, t1 = math.pi * k / n, math.pi * (k + 1) / n
            p = lambda t, x: (x, -2.6 + 0.85 * math.cos(t), zo - 0.85 * math.sin(t))
            dam.poly([p(t0, a), p(t1, a), p(t1, c), p(t0, c)][::-1], "gate", lambda q: (q[0] / TILE, q[1] / TILE), mids[b])
    # the intake tower at the crest's middle, in the lake: its shaft and its white house with the hipped roof
    bt = min(range(BLOCKS), key=lambda i: abs(mids[i] - MID))
    tz0, tz1 = zo - 7.5, zo - 0.4
    dam.box(MID - 3.6, MID + 3.6, LAKE_DEEP, PARA["high"], tz0, tz1, "concrete", mids[bt], sides="fbudlr")
    dam.house(MID - 3.0, MID + 3.0, tz0 + 0.6, tz1 - 0.6, PARA["high"], 3.6, 2.2, mids[bt], windows=2)
    return dam


def periodic(h, w, size_x, size_y, rng):
    """Smooth noise repeating with the tile, its blobs about size_x by size_y metres; 0 to 1."""
    ky = np.fft.fftfreq(h)[:, None] * h * size_y / TILE
    kx = np.fft.rfftfreq(w)[None, :] * w * size_x / TILE
    amp = np.exp(-(kx * kx + ky * ky) * 2)
    n = np.fft.irfft2(amp * np.exp(2j * np.pi * rng.random(amp.shape)), s=(h, w))
    return (n - n.min()) / (n.max() - n.min() + 1e-9)


def textures():
    """The concrete's 6 m tile, as the photos show the valley face (Commons, Eckertalsperre - Staumauer and (7)): its
    lifts every 1.5 m (measured on the photo, the valve house's walls for scale) as faint thin lines with a slight lip, rough grain, a lift's own tone now and then, dark rain
    streaks and white lime runs down it, lichen speckle; brown-grey (the vertex colours set the hue), its normal map from
    the same height."""
    S, rng = 1024, np.random.default_rng(1939)
    px = S / TILE
    yy = np.arange(S)[:, None] / px                                      # m down the tile
    LIFT = 1.5                                                           # (the photo: about 1.5 m, the house's walls for scale)
    lift = (yy % LIFT) / LIFT
    joint = np.exp(-(lift ** 2) / 0.00015) + np.exp(-((lift - 1.0) ** 2) / 0.00015)
    lip = np.exp(-((lift - 0.02) ** 2) / 0.0004)
    rows = int(TILE / LIFT)
    row_tone = rng.uniform(-0.06, 0.06, rows)[(np.arange(S) * rows // S)][:, None]
    grain = periodic(S, S, 0.03, 0.03, rng)
    blot = periodic(S, S, 0.8, 0.5, rng)
    streak = periodic(S, S, 0.35, 3.5, rng)
    lime = periodic(S, S, 0.12, 0.9, rng)
    lichen = periodic(S, S, 0.08, 0.08, rng)
    mottle = periodic(S, S, 0.15, 0.12, rng)
    dark = np.clip((streak - 0.5) * 2.5, 0, 1)
    white = np.clip((lime - 0.8) * 8, 0, 1)
    spots = np.clip((lichen - 0.7) * 5, 0, 1)
    # the formwork's panels: about 3 m wide in each lift, staggered lift by lift, their butt joints faint, each its tone
    xx = np.arange(S)[None, :] / px
    row = (np.arange(S) * rows // S)[:, None]
    shift = rng.uniform(0, 2, rows)[row]
    pw = 3.0
    panel = ((xx + shift) / pw).astype(int)
    panel_tone = (np.sin(panel * 12.9898 + row * 78.233) * 43758.5453) % 1.0 - 0.5
    butt = np.exp(-((((xx + shift) / pw) % 1.0) ** 2) / 0.0004)
    tone = 0.74 + row_tone + 0.035 * panel_tone + 0.18 * (grain - 0.5) + 0.1 * (blot - 0.5) - 0.16 * np.clip((mottle - 0.55) * 3, 0, 1) - 0.11 * joint - 0.04 * butt + 0.04 * lip - 0.12 * dark
    tone = np.broadcast_to(tone, (S, S))
    r = tone * 1.0; g = tone * 0.99; b = tone * 0.96
    r = r * (1 - 0.25 * spots) + 0.12 * spots; g = g * (1 - 0.2 * spots) + 0.14 * spots; b = b * (1 - 0.3 * spots) + 0.06 * spots
    albedo = np.clip(np.stack([r, g, b], -1) * (1 - white[..., None] * 0.5) + white[..., None] * 0.5 * np.array([0.93, 0.92, 0.88]), 0, 1)
    height = np.broadcast_to(-0.6 * joint - 0.5 * butt + 0.3 * lip + 0.5 * grain + 0.3 * blot, (S, S))
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
    gy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) / 2
    n = np.stack([-gx * 3.0, -gy * 3.0, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    a = Image.fromarray(np.uint8(np.round(albedo * 255)), "RGB")
    nm = Image.fromarray(np.uint8(np.round((n * 0.5 + 0.5) * 255)), "RGB")
    a.save(os.path.join(OUT, "concrete_albedo.png"), optimize=True); nm.save(os.path.join(OUT, "concrete_normal.png"), optimize=True)
    return a, nm


def write(path, meshes, images):
    """One glb: a node per mesh (name -> Mesh), one material on the concrete tile, the vertex attributes."""
    bin_ = bytearray(); views, accessors, nodes, gl_meshes = [], [], [], []

    def add(data, target=None, comp=5126, typ="VEC3", minmax=False):
        while len(bin_) % 4:
            bin_.append(0)
        off = len(bin_); raw = data.tobytes(); bin_.extend(raw)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), **({"target": target} if target else {})})
        acc = {"bufferView": len(views) - 1, "componentType": comp, "count": int(data.shape[0]), "type": typ}
        if minmax:
            acc["min"] = data.min(0).tolist(); acc["max"] = data.max(0).tolist()
        accessors.append(acc)
        return len(accessors) - 1

    for name, m in meshes.items():
        pos = np.array(m.pos, np.float32); attrs = {"POSITION": add(pos, 34962, minmax=True), "NORMAL": add(np.array(m.nrm, np.float32), 34962),
                                                     "TEXCOORD_0": add(np.array(m.uv, np.float32), 34962, typ="VEC2"),
                                                     "COLOR_0": add(np.array(m.col, np.float32), 34962),
                                                     "_BLOCK": add(np.array(m.blk, np.float32), 34962, typ="SCALAR"),
                                                     "_CAP": add(np.array(m.cap, np.float32), 34962, typ="SCALAR"),
                                                     "_LIFTZ": add(np.array(m.lift, np.float32), 34962, typ="SCALAR")}
        ind = add(np.array(m.idx, np.uint32), 34963, comp=5125, typ="SCALAR")
        gl_meshes.append({"name": name, "primitives": [{"attributes": attrs, "indices": ind, "material": 0}]})
        nodes.append({"name": name, "mesh": len(gl_meshes) - 1})
    imgs, texs = [], []
    for im in images:
        buf = io.BytesIO(); im.save(buf, "PNG"); raw = buf.getvalue()
        while len(bin_) % 4:
            bin_.append(0)
        views.append({"buffer": 0, "byteOffset": len(bin_), "byteLength": len(raw)}); bin_.extend(raw)
        imgs.append({"bufferView": len(views) - 1, "mimeType": "image/png"}); texs.append({"source": len(imgs) - 1, "sampler": 0})
    gltf = {"asset": {"version": "2.0", "generator": "gen_dam.py"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes,
            "meshes": gl_meshes, "materials": [{"name": "dam", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 0.9},
                                                "normalTexture": {"index": 1}}],
            "textures": texs, "images": imgs, "samplers": [{"wrapS": 10497, "wrapT": 10497, "magFilter": 9729, "minFilter": 9987}],
            "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(bin_)}]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    while len(bin_) % 4:
        bin_.append(0)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bytes(bin_)
    open(path, "wb").write(out)


if __name__ == "__main__":
    dam = build()
    valve = Mesh()
    valve.house(-4.5, 4.5, -3.5, 3.5, -0.4, 4.6, 2.4, NONE, windows=3)   # (its walls 0.4 m into the ground: slopes)
    a, n = textures()
    write(os.path.join(OUT, "ecker_dam.glb"), {"dam": dam, "valve_house": valve}, [a, n])
    report = {"crest": L, "blocks": BLOCKS, "triangles": {"dam": len(dam.idx) // 3, "valve_house": len(valve.idx) // 3}}
    json.dump(report, open(os.path.join(OUT, "dam_report.json"), "w"), indent=1)
    print(json.dumps(report))
