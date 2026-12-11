"""The strike game's Observation Post Alpha of 1985 (a video game asset): the US Army's camp on the Rasdorfer Berg,
its barracks, its vehicle hall and its concrete observation tower of 1985, as a landmark set (src/render/houses/
landmarkSet.ts) standing in for the map's buildings 30721 to 30750 on the Geisa campaign's big table. Built here from
OpenStreetMap's footprints of the preserved camp (which has stood as it was since 1995) and the photos listed in
README.md; nothing is downloaded into the repository.

    python assets/landmarks/op-alpha/tools/paint_camp.py assets/landmarks/op-alpha
    python assets/landmarks/op-alpha/tools/build_camp.py assets/landmarks/op-alpha

Writes op_alpha.glb: metres, +X east, +Y up, +Z south. The root `op_alpha` (extras `origin`: the area frame's metres
its children are placed from); each building its own child node (one mesh, one draw), its origin on the ground at its
footprint's middle, `extras.at` its place in metres east and north of the root, `extras.osm` the OSM way it is and
`extras.replaces` the area package's buildings it stands for. One material, `op_alpha`, on the atlas of paint_camp.py.

@module
"""
import json, math, os, struct, sys
import numpy as np

OUT = sys.argv[1]
A = json.load(open(os.path.join(OUT, "camp_atlas.json"), encoding="utf-8"))["regions"]
# The root's place in the area frame (pointalpha-1985, m east and north): the camp's middle.
ORIGIN = (-540.0, -3430.0)
INSET = 1.5 / 1024                                   # uv kept 1.5 texels in from a region's edge


class Piece:
    """One node's mesh: positions, normals, uvs and triangles, on the atlas's regions."""

    def __init__(self):
        self.pos, self.nrm, self.uv, self.idx = [], [], [], []

    def poly(self, P, region, uvs):
        """A flat convex polygon `P` (counter-clockwise seen from its front) on `region`, uvs 0..1 within it."""
        u0, v0, u1, v1 = A[region]["uv"]
        u0, v0, u1, v1 = u0 + INSET, v0 + INSET, u1 - INSET, v1 - INSET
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

    def tris(self, P, region, tri, uvs):
        """Triangles `tri` (index triples into P, counter-clockwise from their front) of one plane."""
        for a, b, c in tri:
            self.poly([P[a], P[b], P[c]], region, [uvs[a], uvs[b], uvs[c]])

    def beam(self, p0, p1, t, region, w=None):
        """A beam `t` by `w` (default `t`) from p0 to p1, its four sides and its ends."""
        w = w or t
        p0, p1 = np.array(p0, float), np.array(p1, float); d = p1 - p0; d /= np.linalg.norm(d)
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < 0.9 else [1, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        c = [u * t / 2 + v * w / 2, -u * t / 2 + v * w / 2, -u * t / 2 - v * w / 2, u * t / 2 - v * w / 2]
        for k in range(4):
            self.quad([p0 + c[k], p0 + c[(k + 1) % 4], p1 + c[(k + 1) % 4], p1 + c[k]], region)
        self.poly([p1 + c[k] for k in range(4)], region, [(0, 0), (1, 0), (1, 1), (0, 1)])
        self.poly([p0 + c[k] for k in range(3, -1, -1)], region, [(0, 0), (1, 0), (1, 1), (0, 1)])

    def box(self, x0, x1, y0, y1, z0, z1, region, sides=("front", "back", "left", "right", "top"), regions=None):
        F = {"front": [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)],
             "back": [(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)],
             "left": [(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)],
             "right": [(x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1)],
             "top": [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)],
             "bottom": [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)]}
        for k in sides:
            self.quad(F[k], (regions or {}).get(k, region))

    def turned(self, angle, start=0):
        """The vertices from `start` on turned by `angle` (radians, counter-clockwise seen from above) about Y."""
        c, s = math.cos(angle), math.sin(angle)
        R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        for i in range(start, len(self.pos)):
            self.pos[i] = tuple(float(x) for x in R @ np.array(self.pos[i]))
            self.nrm[i] = tuple(float(x) for x in R @ np.array(self.nrm[i]))
        return self

    def moved(self, dx, dz, start=0):
        for i in range(start, len(self.pos)):
            x, y, z = self.pos[i]; self.pos[i] = (x + dx, y, z + dz)
        return self

    def count(self):
        return len(self.idx) // 3


