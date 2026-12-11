"""The strike game's border kit (a video game: 1985, the inner-German border round Geisa and in the Harz): the
military and border props, each whole and wrecked (its cheap damaged state, swapped in where a strike lands), as nodes
of assets/props/border/border_kit.glb in the yard kit's form. Made again with assets/props/border/README.md.

    python assets/props/border/tools/build_border.py assets/props/border

Every piece: its origin on the ground at its footprint's middle (a run's segment, a barrier: at its post, running
along +X), its front toward +Z (the West), +Y up, metres. One material, `border`, alpha-tested at 0.5 and double-sided
(the mesh and the wire are cut-out cards), on the atlas of paint_border.py. A wrecked piece is `<piece>_wrecked`, on
the same footprint, so the swap needs no other placing.

@module
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "border_atlas.json"), encoding="utf-8"))["regions"]


class Piece:
    """One node's mesh: positions, normals, uvs and triangles, on the atlas's regions."""

    def __init__(self):
        self.pos, self.nrm, self.uv, self.idx = [], [], [], []

    def poly(self, P, region, uvs):
        """A flat convex polygon `P` (counter-clockwise seen from its front) on `region`, uvs 0..1 within it."""
        u0, v0, u1, v1 = A[region]["uv"]
        P = [np.array(p, float) for p in P]
        nv = np.cross(P[1] - P[0], P[2] - P[0]); nv = nv / (np.linalg.norm(nv) or 1)
        base = len(self.pos)
        for p, (s, t) in zip(P, uvs):
            self.pos.append(tuple(float(x) for x in p)); self.nrm.append(tuple(float(x) for x in nv))
            self.uv.append((u0 + s * (u1 - u0), v0 + t * (v1 - v0)))
        for k in range(1, len(P) - 1):
            self.idx += [base, base + k, base + k + 1]

    def quad(self, P, region, uvs=None):
        self.poly(P, region, uvs or [(0, 1), (1, 1), (1, 0), (0, 0)])

    def box(self, x0, x1, y0, y1, z0, z1, region, sides=("front", "back", "left", "right", "top"), regions=None):
        F = {"front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
             "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
             "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
             "bottom": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]}
        for k in sides:
            self.quad(F[k], (regions or {}).get(k, region))

    def beam(self, p0, p1, t, region):
        """A square beam `t` thick from p0 to p1, its four sides."""
        p0, p1 = np.array(p0, float), np.array(p1, float); d = p1 - p0; d /= np.linalg.norm(d)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        c = [u * t / 2 + v * t / 2, -u * t / 2 + v * t / 2, -u * t / 2 - v * t / 2, u * t / 2 - v * t / 2]
        for k in range(4):
            self.quad([p0 + c[k], p0 + c[(k + 1) % 4], p1 + c[(k + 1) % 4], p1 + c[k]], region)

    def drum(self, centre, axis, r, length, n, side, end, flat=1.0):
        """A cylinder: its middle at `centre`, along unit `axis` ("x" or "z"), radius `r` (its height `flat` times
        that), `n` sides on `side` (wrapped once round), both ends on `end` (the picture's disc)."""
        cx, cy, cz = centre
        ring = [(math.cos(2 * math.pi * k / n), math.sin(2 * math.pi * k / n)) for k in range(n)]

        def at(c, s, e):                                                  # c, s on the round; e along the axis
            if axis == "x":
                return (cx + e, cy + s * r * flat, cz + c * r)
            return (cx + c * r, cy + s * r * flat, cz + e)
        h = length / 2
        for k in range(n):
            (ca, sa), (cb, sb) = ring[k], ring[(k + 1) % n]
            self.quad([at(ca, sa, -h), at(cb, sb, -h), at(cb, sb, h), at(ca, sa, h)], side,
                      [(k / n, 1), ((k + 1) / n, 1), ((k + 1) / n, 0), (k / n, 0)])
        for e, sgn in ((h, 1), (-h, -1)):
            ks = range(n) if (sgn > 0) == (axis == "x") else range(n - 1, -1, -1)
            ks = list(ks) if axis == "x" else list(reversed(list(ks)))
            self.poly([at(*ring[k], e) for k in ks], end, [(0.5 + 0.5 * ring[k][0], 0.5 - 0.5 * ring[k][1]) for k in ks])

    def turned(self, angle, about="z", pivot=(0, 0, 0), start=0):
        """The vertices from `start` on turned by `angle` (radians) about the axis through `pivot`."""
        c, s = math.cos(angle), math.sin(angle)
        R = {"z": np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]]), "x": np.array([[1, 0, 0], [0, c, -s], [0, s, c]]),
             "y": np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])}[about]
        pv = np.array(pivot, float)
        for i in range(start, len(self.pos)):
            self.pos[i] = tuple(float(x) for x in R @ (np.array(self.pos[i]) - pv) + pv)
            self.nrm[i] = tuple(float(x) for x in R @ np.array(self.nrm[i]))
        return self

    def tris(self):
        return len(self.idx) // 3


