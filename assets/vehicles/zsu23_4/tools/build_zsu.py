"""The strike game's ZSU-23-4 (a video game: the Soviet self-propelled anti-aircraft gun of 1985 round Geisa), in the
hi-fi look and the T-72's format: three levels (near, middle, far), the turret, the gun cluster, the radar dish, the
wheels and the tracks their own nodes, one physically based texture set baked from procedural worn field paint; its
layout in zsu23_4.json. Blender, headless:

    python assets/vehicles/zsu23_4/tools/detail_maps.py <tmp>
    blender -b --factory-startup -P assets/vehicles/zsu23_4/tools/build_zsu.py -- <CC0 folder> <tmp> assets/vehicles/zsu23_4

Axes as glTF reads them: +Y up, forward -Z, +X the vehicle's right; the origin on the ground under the hull's middle.
In Blender (Z up) that is forward +Y. Measures in metres; where each comes from is in README.md and sources.json.
"""
import bpy, bmesh, math, os, sys, json, struct
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
CC0, DET, OUT = a[0], a[1], a[2]
SIZE = 2048                     # the texture set
NAME = "zsu23_4"

# ---------------------------------------------------------------- measures (README.md, sources.json)
HULL_L = 6.535                  # hull length, the published figure
YF, YR = HULL_L / 2, -HULL_L / 2
SKIRT_X = 3.125 / 2 - 0.015     # the hull's side walls over the tracks: 3.125 m, the published width
TRACK_W = 0.38                  # track width
TRACK_X = 2.67 / 2              # the track's centre line: 2.67 m between the tracks' centres
HULL_X = TRACK_X - TRACK_W / 2 - 0.02       # the lower hull's sides between the tracks
BELLY = 0.40                    # ground clearance
SPONSON = 1.07                  # the upper hull's floor over the tracks
DECK = 1.78                     # the hull roof (the photos: 2.58 m to the turret roof, the published height)
FENDER = 1.22                   # the front fenders' top, ahead of the side walls
WHEEL_R = 0.38                  # road wheels, the photos against the hull length
TRACK_T = 0.06                  # track thickness
WHEEL_Z = TRACK_T + WHEEL_R
WHEEL_W = 0.30
WHEEL_Y = [1.93 - i * 0.804 for i in range(6)]      # six a side, evenly spaced; first to last 4.02 m
IDLER = (2.81, 0.69, 0.27)      # front idler: y, z, radius
SPROCKET = (-2.75, 0.74, 0.27)  # rear drive sprocket
RETURN = []                     # no return rollers: the top run rides on the idler, the sprocket and the wheels
LINK = 0.128                    # track pitch
TURRET_Y = -0.20                # the turret ring's centre behind the hull's middle (forward +)
TURRET_TOP = 0.80               # the turret roof above the deck: 2.58 m from the ground
TURRET_F, TURRET_B = 1.76, -1.76            # the turret's front and back in its own frame
POD_IN = 0.34                   # the gun slot's half width between the two side pods
GUN_Y, GUN_Z = 1.20, 0.50       # the cluster's trunnions in the turret's frame
BARRELS = [(-0.13, 0.14, 1.85), (0.13, 0.14, 1.85), (-0.21, -0.14, 2.05), (0.21, -0.14, 2.05)]   # x, z, length ahead
RADAR = (0.0, -1.02, 1.20)      # the dish's pivot on its mast, in the turret's frame
DISH_R = 0.43
ELEVATION = (-4, 85)            # the guns' published elevation limits, degrees
UP = Vector((0, 0, 1))

KINDS = ["paint", "rubber", "track", "glass", "black", "wood", "wheel", "idler", "sprocket", "grille", "steel"]


# ---------------------------------------------------------------- the atlas's fixed rectangles (texels from its top-left)
# Shared by every level and reusable by later vehicles of the army: the road wheel's face, the idler's, the
# sprocket's, the return roller's, the tyre's tread and a steel rim (each unrolled once, every wheel mapped on it); the
# track's three faces, one link a tile (the shader scrolls them); the tactical numbers' blank panels.
RECTS = {
    "wheel": (16, 1832, 200, 200), "idler": (232, 1832, 160, 160), "sprocket": (408, 1832, 176, 176),
    "roller": (600, 1832, 64, 64), "tread": (680, 1832, 48, 200), "rim": (744, 1832, 48, 200),
    "track_outer": (808, 1832, 256, 64), "track_inner": (808, 1912, 256, 64), "track_edge": (808, 1992, 256, 40),
    "number_left": (1080, 1832, 320, 96), "number_right": (1080, 1944, 320, 96), "number_rear": (1416, 1832, 320, 96),
}
REGIONS = {"near": (0, 0, SIZE, 1200), "middle": (0, 1216, SIZE, 344), "far": (0, 1576, 1024, 240)}


def ruv(rect, s, t):
    """A point in a fixed rectangle as Blender's uv: s across it (0 left), t up it (0 its bottom edge)."""
    x, y, w, h = RECTS[rect] if isinstance(rect, str) else rect
    return ((x + s * w) / SIZE, 1 - (y + h - t * h) / SIZE)