def g(p, y):
    """Area-frame (east, north) to the node's glTF point at height y."""
    return (p[0], y, -p[1])


def ccw(ring):
    a = sum(ring[i][0] * ring[(i + 1) % len(ring)][1] - ring[(i + 1) % len(ring)][0] * ring[i][1] for i in range(len(ring)))
    return ring if a > 0 else ring[::-1]


def offset(ring, d):
    """`ring` (counter-clockwise) moved out by `d` m, its corners mitred."""
    out, n = [], len(ring)
    for i in range(n):
        p0, p1, p2 = np.array(ring[i - 1]), np.array(ring[i]), np.array(ring[(i + 1) % n])
        e0 = (p1 - p0) / np.linalg.norm(p1 - p0); e1 = (p2 - p1) / np.linalg.norm(p2 - p1)
        n0 = np.array([e0[1], -e0[0]]); n1 = np.array([e1[1], -e1[0]])
        m = n0 + n1; m /= np.linalg.norm(m)
        out.append(tuple(p1 + m * d / max(0.3, float(np.dot(m, n0)))))
    return out


def ear_clip(ring):
    """Triangles of the simple counter-clockwise polygon `ring`."""
    idx, tri = list(range(len(ring))), []
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    while len(idx) > 3:
        for k in range(len(idx)):
            a, b, c = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            if cross(ring[a], ring[b], ring[c]) <= 1e-9:
                continue
            inside = any(cross(ring[a], ring[b], ring[q]) > 0 and cross(ring[b], ring[c], ring[q]) > 0 and cross(ring[c], ring[a], ring[q]) > 0 for q in idx if q not in (a, b, c))
            if inside:
                continue
            tri.append((a, b, c)); idx.pop(k); break
        else:
            break
    tri.append(tuple(idx))
    return tri


def walls(p, ring, y0, y1, kinds, plinth=0.4, base=-1.2):
    """Walls round `ring` (counter-clockwise, the node's frame): a plinth from `base` to y0 + plinth, then bays of about
    3 m to y1; `kinds(edge, n)` names each edge's bays (bay_window, bay_plain, bay_door)."""
    for i in range(len(ring)):
        a, b = np.array(ring[i]), np.array(ring[(i + 1) % len(ring)])
        L = float(np.linalg.norm(b - a)); n = max(1, round(L / 3.0))
        names = kinds(i, L, n)
        for k in range(n):
            q0, q1 = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
            p.quad([g(q0, base), g(q1, base), g(q1, y0 + plinth), g(q0, y0 + plinth)], "plinth")
            p.quad([g(q0, y0 + plinth), g(q1, y0 + plinth), g(q1, y1), g(q0, y1)], names[k])


def flat_roof(p, ring, y, over=0.3, deep=0.4, region="roof_flat"):
    """A flat roof over `ring` at `y`, `over` m past the walls, its fascia `deep` m round its edge, its soffit under."""
    o = offset(ring, over)
    for i in range(len(o)):
        a, b = o[i], o[(i + 1) % len(o)]
        L = math.dist(a, b); n = max(1, round(L / 3.0))
        for k in range(n):
            q0 = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
            q1 = (a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n)
            p.quad([g(q0, y - deep), g(q1, y - deep), g(q1, y), g(q0, y)], "fascia")
        w0, w1 = ring[i], ring[(i + 1) % len(ring)]                      # the soffit, from the wall out, facing down
        p.quad([g(w0, y - deep), g(w1, y - deep), g(b, y - deep), g(a, y - deep)], "dark", [(0, 0), (1, 0), (1, 1), (0, 1)])
    xs, ys = [q[0] for q in o], [q[1] for q in o]
    span = max(max(xs) - min(xs), max(ys) - min(ys), 1e-3)
    uvs = [((q[0] - min(xs)) / span, (q[1] - min(ys)) / span) for q in o]
    p.tris([g(q, y) for q in o], region, ear_clip(o), uvs)


