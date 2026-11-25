"""The strike game's T-72 (a video game: the Soviet tank of 1985 round Geisa), a new model in the hi-fi look: two levels
(near, middle), the turret and the gun their own nodes, one physically based texture set baked from procedural worn
field paint. Blender, headless:

    python assets/vehicles/t72/tools/detail_maps.py <tmp>
    blender -b --factory-startup -P assets/vehicles/t72/tools/build_t72.py -- <CC0 folder> <tmp> assets/vehicles/t72

Axes as glTF reads them: +Y up, forward -Z, +X the tank's right; the origin on the ground under the hull's middle.
In Blender (Z up) that is forward +Y. Measures in metres; where each comes from is in README.md and sources.json.
"""
import bpy, bmesh, math, os, sys, json, struct
import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
CC0, DET, OUT = a[0], a[1], a[2]
SIZE = 2048                     # the texture set
NEAR_V = 0.24                   # the atlas: near's islands above v = NEAR_V, middle's below

# ---------------------------------------------------------------- measures (README.md, sources.json)
HULL_L = 6.95                   # hull length, the T-72A's published figure
YF, YR = HULL_L / 2, -HULL_L / 2
W_TRACKS = 3.37                 # width over the tracks
TRACK_W = 0.58                  # track width
TRACK_X = W_TRACKS / 2 - TRACK_W / 2        # the track's centre line, 1.395
HULL_X = TRACK_X - TRACK_W / 2 - 0.015      # the lower hull's sides between the tracks
SKIRT_X = 3.59 / 2 - 0.015                 # the side skirts: 3.59 m over them, the published width
BELLY = 0.47                    # ground clearance
FENDER = 0.97                   # the sponsons' floor over the tracks
DECK = 1.40                     # the hull roof
NOSE_Z = 0.92                   # where the upper and lower glacis meet
GLACIS = math.radians(68)       # the upper glacis from the vertical
DECK_FRONT = YF - (DECK - NOSE_Z) * math.tan(GLACIS)
BELLY_FRONT = YF - (NOSE_Z - BELLY) * math.tan(math.radians(60))
WHEEL_R = 0.375                 # road wheels 750 mm
TRACK_T = 0.06                  # track thickness
WHEEL_Z = TRACK_T + WHEEL_R
WHEEL_W = 0.44
WHEEL_Y = [2.15 - i * 0.85 for i in range(6)]       # six a side; first to last 4.25 m, the ground contact
IDLER = (3.02, 0.56, 0.30)      # front idler: y, z, radius
SPROCKET = (-3.17, 0.60, 0.33)  # rear drive sprocket
RETURN = [(1.3, 0.84, 0.11), (0.0, 0.85, 0.11), (-1.3, 0.84, 0.11)]
LINK = HULL_L * 1.0 / 50.7      # track pitch, about 0.137 m: 97 links a side
TURRET_Y = 0.55                 # the turret ring's centre behind the hull's middle (forward +)
TURRET_TOP = 0.79               # the turret roof above the deck: 2.19 m from the ground, the published height
GUN_Y, GUN_Z = 1.0, 0.42        # the trunnions in the turret's frame
MUZZLE_Y = YF + 2.58            # 9.53 m with the gun forward
UP = Vector((0, 0, 1))

KINDS = ["paint", "rubber", "track", "glass", "black", "wood", "wheel", "idler", "sprocket", "grille", "steel"]