pieces, info = {}, {}


def add(name, p, **extra):
    pieces[name] = p; info[name] = {"triangles": p.tris(), **extra}


def scorch(p, w, d, at=(0, 0)):
    """The burnt ground under a wreck: an `w` x `d` m card just above the ground (alpha-tested, soft-edged)."""
    x, z = at
    p.quad([(x - w / 2, 0.02, z + d / 2), (x + w / 2, 0.02, z + d / 2), (x + w / 2, 0.02, z - d / 2), (x - w / 2, 0.02, z - d / 2)], "ash")


def prism(p, n, r, y0, y1, side, top=None, at=(0, 0), v=(1, 0)):
    """An upright `n`-sided prism of radius `r` from `y0` to `y1`, its middle at `at`; `side` wrapped once round
    (v from `v[0]` at the bottom to `v[1]` at the top), its top on `top`."""
    cx, cz = at
    ring = [(cx + r * math.cos(2 * math.pi * (k + 0.5) / n), cz + r * math.sin(2 * math.pi * (k + 0.5) / n)) for k in range(n)]
    for k in range(n):
        (xa, za), (xb, zb) = ring[k], ring[(k + 1) % n]
        p.quad([(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)][::-1], side,
               [(k / n, v[0]), ((k + 1) / n, v[0]), ((k + 1) / n, v[1]), (k / n, v[1])][::-1])
    if top:
        p.poly([(x, y1, z) for x, z in ring][::-1], top, [(0.5 + 0.5 * math.cos(2 * math.pi * (k + 0.5) / n), 0.5 + 0.5 * math.sin(2 * math.pi * (k + 0.5) / n)) for k in range(n)][::-1])


# ---- the watchtower: the GDR's round BT-11, a shaft of stacked concrete rings, its cabin of windows, the searchlight
def tower(wrecked):
    p = Piece()
    if not wrecked:
        prism(p, 8, 0.62, -0.2, 8.4, "concrete", v=(1, 0))
        prism(p, 8, 1.35, 8.4, 9.5, "cabin", v=(1, 0))
        prism(p, 8, 1.5, 9.5, 9.7, "concrete", "concrete")
        prism(p, 8, 1.42, 8.25, 8.4, "concrete")                          # the cabin's floor slab, its edge
        p.box(-0.25, 0.25, 9.7, 10.1, -0.25, 0.25, "steel", ("front", "back", "left", "right", "top"))
        p.quad([(-0.18, 9.75, 0.26), (0.18, 9.75, 0.26), (0.18, 10.05, 0.26), (-0.18, 10.05, 0.26)], "lamp")
        return p
    scorch(p, 8, 8, (3.5, 0))
    prism(p, 8, 0.62, -0.2, 3.1, "concrete_broken", "concrete_broken")      # the stump
    s = len(p.pos); prism(p, 8, 0.62, 0.0, 5.0, "concrete_broken", "concrete_broken")   # the shaft fallen along +X
    p.turned(math.radians(-90), "z", (0, 0, 0), s)
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 1.2, y + 0.6, z)
    s = len(p.pos); prism(p, 8, 1.35, 0.0, 1.1, "concrete_char"); prism(p, 8, 1.5, 1.1, 1.3, "concrete_char", "concrete_char")
    p.turned(math.radians(-70), "z", (0, 0, 0), s)
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 7.4, y + 1.4, z + 0.4)
    return p


