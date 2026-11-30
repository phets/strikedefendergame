"""The strike game's attack aircraft the game calls HOG (a video game: an A-10A of 1985 in the European I scheme), in
the hi-fi look: three levels (near, middle, far) under the root, every moving part its own node hinged where it
turns (ailerons with their split brakes, flaps, elevators, rudders, the gear and its doors, the fans, the gun), every
store its own node where it hangs, one physically based texture set baked from procedural paint, and a damage mask
on the same layout. Measured from a three-view (sources.json). Blender, headless:

    blender -b --factory-startup -P assets/aircraft/a10/tools/build_a10.py -- <unused folder> <absolute path to assets/aircraft/a10>

Axes as glTF reads them: +Y up, forward -Z, +X the aircraft's right; the origin at about the centre of gravity on the
fuselage's axis. In Blender (Z up) that is forward +Y. Measures in metres.
"""
import bpy, bmesh, math, os, sys, json, struct
import numpy as np
from mathutils import Matrix, Vector

a = sys.argv[sys.argv.index("--") + 1:]
OUT = a[1]                      # a[0] is not read: the paint is procedural
SIZE = 2048
NAME = "a10"
KINDS = ["skin", "canopy", "intake", "exhaust", "fanblade", "hub", "steel", "rubber", "wheelhub", "black", "well",
         "store_od", "seeker", "band_yellow", "store_grey", "flash", "glass", "seat", "suit", "vest", "harness", "helmet",
         "visor", "mask", "hud"]
RECTS = {}
REGIONS = {"near": (0, 0, SIZE, 1504), "middle": (0, 1520, SIZE, 336), "far": (0, 1872, 1024, 176)}


def ruv(rect, s, t):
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

    def blob(self, c, r, kind, rx=0.0, n=12, rings=8):
        """An ellipsoid at c, radii r (across, along, up), pitched rx radians about X (as box: +rx tips its top aft)."""
        R = []
        for i in range(rings + 1):
            th = math.pi * i / rings
            ring = []
            for k in range(n):
                ph = 2 * math.pi * k / n
                x, y, z = r[0] * math.sin(th) * math.cos(ph), r[1] * math.sin(th) * math.sin(ph), r[2] * math.cos(th)
                y, z = y * math.cos(rx) - z * math.sin(rx), y * math.sin(rx) + z * math.cos(rx)
                ring.append((c[0] + x, c[1] + y, c[2] + z))
            R.append(ring)
        for i, (A, B) in enumerate(zip(R, R[1:])):
            for k in range(n):
                if i == 0:
                    q = [A[k], B[(k + 1) % n], B[k]]
                elif i == rings - 1:
                    q = [A[k], A[(k + 1) % n], B[k]]
                else:
                    q = [A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]]
                self.poly(q, kind, away=c)

    def cut(self, inside):
        """The faces whose centre (station, half-width, height) `inside` says is in the opening, deleted."""
        gone = []
        for f in self.bm.faces:
            c = f.calc_center_median()
            if inside(REF_ST - c.y, abs(c.x), c.z + REF_Z):
                gone.append(f)
        bmesh.ops.delete(self.bm, geom=gone, context="FACES")

    def done(self, name):
        me = bpy.data.meshes.new(name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-4)
        self.bm.to_mesh(me); self.bm.free()
        return me




# ---------------------------------------------------------------- measures (README.md, sources.json)
# Stations st in metres aft of the gun's muzzle, heights z above the drawing's datum (the retracted main wheel's
# bottom), spans y to the right: all measured from the three-view (sources.json), scaled by the published length.
# In Blender: X = y, Y = REF_ST - st (forward +Y), Z = z - REF_Z; the origin at about the centre of gravity.
REF_ST, REF_Z = 7.7, 1.45
GROUND_Z = -0.94                # the gear's ground below the datum: 4.47 m from the ground to the fins' tops


def P(y, st, z):
    return (y, REF_ST - st, z - REF_Z)


FUS = [  # st, half width, bottom, top (the top under the canopy is its sill), squareness
    (0.16, 0.10, 0.92, 1.12, 2.0), (0.30, 0.22, 0.82, 1.22, 2.0), (0.45, 0.32, 0.68, 1.33, 2.2), (0.80, 0.49, 0.53, 1.50, 2.5), (1.20, 0.59, 0.46, 1.65, 2.8),
    (1.60, 0.65, 0.46, 1.81, 3.0), (2.00, 0.68, 0.48, 2.02, 3.2), (2.40, 0.70, 0.48, 2.12, 3.4), (3.20, 0.70, 0.48, 2.14, 3.5),
    (4.00, 0.70, 0.49, 2.17, 3.5), (4.80, 0.70, 0.50, 2.22, 3.5), (5.60, 0.70, 0.51, 2.31, 3.5), (6.40, 0.70, 0.52, 2.30, 3.5),
    (7.20, 0.70, 0.52, 2.22, 3.5), (8.00, 0.70, 0.54, 2.17, 3.4), (8.80, 0.70, 0.56, 2.13, 3.3), (9.60, 0.69, 0.64, 2.08, 3.2),
    (10.4, 0.67, 0.70, 2.02, 3.0), (11.2, 0.64, 0.74, 1.97, 2.9), (12.0, 0.61, 0.77, 1.93, 2.8), (12.8, 0.57, 0.81, 1.89, 2.6),
    (13.6, 0.51, 0.85, 1.86, 2.5), (14.4, 0.45, 0.90, 1.80, 2.4), (15.2, 0.37, 0.98, 1.70, 2.3), (15.8, 0.26, 1.06, 1.60, 2.2),
    (16.1, 0.15, 1.15, 1.49, 2.0), (16.25, 0.04, 1.27, 1.36, 2.0)]
CANOPY = [  # st, half width, height above the sill
    (2.00, 0.50, 0.02), (2.20, 0.52, 0.22), (2.45, 0.53, 0.40), (2.80, 0.52, 0.55), (3.20, 0.51, 0.62), (3.70, 0.50, 0.58),
    (4.20, 0.47, 0.46), (4.60, 0.42, 0.30), (4.95, 0.34, 0.12), (5.15, 0.25, 0.01)]
WING_LE0, WING_TE0 = 6.85, 9.93                # the centre section's chord, out to the pods
WING_Y_DIH = 2.60                               # where the outer panels' dihedral starts
WING_Z0, WING_DIH = 0.78, 0.114                 # the chord plane's height and its rise a metre outboard (6.5 degrees)
WING_TIP = 8.79
SPAN_STATIONS = [0.0, 0.75, 1.63, 2.35, 2.60, 2.85, 3.59, 4.78, 5.90, 7.20, 8.50, 8.70]
NACELLE = (1.52, 2.11)                          # y, z of the engines' axes
NAC_PROFILE = [(9.62, 0.62), (9.70, 0.69), (9.85, 0.73), (10.2, 0.75), (11.4, 0.74), (12.0, 0.68), (12.4, 0.61), (12.7, 0.52), (12.9, 0.45), (13.02, 0.41)]
FAN_ST = 10.05
POD_Y = 2.58
TAIL_LE, TAIL_TE, TAIL_Z, TAIL_SPAN = 14.05, 15.97, 1.19, 2.95
FIN_Y = 2.85
FIN = [(0.47, 13.95, 14.35), (0.70, 13.93, 15.25), (0.95, 13.93, 15.95), (2.13, 14.00, 15.80), (3.36, 14.17, 15.62), (3.54, 14.24, 15.58)]  # z, LE, TE
# (the fins' tops 4.48 m over the ground, the published 4.47: their upper part 6 cm taller than first measured, from
# the silhouette check against the three-view, 2026-11-30)
STATIONS = {1: -5.91, 2: -4.78, 3: -3.59, 4: -1.63, 5: -0.67, 6: 0.0, 7: 0.67, 8: 1.63, 9: 3.59, 10: 4.78, 11: 5.91}
MAIN_PIVOT = (8.10, 0.75)                       # st, z of the main legs' pivots in the pods
MAIN_WHEEL_R, NOSE_WHEEL_R = 0.457, 0.31        # tyres 36 x 11 and 24 x 7.7
NOSE_PIVOT = (4.05, 0.55)                       # st, z; the nose leg sits right of the centre line
NOSE_Y = 0.38
GUN = (-0.10, 0.62)                            # y, z of the barrels' axis
GEAR_UP_MAIN, GEAR_UP_NOSE = 76.0, 90.0         # retraction, degrees forward (glTF: about +X, positive)


def wing_le(y):
    y = abs(y)
    return WING_LE0 if y <= 2.95 else 6.94 + 0.104 * (y - 3.0)


def wing_te(y):
    y = abs(y)
    return WING_TE0 if y <= 3.0 else 9.93 - 0.064 * (y - 3.0)


def wing_z(y):
    y = abs(y)
    return WING_Z0 + max(0.0, y - WING_Y_DIH) * WING_DIH


def wing_tc(y):
    return 0.18 - 0.012 * max(0.0, abs(y) - 2.6) / 6.2


def clip_ring(n, x0, x1, tc, camber, side=None):
    """A ring of (x, z) chord points clipped to x0..x1: the profile's points in range plus the cut faces' corners."""
    th = lambda x: 5 * tc * (0.2969 * math.sqrt(max(x, 0)) - 0.1260 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
    cb = lambda x: camber * (1 - (2 * x - 1) ** 2)
    n = max(2, n)
    xs = [x0 + (x1 - x0) * (0.5 - 0.5 * math.cos(math.pi * k / n)) for k in range(n + 1)] if x0 > 0 else \
         [0.5 - 0.5 * math.cos(math.pi * k / n) for k in range(n + 1) if 0.5 - 0.5 * math.cos(math.pi * k / n) <= x1 + 1e-9]
    if x0 == 0 and xs[-1] < x1:
        xs.append(x1)
    up = [(x, cb(x) + th(x)) for x in reversed(xs)]
    lo = [(x, cb(x) - th(x)) for x in xs]
    if side == "up":
        return up + [(x, cb(x)) for x in xs[:-1]]
    if side == "lo":
        return [(x, cb(x)) for x in reversed(xs)][1:] + lo
    if x1 >= 0.999:
        return up + (lo[1:-1] if x0 == 0 else lo[:-1])
    return up + (lo[1:] if x0 == 0 else lo)


def surface_loft(b, ys, x0, x1, kind, n, side=None, mirror=1, caps=True, tc_of=wing_tc, le_of=wing_le, te_of=wing_te, z_of=wing_z, camber=0.02):
    rings = []
    for y in ys:
        ring = clip_ring(n, x0, x1, tc_of(y), camber, side)
        le, te, zc = le_of(y), te_of(y), z_of(y)
        c = te - le
        rings.append([P(mirror * y, le + c * x, zc + c * z) for x, z in ring])
    if mirror < 0:
        rings = [list(reversed(r)) for r in rings]
    cen = tuple(sum(p[k] for r in rings for p in r) / sum(len(r) for r in rings) for k in range(3))
    loft(b, rings, kind, away=cen, caps=caps)


def loft(b, rings, kind, away=None, caps=True, close=True, inward=False):
    """Quads between rings of points (the same count, closed loops), the end rings capped; each face wound away from
    its rings' own centre, or toward it (inward: a duct seen from inside)."""
    n = len(rings[0])
    for A, B in zip(rings, rings[1:]):
        ca = tuple((sum(p[k] for p in A) / n + sum(p[k] for p in B) / n) / 2 for k in range(3))
        for i in range(n if close else n - 1):
            f = b.poly([A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]], kind, away=ca)
            if inward:
                f.normal_flip()
    if caps:
        for R, O in ((rings[0], rings[1]), (rings[-1], rings[-2])):
            co = tuple(sum(p[k] for p in O) / n for k in range(3))
            b.poly(list(R), kind, away=co)


def superellipse(hw, hh, zc, n, sq):
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        pts.append((hw * math.copysign(abs(c) ** (2 / sq), c), zc + hh * math.copysign(abs(s) ** (2 / sq), s)))
    return pts


SECTIONS = json.load(open(os.path.join(OUT, "reference", "sections.json"), encoding="utf-8"))["sections"]
WING_TE_ROOT = 9.95                                                   # behind it, no wing root's fairing in the sections


def section_hw(st):
    """The fuselage's half-widths at 21 heights (bottom to top) at a station: the owner's drawing's sections
    (reference/sections.json) interpolated; ahead of the first and behind the last, the end one's shape scaled to the
    three-view's width; behind the wing's trailing edge, the wing root's fairing clipped to the body."""
    S = SECTIONS
    fus_hw = lambda s_: next((hw for s0, hw, zb, zt, sq in FUS if s0 >= s_), FUS[-1][1])
    if st <= S[0]["st"] or st >= S[-1]["st"]:
        e = S[0] if st <= S[0]["st"] else S[-1]
        k = fus_hw(st) / max(e["hw"])
        return [h * k for h in e["hw"]]
    for a_, b_ in zip(S, S[1:]):
        if a_["st"] <= st <= b_["st"]:
            u = (st - a_["st"]) / (b_["st"] - a_["st"])
            ha, hb = a_["hw"], b_["hw"]
            if st > WING_TE_ROOT:
                ha = [min(h, 0.70) for h in ha]
            return [x + (y - x) * u for x, y in zip(ha, hb)]