# ---------------------------------------------------------------- the mesh builder
class Part:
    """Faces of one node, each face tagged with its kind; a second uv ('detail') maps the detail images."""

    def __init__(self):
        self.bm = bmesh.new()
        self.duv = self.bm.loops.layers.uv.new("detail")

    def poly(self, pts, kind, duv=None, away=None):
        """A face; with `away`, wound so that its normal points away from that point."""
        if away is not None:
            nx = ny = nz = 0.0
            for i in range(len(pts)):                                   # Newell's normal
                (x0, y0, z0), (x1, y1, z1) = pts[i], pts[(i + 1) % len(pts)]
                nx += (y0 - y1) * (z0 + z1); ny += (z0 - z1) * (x0 + x1); nz += (x0 - x1) * (y0 + y1)
            c = [sum(p[k] for p in pts) / len(pts) for k in range(3)]
            if nx * (c[0] - away[0]) + ny * (c[1] - away[1]) + nz * (c[2] - away[2]) < 0:
                pts = list(reversed(pts)); duv = list(reversed(duv)) if duv else None
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        f.material_index = KINDS.index(kind)
        for i, l in enumerate(f.loops):
            l[self.duv].uv = duv[i] if duv else (0.5, 0.5)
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
        """A profile in (y, z), counter-clockwise seen from +X, extruded from x0 to x1."""
        n = len(prof)
        c = ((x0 + x1) / 2, sum(p[0] for p in prof) / n, sum(p[1] for p in prof) / n)
        for i in range(n):
            (y0, z0), (y1, z1) = prof[i], prof[(i + 1) % n]
            self.poly([(x0, y0, z0), (x0, y1, z1), (x1, y1, z1), (x1, y0, z0)], kind, away=c)
        if caps:
            self.poly([(x1, y, z) for y, z in prof], kind, away=c)
            self.poly([(x0, y, z) for y, z in reversed(prof)], kind, away=c)

    def cyl(self, c, axis, r, length, n, kind, cap0=None, cap1="same", r1=None, phase=0.0, cap_kind=None):
        """A cylinder (a cone if r1) from c along axis; caps: None for open, else drawn (cap1 the far end)."""
        ax = Vector(axis).normalized()
        u = ax.cross(Vector((0, 0, 1)) if abs(ax.z) < 0.9 else Vector((1, 0, 0))).normalized(); v = ax.cross(u)
        r1 = r if r1 is None else r1
        c0 = Vector(c); c1 = c0 + ax * length
        ring = lambda cc, rr: [cc + (u * math.cos(phase + 2 * math.pi * k / n) + v * math.sin(phase + 2 * math.pi * k / n)) * rr for k in range(n)]
        A, B = ring(c0, r), ring(c1, r1)
        mid = tuple((c0 + c1) / 2)
        for k in range(n):
            self.poly([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], kind, away=mid)
        circ = [(0.5 + 0.5 * math.cos(phase + 2 * math.pi * k / n), 0.5 + 0.5 * math.sin(phase + 2 * math.pi * k / n)) for k in range(n)]
        ck = cap_kind or kind
        if cap1 == "same":
            cap1 = cap0
        if cap1:
            self.poly(B, ck, circ, away=tuple(c0 - ax * 0.01))
        if cap0:
            self.poly(list(reversed(A)), ck, list(reversed(circ)), away=tuple(c1 + ax * 0.01))

    def done(self, name):
        me = bpy.data.meshes.new(name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-4)
        self.bm.to_mesh(me); self.bm.free()
        return me


# ---------------------------------------------------------------- the hull, the running gear, the track
def track_path(step):
    """The track's centre line seen from the side, (y, z): the convex hull of its wheels, offset by half its
    thickness, walked at `step` metres."""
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
    hull = lower[:-1] + upper[:-1]                                      # counter-clockwise
    seg = [math.dist(hull[i], hull[(i + 1) % len(hull)]) for i in range(len(hull))]
    total = sum(seg); n = max(8, round(total / step)); out = []
    for k in range(n):
        d = total * k / n; i = 0
        while d > seg[i]:
            d -= seg[i]; i += 1
        p0, p1 = hull[i], hull[(i + 1) % len(hull)]; t = d / seg[i]
        out.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
    return out, total