add("watchtower", tower(False), footprint=[3.0, 3.0], height=10.1, what="the GDR's round BT-11 watchtower, its windowed cabin and searchlight")
add("watchtower_wrecked", tower(True), footprint=[3.0, 3.0], height=3.1, what="snapped at 3 m, the shaft and the burnt cabin lying along +X")


# ---- the square watchtower: the GDR's BT-9 (the one beside Point Alpha), a shaft of stacked square concrete
# sections about 2.2 m a side, its cabin a band of windows on every face, the flat roof with its railing, searchlight
# and aerials
def square_tower(wrecked):
    p = Piece()
    if not wrecked:
        p.box(-1.1, 1.1, -0.2, 7.6, -1.1, 1.1, "concrete", ("front", "back", "left", "right"))
        for y in (2.6, 5.1):                                              # the sections' joints, a lip each
            p.box(-1.13, 1.13, y - 0.06, y + 0.06, -1.13, 1.13, "concrete", ("front", "back", "left", "right"))
        p.box(-1.2, 1.2, 7.6, 8.9, -1.2, 1.2, "cabin", ("front", "back", "left", "right"))
        p.box(-1.3, 1.3, 8.9, 9.1, -1.3, 1.3, "concrete", ("front", "back", "left", "right", "top"))
        for x in (-1.22, 1.22):                                           # the roof's railing: posts and a rail
            for z in (-1.22, 1.22):
                p.beam((x, 9.1, z), (x, 10.1, z), 0.05, "steel")
        for a, b in (((-1.22, -1.22), (1.22, -1.22)), ((1.22, -1.22), (1.22, 1.22)), ((1.22, 1.22), (-1.22, 1.22)), ((-1.22, 1.22), (-1.22, -1.22))):
            p.beam((a[0], 10.05, a[1]), (b[0], 10.05, b[1]), 0.05, "steel")
            p.beam((a[0], 9.6, a[1]), (b[0], 9.6, b[1]), 0.04, "steel")
        p.box(-0.22, 0.22, 9.1, 9.5, 0.6, 1.0, "steel", ("front", "back", "left", "right", "top"))   # the searchlight
        p.quad([(-0.16, 9.16, 1.01), (0.16, 9.16, 1.01), (0.16, 9.44, 1.01), (-0.16, 9.44, 1.01)], "lamp")
        p.beam((-0.6, 9.1, -0.6), (-0.6, 12.2, -0.6), 0.06, "steel")      # the aerials' mast and two whips
        p.beam((0.7, 9.1, -0.7), (0.7, 11.4, -0.7), 0.04, "steel")
        return p
    scorch(p, 9, 7, (4.0, 0))
    p.box(-1.1, 1.1, -0.2, 2.9, -1.1, 1.1, "concrete_broken", ("front", "back", "left", "right", "top"))   # the stump
    s = len(p.pos); p.box(-1.1, 1.1, 0.0, 4.7, -1.1, 1.1, "concrete_broken", ("front", "back", "left", "right", "top"))
    p.turned(math.radians(-90), "z", (0, 0, 0), s)                         # the shaft fallen along +X
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 1.6, y + 1.1, z + 0.2)
    s = len(p.pos); p.box(-1.2, 1.2, 0.0, 1.3, -1.2, 1.2, "concrete_char", ("front", "back", "left", "right", "top"))
    p.turned(math.radians(-62), "z", (0, 0, 0), s)                         # the burnt cabin, tipped beyond it
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 7.6, y + 1.2, z - 0.4)
    return p


add("watchtower_square", square_tower(False), footprint=[2.6, 2.6], height=12.2, what="the GDR's square BT-9 watchtower (the one beside Point Alpha): its cabin's windows, roof railing, searchlight and aerials")
add("watchtower_square_wrecked", square_tower(True), footprint=[2.6, 2.6], height=2.9, what="snapped at 3 m, the shaft and the burnt cabin lying along +X")