def section_ring(st, zb, zt, n):
    """A fuselage ring at a station: the section's outline, top centre round the right side to the bottom centre and
    up the left, resampled to n points by its length (every station the same order)."""
    hw = section_hw(st)
    half = [(0.0, zt)] + [(hw[i], zb + (zt - zb) * i / 20) for i in range(20, -1, -1)] + [(0.0, zb)]
    seg = [math.hypot(x1 - x0, z1 - z0) for (x0, z0), (x1, z1) in zip(half, half[1:])]
    tot = sum(seg)
    m = n // 2
    pts, acc, j = [], 0.0, 0
    for i in range(m + 1):
        d = tot * i / m
        while j < len(seg) - 1 and acc + seg[j] < d:
            acc += seg[j]; j += 1
        f = (d - acc) / max(seg[j], 1e-9)
        (x0, z0), (x1, z1) = half[j], half[j + 1]
        pts.append((x0 + (x1 - x0) * f, z0 + (z1 - z0) * f))
    ring = pts + [(-x, z) for x, z in reversed(pts[1:-1])]
    return [P(x, st, z) for x, z in ring]


def fuselage(b, n, stations):
    """The fuselage lofted through its stations: each ring the owner's cross-sections' outline (section_ring) between
    the three-view's bottom and top there; the nose's and the tail's tips as the three-view has them."""
    rings = [section_ring(st, zb, zt, n) for st, hw, zb, zt, sq in stations]
    loft(b, rings, "skin", caps=True)


def canopy(b, n, stations, kind="canopy"):
    """The canopy on the fuselage's sill, painted (no glass material): its frame and dark panes are in the texture."""
    sill = lambda st: next((zt for s, hw, zb, zt, sq in FUS if s >= st), 2.14)
    rings = []
    for st, cw, ch in stations:
        zs = 2.12 + (st - 2.0) * 0.02
        ring = [P(cw * math.cos(math.pi * k / (n - 1)), st, zs + ch * math.sin(math.pi * k / (n - 1))) for k in range(n)]
        ring.append(P(0.0, st, zs - 0.06))
        rings.append(ring)
    loft(b, rings, kind, caps=True)


def canopy_w(st):
    """The canopy's half width at a station (its foot), 0 outside it."""
    for (s0, w0, h0), (s1, w1, h1) in zip(CANOPY, CANOPY[1:]):
        if s0 <= st <= s1:
            return w0 + (w1 - w0) * (st - s0) / (s1 - s0)
    return 0.0


def canopy_h(st):
    """The canopy's height over its sill at a station."""
    for (s0, w0, h0), (s1, w1, h1) in zip(CANOPY, CANOPY[1:]):
        if s0 <= st <= s1:
            return h0 + (h1 - h0) * (st - s0) / (s1 - s0)
    return 0.0


def sill(st):
    """The canopy's sill height at a station."""
    return 2.12 + (st - 2.0) * 0.02


def glass_canopy(b, n):
    """The canopy's glass (the owner, 2026-11-30: canopies are glass): an open shell on the sill, its own node and its
    own blended material; the cockpit shows through it."""
    rings = []
    for st, cw, ch in CANOPY:
        zs = sill(st) + 0.005                                         # (its foot inside the sill strip)
        rings.append([P(cw * math.cos(math.pi * k / (n - 1)), st, zs + (ch - 0.005) * math.sin(math.pi * k / (n - 1))) for k in range(n)])
    loft(b, rings, "glass", caps=False, close=False)


def canopy_frame(b, n):
    """The windscreen's arch (its thick frame at st 2.45) and the sills along the canopy's foot, in the skin's paint."""
    rings = []
    for st in (2.43, 2.52):
        cw, ch, zs = canopy_w(st) + 0.012, canopy_h(st) + 0.012, sill(st)
        rings.append([P(cw * math.cos(math.pi * k / (n - 1)), st, zs + ch * math.sin(math.pi * k / (n - 1))) for k in range(n)])
    loft(b, rings, "skin", caps=False, close=False)
    for m in (-1, 1):                                                  # the sills: a low strip along each side
        sts = [CANOPY[0][0] + (CANOPY[-1][0] - CANOPY[0][0]) * i / 16 for i in range(17)]
        for s0, s1 in zip(sts, sts[1:]):
            pt = lambda st, k: [P(m * (canopy_w(st) + 0.03), st, sill(st) - 0.01), P(m * (canopy_w(st) + 0.005), st, sill(st) + 0.025),
                                P(m * (canopy_w(st) - 0.025), st, sill(st) + 0.02)][k]
            for k in (0, 1):
                b.poly([pt(s0, k), pt(s0, k + 1), pt(s1, k + 1), pt(s1, k)], "skin", away=P(m * canopy_w(s0), s0, sill(s0) - 0.3))


def in_opening(st, ax, z):
    """Under the canopy's glass: the deck there is cut away for the cockpit."""
    return 2.12 < st < 5.05 and ax < canopy_w(st) - 0.035 and z > sill(st) - 0.10


RECLINE = math.radians(16)                                            # the A-10's ACES II seat back from the vertical