def track(b, side, step, detail):
    """A band TRACK_W wide and TRACK_T thick round the path; u counts links along it (for the link image)."""
    path, total = track_path(step)
    n = len(path); xc = side * TRACK_X; hw = TRACK_W / 2
    # each point's outward normal in (y, z)
    nor = []
    for i in range(n):
        p0, p1 = path[i - 1], path[(i + 1) % n]
        ty, tz = p1[0] - p0[0], p1[1] - p0[1]; l = math.hypot(ty, tz)
        nor.append((tz / l, -ty / l))
    out = [(p[0] + m[0] * TRACK_T / 2, p[1] + m[1] * TRACK_T / 2) for p, m in zip(path, nor)]
    inn = [(p[0] - m[0] * TRACK_T / 2, p[1] - m[1] * TRACK_T / 2) for p, m in zip(path, nor)]
    links = total / LINK / n                                           # links a segment
    xo, xi = xc + side * hw, xc - side * hw
    for i in range(n):
        j = (i + 1) % n
        o0, o1, i0, i1 = out[i], out[j], inn[i], inn[j]
        away = (xc, (o0[0] + o1[0] + i0[0] + i1[0]) / 4, (o0[1] + o1[1] + i0[1] + i1[1]) / 4)
        P = lambda x, A: (x, A[0], A[1])
        b.poly([P(xi, o0), P(xo, o0), P(xo, o1), P(xi, o1)], "track", [(0, 0), (0, 1), (links, 1), (links, 0)], away=away)
        b.poly([P(xo, o0), P(xo, i0), P(xo, i1), P(xo, o1)], "track", [(0, 0.95), (0, 1), (links, 1), (links, 0.95)], away=away)
        if detail:
            b.poly([P(xi, o0), P(xi, i0), P(xi, i1), P(xi, o1)], "track", [(0, 0), (0, 0.05), (links, 0.05), (links, 0)], away=away)
            b.poly([P(xi, i0), P(xo, i0), P(xo, i1), P(xi, i1)], "track", [(0, 0), (0, 1), (links, 1), (links, 0)], away=away)


def wheel(b, side, y, z, r, kind, n, width=WHEEL_W):
    """A wheel on the track's line: its outer face carries the detail image, its tread the tyre."""
    x0 = side * (TRACK_X + width / 2)
    b.cyl((x0, y, z), (-side, 0, 0), r, width, n, "rubber" if kind == "wheel" else "paint", cap0=True, cap1=None,
          cap_kind=kind)


def hull(detail):
    b = Part()
    n = 16 if detail else 8
    # the lower hull between the tracks, and the upper hull out over them, both as side profiles
    lower = [(YR + 0.05, BELLY), (BELLY_FRONT, BELLY), (YF, NOSE_Z), (YF - 0.05, FENDER), (YR, FENDER)]
    b.prism(lower, -HULL_X, HULL_X, "paint")
    gl_y = lambda z: YF - (z - NOSE_Z) * math.tan(GLACIS)
    upper = [(YR, FENDER), (gl_y(FENDER), FENDER), (DECK_FRONT, DECK), (YR + 0.06, DECK), (YR, DECK - 0.08)]
    b.prism(upper, -(W_TRACKS / 2), W_TRACKS / 2, "paint")
    # the engine deck's grilles behind the turret
    b.box((0, -2.35, DECK + 0.012), (2.1, 1.7, 0.024), "grille", faces=("top", "front", "back", "left", "right"))
    # side skirts: flat panels from the fender's edge to the wheels' tops, the front one cut up toward the idler
    for s in (-1, 1):
        x = s * SKIRT_X
        prof = [(YR + 0.35, 0.80), (2.55, 0.80), (3.05, 1.15), (3.05, DECK - 0.04), (YR + 0.35, DECK - 0.04)]
        b.prism(prof, x - 0.015, x + 0.015, "paint", caps=True)
        b.box((s * (SKIRT_X - 0.07), 0.0, DECK - 0.03), (0.16, 6.3, 0.06), "paint", faces=("top", "left", "right"))
    # stowage boxes and the external fuel tanks along both fenders, beside and behind the turret
    if detail:
        for s in (-1, 1):
            for y0, y1, h in ((-2.9, -1.95, 0.30), (-1.85, -0.9, 0.32), (1.55, 2.0, 0.26)):
                b.box((s * 1.48, (y0 + y1) / 2, DECK + h / 2), (0.42, y1 - y0, h), "paint")
            b.cyl((s * 1.48, -0.75, DECK + 0.17), (0, 1, 0), 0.17, 1.1, 10, "paint", cap0=True)
    else:
        for s in (-1, 1):
            b.box((s * 1.48, -1.85, DECK + 0.15), (0.42, 2.1, 0.30), "paint")
    # the two 200 l drums across the rear plate and the unditching log over them
    for s in (-1, 1):
        b.cyl((s * 0.08, YR - 0.32, 1.22), (s, 0, 0), 0.29, 0.9, 16 if detail else 8, "paint", cap0=True)
    b.cyl((-1.65, YR + 0.05, DECK + 0.14), (1, 0, 0), 0.13, 3.3, 10 if detail else 6, "wood", cap0=True)
    if detail:
        # the driver's hatch and periscope, the headlights, the splash board on the glacis, the dozer blade
        b.cyl((0.0, DECK_FRONT - 0.32, DECK), (0, 0, 1), 0.3, 0.05, 14, "paint", cap0=None, cap1=True)
        b.box((0.0, DECK_FRONT - 0.02, DECK + 0.06), (0.22, 0.08, 0.09), "glass", faces=("top", "front", "left", "right"))
        for s in (-1, 1):
            b.cyl((s * 1.25, gl_y(1.35) + 0.08, 1.35), (0, 1, 0), 0.075, 0.12, 8, "paint", cap0=None, cap1=True, cap_kind="glass")
            # the V of the splash board: a low plate across the glacis
            z0, z1 = 1.05, 1.29
            pa = (s * 0.02, gl_y(z1) + 0.01, z1 + 0.12); pb = (s * 1.15, gl_y(z0) + 0.01, z0 + 0.12)
            pc = (s * 1.15, gl_y(z0) - 0.02, z0); pd = (s * 0.02, gl_y(z1) - 0.02, z1)
            b.poly([pa, pb, pc, pd], "paint", away=(s * 0.6, 0.0, 0.6))
        b.box((0, YF + 0.12, 0.62), (3.0, 0.05, 0.34), "paint", rx=math.radians(-25))
        b.box((0, YF + 0.02, 0.83), (3.1, 0.18, 0.05), "paint")
        # the exhaust on the left fender's rear, louvres dark
        b.box((-1.55, -1.40, DECK - 0.02), (0.36, 0.7, 0.05), "black", faces=("top",))
    # the running gear, both sides
    for s in (-1, 1):
        for y in WHEEL_Y:
            wheel(b, s, y, WHEEL_Z, WHEEL_R, "wheel", n)
        wheel(b, s, IDLER[0], IDLER[1], IDLER[2], "idler", n, 0.40)
        wheel(b, s, SPROCKET[0], SPROCKET[1], SPROCKET[2], "sprocket", n, 0.40)
        if detail:
            for y, z, r in RETURN:
                b.cyl((s * (TRACK_X + 0.1), y, z), (-s, 0, 0), r, 0.2, 8, "rubber", cap0=True, cap1=None, cap_kind="paint")
        track(b, s, LINK if detail else 0.45, detail)
    return b