def pillar(wrecked):
    """The GDR's border pillar: a concrete post in black-red-gold bands, its emblem near the top; wrecked: snapped."""
    p = Piece()
    if not wrecked:
        prism(p, 4, 0.14, -0.3, 1.8, "pillar", "concrete", v=(1, 0)); return p
    prism(p, 4, 0.14, -0.3, 0.45, "pillar", "concrete_broken", v=(1, 0.75))
    s = len(p.pos); prism(p, 4, 0.14, 0.0, 1.35, "pillar", v=(0.75, 0)); p.turned(math.radians(-84), "x", (0, 0, 0), s)
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 0.1, y + 0.14, z + 0.35)
    return p


add("border_pillar", pillar(False), footprint=[0.2, 0.2], height=1.8, what="the GDR's border pillar, black-red-gold, its emblem facing the West")
add("border_pillar_wrecked", pillar(True), footprint=[0.2, 0.2], height=0.45, what="snapped off, its top lying")


def bag(p, at, yaw=0.0, L=0.6, W=0.32, H=0.15, slump=0.0, tilt=0.0):
    """One sandbag: a filled sack L long (its tied ends along its local x), W wide, H high, rounded and slumped flat
    underneath, its ends pinched to the tie; its cloth wrapped round it (`hessian`), turned `yaw` about Y and tilted
    `tilt` about its length, its middle at `at`."""
    n, m = 6, 5                                                          # round it, along it
    ring = [2 * math.pi * k / n for k in range(n)]
    ts = [-1.0, -0.6, 0.0, 0.6, 1.0]
    def pt(t, th):
        s_ = max(0.22, (1 - abs(t) ** 4) ** 0.5)                         # the ends drawn in to the tie
        y = math.sin(th) * H / 2 * s_; z = math.cos(th) * W / 2 * s_ * (1.0 + 0.12 * (1 - abs(math.sin(th))))
        y = max(y, -H / 2 * (0.75 - 0.3 * slump))                        # flat where it rests
        x = t * L / 2
        c, s2 = math.cos(tilt), math.sin(tilt); y, z = y * c - z * s2, y * s2 + z * c
        cy, sy = math.cos(yaw), math.sin(yaw)
        return (at[0] + x * cy + z * sy, at[1] + y, at[2] - x * sy + z * cy)
    for i in range(m - 1):
        for k in range(n):
            q = [pt(ts[i], ring[k]), pt(ts[i + 1], ring[k]), pt(ts[i + 1], ring[(k + 1) % n]), pt(ts[i], ring[(k + 1) % n])]
            p.quad(q, "hessian", [((ts[i] + 1) / 2, k / n), ((ts[i + 1] + 1) / 2, k / n), ((ts[i + 1] + 1) / 2, (k + 1) / n), ((ts[i] + 1) / 2, (k + 1) / n)])
    for t in (-1.0, 1.0):                                                # the tied ends: a small tuft
        p.poly([pt(t, ring[k]) for k in range(n)] if t > 0 else [pt(t, ring[k]) for k in range(n)][::-1], "hessian",
               [(0.5 + 0.4 * math.cos(r), 0.5 + 0.4 * math.sin(r)) for r in (ring if t > 0 else ring[::-1])])


def sandbags(wrecked):
    """A sandbag wall, 2.0 m long and 0.6 m thick: bags laid header-wise (their tied ends to front and back), each
    course a half bag along from the one below, settled unevenly; five courses, the top one ragged. Wrecked: torn down
    to two courses, bags thrown and burst."""
    p = Piece(); rnd = __import__("random").Random(1985)
    courses = 2 if wrecked else 5
    for c in range(courses):
        y = 0.07 + c * 0.135
        off = 0.0 if c % 2 == 0 else 0.16
        x = -1.0 + 0.16 + off
        while x < 1.0 - 0.1:
            if c == courses - 1 and not wrecked and rnd.random() < 0.18:   # the top's gaps: a ragged line
                x += 0.32; continue
            bag(p, (x + rnd.uniform(-0.02, 0.02), y + rnd.uniform(-0.015, 0.01), rnd.uniform(-0.03, 0.03)),
                yaw=math.pi / 2 + rnd.uniform(-0.08, 0.08), slump=rnd.random(), tilt=rnd.uniform(-0.08, 0.08))
            x += 0.32
    if wrecked:
        for x, z, a in ((-1.4, 0.8, 0.4), (0.3, 1.1, -0.2), (1.5, -0.7, 1.0), (-0.6, -1.0, 0.7), (0.9, 0.6, 1.4), (-1.6, -0.4, 2.2)):
            bag(p, (x, 0.06, z), yaw=a, slump=1.0, H=0.12, tilt=rnd.uniform(-0.3, 0.3))
    return p