# ---------------------------------------------------------------- the mesh builder
class Part:
    """Faces of one node, each face tagged with its kind. Two uvs: 'UVMap' the atlas (set here for faces on a fixed
    rectangle, which carry fixed = 1; the rest are unwrapped later) and 'detail' for the detail images. A wheel's
    vertices carry its centre and radius (for the _WHEEL attribute)."""

    def __init__(self):
        self.bm = bmesh.new()
        self.duv = self.bm.loops.layers.uv.new("detail")
        self.auv = self.bm.loops.layers.uv.new("UVMap")
        self.fixed = self.bm.faces.layers.int.new("fixed")
        self.wl = [self.bm.verts.layers.float.new(k) for k in ("wcy", "wcz", "wr")]

    def poly(self, pts, kind, duv=None, away=None, auv=None, wheel=None):
        """A face; with `away`, wound so that its normal points away from that point."""
        if away is not None:
            nx = ny = nz = 0.0
            for i in range(len(pts)):                                   # Newell's normal
                (x0, y0, z0), (x1, y1, z1) = pts[i], pts[(i + 1) % len(pts)]
                nx += (y0 - y1) * (z0 + z1); ny += (z0 - z1) * (x0 + x1); nz += (x0 - x1) * (y0 + y1)
            c = [sum(p[k] for p in pts) / len(pts) for k in range(3)]
            if nx * (c[0] - away[0]) + ny * (c[1] - away[1]) + nz * (c[2] - away[2]) < 0:
                pts = list(reversed(pts)); duv = list(reversed(duv)) if duv else None
                auv = list(reversed(auv)) if auv else None
        vs = [self.bm.verts.new(p) for p in pts]
        if wheel:
            for v in vs:
                for k in range(3):
                    v[self.wl[k]] = wheel[k]
        f = self.bm.faces.new(vs)
        f.material_index = KINDS.index(kind)
        f[self.fixed] = 1 if auv else 0
        for i, l in enumerate(f.loops):
            l[self.duv].uv = duv[i] if duv else (0.5, 0.5)
            if auv:
                l[self.auv].uv = auv[i]
        return f

    def box(self, c, s, kind, rz=0.0, rx=0.0, faces="all"):
        """A box at c of size s, turned rz about Z then rx about X (radians)."""
        hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2
        P = []
        for x, y, z in [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
                        (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]:
            y, z = y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
            x, y = x * math.cos(rz) - y * math.sin(rz), x * math.sin(rz) + y * math.cos(rz)
            P.append((c[0] + x, c[1] + y, c[2] + z))
        quads = {"bottom": (0, 3, 2, 1), "top": (4, 5, 6, 7), "front": (3, 7, 6, 2), "back": (0, 1, 5, 4),
                 "left": (0, 4, 7, 3), "right": (1, 2, 6, 5)}
        for k, q in quads.items():
            if faces == "all" or k in faces:
                self.poly([P[i] for i in q], kind, away=c)

    def prism(self, prof, x0, x1, kind, caps=True):
        """A profile in (y, z) extruded from x0 to x1."""
        n = len(prof)
        c = ((x0 + x1) / 2, sum(p[0] for p in prof) / n, sum(p[1] for p in prof) / n)
        for i in range(n):
            (y0, z0), (y1, z1) = prof[i], prof[(i + 1) % n]
            self.poly([(x0, y0, z0), (x0, y1, z1), (x1, y1, z1), (x1, y0, z0)], kind, away=c)
        if caps:
            self.poly([(x1, y, z) for y, z in prof], kind, away=c)
            self.poly([(x0, y, z) for y, z in reversed(prof)], kind, away=c)

    def cyl(self, c, axis, r, length, n, kind, cap0=None, cap1="same", r1=None, phase=0.0, cap_kind=None,
            cap_rect=None, side_rect=None, wheel=None):
        """A cylinder (a cone if r1) from c along axis; caps: None for open, else drawn (cap1 the far end). With
        cap_rect / side_rect its cap and side sit on those fixed rectangles (the side unrolled once round)."""
        ax = Vector(axis).normalized()
        u = ax.cross(Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0))).normalized(); v = ax.cross(u)
        r1 = r if r1 is None else r1
        c0 = Vector(c); c1 = c0 + ax * length
        ring = lambda cc, rr: [cc + (u * math.cos(phase + 2 * math.pi * k / n) + v * math.sin(phase + 2 * math.pi * k / n)) * rr for k in range(n)]
        A, B = ring(c0, r), ring(c1, r1)
        mid = tuple((c0 + c1) / 2)
        for k in range(n):
            auv = None
            if side_rect:
                auv = [ruv(side_rect, 0, k / n), ruv(side_rect, 0, (k + 1) / n), ruv(side_rect, 1, (k + 1) / n), ruv(side_rect, 1, k / n)]
            self.poly([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind, away=mid, auv=auv, wheel=wheel)
        circ = [(0.5 + 0.5 * math.cos(phase + 2 * math.pi * k / n), 0.5 + 0.5 * math.sin(phase + 2 * math.pi * k / n)) for k in range(n)]
        caps_uv = [ruv(cap_rect, s, t) for s, t in circ] if cap_rect else None
        ck = cap_kind or kind
        if cap1 == "same":
            cap1 = cap0
        if cap1:
            self.poly(B, ck, circ, away=tuple(c0 - ax * 0.01), auv=caps_uv, wheel=wheel)
        if cap0:
            self.poly(list(reversed(A)), ck, list(reversed(circ)), away=tuple(c1 + ax * 0.01),
                      auv=list(reversed(caps_uv)) if caps_uv else None, wheel=wheel)

    def done(self, name):
        me = bpy.data.meshes.new(name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-4)
        self.bm.to_mesh(me); self.bm.free()
        return me


# ---------------------------------------------------------------- the hull, the running gear, the track
def track_path(step):
    """The track's centre line seen from the side, (y, z): the convex hull of its wheels, offset by half its
    thickness, walked in whole steps of about `step` metres."""
    circles = [(y, WHEEL_Z, WHEEL_R) for y in (WHEEL_Y[0], WHEEL_Y[-1])] + [IDLER, SPROCKET] + RETURN
    pts = []
    for y, z, r in circles:
        for k in range(72):
            a_ = 2 * math.pi * k / 72
            pts.append((y + (r + TRACK_T / 2) * math.cos(a_), z + (r + TRACK_T / 2) * math.sin(a_)))
    pts = sorted(set(pts))

    def cross(o, a_, b_):
        return (a_[0] - o[0]) * (b_[1] - o[1]) - (a_[1] - o[1]) * (b_[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    hull = lower[:-1] + upper[:-1]                                      # counter-clockwise seen from +X
    seg = [math.dist(hull[i], hull[(i + 1) % len(hull)]) for i in range(len(hull))]
    total = sum(seg); n = max(8, round(total / step)); out = []
    for k in range(n):
        d = total * k / n; i = 0
        while d > seg[i]:
            d -= seg[i]; i += 1
        p0, p1 = hull[i], hull[(i + 1) % len(hull)]; t = d / seg[i]
        out.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
    return out, total


TRACK_LEN = track_path(LINK)[1]
LINKS = round(TRACK_LEN / LINK)                                       # whole links round the belt


def track(b, side, links_a_face, detail):
    """A band TRACK_W wide and TRACK_T thick round the path, each face `links_a_face` links long and mapped on its
    fixed tile, v along the belt (so the shader can scroll it)."""
    path, total = track_path(TRACK_LEN / (LINKS / links_a_face))
    n = len(path); xc = side * TRACK_X; hw = TRACK_W / 2
    nor = []
    for i in range(n):
        p0, p1 = path[i - 1], path[(i + 1) % n]
        ty, tz = p1[0] - p0[0], p1[1] - p0[1]; l = math.hypot(ty, tz)
        nor.append((tz / l, -ty / l))
    out = [(p[0] + m[0] * TRACK_T / 2, p[1] + m[1] * TRACK_T / 2) for p, m in zip(path, nor)]
    inn = [(p[0] - m[0] * TRACK_T / 2, p[1] - m[1] * TRACK_T / 2) for p, m in zip(path, nor)]
    xo, xi = xc + side * hw, xc - side * hw
    L_ = links_a_face
    for i in range(n):
        j = (i + 1) % n
        o0, o1, i0, i1 = out[i], out[j], inn[i], inn[j]
        away = (xc, (o0[0] + o1[0] + i0[0] + i1[0]) / 4, (o0[1] + o1[1] + i0[1] + i1[1]) / 4)
        P = lambda x, A: (x, A[0], A[1])
        R = lambda r: [ruv(r, 0, 0), ruv(r, 1, 0), ruv(r, 1, 1), ruv(r, 0, 1)]
        b.poly([P(xi, o0), P(xo, o0), P(xo, o1), P(xi, o1)], "track", [(0, 0), (0, 1), (L_, 1), (L_, 0)], away=away, auv=R("track_outer"))
        b.poly([P(xo, o0), P(xo, i0), P(xo, i1), P(xo, o1)], "track", [(0, 0.95), (0, 1), (L_, 1), (L_, 0.95)], away=away, auv=R("track_edge"))
        if detail:
            b.poly([P(xi, o0), P(xi, i0), P(xi, i1), P(xi, o1)], "track", [(0, 0), (0, 0.05), (L_, 0.05), (L_, 0)], away=away, auv=R("track_edge"))
            b.poly([P(xi, i0), P(xo, i0), P(xo, i1), P(xi, i1)], "track", [(0, 0), (0, 1), (L_, 1), (L_, 0)], away=away, auv=R("track_inner"))


def wheel(b, side, y, z, r, kind, n, width=WHEEL_W):
    """A wheel on the track's line, its face and tread on their fixed rectangles; its vertices carry its centre."""
    x0 = side * (TRACK_X + width / 2)
    b.cyl((x0, y, z), (-side, 0, 0), r, width, n, "rubber" if kind == "wheel" else "paint", cap0=True, cap1=None,
          cap_kind=kind, cap_rect=kind, side_rect="tread" if kind == "wheel" else "rim", wheel=(y, z, r))


def running_gear(b, side, detail):
    n = 16 if detail else 8
    for y in WHEEL_Y:
        wheel(b, side, y, WHEEL_Z, WHEEL_R, "wheel", n)
    wheel(b, side, IDLER[0], IDLER[1], IDLER[2], "idler", n, 0.40)
    wheel(b, side, SPROCKET[0], SPROCKET[1], SPROCKET[2], "sprocket", n, 0.40)
    if detail:
        for y, z, r in RETURN:
            b.cyl((side * (TRACK_X + 0.1), y, z), (-side, 0, 0), r, 0.2, 8, "rubber", cap0=True, cap1=None,
                  cap_kind="paint", cap_rect="roller", side_rect="rim", wheel=(y, z, r))




def loft(b, rings, kind, away, caps=True):
    """Quads between rings of points (each the same count, a closed loop), and the end rings capped."""
    n = len(rings[0])
    for A, B in zip(rings, rings[1:]):
        for i in range(n):
            b.poly([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]], kind, away=away)
    if caps:
        b.poly(list(rings[0]), kind, away=away)
        b.poly(list(rings[-1]), kind, away=away)


def hull(detail):
    b = Part()
    b.prism([(YR + 0.15, BELLY), (2.95, BELLY), (YF, 0.80), (YF, SPONSON), (YR, SPONSON), (YR, 0.72)], -HULL_X, HULL_X, "paint")
    # the body: the glacis from the nose up to the deck, the engine deck to the rear plate
    b.prism([(YR, SPONSON), (YF, SPONSON), (YF, FENDER), (2.30, DECK), (YR + 0.05, DECK), (YR, DECK - 0.10)], -1.10, 1.10, "paint")
    for s in (-1, 1):
        # the side walls over the tracks: the front fenders low, the walls stepping up behind them to the deck
        x0, x1 = sorted((s * 1.10, s * SKIRT_X))
        b.prism([(YR, SPONSON), (YF - 0.04, SPONSON), (YF - 0.04, FENDER), (1.95, FENDER), (1.80, DECK),
                 (YR + 0.05, DECK), (YR, DECK - 0.10)], x0, x1, "paint")
        b.box((s * 1.25, 2.43, DECK - 0.05), (0.42, 0.24, 0.16), "paint")                     # the headlight boxes
        for dx in (-0.1, 0.1):
            b.cyl((s * 1.25 + dx, 2.55, DECK - 0.05), (0, 1, 0), 0.06, 0.02, 8 if detail else 4, "paint", cap0=None, cap1=True, cap_kind="glass")
    b.box((0, -2.55, DECK + 0.012), (1.8, 1.0, 0.024), "grille", faces=("top", "front", "back", "left", "right"))
    if detail:
        for s in (-1, 1):
            for y in (1.63, 0.56, -0.83):                              # the side walls' rounded access doors
                b.box((s * (SKIRT_X + 0.02), y, 1.48), (0.05, 0.40, 0.34), "paint", faces=("front", "back", "top", "bottom", "right" if s > 0 else "left"))
            b.box((s * 1.30, 2.75, FENDER + 0.13), (0.40, 0.70, 0.26), "paint")            # the front fenders' boxes
            b.box((s * (SKIRT_X - 0.05), -1.9, DECK + 0.07), (0.18, 1.6, 0.14), "paint")   # the rear deck's stowage
        b.box((-0.45, 2.65, 1.47), (0.55, 0.06, 0.40), "paint", rx=math.radians(-58))          # the driver's hatch
        b.box((-0.45, 2.55, 1.62), (0.22, 0.06, 0.07), "glass", rx=math.radians(-58), faces=("front", "top"))
        for s in (-1, 1):
            b.cyl((s * 0.55, YF, 0.62), (0, 1, 0), 0.07, 0.10, 8, "paint", cap0=None, cap1=True)     # the towing eyes
            b.cyl((s * 0.65, YR, 0.95), (0, -1, 0), 0.07, 0.10, 8, "paint", cap0=None, cap1=True)
        b.box((0.0, YR - 0.03, 1.38), (1.30, 0.06, 0.40), "paint")                           # the rear plate's door
        b.cyl((0.75, YR - 0.05, 1.20), (0, -1, 0), 0.09, 0.10, 8, "steel", cap0=None, cap1=True, cap_kind="black")   # the exhaust
    else:
        for s in (-1, 1):
            running_gear(b, s, False)
    return b


def hull_far():
    """From beyond 1.5 km: the hull's mass, the tracks as blocks."""
    b = Part()
    b.prism([(YR, 0.80), (YF, 0.80), (YF, FENDER), (2.30, DECK), (YR, DECK)], -SKIRT_X, SKIRT_X, "paint")
    for s in (-1, 1):
        b.prism([(-3.0, 0.75), (-2.65, 0.0), (2.2, 0.0), (3.05, 0.65), (3.05, 0.80), (-3.0, 0.80)],
                s * TRACK_X - TRACK_W / 2, s * TRACK_X + TRACK_W / 2, "track")
    b.box((0, -2.55, DECK + 0.012), (1.8, 1.0, 0.024), "grille", faces=("top",))
    return b


# ---------------------------------------------------------------- the turret (its own frame: the ring's centre on the deck)
def pod_section(y, s):
    """A side pod's outline across it at y: the lower wall nearly upright, its upper wall leaning in to a flat roof;
    the front cut down and in toward the gun slot, the rear a little lower."""
    z0, xo, zm, xm, zt, xt = 0.12, 1.30, 0.42, 1.33, TURRET_TOP, 1.12
    if y > 1.15:                                                       # the front: the roof falls to the nose
        k = (y - 1.15) / (TURRET_F - 1.15)
        zt = TURRET_TOP - 0.42 * k ** 0.8; zm = 0.42 - 0.06 * k; xo, xm, xt = 1.30 - 0.12 * k, 1.33 - 0.12 * k, 1.12 + 0.02 * k
        z0 = 0.12 + 0.04 * k
    if y < -1.65:
        zt = TURRET_TOP - 0.06
    return [(s * POD_IN, y, z0), (s * xo, y, z0), (s * xm, y, zm), (s * xt, y, zt), (s * POD_IN, y, zt)]


def number_panel(b, rect, side):
    """A blank panel for the tactical number on a pod's lower wall (or the turret's back), 8 mm off it, mapped on its
    fixed rectangle: u left to right as the number is read from outside, v up."""
    z0, z1, cols = 0.17, 0.39, 6
    xw = lambda z: 1.30 + 0.03 * (z - 0.12) / 0.30 + 0.008
    for i in range(cols):
        if side == "rear":
            xa, xb = -0.35 + 0.70 * i / cols, -0.35 + 0.70 * (i + 1) / cols
            yb_ = TURRET_B - 0.008
            pts = [(xa, yb_, 0.36), (xb, yb_, 0.36), (xb, yb_, 0.58), (xa, yb_, 0.58)]
        else:
            s = -1 if side == "left" else 1
            ya, yb = (0.15 - 0.70 * i / cols, 0.15 - 0.70 * (i + 1) / cols) if s < 0 else (-0.55 + 0.70 * i / cols, -0.55 + 0.70 * (i + 1) / cols)
            pts = [(s * xw(z0), ya, z0), (s * xw(z0), yb, z0), (s * xw(z1), yb, z1), (s * xw(z1), ya, z1)]
        auv = [ruv(rect, i / cols, 0), ruv(rect, (i + 1) / cols, 0), ruv(rect, (i + 1) / cols, 1), ruv(rect, i / cols, 1)]
        b.poly(pts, "paint", away=(0, -0.2, 0.4), auv=auv)


def turret(detail, far=False):
    b = Part()
    ys = [TURRET_B, TURRET_B + 0.11, 1.15, 1.45, TURRET_F] if detail else ([TURRET_B, 1.15, TURRET_F] if not far else [TURRET_B, TURRET_F])
    for s in (-1, 1):
        loft(b, [pod_section(y, s) for y in ys], "paint", away=(s * 0.8, 0, 0.4))
    # the centre between the pods: the radar's base behind, the slot ahead of it open for the guns, its sill low
    b.box((0, (TURRET_B + 0.45) / 2, (0.12 + TURRET_TOP) / 2), (2 * POD_IN, 0.45 - TURRET_B, TURRET_TOP - 0.12), "paint",
          faces="all" if detail else ("top", "front", "back"))
    b.box((0, (0.45 + TURRET_F) / 2, 0.16), (2 * POD_IN, TURRET_F - 0.45, 0.08), "paint", faces=("top", "front"))
    if far:
        b.box((0, RADAR[1], (TURRET_TOP + RADAR[2]) / 2), (0.12, 0.12, RADAR[2] - TURRET_TOP), "paint", faces=("left", "right", "front", "back"))
        return b
    n = 20 if detail else 10
    b.cyl((0, 0, 0.0), (0, 0, 1), 1.05, 0.12, n, "paint", cap0=None, cap1=None)               # the ring's collar
    b.cyl((0, RADAR[1], TURRET_TOP), (0, 0, 1), 0.07 if detail else 0.08, RADAR[2] - TURRET_TOP - 0.1, 8 if detail else 6, "paint", cap0=None, cap1=True)
    if detail:
        number_panel(b, "number_left", "left"); number_panel(b, "number_right", "right"); number_panel(b, "number_rear", "rear")
        b.box((0, RADAR[1], TURRET_TOP + 0.05), (0.36, 0.36, 0.10), "paint")                 # the mast's base
        b.cyl((-0.72, -0.45, TURRET_TOP), (0, 0, 1), 0.38, 0.12, 18, "paint", cap0=None, cap1=True)   # the commander's cupola
        b.cyl((-0.72, -0.45, TURRET_TOP + 0.12), (0, 0, 1), 0.30, 0.07, 16, "paint", cap0=None, cap1=True, r1=0.24)
        for k in range(3):                                              # its periscopes
            a_ = math.radians(-50 + 50 * k)
            b.box((-0.72 + 0.34 * math.sin(a_), -0.45 + 0.34 * math.cos(a_), TURRET_TOP + 0.08), (0.12, 0.05, 0.06), "glass", rz=-a_)
        b.cyl((0.72, -0.25, TURRET_TOP), (0, 0, 1), 0.30, 0.05, 14, "paint", cap0=None, cap1=True)   # the gunner's hatch
        b.box((0.72, 0.30, TURRET_TOP + 0.08), (0.22, 0.30, 0.16), "paint")                  # the sight's hood
        b.box((0.72, 0.45, TURRET_TOP + 0.10), (0.16, 0.02, 0.08), "glass", faces=("front",))
        for s in (-1, 1):
            b.box((s * 0.85, TURRET_B + 0.30, TURRET_TOP + 0.05), (0.40, 0.30, 0.10), "paint")  # the roof's vents
            for y in (-1.25, 0.75):                                      # the pods' side hatches, an X pressed in each
                b.box((s * 1.315, y, 0.27), (0.04, 0.55, 0.24), "paint", faces=("front", "back", "top", "bottom", "right" if s > 0 else "left"))
        for s in (-1, 1):                                               # the rear's grab rails
            b.box((s * 0.55, TURRET_B - 0.04, 0.45), (0.04, 0.08, 0.30), "paint")
    else:
        b.cyl((-0.72, -0.45, TURRET_TOP), (0, 0, 1), 0.36, 0.14, 8, "paint", cap0=None, cap1=True)
    return b


def guns(detail, far=False):
    """The four 23 mm guns from the cluster's trunnions (the node's origin): the receivers in their cradle, each barrel's
    cooling jacket, the bare barrel, its flash hider; a brace ties the four together forward."""
    b = Part()
    if far:
        for s in (-1, 1):
            b.box((s * 0.17, 0.9, 0), (0.10, 2.0, 0.34), "black", faces=("top", "left", "right", "front"))
        return b
    b.box((0, -0.10, 0), (0.58, 0.90, 0.50), "paint", faces="all" if detail else ("top", "left", "right", "front", "back"))
    n = 10 if detail else 5
    for x, z, L in BARRELS:
        if detail:
            b.cyl((x, 0.35, z), (0, 1, 0), 0.045, 0.75, n, "black", cap0=True, cap1=True)
            b.cyl((x, 1.10, z), (0, 1, 0), 0.024, L - 1.25, 8, "black")
            b.cyl((x, L - 0.15, z), (0, 1, 0), 0.040, 0.15, n, "black", cap0=True, cap1=True, r1=0.036)
        else:
            b.cyl((x, 0.35, z), (0, 1, 0), 0.04, L - 0.35, n, "black", cap0=None, cap1=True, r1=0.03)
    if detail:
        b.box((0, 1.30, 0), (0.52, 0.04, 0.36), "black")                                     # the forward brace
        for s in (-1, 1):
            b.box((s * 0.25, 0.10, 0.30), (0.08, 0.50, 0.10), "paint")                       # the feed covers
    return b


def radar(detail, far=False):
    """The dish on its yoke, from the mast's head (the node's origin): a deep drum facing forward, its back domed; it
    turns about the node's up axis."""
    b = Part()
    c = (0, 0.15, 0.15)
    if far:
        b.cyl((0, c[1] - 0.12, c[2]), (0, 1, 0), DISH_R, 0.24, 6, "paint", cap0=True, cap1=True)
        return b
    n = 20 if detail else 10
    b.cyl((0, c[1] - 0.10, c[2]), (0, 1, 0), DISH_R, 0.28, n, "paint", cap0=None, cap1=True)               # the rim and its face
    b.cyl((0, c[1] - 0.10, c[2]), (0, -1, 0), DISH_R, 0.20, n, "paint", cap0=None, cap1=True, r1=0.16)      # the domed back
    if detail:
        b.cyl((0, c[1] + 0.18, c[2]), (0, 1, 0), DISH_R - 0.04, 0.005, n, "paint", cap0=None, cap1=True)   # the cover's lip
        for s in (-1, 1):                                               # the yoke's arms to the drum's sides
            b.box((s * (DISH_R + 0.05), c[1] - 0.05, c[2] * 0.5), (0.06, 0.12, c[2] + 0.30), "paint")
        b.box((0, c[1] - 0.05, -0.10), (2 * DISH_R + 0.16, 0.14, 0.08), "paint")
        b.cyl((0, 0, -0.10), (0, 0, 1), 0.10, 0.10, 10, "paint", cap0=True, cap1=None)                    # the slewing head
    else:
        b.box((0, c[1] - 0.05, -0.08), (2 * DISH_R + 0.12, 0.14, 0.10), "paint", faces=("top", "front", "back", "left", "right"))
    return b


def gear_part(side):
    b = Part(); running_gear(b, side, True); return b


def track_part(side, detail):
    b = Part(); track(b, side, 1 if detail else 3, detail); return b


# ---------------------------------------------------------------- the objects and their nodes
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def obj(name, me, parent, loc, in_parent=False):
    """A node at loc in its parent's frame; with in_parent the mesh was built in the parent's frame and is moved so
    loc is its origin (the wheels and tracks), else it was built in its own (the turret about its ring, the gun about
    its trunnions)."""
    if in_parent:
        me.transform(Matrix.Translation(-Vector(loc)))
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    o.parent = parent; o.location = loc
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(32))
    if "wheels" in name and "wr" in me.attributes:
        # _WHEEL: each vertex's wheel, in the node's frame as glTF reads it: (centre's y, centre's z, radius); the
        # axle is the node's X, so a wheel spins about (x, centre.y, centre.z)
        cy = [d.value for d in me.attributes["wcy"].data]; cz = [d.value for d in me.attributes["wcz"].data]
        wr = [d.value for d in me.attributes["wr"].data]
        at = me.attributes.new("_WHEEL", "FLOAT_VECTOR", "POINT")
        for i, d in enumerate(at.data):
            d.vector = (cz[i] - loc[2], -(cy[i] - loc[1]), wr[i])
    for k in ("wcy", "wcz", "wr"):
        if k in me.attributes:
            me.attributes.remove(me.attributes[k])
    return o


root = bpy.data.objects.new(NAME, None); col.objects.link(root)
levels = {}
for lvl in ("near", "middle", "far"):
    e = bpy.data.objects.new(lvl, None); col.objects.link(e); e.parent = root
    detail, far = lvl == "near", lvl == "far"
    h = obj(lvl + "_hull", (hull_far() if far else hull(detail)).done(lvl + "_hull"), e, (0, 0, 0))
    t = obj(lvl + "_turret", turret(detail, far).done(lvl + "_turret"), h, (0, TURRET_Y, DECK))
    g = obj(lvl + "_guns", guns(detail, far).done(lvl + "_guns"), t, (0, GUN_Y, GUN_Z))
    r = obj(lvl + "_radar", radar(detail, far).done(lvl + "_radar"), t, RADAR)
    objs, tracks = [h, t, g, r], []
    if not far:
        for s, sd in ((-1, "L"), (1, "R")):
            tracks.append(obj(f"{lvl}_tracks_{sd}", track_part(s, detail).done(f"{lvl}_tracks_{sd}"), h, (s * TRACK_X, 0, 0), True))
            if detail:
                objs.append(obj(f"{lvl}_wheels_{sd}", gear_part(s).done(f"{lvl}_wheels_{sd}"), h, (s * TRACK_X, 0, WHEEL_Z), True))
    levels[lvl] = (e, objs, tracks)
tris = {lvl: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs + trk) for lvl, (e, objs, trk) in levels.items()}
print("triangles", tris)
if os.environ.get("ZSU_GEOMETRY_ONLY"):                                 # a quick look at the shapes, no bake
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "geometry_check.blend"))
    sys.exit(0)