# ---------------------------------------------------------------- the turret (its own frame: the ring's centre on the deck)
def plan_r(t):
    """The turret's outline at its base, by bearing t from straight ahead: blunt thick cheeks, a rounded rear."""
    c = math.cos(t)
    return 1.18 + (0.30 * c ** 1.2 if c > 0 else -0.06 * (-c))


def turret(detail):
    b = Part()
    n = 28 if detail else 12
    rings = [(0.0, 1.0), (0.18, 1.0), (0.38, 0.95), (0.58, 0.83), (0.72, 0.68), (TURRET_TOP, 0.55)]
    if not detail:
        rings = [rings[0], rings[2], rings[4], rings[5]]
    pts = []
    for z, k in rings:
        row = []
        for i in range(n):
            t = 2 * math.pi * i / n
            r = plan_r(t) * k
            row.append((r * math.sin(t), r * math.cos(t) - (1 - k) * 0.18, z))
        pts.append(row)
    for j in range(len(pts) - 1):
        for i in range(n):
            A, B = pts[j], pts[j + 1]
            b.poly([A[i], B[i], B[(i + 1) % n], A[(i + 1) % n]], "paint", away=(0, -0.1, 0.25))
    b.poly(list(pts[-1]), "paint", away=(0, -0.1, 0.25))
    # the mantlet's boot, the gunner's sight box and the commander's cupola
    if detail:
        b.box((-0.55, 0.50, TURRET_TOP - 0.02), (0.34, 0.42, 0.26), "paint")
        b.box((-0.55, 0.72, TURRET_TOP + 0.04), (0.20, 0.03, 0.10), "glass", faces=("front",))
        b.cyl((0.42, -0.20, TURRET_TOP - 0.03), (0, 0, 1), 0.42, 0.13, 18, "paint", cap0=None, cap1=True)
        b.cyl((0.42, -0.20, TURRET_TOP + 0.10), (0, 0, 1), 0.30, 0.06, 14, "paint", cap0=None, cap1=True)
        for k in range(4):                                              # the cupola's periscopes
            a_ = math.radians(-60 + 40 * k)
            b.box((0.42 + 0.40 * math.sin(a_), -0.20 + 0.40 * math.cos(a_), TURRET_TOP + 0.07), (0.12, 0.05, 0.06), "glass", rz=-a_)
        b.cyl((-0.45, -0.32, TURRET_TOP - 0.02), (0, 0, 1), 0.33, 0.06, 14, "paint", cap0=None, cap1=True)
        # the commander's machine gun on its mount, forward
        b.box((0.42, 0.10, TURRET_TOP + 0.25), (0.12, 0.40, 0.14), "paint")
        b.cyl((0.42, 0.30, TURRET_TOP + 0.27), (0, 1, 0), 0.028, 1.2, 6, "black", cap0=True)
        b.box((0.30, 0.0, TURRET_TOP + 0.18), (0.08, 0.30, 0.20), "paint")     # its ammunition box
        # the IR searchlight right of the gun
        b.cyl((0.62, 0.95, 0.48), (0, 1, 0), 0.19, 0.30, 12, "paint", cap0=True, cap1=True)
        b.cyl((0.62, 1.25, 0.48), (0, 1, 0), 0.16, 0.01, 12, "glass", cap0=None, cap1=True)
        # the 902A smoke grenade launchers: eight left and four right of the gun on the turret's front, angled up
        for side, bears in ((-1, [28, 34, 40, 46, 52, 58, 64, 70]), (1, [40, 47, 54, 61])):
            for deg in bears:
                t = math.radians(deg) * side
                r = plan_r(t) * 0.90
                p = (r * math.sin(t), r * math.cos(t) - 0.02, 0.34)
                d = Vector((0.5 * math.sin(t), math.cos(t), 0.7)).normalized()
                b.cyl(p, d, 0.045, 0.32, 6, "paint", cap0=None, cap1=True, cap_kind="black")
        # the snorkel stowed across the turret's rear, the stowage box under it, the aerial
        b.cyl((-0.85, -1.18, 0.36), (1, 0, 0), 0.10, 1.4, 8, "paint", cap0=True)
        b.box((0.0, -1.25, 0.18), (1.5, 0.32, 0.30), "paint")
        b.cyl((-0.70, -0.75, TURRET_TOP), (0, 0, 1), 0.012, 1.4, 4, "black", cap0=None, cap1=True)
    else:
        b.cyl((0.42, -0.20, TURRET_TOP - 0.03), (0, 0, 1), 0.42, 0.15, 8, "paint", cap0=None, cap1=True)
        b.box((0.0, -1.22, 0.2), (1.5, 0.32, 0.32), "paint")
    return b