def cockpit(b, detail):
    """The cockpit as seen through the glass: the tub, the coaming over the instrument panel, the head-up display's
    frame and combiner, the ACES II seat with its headbox, and the pilot (helmet and visor, mask, shoulders, chest in
    the flight suit, vest, harness, arms): the volumes that read from outside, low-poly."""
    zf = 1.45                                                         # the floor
    for m in (-1, 1):                                                 # the tub's walls, from the opening's edge down
        sts = [2.14 + (5.03 - 2.14) * i / 12 for i in range(13)]
        for s0, s1 in zip(sts, sts[1:]):
            w0, w1 = m * (canopy_w(s0) - 0.035), m * (canopy_w(s1) - 0.035)
            b.poly([P(w0, s0, sill(s0) + 0.01), P(w1, s1, sill(s1) + 0.01), P(w1, s1, zf), P(w0, s0, zf)], "seat", away=P(m * 5.0, s0, 1.8))
        b.box(P(m * (canopy_w(4.0) - 0.10), 4.05, sill(4.0) - 0.22), (0.13, 1.1, 0.05), "seat")   # the side consoles
    b.box(P(0, 3.6, zf), (0.95, 2.9, 0.04), "seat")                   # the floor
    b.box(P(0, 5.02, sill(5.0) - 0.30), (0.62, 0.04, 0.50), "seat")  # the bulkhead behind the seat
    b.box(P(0, 2.48, sill(2.5) + 0.04), (2 * canopy_w(2.5) - 0.10, 0.36, 0.08), "black", rx=math.radians(-8))  # coaming
    b.box(P(0, 2.68, sill(2.7) - 0.22), (2 * canopy_w(2.7) - 0.12, 0.05, 0.40), "black")                   # its panel
    b.box(P(0, 2.40, sill(2.4) + 0.12), (0.22, 0.16, 0.07), "black")   # the head-up display: its base, posts, combiner
    if detail:
        for m in (-1, 1):
            b.box(P(m * 0.10, 2.44, sill(2.4) + 0.24), (0.02, 0.02, 0.18), "black", rx=math.radians(18))
        b.box(P(0, 2.46, sill(2.4) + 0.25), (0.19, 0.006, 0.15), "hud", rx=math.radians(18))
    # the seat: pan, back, headbox, the pack behind; the handle between the knees
    b.box(P(0, 3.70, 1.92), (0.50, 0.48, 0.12), "seat")
    b.box(P(0, 4.05, 2.22), (0.48, 0.12, 0.70), "seat", rx=RECLINE)
    b.box(P(0, 4.16, 2.46), (0.38, 0.17, 0.22), "seat", rx=RECLINE)
    b.box(P(0, 4.30, 2.28), (0.36, 0.12, 0.40), "seat", rx=RECLINE)
    if detail:
        b.box(P(0, 3.45, 1.96), (0.05, 0.10, 0.10), "band_yellow")
    # the pilot: chest, shoulders, arms, harness, vest; neck, helmet, visor, mask
    nr, rr = (16, 10) if detail else (8, 5)
    b.blob(P(0, 3.86, 2.17), (0.20, 0.14, 0.27), "suit", rx=RECLINE, n=nr, rings=rr)
    for m in (-1, 1):
        b.blob(P(m * 0.17, 3.90, 2.36), (0.09, 0.11, 0.07), "suit", rx=RECLINE, n=nr // 2 + 4, rings=rr // 2 + 3)
        b.blob(P(m * 0.24, 3.74, 2.14), (0.065, 0.065, 0.19), "suit", rx=math.radians(-25), n=nr // 2 + 2, rings=rr // 2 + 2)
        if detail:
            b.blob(P(m * 0.11, 3.78, 2.22), (0.03, 0.035, 0.17), "harness", rx=RECLINE, n=8, rings=5)
            b.blob(P(m * 0.12, 3.80, 2.10), (0.07, 0.06, 0.10), "vest", rx=RECLINE, n=10, rings=6)
    b.blob(P(0, 3.92, 2.42), (0.06, 0.06, 0.07), "suit", n=8, rings=5)
    hc = (3.92, 2.49)
    b.blob(P(0, hc[0], hc[1]), (0.15, 0.175, 0.17), "helmet", rx=RECLINE * 0.5, n=24 if detail else 10, rings=14 if detail else 6)
    b.blob(P(0, hc[0] - 0.07, hc[1] - 0.005), (0.142, 0.13, 0.09), "visor", rx=RECLINE * 0.5, n=20 if detail else 8, rings=10 if detail else 4)
    if detail:
        b.blob(P(0, hc[0] - 0.14, hc[1] - 0.09), (0.045, 0.045, 0.045), "mask", n=12, rings=8)
        b.blob(P(0.05, hc[0] - 0.09, hc[1] - 0.22), (0.022, 0.03, 0.09), "mask", rx=math.radians(-30), n=8, rings=6)


def nacelle(b, side, n, inner=True, profile=None):
    """An engine pod: the cowl's outer surface, the inlet's lip turning into the duct back to the fan, the exhaust's
    cone; the fan itself is its own node."""
    y0, z0 = side * NACELLE[0], NACELLE[1]
    ring = lambda st, r: [P(y0 + r * math.cos(2 * math.pi * k / n), st, z0 + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
    keel = lambda st, r: [P(y0 + r * math.cos(2 * math.pi * k / n), st, z0 + r * math.sin(2 * math.pi * k / n) * (max(0.62, 1.0 - max(0.0, st - 12.0) * 0.34) if math.sin(2 * math.pi * k / n) > 0 else 1.18)) for k in range(n)]
    rings = [keel(st, r) for st, r in (profile or NAC_PROFILE)]
    loft(b, rings, "skin", caps=False)
    if inner:
        lip = [ring(9.62, 0.60), ring(9.66, 0.55), ring(9.78, 0.53), ring(FAN_ST, 0.53)]
        loft(b, lip, "intake", caps=False, inward=True)
        b.poly(list(ring(FAN_ST + 0.01, 0.53)), "intake", away=P(y0, FAN_ST + 1, z0))
        ex = [ring(13.02, 0.41), ring(13.00, 0.37), ring(12.85, 0.35)]
        loft(b, ex, "exhaust", caps=False, inward=True)
        b.poly(list(ring(12.85, 0.35)), "exhaust", away=P(y0, 14.0, z0))
        cone = [ring(12.88, 0.24), ring(13.08, 0.11), ring(13.15, 0.02)]
        loft(b, cone, "exhaust", caps=False)
    else:
        b.poly(list(ring(9.62, 0.60)), "intake", away=P(y0, 11.0, z0))
        b.poly(list(ring(13.02, 0.41)), "exhaust", away=P(y0, 14.0, z0))
    # the pylon: a slab from the fuselage's top shoulder to the pod's inner side
    yi = side * 0.45
    yo = side * (NACELLE[0] - 0.55)
    for st0, st1 in ((10.35, 12.75),):
        prof = [(st0, 1.78), (st1, 1.74), (st1, 2.02), (st0 + 0.45, 2.10)]
        pts = lambda yy: [P(yy, s, z) for s, z in prof]
        A, B = pts(yi), pts(yo)
        loft(b, [A, B], "skin", caps=True)


def fan(n_blades, detail):
    """The fan face as its own node, about its centre: a hub cone and twisted blades (spinning about the node's +Z)."""
    b = Part()
    r0, r1 = 0.13, 0.52
    if detail:
        b.cyl((0, 0.05, 0), (0, 1, 0), 0.13, 0.12, 12, "hub", cap0=None, cap1=None, r1=0.02)
        for k in range(n_blades):
            a = 2 * math.pi * k / n_blades
            ca, sa = math.cos(a), math.sin(a)
            tw = 0.35
            pts = []
            for r, d in ((r0, -0.04), (r1, -0.04), (r1, 0.04), (r0, 0.04)):
                aa = a + d / r * 0.8 + (tw if d > 0 else -tw) * 0.0
                yy = d * 0.9
                pts.append((r * math.cos(aa), yy, r * math.sin(aa)))
            b.poly(pts, "fanblade", away=(0, 1, 0))
            b.poly(list(reversed(pts)), "fanblade", away=(0, -1, 0))
    else:
        b.cyl((0, 0, 0), (0, 1, 0), 0.52, 0.01, 10, "fanblade", cap0=True, cap1=None)
    return b


def tail(b, n, detail):
    """The tailplane's fixed parts (the elevators are nodes) and the twin fins' fixed parts."""
    tc = lambda y: 0.11
    le = lambda y: TAIL_LE if abs(y) < 2.75 else TAIL_LE + (abs(y) - 2.75) * 0.9
    te = lambda y: TAIL_TE if abs(y) < 2.75 else TAIL_TE - (abs(y) - 2.75) * 3.0
    zf = lambda y: TAIL_Z
    for m in (-1, 1):
        surface_loft(b, [0.0, 0.5], 0.0, 1.0, "skin", n, mirror=m, tc_of=tc, le_of=le, te_of=te, z_of=zf, camber=0.0)
        surface_loft(b, [0.5, 2.75], 0.0, 0.62, "skin", n, mirror=m, tc_of=tc, le_of=le, te_of=te, z_of=zf, camber=0.0)
        surface_loft(b, [2.75, 2.88, 2.95], 0.0, 1.0, "skin", n, mirror=m, tc_of=tc, le_of=le, te_of=te, z_of=zf, camber=0.0)
        fin(b, m, n, 0.0, 1.0, [0.47, 0.70, 0.95])
        fin(b, m, n, 0.0, 0.70, [0.95, 2.13, 3.36])
        fin(b, m, n, 0.0, 1.0, [3.36, 3.54])


def fin_le_te(z):
    for (za, la, ta), (zb_, lb, tb) in zip(FIN, FIN[1:]):
        if za <= z <= zb_:
            t = (z - za) / (zb_ - za)
            return la + (lb - la) * t, ta + (tb - ta) * t
    return FIN[-1][1], FIN[-1][2]


def fin(b, m, n, x0, x1, zs):
    """A fin's slice between heights zs, chord fractions x0..x1; its section's thickness across the span (x)."""
    rings = []
    for z in zs:
        le, te = fin_le_te(z)
        c = te - le
        ring = clip_ring(n, x0, x1, 0.09, 0.0)
        rings.append([P(m * FIN_Y + c * zz, le + c * x, z) for x, zz in ring])
    cen = tuple(sum(p[k] for r in rings for p in r) / sum(len(r) for r in rings) for k in range(3))
    loft(b, rings, "skin", away=cen)


def pod(b, side, n, detail, keep=None):
    """A main gear pod under the wing: an elliptic body from its round nose back into the wing's trailing edge; the
    retracted wheel stays half out of it, as on the real aircraft; its well a dark slot along the bottom."""
    prof = [(5.83, 0.02, 0.64, 0.04), (5.95, 0.20, 0.61, 0.24), (6.2, 0.31, 0.61, 0.33), (6.6, 0.34, 0.62, 0.33),
            (7.6, 0.34, 0.65, 0.33), (8.8, 0.32, 0.72, 0.26), (9.4, 0.27, 0.74, 0.20), (9.9, 0.16, 0.76, 0.12)]
    rings = [[P(side * POD_Y + hw * math.cos(2 * math.pi * k / n), st, zc + hh * math.sin(2 * math.pi * k / n)) for k in range(n)]
             for st, hw, zc, hh in ([prof[i] for i in keep] if keep else prof)]
    loft(b, rings, "skin", caps=True)
    if detail:                                                        # the well's slot, a little proud of the skin
        b.box(P(side * POD_Y, 7.30, 0.30), (0.30, 1.6, 0.04), "well", faces=("bottom", "front", "back", "left", "right"))


PYLON_H = 0.36
PYLON_H_INNER = 0.14                            # the pylons under the centre section and the fuselage are shallower


def pylon_top(k):
    y = STATIONS[k]
    if k == 6:
        return 0.50, 6.3
    if abs(y) < 0.8:
        return 0.51, 6.5
    return wing_z(y) - 0.5 * wing_tc(y) * (wing_te(y) - wing_le(y)) * 0.9 + 0.04, wing_le(y) + 0.45


def pylons(b, detail):
    """The eleven pylons (stations 1 to 11 from the left tip), each with its ejector rack's bar across its foot."""
    for k, y in STATIONS.items():
        zt, st0 = pylon_top(k)
        h = PYLON_H if abs(y) > 2.0 else PYLON_H_INNER
        b.box(P(y, st0 + 0.7, zt - h / 2), (0.10, 1.4, h), "skin", faces="all" if detail else ("bottom", "left", "right", "front"))
        b.box(P(y, st0 + 0.7, zt - h + 0.03), (0.36, 0.9 if detail else 0.6, 0.06), "steel", faces="all" if detail else ("bottom", "left", "right", "front"))


def pylon_bottom(k):
    zt, st0 = pylon_top(k)
    return zt - (PYLON_H if abs(STATIONS[k]) > 2.0 else PYLON_H_INNER), st0 + 0.7


def wing_fixed(b, n, detail):
    """The wing's fixed parts, both sides: the full chord where nothing moves, the chord ahead of the hinge where a flap
    or an aileron is; the drooped tips."""
    for m in (-1, 1):
        surface_loft(b, [0.0, 0.75], 0, 1, "skin", n, mirror=m, caps=False)
        surface_loft(b, [0.75, 1.63, 2.35], 0, 0.75, "skin", n, mirror=m)
        surface_loft(b, [2.35, 2.60, 2.85], 0, 1, "skin", n, mirror=m)
        surface_loft(b, [2.85, 3.59, 4.78, 5.90], 0, 0.75, "skin", n, mirror=m)
        surface_loft(b, [5.90, 7.20, 8.50], 0, 0.75, "skin", n, mirror=m)
        # the tip: chord shrinking from the front, drooping
        tip_le = lambda y: wing_le(y) + (0.0 if y < 8.5 else (y - 8.5) / 0.29 * 1.2)
        tip_z = lambda y: wing_z(y) - (0.0 if y < 8.5 else ((y - 8.5) / 0.29) ** 2 * 0.16)
        surface_loft(b, [8.50, 8.66, 8.79], 0, 1, "skin", n, mirror=m, le_of=tip_le, z_of=tip_z)
    if detail:                                                         # the AGM-65's rails under stations 3 and 9
        for k in (3, 9):
            zb, st = pylon_bottom(k)
            b.box(P(STATIONS[k], st, zb - 0.09), (0.12, 1.6, 0.18), "steel")


def control(name, ys, x0, x1, n, side=None, hinge_frac=0.75):
    """A control surface (or one half of the split aileron) about its hinge: built in the aircraft's frame, its node at
    the hinge's inboard end, its local +X along the hinge line pointing to the aircraft's right."""
    b = Part()
    mirror = -1 if name.endswith("_L") or "_L_" in name else 1
    surface_loft(b, ys, x0, x1, "skin", n, side=side, mirror=mirror)
    return b


def hinge_of(ys, frac, mirror):
    """The hinge line's two ends at span ys[0] and ys[-1], on the chord plane at chord fraction frac."""
    a, c = ys[0], ys[-1]
    pa = Vector(P(mirror * a, wing_le(a) + frac * (wing_te(a) - wing_le(a)), wing_z(a)))
    pc = Vector(P(mirror * c, wing_le(c) + frac * (wing_te(c) - wing_le(c)), wing_z(c)))
    return pa, pc


def gear_leg(kind, detail):
    """A gear leg about its pivot, in the down (rest) pose: the strut, its torque links, the axle and the wheel."""
    b = Part()
    if kind == "main":
        L, r, w = MAIN_PIVOT[1] - (GROUND_Z + MAIN_WHEEL_R), MAIN_WHEEL_R, 0.28
        n = 18 if detail else 8
        b.cyl((0, 0, 0.05), (0, 0, -1), 0.085, L - 0.05, 10 if detail else 6, "steel", cap0=True, cap1=None)
        if detail:
            b.cyl((0, 0, -0.35), (0, 0, -1), 0.11, 0.30, 10, "steel", cap0=True, cap1=True)
            b.box((0, -0.12, -L * 0.55), (0.05, 0.16, 0.36), "steel")
        b.cyl((-0.20, 0, -L), (1, 0, 0), 0.05, 0.40, 6, "steel", cap0=True, cap1=True)
        b.cyl((0.20 - w / 2, 0, -L), (1, 0, 0), r, w, n, "rubber", cap0=True, cap1=True, cap_kind="wheelhub")
    else:
        L, r, w = NOSE_PIVOT[1] - (GROUND_Z + NOSE_WHEEL_R), NOSE_WHEEL_R, 0.20
        n = 16 if detail else 8
        rake = 0.0
        top, bot = Vector((0, 0, 0)), Vector((0, rake, -L))
        b.cyl(tuple(top), tuple((bot - top).normalized()), 0.07, (bot - top).length - 0.2, 8 if detail else 5, "steel", cap0=True, cap1=None)
        if detail:
            for s in (-1, 1):
                b.box((s * 0.14, rake * 0.9, -L + 0.18), (0.04, 0.10, 0.42), "steel")
        b.cyl((-w / 2, rake, -L), (1, 0, 0), r, w, n, "rubber", cap0=True, cap1=True, cap_kind="wheelhub")
    return b


def gun_part(detail):
    """The 30 mm gun's barrels from where they leave the nose (the node's origin), its axis along the node's -Z
    (forward); seven barrels round a ring and the muzzle clamp."""
    b = Part()
    L = 0.62
    if detail:
        for k in range(7):
            a = 2 * math.pi * k / 7
            b.cyl((0.10 * math.cos(a), 0, 0.10 * math.sin(a)), (0, 1, 0), 0.028, L, 6, "steel", cap0=None, cap1=True, cap_kind="black")
        b.cyl((0, L - 0.10, 0), (0, 1, 0), 0.15, 0.06, 14, "steel", cap0=True, cap1=True)
        b.cyl((0, 0.05, 0), (0, 1, 0), 0.15, 0.05, 14, "steel", cap0=True, cap1=True)
    else:
        b.cyl((0, 0, 0), (0, 1, 0), 0.14, L, 7, "steel", cap0=None, cap1=True, cap_kind="black")
    return b


def flash_part():
    """The muzzle flash: two crossed quads ahead of the muzzle, emissive, hidden by default (its own material)."""
    b = Part()
    Lf, wf = 0.9, 0.55
    q = [(0, 0), (1, 0), (1, 1), (0, 1)]
    b.poly([(-wf / 2, 0, 0), (wf / 2, 0, 0), (wf / 2, Lf, 0), (-wf / 2, Lf, 0)], "flash", q, auv=q)
    b.poly([(0, 0, -wf / 2), (0, 0, wf / 2), (0, Lf, wf / 2), (0, Lf, -wf / 2)], "flash", q, auv=q)
    return b


def store(kind, detail):
    """A store about its own middle, along the node's -Z (forward)."""
    b = Part()
    n = 12 if detail else 6
    if kind == "agm65":                                               # AGM-65: 2.49 m, 0.305 m, long-chord wings
        L, r = 2.49, 0.1525
        b.cyl((0, -L / 2 + 0.05, 0), (0, 1, 0), r, L - 0.35, n, "store_od", cap0=True, cap1=None)
        b.cyl((0, L / 2 - 0.30, 0), (0, 1, 0), r, 0.30, n, "seeker", cap0=None, cap1=True, r1=0.04)
        if detail:
            for a in (0, 1, 2, 3):
                ang = math.pi / 4 + a * math.pi / 2
                ca, sa = math.cos(ang), math.sin(ang)
                for y0, y1, span in ((-0.15, 0.55, 0.22), (-L / 2 + 0.05, -L / 2 + 0.35, 0.16)):
                    p0 = (r * ca, y0, r * sa); p1 = (r * ca, y1, r * sa)
                    p2 = ((r + span) * ca, y1 - 0.15, (r + span) * sa); p3 = ((r + span) * ca, y0 + 0.05, (r + span) * sa)
                    b.poly([p0, p1, p2, p3], "store_od", away=(0, 0, 0)); b.poly([p3, p2, p1, p0], "store_od", away=(0, 0, 0))
    elif kind == "mk20":                                              # Mk 20 Rockeye: 2.34 m, 0.335 m, folding fins
        L, r = 2.34, 0.1675
        b.cyl((0, -L / 2 + 0.45, 0), (0, 1, 0), r, L - 0.85, n, "store_od", cap0=None, cap1=None)
        b.cyl((0, L / 2 - 0.40, 0), (0, 1, 0), r, 0.40, n, "store_od", cap0=None, cap1=True, r1=0.06)
        b.cyl((0, -L / 2 + 0.45, 0), (0, -1, 0), r, 0.45, n, "store_od", cap0=None, cap1=True, r1=0.09)
        if detail:
            b.cyl((0, L / 2 - 0.62, 0), (0, 1, 0), r + 0.004, 0.06, n, "band_yellow", cap0=None, cap1=None)
        for a in (0, 1, 2, 3):
            ang = math.pi / 4 + a * math.pi / 2
            ca, sa = math.cos(ang), math.sin(ang)
            p0 = (0.06 * ca, -L / 2 + 0.05, 0.06 * sa); p1 = (0.13 * ca, -L / 2 + 0.42, 0.13 * sa)
            p2 = (0.26 * ca, -L / 2 + 0.30, 0.26 * sa); p3 = (0.26 * ca, -L / 2 + 0.02, 0.26 * sa)
            b.poly([p0, p1, p2, p3], "store_od", away=(0, 0, 0)); b.poly([p3, p2, p1, p0], "store_od", away=(0, 0, 0))
    elif kind == "ecm":                                               # an ECM pod of the period: 2.9 m
        L = 2.9
        b.box((0, 0, 0), (0.26, L - 0.5, 0.34), "store_grey")
        b.cyl((0, L / 2 - 0.25, 0), (0, 1, 0), 0.16, 0.25, n, "store_grey", cap0=None, cap1=True, r1=0.05)
        b.cyl((0, -L / 2 + 0.25, 0), (0, -1, 0), 0.16, 0.25, n, "store_grey", cap0=None, cap1=True, r1=0.05)
    return b

# ---------------------------------------------------------------- the nodes
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
WORLD = {}                                                            # each node's matrix in the aircraft's frame


def frame(origin, x_axis, ref=Vector((0, 1, 0))):
    """A node's matrix: its origin, its local +X along x_axis, its local +Y as near `ref` as stays square."""
    X = Vector(x_axis).normalized()
    Y = (Vector(ref) - X * Vector(ref).dot(X)).normalized()
    Z = X.cross(Y)
    M = Matrix.Identity(4)
    for i in range(3):
        M[i][0], M[i][1], M[i][2], M[i][3] = X[i], Y[i], Z[i], origin[i]
    return M


def node(name, part, parent, M=None, extras=None, built_local=False):
    """An object for a node: `part` built in the aircraft's frame (or in its own, built_local), placed by its matrix M
    in the aircraft's frame (identity if None); custom properties become the node's glTF extras."""
    M = M or Matrix.Identity(4)
    me = part.done(name) if part is not None else None
    if me is not None and not built_local:
        me.transform(M.inverted())
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    if parent is not None:
        o.parent = parent
        o.matrix_basis = WORLD[parent.name].inverted() @ M
    else:
        o.matrix_basis = M
    WORLD[name] = M
    if me is not None:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(35))
        for k in ("wcy", "wcz", "wr"):
            if k in me.attributes:
                me.attributes.remove(me.attributes[k])
    for k, v in (extras or {}).items():
        o[k] = v
    return o


def empty(name, parent, M):
    return node(name, None, parent, M)


def hinge(ys, frac, m, z_of=None):
    """The matrix of a wing surface's hinge: its origin at the hinge's inboard end, +X along the hinge to the right."""
    pa, pc = hinge_of(ys, frac, m)
    d = pc - pa
    if d.x < 0:
        d = -d
    return frame(pa, d)


LIMITS = {"aileron": [-40, 25], "airbrake": [0, 80], "flap": [0, 20], "elevator": [-30, 20], "rudder": [-30, 30],
          "gear_main": [0, GEAR_UP_MAIN], "gear_nose": [0, GEAR_UP_NOSE], "door": [0, 90]}
LEVELS = {}
STORES = [("ecm_pod", "ecm", 1, None, None), ("agm65_1", "agm65", 3, "agm65", 1), ("mk20_1", "mk20", 4, "mk20", 1),
          ("mk20_2", "mk20", 5, "mk20", 1), ("mk20_3", "mk20", 7, "mk20", 1), ("mk20_4", "mk20", 8, "mk20", 1),
          ("agm65_2", "agm65", 9, "agm65", 2)]
for lvl in ("near", "middle", "far"):
    e = bpy.data.objects.new(lvl, None); col.objects.link(e); WORLD[lvl] = Matrix.Identity(4)
    detail, far = lvl == "near", lvl == "far"
    objs = []
    b = Part()
    if far:
        fuselage(b, 6, [FUS[i] for i in (1, 5, 13, 20, 26)])
        canopy(b, 3, [CANOPY[i] for i in (0, 4, 9)])
        for m in (-1, 1):
            surface_loft(b, [0.0, 2.6, 8.7], 0, 1, "skin", 2, mirror=m)
            nacelle(b, m, 5, inner=False, profile=[NAC_PROFILE[i] for i in (0, 4, 9)])
            pod(b, m, 4, False, keep=(1, 4, 7))
        tc = lambda y: 0.11
        for m in (-1, 1):
            surface_loft(b, [0.0, 2.95], 0, 1, "skin", 2, mirror=m, tc_of=tc, le_of=lambda y: TAIL_LE, te_of=lambda y: TAIL_TE, z_of=lambda y: TAIL_Z, camber=0.0)
            fin(b, m, 2, 0.0, 1.0, [0.45, 0.95, 3.54])
        for group in ((1, 3), (4, 5), (7, 8), (9,)):                  # the stores merged in, a block a group
            ys = [STATIONS[k] for k in group]; zb, stc = pylon_bottom(group[-1])
            b.box(P(sum(ys) / len(ys), stc, zb - 0.17), (abs(ys[-1] - ys[0]) + 0.32, 2.4, 0.32), "store_od", faces=("bottom", "left", "right", "front"))
        f = node(lvl + "_fuselage", b, e)
        objs.append(f)
        g = empty(lvl + "_gun", f, Matrix.Translation(P(GUN[0], 0.62, GUN[1])))
        mz = empty(lvl + "_muzzle", g, Matrix.Translation(P(GUN[0], 0.0, GUN[1])))
        objs.append(node(lvl + "_muzzle_flash", flash_part(), mz, Matrix.Translation(P(GUN[0], 0.0, GUN[1])), built_local=True))
        LEVELS[lvl] = (e, objs)
        continue
    nf = 44 if detail else 12
    nw = 14 if detail else 3
    fuselage(b, nf, FUS if detail else [FUS[i] for i in range(0, len(FUS), 2)] + [FUS[-1]])
    b.cut(in_opening)                                                  # the cockpit's opening under the glass
    canopy_frame(b, 16 if detail else 7)
    cockpit(b, detail)
    wing_fixed(b, nw, detail)
    for m in (-1, 1):
        nacelle(b, m, 40 if detail else 8, inner=detail)
        pod(b, m, 20 if detail else 6, detail)
    tail(b, 8 if detail else 2, detail)
    pylons(b, detail)
    if detail:                                                         # the nose gear's well, right of the gun
        b.box(P(NOSE_Y, 3.30, 0.47), (0.34, 1.6, 0.04), "well", faces=("bottom", "front", "back", "left", "right"))
        # the refuelling receptacle and the aerials on the spine, the boarding ladder's door
        b.box(P(0, 1.25, 1.62), (0.18, 0.30, 0.04), "black", faces=("top",))
        for st_, h, rake in ((12.28, 0.46, 0.0), (12.72, 0.40, -0.45), (13.20, 0.30, -0.55)):   # the aerials under the tail boom
            # (their tips raked aft, at the three-view's stations: the silhouette check, 2026-11-30)
            zb_ = next(zb for st0, hw, zb, zt, sq in FUS if st0 >= st_)
            b.poly([P(0, st_, zb_ + 0.02), P(0, st_ + 0.22, zb_ + 0.02), P(0, st_ + 0.22 - rake * h + 0.10, zb_ - h), P(0, st_ - rake * h, zb_ - h)], "black", away=P(1, 0, 0))
            b.poly([P(0, st_ - rake * h, zb_ - h), P(0, st_ + 0.22 - rake * h + 0.10, zb_ - h), P(0, st_ + 0.22, zb_ + 0.02), P(0, st_, zb_ + 0.02)], "black", away=P(-1, 0, 0))
        for st_, h in ((5.55, 0.10), (6.45, 0.22)):                       # the blade aerials
            b.box(P(0, st_, 2.27 + h / 2), (0.02, 0.22, h), "black")
    f = node(lvl + "_fuselage", b, e)
    objs.append(f)
    gc = Part(); glass_canopy(gc, 18 if detail else 8)                 # the canopy's glass, its own node
    objs.append(node(lvl + "_canopy", gc, f))
    # the control surfaces
    for m, sd in ((-1, "L"), (1, "R")):
        ys = [5.90, 7.20, 8.50]
        H = hinge(ys, 0.75, m)
        up_ = Part(); surface_loft(up_, ys, 0.75, 1.0, "skin", nw, side="up", mirror=m)
        lo_ = Part(); surface_loft(lo_, ys, 0.75, 1.0, "skin", nw, side="lo", mirror=m)
        ail = node(f"{lvl}_aileron_{sd}", up_, f, H, {"hingeLimits": LIMITS["aileron"]})
        objs.append(ail)
        objs.append(node(f"{lvl}_airbrake_{sd}", lo_, ail, H, {"hingeLimits": LIMITS["airbrake"]}))
        for nm, ys in ((f"flap_{sd}", [2.85, 3.59, 4.78, 5.90]), (f"flap_{sd}_inner", [0.75, 1.63, 2.35])):
            pf = Part(); surface_loft(pf, ys, 0.75, 1.0, "skin", nw, mirror=m)
            objs.append(node(f"{lvl}_{nm}", pf, f, hinge(ys, 0.75, m), {"hingeLimits": LIMITS["flap"]}))
        # the elevator: the tailplane's straight hinge, at 62 % of its chord
        pe = Part()
        tc = lambda y: 0.11
        surface_loft(pe, [0.5, 2.75], 0.62, 1.0, "skin", 6 if detail else 3, mirror=m, tc_of=tc, le_of=lambda y: TAIL_LE, te_of=lambda y: TAIL_TE, z_of=lambda y: TAIL_Z, camber=0.0)
        hz = Vector(P(m * 0.5, TAIL_LE + 0.62 * (TAIL_TE - TAIL_LE), TAIL_Z))
        objs.append(node(f"{lvl}_elevator_{sd}", pe, f, frame(hz, (1, 0, 0)), {"hingeLimits": LIMITS["elevator"]}))
        # the rudder: the fin's aft 30 % between 0.95 and 3.36 m, its hinge pointing down (positive: trailing edge left)
        pr = Part(); fin(pr, m, 6 if detail else 3, 0.70, 1.0, [0.95, 2.13, 3.36])
        lt, tt = fin_le_te(3.36); lb, tb = fin_le_te(0.95)
        top = Vector(P(m * FIN_Y, lt + 0.70 * (tt - lt), 3.36)); bot = Vector(P(m * FIN_Y, lb + 0.70 * (tb - lb), 0.95))
        objs.append(node(f"{lvl}_rudder_{sd}", pr, f, frame(top, bot - top), {"hingeLimits": LIMITS["rudder"]}))
        # the fan face
        objs.append(node(f"{lvl}_fan_{sd}", fan(22, detail), f, Matrix.Translation(P(m * NACELLE[0], FAN_ST, NACELLE[1])), built_local=True))
        # the main gear: the leg about its pivot (rest: down), the door on the pod's outer edge (rest: open)
        Mg = frame(Vector(P(m * POD_Y, MAIN_PIVOT[0], MAIN_PIVOT[1])), (1, 0, 0))
        objs.append(node(f"{lvl}_gear_{sd}", gear_leg("main", detail), f, Mg, {"hingeLimits": LIMITS["gear_main"]}, built_local=True))
        dp = Part()
        dp.box((0, -0.15, 0), (0.9, 0.30, 0.02), "skin")
        hd = Vector(P(m * (POD_Y + 0.15), 7.30, 0.30))
        objs.append(node(f"{lvl}_gear_{sd}_door", dp, f, frame(hd, (0, 1 if m > 0 else -1, 0), ref=(0, 0, 1)), {"hingeLimits": LIMITS["door"]}, built_local=True))
    Mn = frame(Vector(P(NOSE_Y, NOSE_PIVOT[0], NOSE_PIVOT[1])), (1, 0, 0))
    objs.append(node(f"{lvl}_gear_nose", gear_leg("nose", detail), f, Mn, {"hingeLimits": LIMITS["gear_nose"]}, built_local=True))
    dn = Part(); dn.box((0, -0.17, 0), (1.4, 0.34, 0.02), "skin")
    objs.append(node(f"{lvl}_gear_nose_door", dn, f, frame(Vector(P(NOSE_Y + 0.17, 3.30, 0.46)), (0, 1, 0), ref=(0, 0, 1)), {"hingeLimits": LIMITS["door"]}, built_local=True))
    # the gun, its muzzle and the flash
    g = node(f"{lvl}_gun", gun_part(detail), f, Matrix.Translation(P(GUN[0], 0.62, GUN[1])), {"weapon": "gau8"}, built_local=True)
    objs.append(g)
    mz = empty(f"{lvl}_muzzle", g, Matrix.Translation(P(GUN[0], 0.0, GUN[1])))
    objs.append(node(f"{lvl}_muzzle_flash", flash_part(), mz, Matrix.Translation(P(GUN[0], 0.0, GUN[1])), built_local=True))
    # the stores, each at its station under its pylon (or rail)
    for nm, kind, st_, wpn, rnd in STORES:
        zb, stc = pylon_bottom(st_)
        r = {"agm65": 0.1525, "mk20": 0.1675, "ecm": 0.17}[kind]
        zc = zb - r - (0.18 if kind == "agm65" else 0.0)
        ex = {"station": st_}
        if wpn:
            ex.update({"weapon": wpn, "round": rnd})
        objs.append(node(f"{lvl}_{nm}", store(kind, detail), f, Matrix.Translation(P(STATIONS[st_], stc, zc)), ex, built_local=True))
    LEVELS[lvl] = (e, objs)
root = bpy.data.objects.new(NAME, None); col.objects.link(root)
for lvl, (e, objs) in LEVELS.items():
    e.parent = root
tris = {lvl: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs if o.type == "MESH" and "flash" not in o.name)
        for lvl, (e, objs) in LEVELS.items()}
print("triangles", tris)
if os.environ.get("A10_GEOMETRY_ONLY"):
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


FLASH = [o for lvl in LEVELS.values() for o in lvl[1] if "muzzle_flash" in o.name]
for lvl, (e, objs) in LEVELS.items():
    unwrap([o for o in objs if o.type == "MESH" and o not in FLASH], REGIONS[lvl])




# ---------------------------------------------------------------- round 2: the detail computed per texel
# Each texel's place, normal and part are baked first (a probe material), then the panel map, the fasteners, the
# markings of 1985, the stains and the wear are worked out for it here and handed to the paint as two images:
# MAP_H the height (0.5 the skin, lower in the panel lines, higher on the rivets and the tyres' ribs) and MAP_M
# (R the black markings, G oil and gun gas, B worn paint and bare metal).
PART = {"fuselage": 1, "aileron": 2, "airbrake": 3, "flap": 4, "elevator": 5, "rudder": 6, "fan": 7, "gear": 8,
        "door": 9, "gun": 10, "store": 11, "flash": 12}
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        base = o.name.split("_", 1)[1] if "_" in o.name else o.name
        key = next((k for k in ("airbrake", "aileron", "flap", "elevator", "rudder", "fan", "door", "gear", "gun",
                                "agm65", "mk20", "ecm", "flash") if k in base), "fuselage")
        o.pass_index = {"agm65": 11, "mk20": 11, "ecm": 11}.get(key, PART.get(key, 1))
        if key == "gear" and "door" in base:
            o.pass_index = PART["door"]


def probe_material(ki):
    m = bpy.data.materials.new(f"probe_{ki}"); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links.new
    em = N.new("ShaderNodeEmission"); em.name = "probe_em"
    L(em.outputs[0], N["Material Output"].inputs["Surface"])
    geo = N.new("ShaderNodeNewGeometry"); geo.name = "probe_geo"
    info = N.new("ShaderNodeObjectInfo"); info.name = "probe_info"
    comb = N.new("ShaderNodeCombineXYZ"); comb.name = "probe_id"
    div = N.new("ShaderNodeMath"); div.operation = "DIVIDE"; div.inputs[1].default_value = 32.0
    L(info.outputs["Object Index"], div.inputs[0]); L(div.outputs[0], comb.inputs[0])
    comb.inputs[1].default_value = ki / 32.0
    return m


PROBE = [probe_material(i) for i in range(len(KINDS))]
SAVED = {}
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        if o.type == "MESH":
            for m in PROBE:                                           # one slot a kind, the faces' indices kept
                o.data.materials.append(m)


def probe(what):
    for m in PROBE:
        N, L = m.node_tree.nodes, m.node_tree.links.new
        src = {"pos": N["probe_geo"].outputs["Position"], "nrm": N["probe_geo"].outputs["Normal"], "oid": N["probe_id"].outputs[0]}[what]
        L(src, N["probe_em"].inputs["Color"])


MATS = PROBE


def target(name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for m in MATS:
        n_ = m.node_tree.nodes.get("bake_target") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n_.name = "bake_target"; n_.image = im
        m.node_tree.nodes.active = n_
    IMGS[name] = im


IMGS = {}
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
sc.render.bake.margin = 6
sc.render.bake.margin_type = "EXTEND"


def bake(kind, name, colour, samples, **kw):
    target(name, colour)
    sc.cycles.samples = samples
    first = True
    for lvl, (e, objs) in LEVELS.items():
        for l2, (e2, o2) in LEVELS.items():
            for o in o2:
                o.hide_render = l2 != lvl or o in FLASH
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action="DESELECT")
        sel = [o for o in objs if o.type == "MESH" and o not in FLASH]
        for o in sel:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]; o.data.uv_layers["UVMap"].active_render = True
        bpy.context.view_layer.objects.active = sel[0]
        bpy.ops.object.bake(type=kind, margin=6 if name not in ("pos", "nrm", "oid") else 0, use_clear=first, **kw)
        first = False
    print("baked", name)


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


for what in ("pos", "nrm", "oid"):
    probe(what)
    bake("EMIT", what, False, 1)
POS, NRM, OID = px(IMGS["pos"])[..., :3], px(IMGS["nrm"])[..., :3], px(IMGS["oid"])[..., :3]
PID = np.rint(OID[..., 0] * 32).astype(np.int32)
KID = np.rint(OID[..., 1] * 32).astype(np.int32)
VALID = PID > 0
ST = REF_ST - POS[..., 1]                                             # stations aft of the muzzle
ZD = POS[..., 2] + REF_Z                                              # heights over the drawing's datum
XS = POS[..., 0]
AX = np.abs(XS)
NX, NY, NZ = NRM[..., 0], NRM[..., 1], NRM[..., 2]
K = {k: i for i, k in enumerate(KINDS)}
SKIN = VALID & (KID == K["skin"])


def near(v, c, w):
    return np.abs(v - c) < w


def any_near(v, cs, w):
    out = np.zeros(v.shape, bool)
    for c in cs:
        out |= np.abs(v - c) < w
    return out


def rivets_along(along, line_mask, pitch=0.035, dot=0.006):
    """Fastener heads along a line: every `pitch` metres along it."""
    f = np.abs(((along / pitch) % 1.0) - 0.5) * pitch
    return line_mask & (f < dot)


W_LINE, W_RIV = 0.0035, 0.012
LE = np.vectorize(wing_le)(XS); TE = np.vectorize(wing_te)(XS); WZ = np.vectorize(wing_z)(XS)
CHORD = np.maximum(TE - LE, 0.1); CF = (ST - LE) / CHORD                # the chord fraction on the wing
NAC_D = np.sqrt((AX - NACELLE[0]) ** 2 + (ZD - NACELLE[1]) ** 2)
R_NAC = VALID & (NAC_D < 0.9) & (ST > 9.5) & (ST < 13.4)
R_POD = VALID & (np.abs(AX - POD_Y) < 0.42) & (ZD < 1.05) & (ST > 5.7) & (ST < 9.95)
R_FIN = VALID & (np.abs(AX - FIN_Y) < 0.16) & (ST > 13.8)
R_TAIL = VALID & (ST > 13.9) & (np.abs(ZD - TAIL_Z) < 0.16) & (AX < 3.0) & ~R_FIN
R_WING = VALID & (AX > 0.72) & (np.abs(ZD - WZ) < 0.32) & (ST > LE - 0.05) & (ST < TE + 0.05) & ~R_NAC & ~R_POD & (PID == 1)
R_FUS = VALID & (PID == 1) & ~R_WING & ~R_NAC & ~R_POD & ~R_FIN & ~R_TAIL & (AX < 0.78)

H = np.full((SIZE, SIZE), 0.5, np.float32)
lines = np.zeros((SIZE, SIZE), bool); riv = np.zeros((SIZE, SIZE), bool)
# the fuselage: its frames, its longerons, the panels a crew opens (gun bay, avionics, the ladder, the refuelling door)
FRAMES = [0.85, 1.6, 2.05, 5.2, 5.95, 6.85, 7.7, 8.6, 9.6, 10.45, 11.3, 12.2, 13.1, 14.0, 14.9, 15.7]
LONG = [0.66, 1.55, 2.02]
fl = R_FUS & any_near(ST, FRAMES, W_LINE); ll = R_FUS & any_near(ZD, LONG, W_LINE) & (ST > 1.6)
lines |= fl | ll
riv |= rivets_along(ZD + XS, R_FUS & any_near(ST, FRAMES, W_RIV) & ~fl) | rivets_along(ST, R_FUS & any_near(ZD, LONG, W_RIV) & ~ll & (ST > 1.6))
PANELS = [(3.35, 5.15, 0.55, 1.12), (3.70, 4.55, 1.30, 1.90), (6.00, 6.70, 1.25, 1.95), (10.6, 11.6, 1.05, 1.60),
          (12.4, 13.0, 0.95, 1.45), (1.05, 1.60, 0.95, 1.40)]


def rect_lines(region, a_, b_, r):
    s0, s1, z0, z1 = r
    inside = (a_ > s0 - W_LINE) & (a_ < s1 + W_LINE) & (b_ > z0 - W_LINE) & (b_ < z1 + W_LINE)
    edge = inside & (near(a_, s0, W_LINE) | near(a_, s1, W_LINE) | near(b_, z0, W_LINE) | near(b_, z1, W_LINE))
    ring = inside & (near(a_, s0 + 0.02, 0.006) | near(a_, s1 - 0.02, 0.006) | near(b_, z0 + 0.02, 0.006) | near(b_, z1 - 0.02, 0.006))
    return region & edge, region & rivets_along(a_ + b_, ring, 0.05, 0.006)


SIDES = R_FUS & (np.abs(NX) > 0.45)
for r in PANELS:
    e_, r_ = rect_lines(SIDES, ST, ZD, r); lines |= e_; riv |= r_
# the wings: the front and rear spars, the ribs between them, access panels underneath
SPARS = [0.12, 0.70]
ws = R_WING & np.any([np.abs(CF - c) * CHORD < W_LINE for c in SPARS], axis=0)
RIBS = list(np.arange(1.0, 8.6, 0.55))
wr = R_WING & any_near(AX, RIBS, W_LINE) & (CF > 0.12) & (CF < 0.70)
lines |= ws | wr
riv |= rivets_along(AX, R_WING & np.any([np.abs(CF - c) * CHORD < W_RIV for c in SPARS], axis=0) & ~ws)
riv |= rivets_along(ST, R_WING & any_near(AX, RIBS, W_RIV) & ~wr & (CF > 0.12) & (CF < 0.70))
under = R_WING & (NZ < -0.3)
for x0 in (1.3, 3.25, 4.35, 5.45, 6.55, 7.65):
    e_, r_ = rect_lines(under, AX, CF, (x0, x0 + 0.40, 0.25, 0.48)); lines |= e_; riv |= r_
# the engines: the cowl's joints round, the split along the top and bottom
nac_ang = np.arctan2(ZD - NACELLE[1], AX - NACELLE[0])
nl = R_NAC & (any_near(ST, [9.85, 10.9, 12.0, 12.75], W_LINE) | (np.abs(np.abs(nac_ang) - math.pi / 2) * NAC_D < W_LINE))
lines |= nl
riv |= rivets_along(nac_ang * NAC_D, R_NAC & any_near(ST, [9.85, 10.9, 12.0], W_RIV) & ~nl)
# the tail and the fins: spars and ribs
tl = (R_TAIL & (any_near(ST, [14.3, 15.2], W_LINE) | any_near(AX, [0.9, 1.5, 2.1, 2.7], W_LINE))) | \
     (R_FIN & (any_near(ST, [14.25, 15.15], W_LINE) | any_near(ZD, [1.2, 1.8, 2.4, 3.0], W_LINE)))
lines |= tl
# the moving surfaces: their ribs
cs = VALID & np.isin(PID, [2, 3, 4, 5]) & any_near(AX, list(np.arange(0.7, 8.6, 0.42)), W_LINE)
cs |= VALID & (PID == 6) & any_near(ZD, list(np.arange(1.0, 3.3, 0.4)), W_LINE)
lines |= cs
H[lines] = 0.18
H[riv & ~lines] = 0.62
# the tyres: circumferential ribs; the hubs: their bolt circles; the main legs' chrome where the oleo slides
TYRE = VALID & (KID == K["rubber"]) & (PID == 8)
MW = [(m * POD_Y + 0.20, REF_ST - MAIN_PIVOT[0], GROUND_Z + MAIN_WHEEL_R) for m in (-1, 1)]       # x, Blender y, height
NW = (NOSE_Y, REF_ST - NOSE_PIVOT[0], GROUND_Z + NOSE_WHEEL_R)
for cx, cy, cz in MW + [NW]:
    sel = TYRE & (np.abs(XS - cx) < 0.25) & (np.abs(POS[..., 1] - cy) < 0.8)
    tread = sel & (np.abs(NX) < 0.6)
    groove = tread & (np.abs(((XS - cx) / 0.045) % 1.0 - 0.5) < 0.12)
    H[groove] = 0.30
    H[tread & ~groove] = 0.56
HUB = VALID & (KID == K["wheelhub"])
SIDEWALL = []
for cx, cy, cz in MW + [NW]:
    rr = np.sqrt((POS[..., 1] - cy) ** 2 + (ZD - cz) ** 2)
    ang = np.arctan2(ZD - cz, POS[..., 1] - cy)
    bolts = HUB & (np.abs(XS - cx) < 0.25) & (np.abs(rr - 0.12) < 0.025) & (np.abs(((ang / (2 * math.pi / 10)) % 1.0) - 0.5) < 0.14)
    H[bolts] = 0.68
    H[HUB & (np.abs(XS - cx) < 0.25) & near(rr, 0.20, 0.008)] = 0.25
    rim = 0.24 if cx == NW[0] else 0.29                                # the tyre's sidewall outside the rim: black
    SIDEWALL.append(HUB & (np.abs(XS - cx) < 0.25) & (rr > rim))
M = np.zeros((SIZE, SIZE, 3), np.float32)
CHROME = VALID & (PID == 8) & (KID == K["steel"]) & (ZD > 0.08) & (ZD < 0.42)
M[..., 2] = np.where(CHROME, 1.0, 0.0)

# ---- the stains: oil from the engines running down and aft; the gun's gas over the nose's lower left


def vnoise(a_, b_, sa, sb, seed):
    """A smooth value noise of two coordinates (sa, sb metres a cell), numpy only."""
    r_ = np.random.default_rng(seed); G = r_.random((64, 64)).astype(np.float32)
    u = a_ / sa; v = b_ / sb
    i0 = np.floor(u).astype(np.int64); j0 = np.floor(v).astype(np.int64); fu = u - i0; fv = v - j0
    fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv)
    g = lambda i, j: G[i % 64, j % 64]
    return (g(i0, j0) * (1 - fu) * (1 - fv) + g(i0 + 1, j0) * fu * (1 - fv) + g(i0, j0 + 1) * (1 - fu) * fv + g(i0 + 1, j0 + 1) * fu * fv)