add("sandbag_wall", sandbags(False), footprint=[2.0, 0.6], height=0.75, what="a sandbag wall: five courses of bags laid header-wise, staggered, the top ragged")
add("sandbag_wall_wrecked", sandbags(True), footprint=[2.0, 0.6], height=0.3, what="torn down to two courses, bags thrown")


def concertina(flat):
    """A 5 m coil of concertina wire along +X (from x = 0): three cut-out cards crossed along it; flat: crushed to the
    ground."""
    p = Piece(); h = 0.9
    reg = "concertina_flat" if flat else "concertina"
    for a in (0.0, math.radians(60), math.radians(-60)):
        s = len(p.pos); p.quad([(0, 0, 0), (5, 0, 0), (5, h, 0), (0, h, 0)], reg); p.turned(a, "x", (0, h / 2, 0), s)
        for i in range(s, len(p.pos)):
            x, y, z = p.pos[i]; p.pos[i] = (x, max(0.0, y) if not flat else min(max(0.0, y), 0.35), z)
    return p


add("concertina", concertina(False), footprint=[5.0, 0.9], height=0.9, length=5.0, what="a 5 m coil of concertina wire, from x = 0 along +X")
add("concertina_wrecked", concertina(True), footprint=[5.0, 0.9], height=0.35, length=5.0, what="crushed flat")


def fence(torn):
    """The border fence: a 3 m panel of expanded-metal mesh, 3.2 m high, its concrete post at x = 0, the West toward
    +Z; torn: a hole blown through, the post leaning."""
    p = Piece()
    s = len(p.pos); p.box(-0.08, 0.08, -0.4, 3.4, -0.08, 0.08, "concrete", ("front", "back", "left", "right", "top"))
    if torn:
        p.turned(math.radians(18), "x", (0, 0, 0), s)
    p.quad([(0.08, 0.0, 0.0), (3.0, 0.0, 0.0), (3.0, 3.2, 0.0), (0.08, 3.2, 0.0)], "mesh_torn" if torn else "mesh")
    return p


add("border_fence", fence(False), footprint=[3.0, 0.16], height=3.4, length=3.0, what="a 3 m panel of the GDR's expanded-metal border fence, its post at x = 0")
add("border_fence_wrecked", fence(True), footprint=[3.0, 0.16], height=3.3, length=3.0, what="a hole blown through, the post leaning")


def barrier(snapped):
    """A boom barrier: its post at x = 0, the red-and-white boom 5 m along +X at 1 m; snapped: the boom broken, half
    of it on the road."""
    p = Piece()
    p.box(-0.15, 0.15, 0, 1.1, -0.15, 0.15, "steel", ("front", "back", "left", "right", "top"))
    p.box(-0.7, -0.15, 0.85, 1.15, -0.1, 0.1, "steel", ("front", "back", "left", "right", "top"))   # the counterweight
    if not snapped:
        p.beam((0.15, 1.0, 0), (5.0, 1.0, 0), 0.12, "stripes")
    else:
        p.beam((0.15, 1.0, 0), (2.3, 0.9, 0), 0.12, "stripes")
        p.beam((2.6, 0.06, 0.3), (5.0, 0.06, 0.9), 0.12, "stripes")
    return p


add("boom_barrier", barrier(False), footprint=[5.7, 0.3], height=1.15, what="a red-and-white boom barrier across a road, its post at x = 0")
add("boom_barrier_wrecked", barrier(True), footprint=[5.7, 0.3], height=1.15, what="the boom snapped, half of it on the road")