def gun(detail):
    """The 125 mm gun from its trunnions (the node's origin): the mantlet and its boot, the tube to the muzzle with
    its thermal sleeve's bands and the fume extractor about half way."""
    b = Part()
    n = 14 if detail else 8
    L = MUZZLE_Y - (TURRET_Y + GUN_Y)
    b.cyl((0, -0.15, 0), (0, 1, 0), 0.30, 0.50, n, "rubber" if detail else "paint", cap0=None, cap1=True)
    segs = [(0.35, 0.115), (1.9, 0.105), (2.0, 0.155), (2.65, 0.155), (2.75, 0.10), (3.4, 0.095), (3.45, 0.105),
            (L - 0.25, 0.09), (L - 0.2, 0.10), (L, 0.10)]
    if not detail:
        segs = [(0.35, 0.115), (2.0, 0.15), (2.7, 0.15), (L, 0.095)]
    y0, r0 = 0.35, 0.115
    for y1, r1 in segs[1:]:
        b.cyl((0, y0, 0), (0, 1, 0), r0, y1 - y0, n, "paint", r1=r1)
        y0, r0 = y1, r1
    b.cyl((0, L, 0), (0, 1, 0), r0, 0.001, n, "black", cap0=None, cap1=True)
    return b


# ---------------------------------------------------------------- the objects and their nodes
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection


def obj(name, me, parent, loc):
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    o.parent = parent; o.location = loc
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(32))
    return o