streaks = vnoise(ZD * 10 + XS * 3, ST, 0.35, 2.5, 11)                  # thin, long, running aft
oil = np.zeros((SIZE, SIZE), np.float32)
below_nac = VALID & (ST > 10.2) & (ST < 15.5) & (AX < 2.4) & (ZD < NACELLE[1] - 0.2) & (ZD > 0.6)
oil += np.where(below_nac, np.clip((streaks - 0.55) * 3.0, 0, 1) * np.clip(1.0 - (ST - 10.2) / 5.5, 0.2, 1), 0)
nac_bottom = R_NAC & (ZD < NACELLE[1] - 0.25)
oil += np.where(nac_bottom, np.clip((streaks - 0.45) * 2.0, 0, 1), 0)
gas = VALID & (ST < 3.2) & (ZD < 1.25) & (XS < 0.35) & np.isin(PID, [1])
gun_d = np.sqrt((XS - GUN[0]) ** 2 + (ZD - GUN[1]) ** 2)
oil += np.where(gas, np.clip(1.15 - gun_d / 0.8, 0, 1) * np.clip(1.15 - ST / 3.0, 0, 1) * (0.85 + 0.6 * vnoise(ST, ZD, 0.12, 0.08, 5)), 0)
M[..., 1] = np.clip(oil, 0, 1)