def hedgehog(toppled):
    """A steel tank trap: three angle beams crossed, 1.4 m; toppled: thrown over, scorched, rusting."""
    p = Piece(); reg = "steel_rust" if toppled else "steel"
    for a in (0, 2 * math.pi / 3, 4 * math.pi / 3):
        d = (math.cos(a) * 0.62, 0.0, math.sin(a) * 0.62)
        p.beam((-d[0], 0.0, -d[2]), (d[0], 1.25, d[2]), 0.1, reg)
    if toppled:
        p.turned(math.radians(65), "z", (0, 0.4, 0)); scorch(p, 2.4, 2.4)
    return p


add("tank_trap", hedgehog(False), footprint=[1.4, 1.4], height=1.25, what="a steel tank trap of three crossed beams")
add("tank_trap_wrecked", hedgehog(True), footprint=[1.4, 1.4], height=1.0, what="thrown over, scorched, rusting")


def block(broken):
    """A concrete road block, 2.0 x 0.8 x 0.8 m; broken: cracked, a corner blown off and lying beside it, shoved askew."""
    p = Piece()
    if not broken:
        p.box(-1.0, 1.0, 0, 0.8, -0.4, 0.4, "concrete", ("front", "back", "left", "right", "top")); return p
    s = len(p.pos); p.box(-1.0, 0.55, 0, 0.8, -0.4, 0.4, "concrete_broken", ("front", "back", "left", "right", "top")); p.turned(0.25, "y", (0, 0, 0), s)
    s = len(p.pos); p.box(0.0, 0.5, 0, 0.45, -0.3, 0.3, "concrete_broken", ("front", "back", "left", "right", "top")); p.turned(0.9, "y", (0, 0, 0), s)
    for i in range(s, len(p.pos)):
        x, y, z = p.pos[i]; p.pos[i] = (x + 1.3, y, z + 0.6)
    scorch(p, 3.2, 2.6)
    return p


add("road_block", block(False), footprint=[2.0, 0.8], height=0.8, what="a concrete road block")
add("road_block_wrecked", block(True), footprint=[2.0, 0.8], height=0.8, what="cracked, a corner blown off and lying beside it, shoved askew")

for k, p in pieces.items():
    assert p.tris() <= 2500, (k, p.tris())
for k in list(pieces):
    if not k.endswith("_wrecked") and k + "_wrecked" in pieces:
        info[k]["wrecked"] = k + "_wrecked"; info[k + "_wrecked"]["of"] = k

# ---- the glTF binary
chunks, views, accessors, off = [], [], [], 0


def acc(vals, typ, kind=5126, target=34962, minmax=False):
    global off
    flat = [x for v in vals for x in (v if isinstance(v, (tuple, list)) else (v,))]
    buf = struct.pack(f"<{len(flat)}{'f' if kind == 5126 else 'H'}", *flat); pad = (4 - len(buf) % 4) % 4
    views.append({"buffer": 0, "byteOffset": off, "byteLength": len(buf), "target": target}); chunks.append(buf + b"\0" * pad); off += len(buf) + pad
    a = {"bufferView": len(views) - 1, "componentType": kind, "count": len(vals), "type": typ}
    if minmax:
        a["min"] = [min(v[i] for v in vals) for i in range(3)]; a["max"] = [max(v[i] for v in vals) for i in range(3)]
    accessors.append(a); return len(accessors) - 1


meshes, nodes = [], []
for k, p in pieces.items():
    at = {"POSITION": acc(p.pos, "VEC3", minmax=True), "NORMAL": acc(p.nrm, "VEC3"), "TEXCOORD_0": acc(p.uv, "VEC2")}
    meshes.append({"name": k, "primitives": [{"attributes": at, "indices": acc(p.idx, "SCALAR", 5123, 34963), "material": 0}]})
    nodes.append({"name": k, "mesh": len(meshes) - 1, "extras": info[k]})
g = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/props/border/tools/build_border.py"},
     "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
     "materials": [{"name": "border", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}},
                    "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}, "alphaMode": "MASK", "alphaCutoff": 0.5,
                    "doubleSided": True}],
     "images": [{"uri": "border_albedo.png"}, {"uri": "border_normal.png"}, {"uri": "border_orm.png"}],
     "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
     "textures": [{"source": i, "sampler": 0} for i in range(3)],
     "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); g["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(g, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "border_kit.glb"), "wb").write(out)
print({k: v["triangles"] for k, v in info.items()})