root = bpy.data.objects.new("t72", None); col.objects.link(root)
levels = {}
for lvl, detail in (("near", True), ("middle", False)):
    e = bpy.data.objects.new(lvl, None); col.objects.link(e); e.parent = root
    h = obj(lvl + "_hull", hull(detail).done(lvl + "_hull"), e, (0, 0, 0))
    t = obj(lvl + "_turret", turret(detail).done(lvl + "_turret"), h, (0, TURRET_Y, DECK))
    g = obj(lvl + "_gun", gun(detail).done(lvl + "_gun"), t, (0, GUN_Y, GUN_Z))
    levels[lvl] = (e, [h, t, g])
tris = {lvl: sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs) for lvl, (e, objs) in levels.items()}
print("triangles", tris)


# ---------------------------------------------------------------- the atlas: near above NEAR_V, middle below
def unwrap(objs, v0, v1):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        if "UVMap" not in o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.003, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    for o in objs:
        uv = o.data.uv_layers["UVMap"].data
        a_ = np.zeros(len(uv) * 2); uv.foreach_get("uv", a_); a_ = a_.reshape(-1, 2)
        a_[:, 1] = v0 + a_[:, 1] * (v1 - v0)
        uv.foreach_set("uv", a_.ravel())


unwrap(levels["near"][1], NEAR_V, 1.0)
unwrap(levels["middle"][1], 0.0, NEAR_V - 0.004)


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


GREEN = (72, 82, 52)            # the Soviet protective green of the period, faded a little
STEEL = (70, 68, 64)
RUST = (96, 58, 36)
MUD = (86, 72, 54)
DUST = (138, 126, 102)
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
        bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.8; bump.inputs["Distance"].default_value = 0.02
        L(height, bump.inputs["Height"]); L(nrm, bump.inputs["Normal"]); nrm = bump.outputs[0]
    if kind == "grille":                                                # the engine deck's slotted grilles
        wv = nd("ShaderNodeTexWave", wave_type="BANDS", bands_direction="Y"); wv.inputs["Scale"].default_value = 1.0
        mp = nd("ShaderNodeMapping"); L(geo.outputs["Position"], mp.inputs[0]); mp.inputs["Scale"].default_value = (0.0, 2.2, 0.0)
        L(mp.outputs[0], wv.inputs["Vector"])
        slot = ramp(wv.outputs["Fac"], 0.55, 0.7)
        col_ = mix(col_, (0.02, 0.02, 0.02, 1), mth("MULTIPLY", slot, 0.85))
        bump = nd("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.7; L(mth("SUBTRACT", 1.0, slot), bump.inputs["Height"])
        L(nrm, bump.inputs["Normal"]); nrm = bump.outputs[0]
    # the edges: worn through to the steel where a bevel turns the normal, broken by noise
    bev = nd("ShaderNodeBevel", samples=8); bev.inputs["Radius"].default_value = 0.02; L(nrm, bev.inputs["Normal"])
    dot = nd("ShaderNodeVectorMath", operation="DOT_PRODUCT"); L(bev.outputs[0], dot.inputs[0]); L(geo.outputs["Normal"], dot.inputs[1])
    edge = ramp(mth("SUBTRACT", 1.0, dot.outputs["Value"]), 0.004, 0.04)
    chips = mth("MULTIPLY", edge, ramp(noise(14.0, detail_=8.0), 0.42, 0.6))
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
            tcol = mix(lin((52, 49, 46)), lin(RUST), mth("MULTIPLY", ramp(height, 0.55, 0.2), ramp(noise(30.0), 0.3, 0.7)))
            col_ = mix(tcol, lin((150, 146, 140)), mth("MULTIPLY", steel_mask, 0.7))
            rough = mix(0.75, 0.35, steel_mask); metal = mix(0.55, 0.95, steel_mask)
        else:
            col_ = mix(col_, rcol, f); rough = mix(rough, 0.9, f); metal = mix(metal, 0.0, f)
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
        dust = mth("MULTIPLY", ramp(nz, 0.6, 0.95), ramp(noise(2.5, detail_=6.0), 0.5, 0.8))
        col_ = mix(col_, lin(DUST), mth("MULTIPLY", dust, 0.3)); rough = mix(rough, 0.92, dust)
        low = ramp(z, 1.15, 0.25)
        mud = mth("MINIMUM", mth("MULTIPLY", low, mth("ADD", 0.35, ramp(noise(4.0, detail_=6.0), 0.35, 0.7))), 1.0)
        if kind == "track":
            mud = mth("MINIMUM", mth("MULTIPLY", mud, 1.3), 1.0)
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
for lvl, (e, objs) in levels.items():
    for o in objs:
        for m in MATS:
            o.data.materials.append(m)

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
levels["middle"][0].location = (30, 0, 0)                              # apart while baking, so neither shades the other
bpy.context.view_layer.update()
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
    objs = levels["near"][1] + levels["middle"][1]
    for o in objs:
        o.select_set(True)
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type=kind, margin=8, use_clear=True, **kw)
    print("baked", name)