# ---- worn paint: the leading edges of the wings, the tail, the fins and the pylons; walkways by the canopy
wear = np.zeros((SIZE, SIZE), np.float32)
le_band = (R_WING & (CF < 0.03)) | (R_TAIL & (ST < TAIL_LE + 0.05)) | (R_FIN & (ST < np.vectorize(lambda z: fin_le_te(z)[0])(ZD) + 0.05))
wear += np.where(le_band & (CF < 0.03), np.clip((vnoise(AX + ZD, ST, 0.10, 0.03, 3) - 0.50) * 1.4, 0, 0.5), 0)
walk = R_WING & (NZ > 0.6) & (AX > 0.75) & (AX < 1.9) & (CF > 0.1) & (CF < 0.6)
wear += np.where(walk, np.clip((vnoise(AX, ST, 0.05, 0.05, 9) - 0.6) * 2.0, 0, 0.6), 0)
M[..., 2] = np.maximum(M[..., 2], np.clip(wear, 0, 1) * 0.85)

# ---- the markings, low visibility in black as the European I scheme carried them, from a small stencil font
GLYPHS = {  # segments on a 4 x 6 grid, (x0, y0, x1, y1), y up
    "W": [(0, 6, 0.8, 0), (0.8, 0, 2, 4), (2, 4, 3.2, 0), (3.2, 0, 4, 6)], "R": [(0, 0, 0, 6), (0, 6, 3, 6), (3, 6, 4, 5), (4, 5, 4, 4), (4, 4, 3, 3), (3, 3, 0, 3), (2, 3, 4, 0)],
    "U": [(0, 6, 0, 1), (0, 1, 1, 0), (1, 0, 3, 0), (3, 0, 4, 1), (4, 1, 4, 6)], "S": [(4, 6, 1, 6), (1, 6, 0, 5), (0, 5, 0, 4), (0, 4, 1, 3), (1, 3, 3, 3), (3, 3, 4, 2), (4, 2, 4, 1), (4, 1, 3, 0), (3, 0, 0, 0)],
    "A": [(0, 0, 2, 6), (2, 6, 4, 0), (0.8, 2.4, 3.2, 2.4)], "F": [(0, 0, 0, 6), (0, 6, 4, 6), (0, 3, 3, 3)],
    "0": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)], "1": [(1, 5, 2, 6), (2, 6, 2, 0), (1, 0, 3, 0)],
    "2": [(0, 6, 4, 6), (4, 6, 4, 3), (4, 3, 0, 3), (0, 3, 0, 0), (0, 0, 4, 0)], "6": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0), (4, 0, 4, 3), (4, 3, 0, 3)],
    "8": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0), (0, 3, 4, 3)], "9": [(4, 3, 0, 3), (0, 3, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)],
    "N": [(0, 0, 0, 6), (0, 6, 4, 0), (4, 0, 4, 6)], "O": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 0), (4, 0, 0, 0)],
    "T": [(0, 6, 4, 6), (2, 6, 2, 0)], "E": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0), (0, 3, 3, 3)], "P": [(0, 0, 0, 6), (0, 6, 4, 6), (4, 6, 4, 3), (4, 3, 0, 3)],
    "C": [(4, 6, 0, 6), (0, 6, 0, 0), (0, 0, 4, 0)], "-": [(0.5, 3, 3.5, 3)], " ": []}