# ---------------------------------------------------------------- the atlas: each level's free faces packed in its region
def unwrap(objs, region):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True); o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode="EDIT")
    for o in objs:                                                     # only the faces not on a fixed rectangle
        bm = bmesh.from_edit_mesh(o.data); fx = bm.faces.layers.int.get("fixed")
        for f in bm.faces:
            f.select_set(f[fx] == 0)
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    # into the region: as large as fits, its aspect kept (the packing filled the unit square)
    x, y, w, h = region
    s = min(w, h) / SIZE
    if w > h and "udim_source" in bpy.ops.uv.pack_islands.get_rna_type().properties.keys():
        bpy.ops.object.mode_set(mode="EDIT")                           # a wide region: pack again into its shape
        if True:
            for o in objs:
                bm = bmesh.from_edit_mesh(o.data); fx = bm.faces.layers.int.get("fixed"); uvl = bm.loops.layers.uv["UVMap"]
                for f in bm.faces:
                    if f[fx] == 0:
                        for l in f.loops:
                            l[uvl].uv = (l[uvl].uv[0] * w / SIZE, l[uvl].uv[1] * h / SIZE)
                bmesh.update_edit_mesh(o.data)
            bpy.ops.uv.pack_islands(udim_source="ORIGINAL_AABB", margin=0.004, rotate=True)
            s = None
        bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        me = o.data; uv = me.uv_layers["UVMap"].data; fx = me.attributes["fixed"].data
        for p in me.polygons:
            if fx[p.index].value == 0:
                for li in p.loop_indices:
                    u_, v_ = uv[li].uv
                    if s is not None:
                        u_, v_ = u_ * s * SIZE / SIZE, v_ * s
                    uv[li].uv = (x / SIZE + u_, 1 - (y + h) / SIZE + v_)