def barrack(ring, eave=3.8, door_edge=None, doors=1):
    """A one-storey prefab barrack on `ring` (area frame, centred): panel walls in bays, windows along its sides, doors
    on `door_edge`, the flat roof with its white fascia."""
    ring = ccw(ring)
    longest = max(range(len(ring)), key=lambda i: math.dist(ring[i], ring[(i + 1) % len(ring)]))
    de = longest if door_edge is None else door_edge

    def kinds(i, L, n):
        if L < 4.5:
            return ["bay_plain"] * n
        out = ["bay_window"] * n
        if L < 13:                                                       # an end: a window in its middle only
            out = ["bay_plain"] * n; out[n // 2] = "bay_window"
        if i == de:
            for k in range(doors):
                out[(k + 1) * n // (doors + 1)] = "bay_door"
        return out
    p = Piece()
    walls(p, ring, 0.0, eave - 0.4, kinds)
    flat_roof(p, ring, eave)
    return p


def hall(ring, eave=5.2, ridge=7.4):
    """The vehicle hall: ribbed steel walls, a low gable roof along its long axis, the big doors in both gable ends."""
    ring = ccw(ring)
    e = [math.dist(ring[i], ring[(i + 1) % 4]) for i in range(4)]
    k = 0 if e[0] < e[1] else 1                                           # ring[k] -> ring[k+1] is a gable end
    P = [np.array(ring[(k + j) % 4]) for j in range(4)]
    p = Piece()
    for j in range(4):
        a, b = P[j], P[(j + 1) % 4]
        L = float(np.linalg.norm(b - a))
        if j % 2 == 0:                                                    # a gable end: the doors in the middle
            m = (a + b) / 2; u = (b - a) / L
            d0, d1 = m - u * 3.0, m + u * 3.0
            p.quad([g(d0, -0.6), g(d1, -0.6), g(d1, 4.8), g(d0, 4.8)], "hall_door")
            for q0, q1 in ((a, d0), (d1, b)):
                n = max(1, round(float(np.linalg.norm(q1 - q0)) / 3.0))
                for s in range(n):
                    r0, r1 = q0 + (q1 - q0) * s / n, q0 + (q1 - q0) * (s + 1) / n
                    p.quad([g(r0, -0.6), g(r1, -0.6), g(r1, eave), g(r0, eave)], "hall_wall")
            p.quad([g(d0, 4.8), g(d1, 4.8), g(d1, eave), g(d0, eave)], "hall_wall", [(0, 0.1), (1, 0.1), (1, 0), (0, 0)])
            p.poly([g(a, eave), g(b, eave), g(m, ridge)], "hall_wall", [(0, 1), (1, 1), (0.5, 1 - (ridge - eave) / 5.0)])
        else:
            n = max(1, round(L / 3.0))
            for s in range(n):
                r0, r1 = a + (b - a) * s / n, a + (b - a) * (s + 1) / n
                p.quad([g(r0, -0.6), g(r1, -0.6), g(r1, eave), g(r0, eave)], "hall_wall")
    # The roof: two slopes from the ridge, 0.4 m past the walls all round, in 3 m strips along the hall.
    a0, a1 = (P[0] + P[1]) / 2, (P[2] + P[3]) / 2                       # the ridge's ends
    ax = (a1 - a0) / np.linalg.norm(a1 - a0)
    r0, r1 = a0 - ax * 0.4, a1 + ax * 0.4
    for side in (P[1], P[0]):
        out = side - a0; out = out - ax * float(np.dot(out, ax)); w = float(np.linalg.norm(out)); out /= w
        drop = (ridge - eave) / w * (w + 0.4)
        L = float(np.linalg.norm(r1 - r0)); n = max(1, round(L / 3.0))
        for s in range(n):
            q0, q1 = r0 + (r1 - r0) * s / n, r0 + (r1 - r0) * (s + 1) / n
            e0, e1 = q0 + out * (w + 0.4), q1 + out * (w + 0.4)
            quad = [g(e0, ridge - drop), g(e1, ridge - drop), g(q1, ridge), g(q0, ridge)]
            nrm = np.cross(np.array(quad[1]) - np.array(quad[0]), np.array(quad[2]) - np.array(quad[0]))
            if nrm[1] < 0:
                quad = [quad[1], quad[0], quad[3], quad[2]]
            p.quad(quad, "hall_roof")
            p.quad(quad[::-1], "dark", [(0, 0), (1, 0), (1, 1), (0, 1)])     # its underside, seen past the eaves
    return p


def us_tower(angle):
    """The 1985 observation tower (concrete, 15 m to its aerial): four columns on a 4.4 m square, their braces, the
    closed cabin on them with a band of windows, the open deck above with its railing under a flat steel roof, the stair
    flights climbing its west side."""
    p = Piece(); h = 2.2; c = 0.25
    for x in (-h + c, h - c):
        for z in (-h + c, h - c):
            p.box(x - c, x + c, -1.0, 6.6, z - c, z + c, "concrete", ("front", "back", "left", "right"))
    for y in (2.9, 5.6):                                                  # the braces, all four sides
        for (x0, z0, x1, z1) in ((-h, -h, h, -h), (h, -h, h, h), (h, h, -h, h), (-h, h, -h, -h)):
            p.beam((x0 * 0.9, y, z0 * 0.9), (x1 * 0.9, y, z1 * 0.9), 0.3, "concrete", 0.4)
    p.box(-h, h, 6.6, 9.3, -h, h, "cabin", ("front", "back", "left", "right"), {"left": "concrete", "right": "cabin"})
    p.box(-h, h, 6.4, 6.6, -h, h, "concrete", ("front", "back", "left", "right", "bottom"))
    p.box(-h - 0.3, h + 0.3, 9.3, 9.55, -h - 0.3, h + 0.3, "concrete", ("front", "back", "left", "right", "top", "bottom"))
    for x in (-h, h):                                                     # the deck's railing and the roof's posts
        for z in (-h, h):
            p.beam((x, 9.55, z), (x, 12.6, z), 0.12, "steel")
    for (x0, z0, x1, z1) in ((-h, -h, h, -h), (h, -h, h, h), (h, h, -h, h), (-h, h, -h, -h)):
        p.beam((x0, 10.6, z0), (x1, 10.6, z1), 0.06, "steel")
        p.beam((x0, 10.1, z0), (x1, 10.1, z1), 0.04, "steel")
    p.box(-h - 0.45, h + 0.45, 12.6, 12.8, -h - 0.45, h + 0.45, "steel", ("front", "back", "left", "right", "top", "bottom"))
    p.beam((0.8, 12.8, -0.8), (0.8, 15.0, -0.8), 0.05, "steel")          # the aerial
    # The stairs on the west side (-X): three flights with their landings, as sloped slabs.
    for (y0, y1, z0, z1) in ((0.0, 2.9, 1.6, -1.4), (2.9, 5.6, -1.4, 1.6), (5.6, 9.3, 1.6, -1.9)):
        p.beam((-h - 0.7, y0 + 0.15, z0), (-h - 0.7, y1 + 0.15, z1), 1.1, "concrete", 0.3)
        p.beam((-h - 0.7, y1 + 0.75, z0 * 0.9), (-h - 0.7, y1 + 0.75 + (y0 - y1) * 0.1, z1), 0.04, "steel")
    p.box(-h - 1.3, -h, 2.75, 3.05, -2.0, -0.9, "concrete", ("front", "back", "left", "right", "top", "bottom"))
    p.box(-h - 1.3, -h, 5.45, 5.75, 0.9, 2.0, "concrete", ("front", "back", "left", "right", "top", "bottom"))
    p.turned(angle)
    return p


def guardhouse(p, ring, eave=3.2):
    """A small guardhouse on `ring` (in the node's frame), its flat roof."""
    ring = ccw(ring)
    walls(p, ring, 0.0, eave - 0.4, lambda i, L, n: (["bay_door"] if i == 0 else ["bay_window"]) + ["bay_plain"] * (n - 1))
    flat_roof(p, ring, eave)


def container(ring):
    """A steel container on `ring`, olive drab, 2.6 m high."""
    ring = ccw(ring); p = Piece()
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        p.quad([g(a, -0.3), g(b, -0.3), g(b, 2.6), g(a, 2.6)], "container")
    p.tris([g(q, 2.6) for q in ring], "container", ear_clip(ring), [(0, 0.5), (1, 0.5), (1, 0.6), (0, 0.6)][:len(ring)])
    return p


def shelter(ring):
    """An open shelter on `ring`: four steel posts and a ribbed roof sloping to one side, 3.2 to 2.7 m."""
    ring = ccw(ring); p = Piece()
    for q in ring:
        c = np.array(q) * 0.92
        p.beam(g(c, -0.3), g(c, 3.0), 0.12, "steel")
    o = offset(ring, 0.3)
    ys = [3.2, 3.2, 2.7, 2.7]
    top = [g(q, y) for q, y in zip(o, ys)]
    p.quad(top, "shelter_roof")
    p.quad(top[::-1], "dark", [(0, 0), (1, 0), (1, 1), (0, 1)])
    return p


def middle(ring):
    return (sum(q[0] for q in ring) / len(ring), sum(q[1] for q in ring) / len(ring))


def local(ring, at):
    return [(q[0] - at[0], q[1] - at[1]) for q in ring]


# The camp's buildings: the area package's footprints (pointalpha-1985 buildings.json, from OpenStreetMap), area frame m.
B = {
    "barrack_a": ([(-570.2, -3405.2), (-539.3, -3404.8), (-539.3, -3415.4), (-569.9, -3415.7)], [30721, 30737], "way 121544874, Barrack A (ref 7700)"),
    "barrack_b": ([(-550.6, -3427.1), (-514.3, -3426.3), (-513.9, -3437.3), (-550.6, -3437.7)], [30738], "way 121544873, Barrack B (ref 7701)"),
    "barrack_c": ([(-542.3, -3471.7), (-537.0, -3476.6), (-534.7, -3474.0), (-525.7, -3482.3), (-531.7, -3489.1), (-546.1, -3475.5)], [30748], "way 121544876, Barrack C (ref 7705)"),
    "annex": ([(-520.4, -3498.5), (-531.3, -3488.3), (-527.2, -3483.8), (-516.2, -3494.0)], [30749], "way 135260825"),
    "hall": ([(-614.4, -3377.6), (-626.5, -3368.1), (-608.0, -3344.7), (-595.9, -3354.1)], [30728], "way 135260823, the vehicle hall (Geraetehalle)"),
    "container": ([(-548.3, -3389.3), (-544.5, -3392.3), (-548.3, -3397.6), (-552.5, -3394.2)], [30747], "way 1453735873, container"),
    "shelter": ([(-544.5, -3392.3), (-540.8, -3395.3), (-544.9, -3400.2), (-548.3, -3397.6)], [30746], "way 1453735874, roof"),
}
GUARDHOUSE = [(-438.4, -3470.2), (-443.7, -3475.5), (-449.0, -3470.6), (-443.7, -3465.3)]   # area building 30750
TOWER = (-462.6, -3503.2)                                                                      # way 135260820's middle

nodes_out = []
for name, (ring, replaces, osm) in B.items():
    at = middle(ring); lr = local(ring, at)
    if name.startswith("barrack") or name == "annex":
        p = barrack(lr, doors=2 if name in ("barrack_a", "barrack_b") else 1)
        what = "a one-storey prefab barrack: panel walls, windows, doors, a flat roof under a white fascia"
    elif name == "hall":
        p = hall(lr); what = "the vehicle hall: ribbed steel walls, a low gable roof, big doors in both ends"
    elif name == "container":
        p = container(lr); what = "a steel container"
    else:
        p = shelter(lr); what = "an open shelter on steel posts"
    nodes_out.append((name, p, at, replaces, osm, what))

# The tower and the guardhouse at its gate, one node (the guardhouse is the area's building it stands for; the tower
# has none of its own, so it falls with the guardhouse).
gat = middle(GUARDHOUSE); at = ((TOWER[0] + gat[0]) / 2, (TOWER[1] + gat[1]) / 2)
p = us_tower(math.radians(34.8))
p.moved(TOWER[0] - at[0], -(TOWER[1] - at[1]))
guardhouse(p, local(GUARDHOUSE, at))
nodes_out.append(("tower", p, at, [30750], "way 135260820, the observation tower (1985, 15 m); way 220875078, guardhouse",
                  "the 1985 concrete observation tower (columns, cabin, open deck, roof, aerial, stairs) and the guardhouse beside it"))

# ---- the glTF binary (images embedded)
chunks, views, accessors, off = [], [], [], 0


def blob(buf, target=None):
    global off
    pad = (4 - len(buf) % 4) % 4
    v = {"buffer": 0, "byteOffset": off, "byteLength": len(buf)}
    if target:
        v["target"] = target
    views.append(v); chunks.append(buf + b"\0" * pad); off += len(buf) + pad
    return len(views) - 1


def acc(vals, typ, kind=5126, target=34962, minmax=False):
    flat = [x for v in vals for x in (v if isinstance(v, (tuple, list)) else (v,))]
    buf = struct.pack(f"<{len(flat)}{'f' if kind == 5126 else 'I'}", *flat)
    a = {"bufferView": blob(buf, target), "componentType": kind, "count": len(vals), "type": typ}
    if minmax:
        a["min"] = [min(v[i] for v in vals) for i in range(3)]; a["max"] = [max(v[i] for v in vals) for i in range(3)]
    accessors.append(a); return len(accessors) - 1


meshes, nodes, info = [], [], {}
for name, p, at, replaces, osm, what in nodes_out:
    attrs = {"POSITION": acc(p.pos, "VEC3", minmax=True), "NORMAL": acc(p.nrm, "VEC3"), "TEXCOORD_0": acc(p.uv, "VEC2")}
    meshes.append({"name": name, "primitives": [{"attributes": attrs, "indices": acc(p.idx, "SCALAR", 5125, 34963), "material": 0}]})
    top = max(q[1] for q in p.pos)
    nodes.append({"name": name, "mesh": len(meshes) - 1, "extras": {"at": [round(at[0] - ORIGIN[0], 2), round(at[1] - ORIGIN[1], 2)], "osm": osm, "replaces": replaces, "what": what, "height": round(top, 2), "triangles": p.count()}})
    info[name] = p.count()
root = {"name": "op_alpha", "children": list(range(len(nodes))), "extras": {"origin": list(ORIGIN), "frame": "pointalpha-1985"}}
nodes.append(root)
images = []
for k, f in enumerate(("camp_albedo.png", "camp_normal.png", "camp_orm.png")):
    images.append({"bufferView": blob(open(os.path.join(OUT, f), "rb").read()), "mimeType": "image/png", "name": f[:-4]})
gl = {"asset": {"version": "2.0", "generator": "strikedefendergame assets/landmarks/op-alpha/tools/build_camp.py"},
      "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": meshes,
      "materials": [{"name": "op_alpha", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicRoughnessTexture": {"index": 2}, "metallicFactor": 1.0, "roughnessFactor": 1.0},
                     "normalTexture": {"index": 1}, "occlusionTexture": {"index": 2}}],
      "images": images,
      "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}],
      "textures": [{"source": i, "sampler": 0} for i in range(3)],
      "accessors": accessors, "bufferViews": views}
binb = b"".join(chunks); gl["buffers"] = [{"byteLength": len(binb)}]
js = json.dumps(gl, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binb)) + struct.pack("<II", len(js), 0x4E4F534A) + js
out += struct.pack("<II", len(binb), 0x004E4942) + binb
open(os.path.join(OUT, "op_alpha.glb"), "wb").write(out)
print(info, "total", sum(info.values()))