def text_mask(a_, b_, text, a0, b0, height, stroke=0.16, sign=1.0):
    """Texels where `text` is written, its baseline at (a0, b0), letters `height` tall, reading along +a (sign -1:
    along -a, for the left side seen from outside)."""
    out = np.zeros(a_.shape, bool)
    s = height / 6.0; adv = 5.2 * s; w = stroke * height / 2
    pos = a0
    for ch in text:
        for x0, y0, x1, y1 in GLYPHS.get(ch, []):
            p0 = np.array([pos + sign * x0 * s, b0 + y0 * s]); p1 = np.array([pos + sign * x1 * s, b0 + y1 * s])
            d = p1 - p0; L2 = max(float(d @ d), 1e-9)
            t = np.clip(((a_ - p0[0]) * d[0] + (b_ - p0[1]) * d[1]) / L2, 0, 1)
            out |= (a_ - (p0[0] + t * d[0])) ** 2 + (b_ - (p0[1] + t * d[1])) ** 2 < w * w
        pos += sign * adv
    return out


def outline(a_, b_, poly, w):
    """Texels within w of a closed polygon's edges."""
    out = np.zeros(a_.shape, bool)
    for (x0, y0), (x1, y1) in zip(poly, poly[1:] + poly[:1]):
        dx, dy = x1 - x0, y1 - y0; L2 = max(dx * dx + dy * dy, 1e-9)
        t = np.clip(((a_ - x0) * dx + (b_ - y0) * dy) / L2, 0, 1)
        out |= (a_ - (x0 + t * dx)) ** 2 + (b_ - (y0 + t * dy)) ** 2 < w * w
    return out


def star_bar(a_, b_, ca, cb, r):
    """The national insignia in outline, as the low-visibility black one: its circle, its five-point star, its bars."""
    w = 0.035 * r
    d = np.sqrt((a_ - ca) ** 2 + (b_ - cb) ** 2)
    star = [(ca + (r if k % 2 == 0 else r * 0.382) * math.cos(math.pi / 2 + k * math.pi / 5),
             cb + (r if k % 2 == 0 else r * 0.382) * math.sin(math.pi / 2 + k * math.pi / 5)) for k in range(10)]
    bar = lambda s: [(ca + s * r * 0.93, cb + 0.33 * r), (ca + s * r * 2.0, cb + 0.33 * r), (ca + s * r * 2.0, cb - 0.33 * r), (ca + s * r * 0.93, cb - 0.33 * r)]
    return (np.abs(d - r) < w) | outline(a_, b_, star, w) | ((d > r) & (outline(a_, b_, bar(1), w) | outline(a_, b_, bar(-1), w)))


MARK = np.zeros((SIZE, SIZE), bool)
right_out = (NX > 0.45); left_out = (NX < -0.45)
# the insignia on the engines' outer sides
for m, side in ((1, right_out), (-1, left_out)):
    sel = R_NAC & side & (m * XS > NACELLE[0])
    a_ = POS[..., 1] if m > 0 else -POS[..., 1]
    MARK |= sel & star_bar(a_, ZD, (REF_ST - 11.4) * m, NACELLE[1], 0.30)
    # the fins' outer faces: the wing's code WR, the serial's year AF81 small above, the last three digits below
    fsel = R_FIN & side & (m * XS > FIN_Y - 0.02)
    a0 = (REF_ST - 15.45) * m
    MARK |= fsel & text_mask(a_, ZD, "AF81", a0, 3.12, 0.13)
    MARK |= fsel & text_mask(a_, ZD, "WR", a0, 2.45, 0.50, 0.14)
    MARK |= fsel & text_mask(a_, ZD, "962", a0, 2.08, 0.24)
    # the rescue stencil by the canopy, and NO STEP on the flaps
    MARK |= R_FUS & side & text_mask(a_, ZD, "RESCUE", (REF_ST - 4.55) * m, 1.98, 0.07)
top = NZ > 0.5; bottom = NZ < -0.5
MARK |= R_WING & top & (XS < -4.5) & star_bar(XS, POS[..., 1], -6.3, REF_ST - 8.35, 0.48)
MARK |= R_WING & top & (XS > 4.5) & text_mask(XS, POS[..., 1], "USAF", 5.2, REF_ST - 8.70, 0.55)
MARK |= R_WING & bottom & (XS > 4.5) & star_bar(XS, POS[..., 1], 6.3, REF_ST - 8.35, 0.48)
MARK |= R_WING & bottom & (XS < -4.5) & text_mask(-XS, POS[..., 1], "USAF", 5.2, REF_ST - 8.70, 0.55)
for x0 in (-5.4, -3.8, 3.2, 4.8):
    MARK |= VALID & (PID == 4) & (NZ > 0.4) & text_mask(XS, POS[..., 1], "NO STEP", x0, REF_ST - 10.15, 0.06)
M[..., 0] = np.where(MARK | np.any(SIDEWALL, axis=0), 1.0, 0.0)
print("maps: lines", int(lines.sum()), "rivets", int(riv.sum()), "marks", int(MARK.sum()), "oil", float(M[..., 1].sum()))


def to_image(name, arr):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=True, float_buffer=False)
    im.colorspace_settings.name = "Non-Color"
    rgba = np.ones((SIZE, SIZE, 4), np.float32)
    if arr.ndim == 2:
        rgba[..., 0] = rgba[..., 1] = rgba[..., 2] = arr
    else:
        rgba[..., :3] = arr
    im.pixels.foreach_set(rgba.ravel())
    im.pack()
    return im


MAP_H = to_image("map_h", H)
MAP_M = to_image("map_m", M)

# ---- the scheme's pattern (European I): the painting guide's views (paint/pattern.json, assets/aircraft/tools/
# pattern_maps.py), each laid on the faces looking its way: a texel takes the view it faces most squarely, where that
# view's map has paint (the fins' inner faces their own views first). Each view is fitted to the aircraft's own extent
# on each axis (the guide's views are not to one scale). MAP_P: R FS 34102, G FS 34092, B FS 36081.
PAT_DIR = os.path.join(OUT, "paint")
FIN_X0, FIN_X1 = FIN_Y - 0.25, FIN_Y + 0.25
Y_NOSE, Y_TAIL = REF_ST - 0.0, REF_ST - 16.26                       # the muzzle, the tail's end
Z_LOW, Z_TOP = GROUND_Z - REF_Z, FIN[-1][0] - REF_Z                    # the wheels' bottom (gear down), the fins' tops
HALF_SPAN = 17.53 / 2
FIN_Y0, FIN_Y1 = REF_ST - max(t for z_, l_, t in FIN), REF_ST - min(l_ for z_, l_, t in FIN)
PAT_VIEWS = [  # map, the axis across it (left to right) and up it (bottom to top) as (sign, axis), their extents, facing, where
    ("left", (1, 1), (1, 2), (-Y_NOSE, -Y_TAIL), (Z_LOW, Z_TOP), (-1, 0, 0), None, 0.0),
    ("right", (1, 1), (1, 2), (Y_TAIL, Y_NOSE), (Z_LOW, Z_TOP), (1, 0, 0), None, 0.0),
    ("top", (-1, 0), (-1, 1), (-HALF_SPAN, HALF_SPAN), (-Y_NOSE, -Y_TAIL), (0, 0, 1), None, 0.0),
    ("bottom", (-1, 0), (1, 1), (-HALF_SPAN, HALF_SPAN), (Y_TAIL, Y_NOSE), (0, 0, -1), None, 0.0),
    ("finInL", (1, 1), (1, 2), (FIN_Y0, FIN_Y1), (FIN[0][0] - REF_Z, Z_TOP), (1, 0, 0), (-FIN_X1, -FIN_X0), 0.5),
    ("finInR", (-1, 1), (1, 2), (-FIN_Y1, -FIN_Y0), (FIN[0][0] - REF_Z, Z_TOP), (-1, 0, 0), (FIN_X0, FIN_X1), 0.5)]