for lvl in ("near", "middle", "far"):
    unwrap(levels[lvl][1], REGIONS[lvl])


# ---------------------------------------------------------------- the bake's materials: worn field paint, 1985
def load(folder, key, colour):
    d = os.path.join(CC0, folder)
    f = next(x for x in os.listdir(d) if key in x)
    im = bpy.data.images.load(os.path.join(d, f), check_existing=True)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return im


def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


GREEN = (58, 68, 50)            # the Soviet protective green of the period: darker and cooler than the meadow, to read
STEEL = (70, 68, 64)
RUST = (96, 58, 36)
MUD = (86, 72, 54)
DUST = (142, 136, 118)
RUBBER = (34, 34, 33)
DETAIL = {k: bpy.data.images.load(os.path.join(DET, k + ".png")) for k in ("wheel", "idler", "sprocket", "link")}
for im in DETAIL.values():
    im.colorspace_settings.name = "Non-Color"
METAL_OUT = {}


def mean_grey(im):
    """The source's mean grey once desaturated (its HSV value), linear, so the paint lands on GREEN."""
    a_ = np.zeros(len(im.pixels), np.float32); im.pixels.foreach_get(a_)
    a_ = a_.reshape(-1, 4)[:, :3]
    a_ = np.where(a_ <= 0.04045, a_ / 12.92, ((a_ + 0.055) / 1.055) ** 2.4)      # the pixels come sRGB-encoded
    return float(a_.max(axis=1).mean())                                # the HSV value the desaturation keeps