bake("DIFFUSE", "albedo", True, pass_filter={"COLOR"})
bake("NORMAL", "normal", False, normal_space="TANGENT")
bake("ROUGHNESS", "rough", False)
sc.cycles.samples = 64
bake("AO", "ao", False)
sc.cycles.samples = 4
for m in MATS:                                                         # metalness by the emission pass
    bsdf = m.node_tree.nodes["Principled BSDF"]; v = METAL_OUT[m.name]
    em = m.node_tree.nodes.new("ShaderNodeEmission")
    if isinstance(v, (int, float)):
        em.inputs["Color"].default_value = (v, v, v, 1)
    else:
        m.node_tree.links.new(v, em.inputs["Color"])
    m.node_tree.links.new(em.outputs[0], m.node_tree.nodes["Material Output"].inputs["Surface"])
bake("EMIT", "metal", False)
levels["middle"][0].location = (0, 0, 0)


def px(im):
    a_ = np.zeros(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a_)
    return a_.reshape(SIZE, SIZE, 4)


def save_png(arr, name, colour):
    im = bpy.data.images.new(name, SIZE, SIZE, alpha=False)
    im.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    im.pixels.foreach_set(np.ascontiguousarray(arr, np.float32).ravel())
    im.filepath_raw = os.path.join(OUT, name + ".png"); im.file_format = "PNG"; im.save()


IMGS["albedo"].filepath_raw = os.path.join(OUT, "t72_albedo.png"); IMGS["albedo"].file_format = "PNG"; IMGS["albedo"].save()
save_png(px(IMGS["normal"]), "t72_normal", False)
ao, ro, me_ = px(IMGS["ao"]), px(IMGS["rough"]), px(IMGS["metal"])
orm = np.stack([ao[..., 0], ro[..., 0], me_[..., 0], np.ones_like(ao[..., 0])], axis=-1)
save_png(orm, "t72_orm", False)

# ---------------------------------------------------------------- export: one material, the three images beside the GLB
for lvl, (e, objs) in levels.items():
    for o in objs:
        o.data.uv_layers.remove(o.data.uv_layers["detail"])
        o.data.materials.clear()
root["length"] = round(HULL_L, 3); root["lengthGunForward"] = round(MUZZLE_Y - YR, 3)
root["widthOverSkirts"] = round(2 * SKIRT_X + 0.03, 3); root["heightTurretRoof"] = round(DECK + TURRET_TOP, 3)
root["muzzle"] = [0, round(GUN_Z, 3), -round(MUZZLE_Y - (TURRET_Y + GUN_Y), 3)]
root["about"] = "T-72 (1985). Nodes: near and middle; in each, hull > turret (pivot the ring's centre) > gun (pivot the trunnions)."
GLB = os.path.join(OUT, "t72.glb")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=GLB, export_format="GLB", use_selection=True, export_extras=True, export_yup=True,
                          export_materials="NONE", export_apply=True, export_texcoords=True, export_normals=True)


def finish(path):
    """One material for every primitive, its images named beside the GLB (as the church's and the houses')."""
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    g = json.loads(b[20:20 + jl]); bin_ = b[20 + jl + 8:]
    g["images"] = [{"uri": "t72_albedo.png"}, {"uri": "t72_normal.png"}, {"uri": "t72_orm.png"}]
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
    g["textures"] = [{"source": i, "sampler": 0} for i in range(3)]
    g["materials"] = [{"name": "t72", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0},
                                                              "metallicRoughnessTexture": {"index": 2}},
                       "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}]
    for m in g["meshes"]:
        for p in m["primitives"]:
            p["material"] = 0
    js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack("<II", len(js), 0x4E4F534A) + js
    out += struct.pack("<II", len(bin_), 0x004E4942) + bin_
    open(path, "wb").write(out)


finish(GLB)
print("triangles", tris)