PAT = np.zeros((SIZE, SIZE, 3), np.float32)
if os.path.isdir(PAT_DIR):
    def load_map(path):                                               # (Blender's own image reader: rows bottom up)
        im_ = bpy.data.images.load(path); im_.colorspace_settings.name = "Non-Color"
        w0, h0 = im_.size; a_ = np.zeros(w0 * h0 * 4, np.float32); im_.pixels.foreach_get(a_)
        return a_.reshape(h0, w0, 4)[::-1] * 255.0
    PAL = np.array([[89, 91, 70], [69, 86, 79], [76, 79, 80]], np.float32)   # the maps' own colours (pattern.json)
    best = np.full((SIZE, SIZE), -9.0, np.float32); lab = np.full((SIZE, SIZE), -1, np.int64)
    for nm, (sa, ia), (sb, ib), (a0, a1), (b0, b1), fac, xr, prio in PAT_VIEWS:
        mp = load_map(os.path.join(PAT_DIR, f"a10_{nm}.png"))
        Hm, Wm = mp.shape[:2]
        ml = ((mp[..., None, :3] - PAL[None, None]) ** 2).sum(-1).argmin(-1)
        av, bv = sa * POS[..., ia], sb * POS[..., ib]
        u = ((av - a0) / (a1 - a0) * Wm).astype(np.int64); w_ = ((b1 - bv) / (b1 - b0) * Hm).astype(np.int64)
        ok = SKIN & (u >= 0) & (u < Wm) & (w_ >= 0) & (w_ < Hm)
        if xr is not None:
            ok &= (XS >= xr[0]) & (XS <= xr[1])
        uc, wc = np.clip(u, 0, Wm - 1), np.clip(w_, 0, Hm - 1)
        ok &= mp[wc, uc, 3] > 127
        sc_ = NX * fac[0] + NY * fac[1] + NZ * fac[2] + prio
        take = ok & (sc_ > best)
        best[take] = sc_[take]; lab[take] = ml[wc, uc][take]
    lab[SKIN & (lab < 0)] = 0                                         # (nothing faces a map: the medium green)
    for k in range(3):
        PAT[..., k] = (lab == k)
    print("pattern:", {n: int((lab == k).sum()) for k, n in enumerate(("FS34102", "FS34092", "FS36081"))})
else:
    PAT[..., 0] = 1.0
MAP_P = to_image("map_p", PAT)
if os.environ.get("A10_MAPS_DEBUG"):
    for im in (MAP_H, MAP_M, MAP_P):
        im.filepath_raw = os.path.join(OUT, im.name + ".png"); im.file_format = "PNG"; im.save()

# ---------------------------------------------------------------- the bake's materials: 1985, the European I scheme
def lin(c):
    f = lambda v: (v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return tuple(f(x / 255) for x in c) + (1.0,)


GREEN_DARK = (44, 58, 49)       # FS 34092, the scheme's dark green  } as the 1985 photos read under the game's light:
GREEN = (66, 83, 60)            # FS 34102, its medium green          } greener and cooler than the painting guide's
GREY = (60, 66, 63)             # FS 36081, its dark grey             } swatches (refs/PAINT.md)
FLAT = {"intake": ((16, 16, 16), 0.85, 0.0), "fanblade": ((118, 118, 122), 0.35, 0.9), "hub": ((34, 34, 34), 0.6, 0.3),
        "steel": ((160, 160, 155), 0.5, 0.2), "rubber": ((24, 24, 24), 0.92, 0.0), "wheelhub": ((150, 150, 146), 0.5, 0.2),
        "black": ((14, 14, 14), 0.7, 0.0), "well": ((64, 68, 60), 0.75, 0.0), "store_od": ((72, 72, 48), 0.6, 0.0),
        "seeker": ((20, 22, 26), 0.2, 0.0), "band_yellow": ((196, 158, 40), 0.6, 0.0), "store_grey": ((62, 70, 58), 0.65, 0.0),
        "exhaust": ((44, 41, 38), 0.55, 0.6), "flash": ((255, 220, 160), 1.0, 0.0), "glass": ((20, 25, 31), 0.05, 0.0),
        "seat": ((42, 43, 44), 0.7, 0.0), "suit": ((86, 92, 62), 0.85, 0.0), "vest": ((120, 104, 52), 0.8, 0.0),
        "harness": ((132, 124, 98), 0.8, 0.0), "helmet": ((196, 198, 194), 0.35, 0.0), "visor": ((16, 18, 22), 0.08, 0.0),
        "mask": ((78, 84, 74), 0.6, 0.0), "hud": ((70, 110, 100), 0.1, 0.0)}
METAL_OUT, DAMAGE_OUT = {}, {}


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

    geo = nd("ShaderNodeNewGeometry")
    sep = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Position"], sep.inputs[0])
    sepn = nd("ShaderNodeSeparateXYZ"); L(geo.outputs["Normal"], sepn.inputs[0])
    X, Y, Z, nz = sep.outputs[0], sep.outputs[1], sep.outputs[2], sepn.outputs[2]

    def noise(scale, stretch=(1, 1, 1), detail_=3.0, offset=(0, 0, 0)):
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = stretch
        mp.inputs["Location"].default_value = offset
        n_ = nd("ShaderNodeTexNoise"); n_.inputs["Scale"].default_value = scale; n_.inputs["Detail"].default_value = detail_
        L(mp.outputs[0], n_.inputs["Vector"])
        return n_.outputs["Fac"]

    def grid_line(coord, spacing, width):
        """1 on a line every `spacing` metres along a coordinate, `width` wide."""
        f = mth("FRACT", mth("ADD", mth("DIVIDE", coord, spacing), 0.5))
        d = mth("MULTIPLY", mth("ABSOLUTE", mth("SUBTRACT", f, 0.5)), spacing)
        return ramp(d, width, width * 0.4)

    def gauss(a_, c, w):
        return mth("EXPONENT", mth("MULTIPLY", mth("POWER", mth("DIVIDE", mth("SUBTRACT", a_, c), w), 2.0), -1.0))

    nrm = None
    if kind == "skin":
        # the scheme: the European I's three colours as the painting guide lays them (MAP_P)
        uvp = nd("ShaderNodeUVMap", uv_map="UVMap")                    # the pattern's map (MAP_P), R G B one colour each
        tp = nd("ShaderNodeTexImage"); tp.image = MAP_P; L(uvp.outputs[0], tp.inputs[0])
        sp = nd("ShaderNodeSeparateColor"); L(tp.outputs["Color"], sp.inputs[0])
        col_ = mix(lin(GREEN), lin(GREEN_DARK), sp.outputs[1])
        col_ = mix(col_, lin(GREY), sp.outputs[2])
        # the paint's grain (its fading on the tops left out: it read light and mottled against the photos, 2026-11-30)
        grain = noise(60.0, detail_=6.0)
        col_ = mix(col_, mix(col_, (0, 0, 0, 1), 0.10), ramp(grain, 0.45, 0.7))
        # the computed detail: the panel map and its fasteners (height), the markings, oil and gun gas, worn paint
        uvm = nd("ShaderNodeUVMap", uv_map="UVMap")
        th = nd("ShaderNodeTexImage"); th.image = MAP_H; L(uvm.outputs[0], th.inputs[0])
        tm = nd("ShaderNodeTexImage"); tm.image = MAP_M; L(uvm.outputs[0], tm.inputs[0])
        sm = nd("ShaderNodeSeparateColor"); L(tm.outputs["Color"], sm.inputs[0])
        hgt = th.outputs["Color"]
        hsep = nd("ShaderNodeSeparateColor"); L(hgt, hsep.inputs[0]); hv = hsep.outputs[0]
        col_ = mix(col_, mix(col_, (0, 0, 0, 1), 0.6), ramp(hv, 0.42, 0.22))
        col_ = mix(col_, mix(col_, (1, 1, 1, 1), 0.10), ramp(hv, 0.55, 0.62))
        bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.7; bump.inputs["Distance"].default_value = 0.004
        L(hv, bump.inputs["Height"]); nrm = bump.outputs[0]
        MK, OIL, WEAR = sm.outputs[0], sm.outputs[1], sm.outputs[2]
        # grime: streaks running aft and down the sides, the exhaust's soot over the tail, the gun's smoke on the nose
        streak = mth("MULTIPLY", ramp(noise(2.5, (1, 0.2, 6)), 0.55, 0.85), 0.15)
        col_ = mix(col_, lin((34, 36, 32)), streak)
        for side in (-1, 1):
            soot = mth("MULTIPLY", mth("MULTIPLY", gauss(X, side * NACELLE[0], 0.55), gauss(Z, NACELLE[1] - REF_Z, 0.5)),
                       ramp(Y, REF_ST - 12.9, REF_ST - 14.5))
            col_ = mix(col_, lin((22, 21, 20)), mth("MULTIPLY", soot, mth("ADD", 0.45, mth("MULTIPLY", noise(5.0), 0.4))))
        col_ = mix(col_, lin((20, 19, 17)), mth("MULTIPLY", OIL, 0.80))                        # oil and gun gas
        col_ = mix(col_, lin((88, 90, 84)), mth("MULTIPLY", ramp(WEAR, 0.05, 0.5), 0.45))     # worn paint, scuffed
        bare = mth("MULTIPLY", ramp(WEAR, 0.70, 0.90), 0.4)
        col_ = mix(col_, lin((98, 100, 100)), bare)                                          # and a little bare metal
        col_ = mix(col_, lin((17, 17, 16)), mth("MULTIPLY", MK, 0.92))                         # the markings
        rough = mix(mix(mth("ADD", 0.62, mth("MULTIPLY", grain, 0.15)), 0.42, mth("MULTIPLY", OIL, 0.6)), 0.35, bare)
        metal = mth("MULTIPLY", bare, 0.35)
    elif kind == "canopy":
        # painted panes (no glass material): dark, a cool sheen along the top, the frames in the scheme's grey
        sheen = ramp(nz, 0.3, 1.0)
        col_ = mix(lin((20, 25, 31)), lin((58, 68, 78)), mth("MULTIPLY", sheen, 0.55))
        strip = mth("MULTIPLY", gauss(mth("ADD", Y, mth("MULTIPLY", Z, 1.3)), REF_ST - 3.25 + 1.3 * (2.45 - REF_Z), 0.16), ramp(nz, 0.0, 0.5))
        col_ = mix(col_, lin((150, 162, 172)), mth("MULTIPLY", strip, 0.55))
        frame_ = mth("MAXIMUM", gauss(Y, REF_ST - 2.48, 0.025), ramp(Z, 2.12 - REF_Z + 0.07, 2.12 - REF_Z + 0.04))
        frame_ = mth("MAXIMUM", frame_, gauss(Y, REF_ST - 5.05, 0.05))
        col_ = mix(col_, lin(GREY), ramp(frame_, 0.3, 0.6))
        rough = mix(0.18, 0.6, ramp(frame_, 0.3, 0.6)); metal = 0.0
    else:
        c, r_, mt = FLAT[kind]
        col_ = lin(c); rough = r_; metal = mt
        if kind in ("rubber", "wheelhub", "steel"):
            uvm = nd("ShaderNodeUVMap", uv_map="UVMap")
            th = nd("ShaderNodeTexImage"); th.image = MAP_H; L(uvm.outputs[0], th.inputs[0])
            hs = nd("ShaderNodeSeparateColor"); L(th.outputs["Color"], hs.inputs[0])
            bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.8; bump.inputs["Distance"].default_value = 0.01
            L(hs.outputs[0], bump.inputs["Height"]); nrm = bump.outputs[0]
            col_ = mix(col_, mix(col_, (0, 0, 0, 1), 0.5), ramp(hs.outputs[0], 0.42, 0.25))
            if kind == "wheelhub":                                    # the tyre's sidewall round the rim
                tm = nd("ShaderNodeTexImage"); tm.image = MAP_M; L(uvm.outputs[0], tm.inputs[0])
                sm = nd("ShaderNodeSeparateColor"); L(tm.outputs["Color"], sm.inputs[0])
                col_ = mix(col_, lin((24, 24, 24)), sm.outputs[0]); rough = mix(r_, 0.9, sm.outputs[0])
            if kind == "steel":
                tm = nd("ShaderNodeTexImage"); tm.image = MAP_M; L(uvm.outputs[0], tm.inputs[0])
                sm = nd("ShaderNodeSeparateColor"); L(tm.outputs["Color"], sm.inputs[0])
                chrome = ramp(sm.outputs[2], 0.9, 1.0)
                col_ = mix(col_, lin((196, 198, 202)), chrome); rough = mix(r_, 0.15, chrome); metal = mix(mt, 0.95, chrome)
        if kind in ("store_od", "store_grey", "steel", "wheelhub", "well", "exhaust"):
            col_ = mix(col_, lin((28, 28, 26)), mth("MULTIPLY", ramp(noise(3.0, (1, 0.3, 4)), 0.55, 0.85), 0.4))
    # the local occlusion darkens the recesses
    if kind not in ("flash",):
        aon = nd("ShaderNodeAmbientOcclusion", samples=16); aon.inputs["Distance"].default_value = 0.35
        ao_ = nd("ShaderNodeMix", data_type="RGBA", blend_type="MULTIPLY")
        if isinstance(col_, tuple):
            ao_.inputs[6].default_value = col_
        else:
            L(col_, ao_.inputs[6])
        L(mth("SUBTRACT", 1.0, aon.outputs["AO"]), ao_.inputs[0]); ao_.inputs[7].default_value = (0.5, 0.5, 0.5, 1)
        col_ = ao_.outputs[2]
    for nm_, v in (("Base Color", col_), ("Roughness", rough), ("Metallic", metal)):
        if isinstance(v, (int, float, tuple)):
            bsdf.inputs[nm_].default_value = v
        else:
            L(v, bsdf.inputs[nm_])
    if nrm is not None:
        L(nrm, bsdf.inputs["Normal"])
    METAL_OUT[kind] = metal
    # the damage mask (its own bake): each channel's value is the damage level beyond which that texel shows, 1 never
    # (so a filtered edge only fringes toward the higher levels). R holes: punched in clusters, appearing at levels
    # 1, 2 or 3; G soot: spreading round them as the level rises; B scorch: the burnt core.
    vor = nd("ShaderNodeTexVoronoi"); vor.inputs["Scale"].default_value = 3.0; L(geo.outputs["Position"], vor.inputs["Vector"])
    zone = noise(0.55, detail_=2.0, offset=(5.5, 2.2, 8.8))
    lvl_ = mth("ADD", 0.30, mth("MULTIPLY", mth("ROUND", mth("MULTIPLY", ramp(noise(0.9, offset=(1, 9, 4)), 0.3, 0.7), 2.0)), 0.335))
    hole = mth("MULTIPLY", ramp(vor.outputs["Distance"], 0.10, 0.08), ramp(zone, 0.58, 0.61))
    holes = mth("SUBTRACT", 1.0, mth("MULTIPLY", hole, mth("SUBTRACT", 1.0, lvl_)))
    soot = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(zone, 0.58, 0.80), 0.70))
    scorch = mth("SUBTRACT", 1.0, mth("MULTIPLY", ramp(zone, 0.64, 0.78), 0.70))
    comb = nd("ShaderNodeCombineColor")
    for i, v in enumerate((holes, soot, scorch)):
        L(v, comb.inputs[i])
    DAMAGE_OUT[kind] = comb.outputs[0]
    return m