PM_MEAN = mean_grey(load("PaintedMetal005_2K-JPG", "_Color", True))
print("paint source mean", PM_MEAN)


def material(kind):
    m = bpy.data.materials.new(kind); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    bsdf = N["Principled BSDF"]

    def nd(t, **kw):
        x = N.new(t)
        for k, v in kw.items():
            setattr(x, k, v)
        return x

    def mth(op, x, y=None):
        n_ = nd("ShaderNodeMath", operation=op)
        for i, v in enumerate((x, y)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n_.inputs[i].default_value = v
            else:
                L(v, n_.inputs[i])
        return n_.outputs[0]

    def mix(c1, c2, f):
        n_ = nd("ShaderNodeMix", data_type="RGBA")
        for i_, (s_, v) in enumerate(((n_.inputs[6], c1), (n_.inputs[7], c2), (n_.inputs[0], f))):
            if isinstance(v, (int, float)) and i_ < 2:
                s_.default_value = (v, v, v, 1.0)
            elif isinstance(v, (tuple, int, float)):
                s_.default_value = v
            else:
                L(v, s_)
        return n_.outputs[2]

    def ramp(x, a_, b_):
        r = nd("ShaderNodeMapRange", clamp=True); L(x, r.inputs[0]); r.inputs[1].default_value = a_; r.inputs[2].default_value = b_
        return r.outputs[0]

    tc = nd("ShaderNodeTexCoord"); geo = nd("ShaderNodeNewGeometry")
    sep = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Position"], sep.inputs[0])
    sepn = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Normal"], sepn.inputs[0])
    z, nz = sep.outputs[2], sepn.outputs[2]

    def box_img(im, scale):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = (scale,) * 3
        t = nd("ShaderNodeTexImage", projection="BOX", projection_blend=0.25); t.image = im; L(mp.outputs[0], t.inputs[0])
        return t

    def noise(scale, stretch=(1, 1, 1), detail_=4.0):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = stretch
        n_ = nd("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = scale; n_.inputs["Detail"].default_value = detail_
        L(mp.outputs[0], n_.inputs["Vector"])
        return n_.outputs["Fac"]

    # the detail image, by the 'detail' uv
    height = None; rub_mask = None; steel_mask = None
    if kind in ("wheel", "idler", "sprocket", "track"):
        uvn = nd("ShaderNodeUVMap", uv_map="detail")
        t = nd("ShaderNodeTexImage", interpolation="Cubic"); t.image = DETAIL["link" if kind == "track" else kind]
        if kind == "track":
            t.extension = "REPEAT"
        L(uvn.outputs[0], t.inputs[0])
        sc = nd("ShaderNodeSeparateColor"); L(t.outputs["Color"], sc.inputs[0])
        height, rub_mask, steel_mask = sc.outputs[0], sc.outputs[1], sc.outputs[2]

    # the paint: ambientCG's PaintedMetal005 moved to the period's green, its grain and normal kept
    pm_c = box_img(load("PaintedMetal005_2K-JPG", "_Color", True), 0.8)
    hsv = nd("ShaderNodeHueSaturation"); L(pm_c.outputs["Color"], hsv.inputs["Color"]); hsv.inputs["Saturation"].default_value = 0.0
    flat = nd("ShaderNodeMix", data_type="RGBA"); flat.inputs[0].default_value = 0.6       # its blotches calmed
    L(hsv.outputs[0], flat.inputs[6]); flat.inputs[7].default_value = (PM_MEAN, PM_MEAN, PM_MEAN, 1)
    paint = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); paint.inputs[0].default_value = 1.0
    L(flat.outputs[2], paint.inputs[6]); paint.inputs[7].default_value = tuple(v / PM_MEAN for v in lin(GREEN)[:3]) + (1,)
    col_ = paint.outputs[2]
    rough = mth("ADD", 0.55, mth("MULTIPLY", box_img(load("PaintedMetal005_2K-JPG", "_Roughness", False), 0.8).outputs[0], 0.25))
    metal = 0.0
    pm_n = box_img(load("PaintedMetal005_2K-JPG", "_NormalGL", False), 0.8)
    nmap = nd("ShaderNodeNormalMap"); nmap.inputs["Strength"].default_value = 0.6; L(pm_n.outputs["Color"], nmap.inputs["Color"])
    nrm = nmap.outputs[0]
    if height is not None:
        bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = 1.0 if kind == "track" else 0.8
        bump.inputs["Distance"].default_value = 0.035 if kind == "track" else 0.02
        L(height, bump.inputs["Height"]); L(nrm, bump.inputs["Normal"]); nrm = bump.outputs[0]
    if kind == "grille":                                                # the engine deck's slotted grilles
        wv = nd("ShaderNodeTexWave", wave_type="BANDS", bands_direction="Y"); wv.inputs["Scale"].default_value = 1.0
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = (0.0, 2.2, 0.0)
        L(mp.outputs[0], wv.inputs["Vector"])
        slot = ramp(wv.outputs["Fac"], 0.55, 0.7)
        col_ = mix(mix(col_, (0.0, 0.0, 0.0, 1), 0.45), (0.01, 0.01, 0.01, 1), mth("MULTIPLY", slot, 0.9))
        bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.7; L(mth("SUBTRACT", 1.0, slot), bump.inputs["Height"])
        L(nrm, bump.inputs["Normal"]); nrm = bump.outputs[0]
    # the edges: worn through to the steel where a bevel turns the normal, broken by noise
    bev = nd("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.028; L(nrm, bev.inputs["Normal"])
    dot = nd("ShaderNodeVectorMath", operation="DOT_PRODUCT"); L(bev.outputs[0], dot.inputs[0]); L(geo.outputs["Normal"], dot.inputs[1])
    edge = ramp(mth("SUBTRACT", 1.0, dot.outputs["Value"]), 0.003, 0.03)
    chips = mth("MULTIPLY", edge, ramp(noise(14.0, detail_=8.0), 0.34, 0.52))
    if steel_mask is not None:
        chips = mth("MAXIMUM", chips, steel_mask)
    steel = mix(lin(STEEL), lin(RUST), ramp(noise(40.0), 0.5, 0.75))
    col_ = mix(col_, steel, chips)
    rough = mix(rough, 0.42, chips); metal = mth("MULTIPLY", chips, 0.75)
    if kind in ("rubber", "track") or rub_mask is not None:
        rcol = mix(lin(RUBBER), lin((48, 46, 44)), box_img(load("Rubber004_1K-JPG", "_Color", True), 2.0).outputs["Color"])
        f = 1.0 if kind == "rubber" else (rub_mask if rub_mask is not None else 0.0)
        if kind == "track":
            # the track: dark forged steel, rusty in its recesses, bright where it bears on the ground
            # the track: dark forged steel, a little rust in its recesses, dull bright only where it bears
            tcol = mix(lin((36, 34, 32)), lin((70, 48, 34)), mth("MULTIPLY", ramp(height, 0.5, 0.2), mth("MULTIPLY", ramp(noise(30.0), 0.3, 0.7), 0.5)))
            col_ = mix(tcol, lin((96, 94, 90)), mth("MULTIPLY", steel_mask, 0.45))
            rough = mix(0.8, 0.45, steel_mask); metal = mix(0.6, 0.9, steel_mask)
        else:
            col_ = mix(col_, rcol, f); rough = mix(rough, 0.9, f); metal = mix(metal, 0.0, f)
    if kind == "steel":                                                # the rear drums, darker than the hull
        col_ = mix(col_, lin((24, 26, 24)), 0.35)
    if kind == "glass":
        col_, rough, metal = lin((18, 24, 28)), 0.12, 0.0
    if kind == "black":
        col_, rough, metal = lin((14, 14, 13)), 0.7, 0.0
    if kind == "wood":
        col_ = box_img(bpy.data.images.load(os.path.join(CC0, "..", "houses", "Wood051_1K-JPG", "Wood051_1K-JPG_Color.jpg"), check_existing=True), 1.5).outputs["Color"]
        rough, metal = 0.85, 0.0
    # the field's dirt: streaks down the sides, dust on what faces up, mud thick low on the hull and the running gear
    if kind not in ("glass",):
        streak = mth("MULTIPLY", ramp(noise(3.0, (8, 8, 0.6)), 0.5, 0.8), 0.35)
        col_ = mix(col_, lin((44, 42, 36)), streak)
        # the sides a shade darker than the tops, the tops dusty: the outline keeps its structure from above
        side = ramp(nz, 0.25, 0.75)
        sh = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); L(col_, sh.inputs[6]); sh.inputs[7].default_value = (0.8, 0.8, 0.82, 1)
        L(mth("SUBTRACT", 1.0, side), sh.inputs[0]); col_ = sh.outputs[2]
        dust = mth("MULTIPLY", ramp(nz, 0.6, 0.95), ramp(noise(2.5, detail_=6.0), 0.5, 0.85))
        col_ = mix(col_, lin(DUST), mth("MULTIPLY", dust, 0.35)); rough = mix(rough, 0.92, dust)
        # recesses darker: the local occlusion
        aon = nd("ShaderNodeAmbientOcclusion", samples=16); aon.inputs["Distance"].default_value = 0.25
        ao_ = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY"); L(col_, ao_.inputs[6])
        L(mth("SUBTRACT", 1.0, aon.outputs["AO"]), ao_.inputs[0]); ao_.inputs[7].default_value = (0.45, 0.45, 0.45, 1)
        col_ = ao_.outputs[2]
        low = ramp(z, 1.15, 0.25)
        mud = mth("MINIMUM", mth("MULTIPLY", low, mth("ADD", 0.35, ramp(noise(4.0, detail_=6.0), 0.35, 0.7))), 1.0)
        if kind == "track":                                            # one tile serves the whole belt, so the mud
            mud = mth("MULTIPLY", mud, 0.35)                           # is light: low mud is the terrain's to add
        elif kind in ("wheel", "idler", "sprocket", "rubber"):
            mud = mth("MULTIPLY", mud, mth("MULTIPLY", ramp(z, 0.55, 0.0), 0.9))      # caked low on the wheels only
        col_ = mix(col_, lin(MUD), mth("MULTIPLY", mud, 0.85)); rough = mix(rough, 0.95, mud)
        metal = mth("MULTIPLY", metal, mth("SUBTRACT", 1.0, mud)) if not isinstance(metal, float) else metal * 1.0
    for nm_, v in (("Base Color", col_), ("Roughness", rough), ("Metallic", metal)):
        if isinstance(v, (int, float, tuple)):
            bsdf.inputs[nm_].default_value = v
        else:
            L(v, bsdf.inputs[nm_])
    L(nrm, bsdf.inputs["Normal"])
    METAL_OUT[kind] = metal
    return m


MATS = [material(k) for k in KINDS]
ALL = [o for lvl in levels.values() for o in lvl[1] + lvl[2]]


def add_mats(o):
    for m in MATS:
        o.data.materials.append(m)


for o in ALL:
    add_mats(o)

# the track's tiles are baked from three flat links laid apart (low, so the mud reaches them as it does the belt's
# ground face), not from the belts, whose every face shares the same tile
helpers = []
for rect, z, dv in (("track_outer", 0.45, (0, 1)), ("track_inner", 0.9, (0, 1)), ("track_edge", 0.6, (0.95, 1))):
    b = Part()
    w_ = TRACK_W if rect != "track_edge" else TRACK_T
    pts = [(-40 - w_ / 2, 0, z), (-40 + w_ / 2, 0, z), (-40 + w_ / 2, LINK, z), (-40 - w_ / 2, LINK, z)]
    b.poly(pts, "track", [(0, dv[0]), (0, dv[1]), (1, dv[1]), (1, dv[0])], auv=[ruv(rect, 0, 0), ruv(rect, 1, 0), ruv(rect, 1, 1), ruv(rect, 0, 1)])
    hp = bpy.data.objects.new("helper_" + rect, b.done("helper_" + rect)); col.objects.link(hp); add_mats(hp)
    helpers.append(hp)

# ---------------------------------------------------------------- the bake
sc = bpy.context.scene
sc.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for dt in ("OPTIX", "CUDA"):
        try:
            prefs.compute_device_type = dt; prefs.get_devices()
            for d in prefs.devices:
                d.use = True
            sc.cycles.device = "GPU"; break
        except Exception:
            pass
except Exception:
    pass
sc.cycles.samples = 16
sc.render.bake.margin = 8
sc.render.bake.margin_type = "EXTEND"
levels["middle"][0].location = (30, 0, 0); levels["far"][0].location = (60, 0, 0)     # apart, so none shades another
bpy.context.view_layer.update()
BAKED = [o for lvl in levels.values() for o in lvl[1]] + helpers                       # the belts are not baked
IMGS = {}


def target(name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for m in MATS:
        n_ = m.node_tree.nodes.get("bake_target") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n_.name = "bake_target"; n_.image = im
        m.node_tree.nodes.active = n_
    IMGS[name] = im
    return im


def bake(kind, name, colour, **kw):
    target(name, colour)
    bpy.ops.object.select_all(action="DESELECT")
    for o in BAKED:
        o.select_set(True)
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]; o.data.uv_layers["UVMap"].active_render = True
    bpy.context.view_layer.objects.active = BAKED[0]
    bpy.ops.object.bake(type=kind, margin=8, use_clear=True, **kw)
    print("baked", name)


bake("DIFFUSE", "albedo", True, pass_filter={"COLOR"})
bake("NORMAL", "normal", False, normal_space="TANGENT")
bake("ROUGHNESS", "rough", False)
sc.cycles.samples = 64
bake("AO", "ao", False)
sc.cycles.samples = 4
for m in MATS:                                                         # metalness by the emission pass
    v = METAL_OUT[m.name]
    em = m.node_tree.nodes.new("ShaderNodeEmission")
    if isinstance(v, (int, float)):
        em.inputs["Color"].default_value = (v, v, v, 1)
    else:
        m.node_tree.links.new(v, em.inputs["Color"])
    m.node_tree.links.new(em.outputs[0], m.node_tree.nodes["Material Output"].inputs["Surface"])
bake("EMIT", "metal", False)
levels["middle"][0].location = (0, 0, 0); levels["far"][0].location = (0, 0, 0)


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


def save_png(arr, name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()


# the tactical number, white, on its blank panels (left, right, rear): the stencil of assets/vehicles/tools/markings.py
NUMBERS = {"left": "104", "right": "104", "rear": "104"}
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
import markings as MK
_alb = px(IMGS["albedo"])
for k_, t_ in NUMBERS.items():
    MK.paint_rect(_alb, RECTS["number_" + k_], t_, bottom_up=True)
IMGS["albedo"].pixels.foreach_set(np.ascontiguousarray(_alb, np.float32).ravel())
IMGS["albedo"].filepath_raw = os.path.join(OUT, NAME + "_albedo.png"); IMGS["albedo"].file_format = "PNG"; IMGS["albedo"].save()
save_png(px(IMGS["normal"]), NAME + "_normal", False)
ao, ro, me_ = px(IMGS["ao"]), px(IMGS["rough"]), px(IMGS["metal"])
orm = np.stack([ao[..., 0], ro[..., 0], me_[..., 0], np.ones_like(ao[..., 0])], axis=-1)
save_png(orm, NAME + "_orm", False)

# ---------------------------------------------------------------- export: one material, the three images beside the GLB
for hp in helpers:
    bpy.data.objects.remove(hp)
for o in ALL:
    o.data.uv_layers.remove(o.data.uv_layers["detail"])
    o.data.attributes.remove(o.data.attributes["fixed"])
    o.data.materials.clear()
SIZE_M = {"length": round(HULL_L, 3), "width": round(2 * SKIRT_X + 0.03, 3), "height": round(DECK + TURRET_TOP, 3),
          "heightRadar": round(DECK + RADAR[2] + 0.15 + DISH_R, 3)}
root["size"] = SIZE_M
root["gunElevation"] = list(ELEVATION)
root["about"] = ("ZSU-23-4 (1985), a video game asset. Levels near, middle and far under the root, the same pivots in each: "
                 "hull > turret (the ring's centre) > guns (the cluster's trunnions; elevates about +X) > muzzle_1..4; "
                 "turret > radar (the dish's mast head; turns about +Y); near also wheels_L/R and tracks_L/R, middle "
                 "tracks_L/R (its wheels in the hull). size: the real vehicle in metres. Texture layout: zsu23_4.json.")
GLB = os.path.join(OUT, NAME + ".glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True,
                          export_attributes=True)


def finish(path):
    """One material for every primitive, its images named beside the GLB; the level prefixes off the node names; four
    muzzle points under each level's guns (upper pair 1 left, 2 right; lower pair 3 left, 4 right)."""
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": NAME + "_albedo.png"}, {"uri": NAME + "_normal.png"}, {"uri": NAME + "_orm.png"}]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(3)]
    g["materials"] = [{"name": NAME, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0},
                                                              "metallicRoughnessTexture": {"index": 2}},
                       "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}]
    for m in g["meshes"]:
        for p in m["primitives"]:
            p["material"] = 0
    for nd_ in list(g["nodes"]):
        for lvl in ("near_", "middle_", "far_"):
            if nd_.get("name", "").startswith(lvl):
                nd_["name"] = nd_["name"][len(lvl):]
        if nd_.get("name") == "guns":
            for i, (x, z, L) in enumerate(BARRELS):
                g["nodes"].append({"name": f"muzzle_{i + 1}", "translation": [x, z, -L]})
                nd_.setdefault("children", []).append(len(g["nodes"]) - 1)
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
gl_uv = lambda r: [round(r[0] / SIZE, 6), round(r[1] / SIZE, 6), round((r[0] + r[2]) / SIZE, 6), round((r[1] + r[3]) / SIZE, 6)]
layout = {
    "about": "The ZSU-23-4's texture layout (a video game asset). uv as glTF reads it, from the image's top-left: [u0, v0, "
             "u1, v1]; px the same in texels [x, y, width, height] of the 2048 set.",
    "size": SIZE_M, "triangles": tris,
    "regions": {k: {"px": list(v), "uv": gl_uv(v), "what": "this level's own faces, packed"} for k, v in REGIONS.items()},
    "shared": {"about": "The bottom strip, at the T-72's places: wheel faces, tread, rim, track tiles and number panels "
                        "(the roller's rectangle is unused: no return rollers).",
               "rects": {k: {"px": list(v), "uv": gl_uv(v)} for k, v in RECTS.items()}},
    "numbers": {"about": "Blank panels of the turret's paint for the tactical number (three digits, white, drawn per "
                         "instance). The number reads left to right along +u; its top is at v0 (the rectangle's top). "
                         "Each panel is 0.70 m wide and 0.22 m tall: on the pods' lower walls and the turret's back, "
                         "near level only.",
                "panels": {k: gl_uv(RECTS["number_" + k]) for k in ("left", "right", "rear")}},
    "tracks": {"about": "tracks_L and tracks_R: every face is whole links on one tile, v running along the belt (the "
                        "path's order, counter-clockwise seen from the right, +X): to drive, v' = v0 + fract((v - v0) / "
                        "(v1 - v0) + offset) * (v1 - v0), offset = metres driven / metresPerTile on near (links "
                        "per face 1), / (3 * metresPerTile) on middle (3 links a face).",
               "metresPerTile": round(TRACK_LEN / LINKS, 5), "links": LINKS,
               "tiles": {k: gl_uv(RECTS["track_" + k]) for k in ("outer", "inner", "edge")}},
    "wheels": {"about": "wheels_L and wheels_R (near): six road wheels, the idler and the sprocket a side in one mesh; "
                        "the node's origin on the road wheels' axle line. Each vertex's _WHEEL is its wheel's centre (y, "
                        "z in the node's frame) and radius: spin about the node's X through that centre by metres "
                        "driven / radius."},
    "guns": {"about": "guns: the four barrels' cluster, elevating about its +X between gunElevation's limits (degrees, on "
                      "the root). muzzle_1..4 are empties at the flash hiders' ends: 1 and 2 the upper pair (left, right), "
                      "3 and 4 the lower pair."},
    "radar": {"about": "radar: the dish and its yoke, turning about its own +Y on the mast's head; the dish faces its -Z."},
}
with open(os.path.join(OUT, NAME + ".json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(layout, f, indent=1); f.write("\n")
print("triangles", tris)