MATS = [material(k) for k in KINDS]
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        if o.type == "MESH":
            for i, m in enumerate(MATS):                              # in place: clearing would reset the faces' kinds
                o.data.materials[i] = m

# ---------------------------------------------------------------- the bake: one level at a time, the others out of it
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
sc.render.bake.margin = 6
sc.render.bake.margin_type = "EXTEND"
IMGS = {}


def target(name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False, float_buffer=not colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    for m in MATS:
        n_ = m.node_tree.nodes.get("bake_target") or m.node_tree.nodes.new("ShaderNodeTexImage")
        n_.name = "bake_target"; n_.image = im
        m.node_tree.nodes.active = n_
    IMGS[name] = im


def bake(kind, name, colour, samples, **kw):
    target(name, colour)
    sc.cycles.samples = samples
    first = True
    for lvl, (e, objs) in LEVELS.items():
        for l2, (e2, o2) in LEVELS.items():
            for o in o2:
                o.hide_render = l2 != lvl or o in FLASH
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action="DESELECT")
        sel = [o for o in objs if o.type == "MESH" and o not in FLASH]
        for o in sel:
            o.select_set(True)
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]; o.data.uv_layers["UVMap"].active_render = True
        bpy.context.view_layer.objects.active = sel[0]
        bpy.ops.object.bake(type=kind, margin=6, use_clear=first, **kw)
        first = False
    print("baked", name)


bake("DIFFUSE", "albedo", True, 16, pass_filter={"COLOR"})
bake("NORMAL", "normal", False, 8, normal_space="TANGENT")
bake("ROUGHNESS", "rough", False, 4)
bake("AO", "ao", False, 64)
for m in MATS:                                                         # metalness, then the damage mask, by emission
    v = METAL_OUT[m.name]
    em = m.node_tree.nodes.new("ShaderNodeEmission"); em.name = "metal_em"
    if isinstance(v, (int, float)):
        em.inputs["Color"].default_value = (v, v, v, 1)
    else:
        m.node_tree.links.new(v, em.inputs["Color"])
    m.node_tree.links.new(em.outputs[0], m.node_tree.nodes["Material Output"].inputs["Surface"])
bake("EMIT", "metal", False, 4)
for m in MATS:
    em = m.node_tree.nodes["metal_em"]
    m.node_tree.links.new(DAMAGE_OUT[m.name], em.inputs["Color"])
bake("EMIT", "damage", False, 4)
for lvl, (e, objs) in LEVELS.items():
    for o in objs:
        o.hide_render = False


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


def save_png(arr, name, colour, size=SIZE):
    im = bpy.data.images.new(name, size, size, alpha=arr.shape[-1] == 4 and colour)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()


IMGS["albedo"].filepath_raw = os.path.join(OUT, NAME + "_albedo.png"); IMGS["albedo"].file_format = "PNG"; IMGS["albedo"].save()
save_png(px(IMGS["normal"]), NAME + "_normal", False)
ao, ro, me_ = px(IMGS["ao"]), px(IMGS["rough"]), px(IMGS["metal"])
save_png(np.stack([ao[..., 0], ro[..., 0], me_[..., 0], np.ones_like(ao[..., 0])], axis=-1), NAME + "_orm", False)
dm = px(IMGS["damage"]); dm[..., 3] = 1.0
save_png(dm, NAME + "_damage", False)
# the muzzle flash's own image: a hot core and four flames, its alpha the brightness
F = 256
yy, xx = np.mgrid[0:F, 0:F].astype(np.float32) / (F - 1)
u, v = xx - 0.5, yy                                                   # v along the flash, 0 at the muzzle
core = np.exp(-((u / 0.16) ** 2 + ((v - 0.18) / 0.20) ** 2))
plume = np.exp(-(u / (0.05 + 0.25 * v)) ** 2) * np.clip(1.0 - v, 0, 1) ** 1.5
spikes = np.exp(-(u / 0.02) ** 2) * np.clip(1.0 - v * 1.2, 0, 1) * 0.6
I = np.clip(core + plume * 0.8 + spikes, 0, 1)
fl = np.stack([np.clip(I * 1.0 + 0.2 * I, 0, 1), np.clip(I * 0.82, 0, 1), np.clip(I * 0.45, 0, 1), I], -1)[::-1]
save_png(fl, NAME + "_flash", True, F)


# ---------------------------------------------------------------- export: three materials (the aircraft, the flash, the glass), the images beside the GLB
ALL = [o for lvl in LEVELS.values() for o in lvl[1] if o.type == "MESH"]
for o in ALL:
    o.data.uv_layers.remove(o.data.uv_layers["detail"])
    o.data.attributes.remove(o.data.attributes["fixed"])
    o.data.materials.clear()
SIZE_M = {"length": 16.26, "span": 17.53, "height": 4.47}
root["size"] = SIZE_M
root["groundY"] = round(GROUND_Z - REF_Z, 3)
root["about"] = ("HOG (an A-10A of 1985 in the European I scheme), a video game asset. Levels near, middle and far under the "
                 "root, the same pivots in each. Hinged nodes turn about their own +X, positive trailing edge down (the "
                 "rudders: trailing edge left), within extras.hingeLimits (degrees); the gear and its doors rest down and "
                 "open, the other limit up and shut. Stores carry extras.station and, the game's weapons, extras.weapon "
                 "and extras.round. groundY: the wheels' bottom with the gear down. Layout and damage mask: a10.json.")
GLB = os.path.join(OUT, NAME + ".glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True,
                          export_attributes=False)
DAMAGE = {"texture": 3, "channels": {"R": "holes", "G": "soot", "B": "scorch"}, "levels": [0.33, 0.66, 1.0],
          "rule": "a texel's channel shows at damage level d (0 to 1) when d > its value; 1 never shows (levels 1, 2, 3 are d = 0.33, 0.66, 1.0)"}


def finish(path):
    """The aircraft's material on every primitive but the flash's, its images named beside the GLB; the level
    prefixes off the node names."""
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": NAME + s + ".png"} for s in ("_albedo", "_normal", "_orm", "_damage", "_flash")]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(5)]
    g["materials"] = [{"name": NAME, "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                       "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "extras": {"damage": DAMAGE}},
                      {"name": NAME + "_muzzle_flash", "pbrMetallicRoughness": {"baseColorFactor": [0, 0, 0, 1], "metallicFactor": 0,
                       "roughnessFactor": 1, "baseColorTexture": {"index": 4}}, "emissiveTexture": {"index": 4},
                       "emissiveFactor": [1, 1, 1], "alphaMode": "BLEND", "doubleSided": True},
                      {"name": NAME + "_glass", "pbrMetallicRoughness": {"baseColorFactor": [0.08, 0.11, 0.15, 0.45],
                       "metallicFactor": 0.0, "roughnessFactor": 0.04}, "alphaMode": "BLEND", "doubleSided": True}]
    for m in g["meshes"]:
        for p in m["primitives"]:
            nm_ = m.get("name", "")
            p["material"] = 1 if "muzzle_flash" in nm_ else (2 if nm_.endswith("_canopy") else 0)
    for nd_ in g["nodes"]:
        for lvl in ("near_", "middle_", "far_"):
            if nd_.get("name", "").startswith(lvl):
                nd_["name"] = nd_["name"][len(lvl):]
        if nd_.get("name") == "muzzle_flash":
            nd_.setdefault("extras", {})["hiddenByDefault"] = True
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
gl_uv = lambda r: [round(r[0] / SIZE, 6), round(r[1] / SIZE, 6), round((r[0] + r[2]) / SIZE, 6), round((r[1] + r[3]) / SIZE, 6)]
layout = {
    "about": "HOG's texture layout (a video game asset). uv as glTF reads it, from the image's top-left: [u0, v0, u1, v1]; "
             "px the same in texels [x, y, width, height] of the 2048 set.",
    "size": SIZE_M, "triangles": tris,
    "regions": {k: {"px": list(v), "uv": gl_uv(v), "what": "this level's own faces, packed"} for k, v in REGIONS.items()},
    "damage": dict(DAMAGE, image=NAME + "_damage.png", about="The damage mask on the same layout (linear). Holes may cut "
                   "through by alpha test at near; elsewhere draw them dark. Soot and scorch darken the paint."),
    "flash": {"image": NAME + "_flash.png", "about": "muzzle_flash (under muzzle, under gun): two crossed quads with their own "
              "material, emissive, blended, double sided, hidden by default; its v runs from the muzzle forward."},
    "nodes": {
        "canopy": "the canopy's glass alone (near and middle), on its own blended material a10_glass; the cockpit and "
                  "the pilot under it are the fuselage's (the far level's canopy is painted)",
        "fuselage": "everything fixed: the fuselage, the cockpit and pilot, the wings and tail ahead of their hinges, the "
                    "engines, the gear pods, the eleven pylons and the AGM-65's rails",
        "aileron_L/R, airbrake_L/R": "the split ailerons: aileron the upper half, airbrake (its child) the lower; together "
                                     "they roll, apart they brake (aileron negative, airbrake positive)",
        "flap_L/R, flap_L_inner/R_inner": "the outer and inner flaps",
        "elevator_L/R, rudder_L/R": "the tail's surfaces",
        "fan_L/R": "the fans, spinning about their own +Z",
        "gear_nose, gear_L, gear_R; gear_nose_door, gear_L_door, gear_R_door": "the legs (rest down, retracting forward) and "
                                                                               "the doors (rest open)",
        "gun > muzzle > muzzle_flash": "the GAU-8's barrels (extras.weapon gau8), spinning about the gun's own +Z",
        "agm65_1, agm65_2": "AGM-65 on stations 3 and 9 (extras.round 1 and 2)",
        "mk20_1..mk20_4": "Mk 20 on stations 4, 5, 7 and 8 (extras.round 1: all go together)",
        "ecm_pod": "an ECM pod on station 1 (not a weapon)",
    },
}
with open(os.path.join(OUT, NAME + ".json"), "w", encoding="utf-8", newline="\n") as f:
    json.dump(layout, f, indent=1); f.write("\n")
print("triangles", tris)
