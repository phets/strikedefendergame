"""The strike game's F-16C (a video game asset), its airframe built here: a smooth lofted body with its strakes, the
raked chin intake (hollow), the bubble canopy, the wings, tailplanes and fin on thin aerofoils, the ventral fins, the
nozzle's petals, the wingtip rails with their AIM-9s, and the wing tanks on their pylons. Every size is measured from
the public-domain three-view (reference/f16_threeview.svg, tools/measure.py): stations `s` in metres from the pitot's tip
(0) to the tail (15.03), heights `h` above the side view's ground line, half-widths `w` from the middle.

It writes a plain GLB that assets/aircraft/tools/adopt_aircraft.py then cuts, levels and paints (adopt.json). Blender,
headless:

    blender -b --factory-startup -P assets/aircraft/f16/tools/gen_f16.py -- <out .glb>

Blender's frame, the game's: +Y forward (y = 7.515 - s), +Z up (z = h - 1.86, the fuselage's axis), +X right.
Objects: `fuselage_*` (the fixed airframe), `stab_R`, `stab_L` (the all-moving tailplanes, each about its spindle),
`canopy` (its own object, painted dark by the adoption). Materials name their paint (gen_skin, gen_glass, gen_black,
gen_steel, gen_store_white, gen_seeker).
"""
import bpy, bmesh, math, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1:][0]
S0, H0 = 7.515, 1.86
MATS = ["gen_skin", "gen_glass", "gen_black", "gen_steel", "gen_store_white", "gen_seeker", "gen_seat", "gen_suit",
        "gen_vest", "gen_harness", "gen_helmet", "gen_visor", "gen_mask", "gen_hud", "gen_band_yellow", "gen_nozzle", "gen_liner",
        "gen_frame", "gen_burnt"]
M = {k: i for i, k in enumerate(MATS)}


def P(s, w, h):
    """A point in Blender's frame from a station, a half-width (+ right) and a height."""
    return Vector((w, S0 - s, h - H0))


def lerp_table(t, s):
    """Piecewise-linear through [(s, v), ...], held at the ends."""
    if s <= t[0][0]:
        return t[0][1]
    for (s0, v0), (s1, v1) in zip(t, t[1:]):
        if s <= s1:
            return v0 + (v1 - v0) * (s - s0) / max(s1 - s0, 1e-9)
    return t[-1][1]


def smooth_table(t, s):
    """Catmull-Rom through the table's points (smoother than linear for the long profiles)."""
    if s <= t[0][0]:
        return t[0][1]
    if s >= t[-1][0]:
        return t[-1][1]
    for i in range(len(t) - 1):
        if t[i][0] <= s <= t[i + 1][0]:
            break
    p0 = t[max(i - 1, 0)]; p1 = t[i]; p2 = t[i + 1]; p3 = t[min(i + 2, len(t) - 1)]
    u = (s - p1[0]) / max(p2[0] - p1[0], 1e-9)
    m1 = (p2[1] - p0[1]) / max(p2[0] - p0[0], 1e-9) * (p2[0] - p1[0])
    m2 = (p3[1] - p1[1]) / max(p3[0] - p1[0], 1e-9) * (p2[0] - p1[0])
    h00, h10, h01, h11 = 2 * u ** 3 - 3 * u ** 2 + 1, u ** 3 - 2 * u ** 2 + u, -2 * u ** 3 + 3 * u ** 2, u ** 3 - u ** 2
    return h00 * p1[1] + h10 * m1 + h01 * p2[1] + h11 * m2


# ---------------------------------------------------------------- the body's profiles (the three-view, measured)
TIP = 0.93                                                            # the radome's tip (the pitot ahead of it)
ZT = [(TIP, 1.70), (1.0, 1.768), (1.25, 1.878), (1.5, 1.964), (1.75, 2.037), (2.0, 2.102), (2.25, 2.159), (2.5, 2.211),
      (2.75, 2.259), (3.0, 2.303), (3.25, 2.343), (3.31, 2.35), (4.5, 2.49), (5.5, 2.60), (6.4, 2.70), (6.8, 2.62),
      (7.1, 2.59), (7.5, 2.575), (8.3, 2.545), (9.5, 2.533), (11.0, 2.512), (12.5, 2.493), (13.25, 2.484), (13.5, 2.47), (13.75, 2.43), (14.0, 2.39), (14.25, 2.34), (14.45, 2.29)]
ZB = [(TIP, 1.70), (1.0, 1.63), (1.25, 1.597), (1.5, 1.568), (1.75, 1.543), (2.0, 1.522), (2.25, 1.506), (2.5, 1.496),
      (2.75, 1.492), (3.5, 1.50), (4.0, 1.51), (4.75, 1.537), (5.0, 1.52), (6.0, 1.46), (6.8, 1.36), (7.4, 1.12),
      (7.8, 0.975), (8.5, 0.99), (9.5, 1.01), (10.8, 1.03), (12.21, 1.095), (12.5, 1.119), (13.0, 1.166),
      (13.5, 1.216), (14.0, 1.293), (14.45, 1.40)]
WC = [(TIP, 0.0), (1.0, 0.09), (1.25, 0.20), (1.5, 0.28), (1.75, 0.34), (2.0, 0.40), (2.25, 0.45), (2.5, 0.49),
      (2.75, 0.52), (3.0, 0.55), (3.25, 0.57), (3.56, 0.59), (3.63, 0.63), (3.71, 0.68), (4.0, 0.71), (4.42, 0.75),
      (5.1, 0.85), (5.67, 0.98), (6.09, 1.09), (6.32, 1.16), (6.55, 1.24), (6.91, 1.35), (7.18, 1.40), (7.6, 1.42),
      (8.0, 1.30), (8.4, 1.10), (11.2, 1.10), (12.2, 1.10), (14.0, 1.08), (14.45, 0.95)]
ZC = [(TIP, 1.70), (2.0, 1.78), (3.0, 1.82), (3.6, 1.83), (5.0, 1.84), (7.4, 1.87), (8.5, 1.88), (11.5, 1.87),
      (14.45, 1.86)]
T_C = [(TIP, 0.0), (3.55, 0.0), (3.7, 0.012), (7.0, 0.016), (7.6, 0.03), (8.5, 0.06), (11.0, 0.08), (11.6, 0.14),
       (12.2, 0.17), (14.0, 0.17), (14.45, 0.12)]
WT = [(3.55, 0.59), (3.75, 0.53), (4.0, 0.50), (5.0, 0.48), (6.0, 0.50), (6.6, 0.507), (7.1, 0.513), (7.34, 0.557),
      (7.48, 0.593), (7.77, 0.646), (8.28, 0.698), (9.5, 0.72), (10.3, 0.78), (12.6, 0.78), (13.4, 0.66), (14.0, 0.54),
      (14.45, 0.50)]                                                 # (the deck's edges behind the canopy: plan line 36)
# the deck's crown over its edges behind the canopy (side line 86 under the outline): a shallow arch, not a hump
CROWN = [(6.5, 0.10), (7.1, 0.045), (8.2, 0.085), (9.4, 0.09), (13.0, 0.09), (14.45, 0.08)]
FS = [(3.55, 0.0), (3.9, 0.45), (7.0, 0.45), (9.0, 0.5), (12.6, 0.55), (13.6, 0.35), (14.45, 0.25)]
NU = [(TIP, 2.0), (3.55, 2.0), (4.0, 2.4), (6.4, 2.4), (7.0, 2.0), (14.45, 2.0)]
WL = [(3.55, 0.59), (3.8, 0.57), (4.8, 0.56), (6.0, 0.60), (7.8, 0.72), (9.0, 0.78), (11.0, 0.78), (12.2, 0.70),
      (13.4, 0.58), (14.0, 0.50), (14.45, 0.48)]
FL = [(3.55, 0.0), (3.9, 0.40), (4.8, 0.40), (6.5, 0.35), (7.8, 0.2), (8.4, 0.12), (14.45, 0.12)]   # (the drawing: under the strake nearly level, then down)
NL = [(TIP, 2.0), (3.55, 2.0), (4.5, 2.2), (7.8, 2.7), (12.0, 2.6), (14.45, 2.2)]


def superq(cy, cz, ry, rz, n, a0, a1, k):
    """k points on a superellipse's arc from angle a0 to a1 (radians, 0 = +y, pi/2 = +z), about (cy, cz)."""
    out = []
    for i in range(k):
        a = a0 + (a1 - a0) * i / (k - 1)
        c, s_ = math.cos(a), math.sin(a)
        out.append((cy + ry * math.copysign(abs(c) ** (2 / n), c), cz + rz * math.copysign(abs(s_) ** (2 / n), s_)))
    return out


def bezier(p0, p1, p2, k):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1])
            for t in (i / (k - 1) for i in range(k))]


def cubic(p0, p1, p2, p3, k):
    return [tuple((1 - t) ** 3 * p0[i] + 3 * (1 - t) ** 2 * t * p1[i] + 3 * (1 - t) * t * t * p2[i] + t ** 3 * p3[i] for i in (0, 1))
            for t in (j / (k - 1) for j in range(k))]


def resample(pts, k):
    """k points evenly along a polyline by its length."""
    d = [0.0]
    for a, b in zip(pts, pts[1:]):
        d.append(d[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    if d[-1] < 1e-9:
        return [pts[0]] * k
    out, j = [], 0
    for i in range(k):
        t = d[-1] * i / (k - 1)
        while j < len(d) - 2 and d[j + 1] < t:
            j += 1
        f = (t - d[j]) / max(d[j + 1] - d[j], 1e-12)
        out.append((pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f))
    return out


KA, KB, KD, KE = 10, 7, 6, 10                                       # points: top lobe, upper fillet, lower fillet, belly
BELL_IN = 0.5                                                         # where the top's points split between its two segments
# the top of each section, read from the owner's cross-sections drawing (2026-11-30; stations s 2.06 to 13.45): its
# height over the strake, h(u) = min(1, M (1 - u)^P) with a rounded crown (u the share of the half-width): under the
# canopy steep (M 2.2), mid-body a straight slope to a sharp strake edge (P 1), forward of the wing a little concave near
# the edge (P 1.35), aft of the wing a quick fall onto the booms' long flat top (P 2.2); at the tail a round barrel
# (an ellipse 0.64 of the half-width, E 1) with the booms' blocks on its sides
TOP_M = [(3.6, 2.2), (4.6, 2.2), (5.8, 1.35), (7.1, 1.6), (8.4, 1.24), (9.7, 1.15), (10.9, 1.8), (12.2, 1.8), (14.45, 1.8)]
TOP_P = [(3.6, 1.35), (5.8, 1.35), (7.1, 1.8), (8.4, 1.0), (9.7, 1.0), (10.9, 2.2), (14.45, 2.2)]
TOP_E = [(12.2, 0.0), (13.45, 1.0), (14.45, 1.0)]


def _nose(s, zt, zb, wc, zc):
    """The nose's ellipse in the chined section's segments: the lobe to 35 degrees, the 'fillet' on to the side."""
    e = 0.004
    A = resample(superq(0, zc, wc, zt - zc, 2.0, math.pi / 2, math.radians(35), 30), KA)
    B = resample(superq(0, zc, wc, zt - zc, 2.0, math.radians(35), 0, 20), KB)
    C = [(wc, zc + e), (wc + 0.001, zc), (wc, zc - e)]
    D = resample(superq(0, zc, wc, zc - zb, 2.0, 0, -math.radians(35), 20), KD)
    E = resample(superq(0, zc, wc, zc - zb, 2.0, -math.radians(35), -math.pi / 2, 30), KE)
    return A[:-1] + B[:-1] + C + D[1:] + E[1:]


def _chined(s, zt, zb, wc, zc):
    t = max(smooth_table(T_C, s), 0.006)
    wt, wl = min(smooth_table(WT, s), wc - 0.01), min(smooth_table(WL, s), wc - 0.01)
    zs = zc + t + smooth_table(FS, s) * (zt - zc - t)
    zl = zc - t - smooth_table(FL, s) * (zc - t - zb)
    nl = smooth_table(NL, s)
    # the top: a bell, as the F-16's own cross-sections draw it (the owner's sections, 2026-11-30): rounded only near the
    # middle, then a long, gentle concave flare out to the strake's thin edge, meeting it nearly flat; never a deck with
    # shoulders, never a broad arch
    m, pw, e = smooth_table(TOP_M, s), smooth_table(TOP_P, s), smooth_table(TOP_E, s)
    smin = lambda a, b: -0.08 * math.log(math.exp(-a / 0.08) + math.exp(-b / 0.08))
    top_h = lambda u: zc + t + (zt - zc - t) * ((1 - e) * min(1.0, smin(1.0, m * (1 - u) ** pw) + 0.055)
                                                 + e * math.sqrt(max(0.0, 1 - (u / 0.64) ** 2)))
    A = resample([(u * wc, top_h(u)) for u in (BELL_IN * i / 40 for i in range(41))], KA)
    B = resample([(u * wc, top_h(u)) for u in (BELL_IN + (1 - BELL_IN) * i / 60 for i in range(61))], KB)
    C = [(wc, zc + t), (wc + min(0.012, t), zc), (wc, zc - t)]
    D = resample(bezier((wc, zc - t), (wl + 0.18 * (wc - wl), zc - t - 0.02), (wl, zl), 30), KD)
    E = resample(superq(0, zl, wl, max(zl - zb, 0.01), nl, 0, -math.pi / 2, 40), KE)
    return A[:-1] + B[:-1] + C + D[1:] + E[1:]


def section(s):
    """The body's right half at station s, from the top's middle to the belly's: [(w, h)], the same count at every
    station, each segment (top lobe, upper fillet, the strake's edge, lower fillet, belly) on its own points, so the
    loft's lines run straight along the body; the nose's ellipse blended into the chined section from s 3.4 to 3.75."""
    zt, zb, wc, zc = smooth_table(ZT, s), smooth_table(ZB, s), smooth_table(WC, s), smooth_table(ZC, s)
    if s <= 3.4:
        return _nose(s, zt, zb, wc, zc)
    if s >= 3.75:
        return _chined(s, zt, zb, wc, zc)
    f = (s - 3.4) / 0.35; f = f * f * (3 - 2 * f)
    a_, b_ = _nose(s, zt, zb, wc, zc), _chined(s, zt, zb, wc, zc)
    return [(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f) for (x0, y0), (x1, y1) in zip(a_, b_)]


def body_top(s, w):
    """The body's surface height at station s, half-width w, on its upper side (from the section's top to the strake)."""
    half = section(s)
    up = half[:KA + KB - 1]
    for (w0, h0), (w1, h1) in zip(up, up[1:]):
        if (w0 - w) * (w1 - w) <= 0 and abs(w1 - w0) > 1e-6:
            return h0 + (h1 - h0) * (w - w0) / (w1 - w0)
    return up[-1][1] if w > up[-1][0] else up[0][1]


def stations():
    """The loft's stations: close at the nose and round the canopy's ends and the intake, sparse along the middle."""
    out, s = [], TIP
    while s < 14.45:
        out.append(s)
        s += 0.03 if s < 1.1 else 0.08 if s < 1.8 else 0.16 if s < 3.3 else 0.1 if s < 8.6 else 0.2 if s < 13.2 else 0.1
    return out + [14.45]


def loft(bm, rings, mat, cap0=False, cap1=False, closed=True):
    """Faces between consecutive rings of verts (each ring a list of BMVerts, closed round)."""
    for A, B in zip(rings, rings[1:]):
        n = len(A)
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            vs = [A[i], A[j], B[j], B[i]]
            if len(set(id(v) for v in vs)) < 3:
                continue
            try:
                f = bm.faces.new(list(dict.fromkeys(vs))); f.material_index = mat
            except ValueError:
                pass
    for R, on, flip in ((rings[0], cap0, True), (rings[-1], cap1, False)):
        if on:
            uniq = list(dict.fromkeys(R))
            if len(uniq) > 2:
                f = bm.faces.new(uniq[::-1] if flip else uniq); f.material_index = mat


def body(bm):
    rings = []
    tip = bm.verts.new(P(TIP - 0.004, 0, lerp_table(ZC, TIP)))
    for s in stations()[1:]:
        half = section(s)
        right = [P(s, w, h) for w, h in half]
        left = [P(s, -w, h) for w, h in half[::-1][1:-1]]
        rings.append([bm.verts.new(p) for p in right + left])
    n = len(rings[0])
    for i in range(n):                                                # the radome's point
        f = bm.faces.new([tip, rings[0][(i + 1) % n], rings[0][i]]); f.material_index = M["gen_skin"]
    loft(bm, rings, M["gen_skin"])
    # the end round the nozzle, the booms' backs: a ring from the body's outline in to the nozzle's (its opening left
    # free), each point taken in toward the nozzle's axis along its own angle
    s_end, cz = stations()[-1], 1.86
    inner = []
    for v in rings[-1]:
        w, h = v.co.x, v.co.z + H0
        a = math.atan2(h - cz, w)
        inner.append(bm.verts.new(P(s_end, 0.47 * math.cos(a), cz + 0.47 * math.sin(a))))
    loft(bm, [rings[-1], inner], M["gen_skin"])
    # the cockpit's opening under the canopy: the body's top inside the canopy's foot taken away (the tub shows through)
    cut_ = []
    for f in bm.faces:
        c = f.calc_center_median(); s_ = S0 - c.y
        if 3.5 < s_ < 6.0 and abs(c.x) < lerp_table(CAN_W, s_) - 0.02 and c.z + H0 > smooth_table(ZT, s_) - 0.15:
            cut_.append(f)
    bmesh.ops.delete(bm, geom=cut_, context="FACES")


# ---------------------------------------------------------------- the canopy, on its sill
CAN_TOP = [(3.31, 2.35), (3.5, 2.486), (3.75, 2.639), (4.0, 2.772), (4.25, 2.878), (4.5, 2.942), (4.75, 2.971),
           (5.0, 2.979), (5.25, 2.970), (5.5, 2.950), (5.75, 2.918), (6.0, 2.875), (6.25, 2.823), (6.5, 2.762), (6.64, 2.73)]
CAN_W = [(3.31, 0.03), (3.41, 0.10), (3.46, 0.16), (3.58, 0.25), (3.68, 0.31), (4.07, 0.39), (4.6, 0.43), (4.95, 0.43),
         (5.5, 0.41), (6.07, 0.33), (6.45, 0.18), (6.64, 0.06)]


def canopy(bm):
    rings, k = [], 13
    ss = [3.31 + (6.64 - 3.31) * i / 40 for i in range(41)]
    for s in ss:
        zt, w = smooth_table(CAN_TOP, s), lerp_table(CAN_W, s)
        zs = body_top(s, w) - 0.01                                    # its foot on the body's own surface
        arc = superq(0, zs, w, max(zt - zs, 0.005), 2.3, 0, math.pi, k)
        rings.append([bm.verts.new(P(s, a, b)) for a, b in arc])
    loft(bm, rings, M["gen_glass"], closed=False)


FAIR_W = [(5.56, 0.338), (6.02, 0.295), (6.27, 0.264), (6.52, 0.224), (6.77, 0.176), (7.03, 0.14), (7.21, 0.116),
          (7.40, 0.091), (7.60, 0.065), (7.81, 0.041), (7.99, 0.021), (8.15, 0.007), (8.263, 0.0)]   # plan line 46
FAIR_TOP = [(5.56, 2.90), (6.25, 2.80), (6.5, 2.762), (6.75, 2.70), (7.0, 2.651), (7.25, 2.615), (7.5, 2.587),
            (7.75, 2.565), (8.0, 2.549), (8.263, 2.545)]             # the side's outline


def fairing(bm):
    """The canopy's fairing behind the glass: a ridge narrowing and falling to a point on the deck at s 8.26 (the plan's
    line 46, the side's outline), its foot sunk into the deck."""
    rings = []
    ss = [5.56 + (8.263 - 5.56) * i / 30 for i in range(31)]
    for s in ss:
        w = max(lerp_table(FAIR_W, s), 0.004)
        top = smooth_table(FAIR_TOP, s)
        foot = smooth_table(ZT, s) - smooth_table(CROWN, s) - 0.03 if s > 6.2 else smooth_table(ZT, s) - 0.05
        arc = superq(0, foot, w, max(top - foot, 0.004), 2.2, 0, math.pi, 15)
        rings.append([bm.verts.new(P(s, a, b)) for a, b in arc])
    loft(bm, rings, M["gen_skin"], closed=False)


def canopy_bow(bm):
    """The canopy's frame: the bubble itself is frameless (one piece over the pilot); its only bow stands behind the
    seat's headbox (s 5.97, upright), and along its foot a thin sill hugging the body, both in the body's grey."""
    rings = []
    for s in (5.95, 5.99):
        zt, w = smooth_table(CAN_TOP, s), lerp_table(CAN_W, s)
        zs = body_top(s, w) - 0.01
        arc = superq(0, zs, w + 0.006, max(zt - zs, 0.005) + 0.006, 2.3, 0, math.pi, 13)
        rings.append([bm.verts.new(P(s, a, b)) for a, b in arc])
    loft(bm, rings, M["gen_frame"], closed=False)
    for side in (1, -1):
        strip = []
        for s in [3.36 + (6.6 - 3.36) * i / 32 for i in range(33)]:
            w = lerp_table(CAN_W, s)
            pts = [(w - 0.012, body_top(s, w - 0.012) + 0.003), (w + 0.004, body_top(s, w + 0.004) + 0.003),
                   (w + 0.002, body_top(s, w) + 0.010)]
            strip.append([bm.verts.new(P(s, side * a_, b_)) for a_, b_ in pts])
        loft(bm, strip, M["gen_frame"], closed=False)


def blob(bm, c, r, mat, rot=0.0, n=12, rings=8, squash=None):
    """An ellipsoid about c (s, w, h), radii r (along s, across, up), pitched `rot` radians (nose up positive) about the
    across axis; `squash` (a, b) flattens it where its forward coordinate is past a (the visor's or mask's cut)."""
    from mathutils import Matrix
    R = Matrix.Rotation(rot, 3, "X")
    verts = []
    for i in range(rings + 1):
        th = math.pi * i / rings
        ring = []
        for k in range(n):
            ph = 2 * math.pi * k / n
            v = Vector((r[1] * math.sin(th) * math.cos(ph), -r[0] * math.cos(th), r[2] * math.sin(th) * math.sin(ph)))
            v = R @ v
            ring.append(bm.verts.new(P(c[0], c[1], c[2]) + v))
        verts.append(ring)
    for A, B in zip(verts, verts[1:]):
        for k in range(n):
            j = (k + 1) % n
            bm.faces.new([A[k], A[j], B[j], B[k]]).material_index = mat


def slab(bm, c, size, mat, rot=0.0):
    """A box about c (s, w, h), sizes (along s, across, up), pitched `rot` radians about the across axis."""
    from mathutils import Matrix
    R = Matrix.Rotation(rot, 3, "X")
    vs = []
    for sz in (-1, 1):
        for sy in (-1, 1):
            for sx in (-1, 1):
                v = R @ Vector((sx * size[1] / 2, -sy * size[0] / 2, sz * size[2] / 2))
                vs.append(bm.verts.new(P(c[0], c[1], c[2]) + v))
    for q in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)):
        bm.faces.new([vs[i] for i in q]).material_index = mat


RECLINE = math.radians(30)                                            # the ACES II seat's back from the vertical


def cockpit(bm):
    """The cockpit as seen through the canopy (low-poly, the volumes that read from outside): the tub, the coaming over
    the instrument panel, the head-up display's base, frame and two combiner glasses, the ACES II seat reclined 30
    degrees with its headbox, and the pilot (the owner's request, 2026-11-30): helmet with its dark visor, oxygen mask
    and hose, neck, shoulders and chest in the flight suit, the life vest and the harness's straps, the upper arms."""
    def box(c, sz, mat):
        slab(bm, c, sz, mat)
    box((4.75, 0.0, 2.08), (1.9, 0.70, 0.06), M["gen_seat"])         # the floor
    for sd in (1, -1):                                                # the tub's walls, up to the sill along the opening
        wall = []
        for s in [3.55 + (5.95 - 3.55) * i / 16 for i in range(17)]:
            w = max(lerp_table(CAN_W, s) - 0.03, 0.05)
            wall.append([bm.verts.new(P(s, sd * w, 2.08)), bm.verts.new(P(s, sd * w, body_top(s, w + 0.03) - 0.01))])
        loft(bm, wall, M["gen_seat"], closed=False)
        con = []                                                      # the side console: a ledge along the wall, its top
        for s in [4.45 + (5.55 - 4.45) * i / 8 for i in range(9)]:    # flat below the sill, its face falling to the floor
            w = max(lerp_table(CAN_W, s) - 0.03, 0.05); top = body_top(s, w + 0.03) - 0.16
            con.append([bm.verts.new(P(s, sd * w, top)), bm.verts.new(P(s, sd * (w - 0.12), top)),
                        bm.verts.new(P(s, sd * (w - 0.13), 2.09))])
        loft(bm, con, M["gen_seat"], closed=False)
    box((5.95, 0.0, 2.4), (0.03, 0.62, 0.66), M["gen_seat"])         # the bulkhead behind the seat
    # the coaming: a wedge over the instrument panel, its top falling toward the nose
    cw = lambda s: 2 * (lerp_table(CAN_W, s) - 0.07)                 # meeting the walls, inside the skin
    slab(bm, (4.06, 0.0, 2.43), (0.42, cw(4.06), 0.10), M["gen_black"], rot=math.radians(-12))
    slab(bm, (4.27, 0.0, 2.30), (0.06, cw(4.27), 0.26), M["gen_black"])  # the instrument panel's face
    # the head-up display: its base on the coaming, its frame, its two combiner glasses leaning back
    slab(bm, (3.98, 0.0, 2.53), (0.20, 0.26, 0.10), M["gen_black"])
    for sd in (1, -1):                                                # its frame: two posts and a top bar, leaning back
        slab(bm, (4.03, sd * 0.115, 2.67), (0.025, 0.02, 0.22), M["gen_black"], rot=math.radians(-22))
    slab(bm, (4.07, 0.0, 2.775), (0.025, 0.25, 0.02), M["gen_black"], rot=math.radians(-22))
    slab(bm, (4.02, 0.0, 2.67), (0.006, 0.21, 0.19), M["gen_hud"], rot=math.radians(-22))   # its two combiner glasses
    slab(bm, (4.06, 0.0, 2.68), (0.006, 0.21, 0.17), M["gen_hud"], rot=math.radians(-22))
    # the seat: its pan, its back reclined 30 degrees, its headbox, the yellow and black handle between the knees
    slab(bm, (5.05, 0.0, 2.26), (0.48, 0.50, 0.12), M["gen_seat"])
    back = lambda u: (5.34 + 0.5 * math.sin(RECLINE) * u, 2.30 + 0.5 * math.cos(RECLINE) * u)   # (the pilot sits high: photos)
    s_, h_ = back(0.5)
    slab(bm, (s_ + 0.06, 0.0, h_), (0.12, 0.48, 0.58), M["gen_seat"], rot=-RECLINE)
    s_, h_ = back(0.96)                                                # the ACES II headbox: one block, its pad, the
    slab(bm, (s_ + 0.07, 0.0, h_ - 0.02), (0.17, 0.38, 0.26), M["gen_seat"], rot=-RECLINE)   # parachute pack behind
    slab(bm, (s_ - 0.02, 0.0, h_ - 0.02), (0.03, 0.26, 0.18), M["gen_black"], rot=-RECLINE)
    slab(bm, (s_ + 0.19, 0.0, h_ - 0.10), (0.10, 0.36, 0.30), M["gen_seat"], rot=-RECLINE)
    slab(bm, (4.78, 0.0, 2.30), (0.05, 0.10, 0.10), M["gen_band_yellow"])
    # the pilot, leaning back with the seat: the chest, the two shoulders, the life vest's lobes, the harness's straps
    # over the shoulders and down the chest, the upper arms
    s_, h_ = back(0.62)
    blob(bm, (s_ - 0.11, 0.0, h_ - 0.02), (0.14, 0.20, 0.26), M["gen_suit"], rot=RECLINE, n=16, rings=10)
    for sd in (1, -1):
        blob(bm, (s_ - 0.08, sd * 0.17, h_ + 0.07), (0.11, 0.09, 0.07), M["gen_suit"], rot=RECLINE, n=12, rings=8)   # the shoulders
        for t in range(4):                                            # a strap: over the shoulder, down the chest
            u = t / 3
            blob(bm, (s_ - 0.04 - 0.17 * u, sd * 0.11, h_ + 0.18 - 0.26 * u), (0.03, 0.03, 0.06), M["gen_harness"], rot=RECLINE * u, n=8, rings=5)
        blob(bm, (s_ - 0.17, sd * 0.25, h_ - 0.10), (0.19, 0.065, 0.065), M["gen_suit"], rot=math.radians(-20), n=10, rings=7)
    # the neck, the helmet with its visor, the oxygen mask and its hose
    s_, h_ = back(0.98)
    blob(bm, (s_ - 0.13, 0.0, h_ - 0.11), (0.06, 0.06, 0.07), M["gen_suit"], n=8, rings=5)
    hc = (s_ - 0.15, 0.0, h_ + 0.02)
    blob(bm, hc, (0.175, 0.15, 0.17), M["gen_helmet"], rot=RECLINE * 0.5, n=24, rings=14)            # the shell
    blob(bm, (hc[0] - 0.07, 0.0, hc[2] - 0.005), (0.13, 0.142, 0.09), M["gen_visor"], rot=RECLINE * 0.5, n=20, rings=10)  # the visor down
    blob(bm, (hc[0] - 0.135, 0.0, hc[2] - 0.085), (0.045, 0.045, 0.045), M["gen_mask"], n=12, rings=8)  # the mask
    blob(bm, (hc[0] - 0.09, 0.05, hc[2] - 0.21), (0.03, 0.022, 0.09), M["gen_mask"], rot=math.radians(30), n=8, rings=6)


# ---------------------------------------------------------------- the chin intake: outer skin, lip, duct, its dark end
I_BOT = [(4.84, 0.944), (5.25, 0.944), (7.75, 0.969), (8.0, 0.975)]
I_W = [(4.84, 0.64), (5.2, 0.69), (6.0, 0.71), (7.0, 0.72), (8.0, 0.72)]
I_TOP = 1.62


def intake_section(s, scale=1.0):
    hb, w = lerp_table(I_BOT, s), lerp_table(I_W, s)
    hc = (hb + I_TOP) / 2; rz = (I_TOP - hb) / 2
    # a rounded box, flatter at the top (under the body), its lower corners round: the intake's "smile"
    return superq(0, hc, w * scale, rz * scale, 2.6, -math.pi / 2, 3 * math.pi / 2, 33)[:-1]


def intake(bm):
    outer, inner = [], []
    for k, s in enumerate([4.84 + (8.0 - 4.84) * i / 24 for i in range(25)]):
        ring = []
        for a, b in intake_section(s):
            rake = (b - lerp_table(I_BOT, s)) / (I_TOP - lerp_table(I_BOT, s)) * 0.18 if k == 0 else 0.0
            ring.append(bm.verts.new(P(s + rake, a, b)))
        outer.append(ring)
    for k, (s, sc) in enumerate(((4.86, 0.93), (5.2, 0.88), (5.9, 0.80))):
        ring = []
        hb = lerp_table(I_BOT, s); hc = (hb + I_TOP) / 2
        for a, b in intake_section(s, sc):
            rake = (b - (hc - (hc - hb) * sc)) / ((I_TOP - hb) * sc) * 0.18 if k == 0 else 0.0
            ring.append(bm.verts.new(P(s + rake, a, b)))
        inner.append(ring)
    loft(bm, outer, M["gen_skin"])
    loft(bm, [outer[0], inner[0]], M["gen_skin"])                    # the lip
    loft(bm, inner, M["gen_black"], cap1=True)                        # the duct, dark, closed at its far end
    for f in bm.faces[-(len(inner[0]) * 2 + 1):]:                     # the duct faces inward
        pass


# ---------------------------------------------------------------- aerofoil surfaces
def aerofoil(c, t, k=12, camber=0.0):
    """A thin aerofoil's outline, chord 1 from the leading edge (x 0) to the trailing edge (x 1): [(x, z)] round from the
    trailing edge over the top, k points a side; NACA 4-digit thickness scaled to t, a little camber."""
    xs = [(1 - math.cos(math.pi * i / (k - 1))) / 2 for i in range(k)]
    yt = lambda x: 5 * t * (0.2969 * math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)
    yc = lambda x: camber * 4 * x * (1 - x)
    top = [(x, yc(x) + yt(x)) for x in xs[::-1]]
    bot = [(x, yc(x) - yt(x)) for x in xs[1:-1]]
    return top + bot


def surface(bm, spans, mat, closed_tip=True):
    """A lifting surface from spanwise slices: each slice (le, te, offset fn) giving its leading and trailing edges' 3D
    points and the thickness ratio; lofted, its tip closed."""
    rings = []
    for le, te, t, up in spans:
        foil = aerofoil(1, t)
        chord = (te - le)
        ring = [bm.verts.new(le + chord * x + up * (z * chord.length)) for x, z in foil]
        rings.append(ring)
    loft(bm, rings, mat, cap0=True, cap1=closed_tip)


WING_H = 1.88


def wing(bm, side):
    ys = [0.95, 1.42, 2.0, 2.6, 3.1, 3.56, 3.95, 4.3, 4.53]
    spans = []
    for y in ys:
        le_s = 7.21 + (y - 1.10) * (10.01 - 7.21) / (4.53 - 1.10)
        te_s = 11.12                                                  # the trailing edge, straight across (the rail runs on to 11.39)
        t = 0.040 - 0.004 * (y - 1.0) / 3.5
        spans.append((P(le_s, side * y, WING_H), P(te_s, side * y, WING_H), t, Vector((0, 0, 1))))
    if side < 0:
        spans = spans                                                 # (the loft's winding is fixed by recalc later)
    surface(bm, spans, M["gen_skin"])


def stab(bm, side):
    """A tailplane, 10 degrees anhedral, about its own spindle's frame later (built in place)."""
    ys = [0.98, 1.3, 1.7, 2.1, 2.5, 2.75, 2.814]
    spans = []
    for y in ys:
        le_s = 12.18 + (y - 1.102) * (13.608 - 12.18) / (2.814 - 1.102)
        te_s = 14.565 if y < 2.6 else 14.565 - (y - 2.6) / 0.214 * 0.23
        if y >= 2.81:
            le_s, te_s = 13.7, 14.33
        h = 1.80 - (y - 0.98) * math.tan(math.radians(10))
        spans.append((P(le_s, side * y, h), P(te_s, side * y, h), 0.045 - 0.01 * (y - 1) / 1.8, Vector((0, 0, 1))))
    surface(bm, spans, M["gen_skin"])


def fin(bm):
    """The fin in the plane x 0, from horizontal slices: its dorsal fillet low and long, its base fairing thick."""
    hs = [2.42, 2.6, 2.8, 3.05, 3.5, 4.0, 4.5, 4.85, 5.02, 5.09]
    spans = []
    for h in hs:
        if h < 3.1:
            le = 9.5 + (h - 2.5) / (3.1 - 2.5) * (11.8 - 9.5) if h > 2.5 else 9.3
            te = 14.48
        else:
            le = 11.8 + (h - 3.1) * (13.9 - 11.8) / (5.09 - 3.1)
            te = 14.11 + (h - 3.05) * (15.0 - 14.11) / (5.0 - 3.05)
        if h >= 5.0:
            te = 14.95 - (h - 5.0) / 0.09 * 0.12
        chord = te - le
        t = min(0.05, 0.13 / max(chord, 0.1)) if h < 3.1 else 0.05 - 0.015 * (h - 3.1) / 2.0
        spans.append((Vector((0, S0 - le, h - H0)), Vector((0, S0 - te, h - H0)), t, Vector((1, 0, 0))))
    surface(bm, spans, M["gen_skin"])


def ventral(bm, side):
    """A ventral fin: the three-view's outline (s 10.76 to 12.21), 15 degrees out from the vertical, 30 mm thick."""
    poly = [(10.758, 1.155), (11.128, 0.543), (12.209, 0.789), (12.195, 1.211)]
    cant = math.radians(15); y0 = 0.62
    for d in (-0.015, 0.015):
        pass
    vs = []
    for d in (-0.015, 0.015):
        ring = []
        for s, h in poly:
            dz = 1.15 - h
            ring.append(bm.verts.new(Vector((side * (y0 + dz * math.sin(cant)) + d, S0 - s, h - H0))))
        vs.append(ring)
    a, b = vs
    bm.faces.new(a[::-1]).material_index = M["gen_skin"]; bm.faces.new(b).material_index = M["gen_skin"]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([a[i], a[j], b[j], b[i]]).material_index = M["gen_skin"]


def lathe(bm, prof, n, mat, at, axis_y=True, petals=0):
    """A body of revolution along -s (forward +Y): prof [(s, r)], centred at `at` (w, h); petals ridges, if any."""
    rings = []
    for s, r in prof:
        ring = []
        for k in range(n):
            a = 2 * math.pi * k / n
            rr = r * (1 + (0.012 if petals and k % 2 == 0 else 0.0))
            ring.append(bm.verts.new(P(s, at[0] + rr * math.cos(a), at[1] + rr * math.sin(a))))
        rings.append(ring)
    loft(bm, rings, mat)
    return rings


def shell_ring(bm, prof_out, prof_in, n, mat, at, a0=0.0, a1=2 * math.pi, cap=True, tip=0.0):
    """A closed thin shell of revolution (or a sector of one, a0 to a1): its outer surface on prof_out [(s, r)], its
    inner on prof_in, joined at both ends, so its faces all look outward from the solid (the inside of a tube looks in)."""
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    k = n if full else n + 1

    def ring(sv, r, last):                                            # (a sector's end pointed: its edges `tip` m shorter)
        cut = lambda i: tip * abs(2 * i / n - 1) if last else 0.0
        return [bm.verts.new(P(sv - cut(i), at[0] + r * math.cos(a0 + (a1 - a0) * i / n), at[1] + r * math.sin(a0 + (a1 - a0) * i / n))) for i in range(k)]
    outer = [ring(sv, r, j == len(prof_out) - 1) for j, (sv, r) in enumerate(prof_out)]
    inner = [ring(sv, r, j == len(prof_in) - 1) for j, (sv, r) in enumerate(prof_in)]
    loft(bm, outer, mat, closed=full)
    loft(bm, inner, mat, closed=full)
    loft(bm, [outer[0], inner[0]], mat, closed=full)
    loft(bm, [outer[-1], inner[-1]], mat, closed=full)
    if not full:                                                      # a sector's two long edges
        for j in (0, k - 1):
            for A, B, C, D in zip([o[j] for o in outer], [o[j] for o in outer[1:]], [i_[j] for i_ in inner[1:]], [i_[j] for i_ in inner]):
                bm.faces.new([A, B, C, D]).material_index = mat


def nozzle(bm):
    """The F100's nozzle: 24 outer petals (the 'turkey feathers') in dull light metal, every other one riding over its
    neighbours, converging over the exit, a dark burnt cone showing in the gaps between them; 24 inner, divergent
    petals in burnt metal; inside, the afterburner's liner (a heat-tinted tube with its
    cooling rings), the flame holder's rings and struts, and the turbine's dark cone deep in."""
    c = (0, 1.86); n_ = 24; da = 2 * math.pi / n_
    for k in range(n_):                                               # the outer petals, every other one a layer higher,
        lift = 0.010 if k % 2 else 0.0                                # converging, each ending in a point
        a0, a1 = (k * da - 0.012, (k + 1) * da + 0.012) if k % 2 else (k * da + 0.006, (k + 1) * da - 0.006)
        r = lambda sv: 0.505 - 0.10 * max(0.0, sv - 14.12) / 0.58 + lift
        prof = [(sv, r(sv)) for sv in (14.10, 14.30, 14.50, 14.70)]
        shell_ring(bm, prof, [(sv, rv - 0.007) for sv, rv in prof], 4, M["gen_nozzle"], c, a0, a1, tip=0.06)
    # under the petals, a dark burnt cone: it shows in the gaps between them
    shell_ring(bm, [(14.10, 0.494), (14.62, 0.405)], [(14.10, 0.486), (14.62, 0.397)], 48, M["gen_burnt"], c)
    for k in range(n_):                                               # the inner, divergent petals
        a0, a1 = k * da - 0.02, (k + 1) * da + 0.02
        prof = [(14.40, 0.41), (14.60, 0.395), (14.73, 0.40)]
        shell_ring(bm, prof, [(sv, rv - 0.008) for sv, rv in prof], 3, M["gen_burnt"], c, a0, a1)
    # the liner: a tube from the nozzle back to the flame holder, its cooling rings
    shell_ring(bm, [(13.45, 0.42), (14.45, 0.42)], [(13.45, 0.40), (14.45, 0.40)], 32, M["gen_liner"], c)
    for sv in (13.65, 13.85, 14.05, 14.25):
        shell_ring(bm, [(sv, 0.40), (sv + 0.03, 0.40)], [(sv, 0.385), (sv + 0.03, 0.385)], 32, M["gen_burnt"], c)
    # the flame holder: two rings and eight struts; the turbine's cone behind them
    for r0 in (0.27, 0.15):
        shell_ring(bm, [(13.55, r0 + 0.02), (13.60, r0 + 0.02)], [(13.55, r0), (13.60, r0)], 24, M["gen_burnt"], c)
    for k in range(8):
        a = k * math.pi / 4
        shell_ring(bm, [(13.55, 0.40), (13.60, 0.40)], [(13.55, 0.06), (13.60, 0.06)], 1, M["gen_burnt"], c, a - 0.03, a + 0.03)
    lathe(bm, [(13.45, 0.40), (13.40, 0.30), (13.30, 0.05), (13.28, 0.0)], 24, M["gen_black"], c)


def pitot(bm):
    lathe(bm, [(0.0, 0.006), (0.05, 0.012), (0.45, 0.014), (0.47, 0.024), (0.75, 0.028), (TIP + 0.01, 0.04)], 10,
          M["gen_steel"], (0, lerp_table(ZC, TIP)))


def rail(bm, side):
    """The wingtip launcher rail (y 4.53 to 4.72, s 8.93 to 11.39), its nose rounded."""
    y0, y1, s0, s1 = 4.53, 4.72, 8.93, 11.39
    h0, h1 = WING_H - 0.06, WING_H + 0.05
    rings = []
    for s in (s0, s0 + 0.06, s0 + 0.25, s1):
        k = 0.4 if s == s0 else 0.8 if s == s0 + 0.06 else 1.0
        cy, cz = (y0 + y1) / 2, (h0 + h1) / 2
        ring = [P(s, side * (cy + (y - cy) * k), cz + (h - cz) * k) for y, h in ((y0, h0), (y1, h0), (y1, h1), (y0, h1))]
        rings.append([bm.verts.new(p) for p in ring])
    loft(bm, rings, M["gen_skin"], cap0=True, cap1=True)


def aim9(bm, side):
    """An AIM-9 on the rail's outer side: 2.87 m, 127 mm; its canards ahead, its rollerons aft."""
    y, h = side * 4.80, WING_H - 0.01
    L, r, s0 = 2.87, 0.0635, 8.6
    prof = [(s0 + L, 0.045), (s0 + L - 0.02, r), (s0 + 0.18, r), (s0 + 0.05, 0.04), (s0, 0.0)]
    lathe(bm, prof, 12, M["gen_store_white"], (y, h))
    lathe(bm, [(s0 + 0.05, 0.04), (s0 - 0.001, 0.004)], 12, M["gen_seeker"], (y, h))
    for (a, b, sp, sw) in ((s0 + 0.35, s0 + 0.62, 0.11, 0.08), (s0 + L - 0.45, s0 + L - 0.02, 0.17, 0.12)):
        for k in range(4):
            ang = math.pi / 4 + k * math.pi / 2
            ca, sa = math.cos(ang), math.sin(ang)
            q = [(a, r), (b, r), (b - sw, r + sp), (a, r + sp)]
            for d in (-0.003, 0.003):
                pass
            vs = [bm.verts.new(P(ss, y / side * side + rr * ca * side - sa * 0.003 * side, h + rr * sa + ca * 0.003)) for ss, rr in q]
            ws = [bm.verts.new(P(ss, y / side * side + rr * ca * side + sa * 0.003 * side, h + rr * sa - ca * 0.003)) for ss, rr in q]
            bm.faces.new(vs).material_index = M["gen_store_white"]; bm.faces.new(ws[::-1]).material_index = M["gen_store_white"]
            for i in range(4):
                j = (i + 1) % 4
                bm.faces.new([vs[i], ws[i], ws[j], vs[j]]).material_index = M["gen_store_white"]


def tank(bm, side):
    """A 370-gallon wing tank on station 4 or 6 (y 2.05), its pylon above it; 4.65 m, 0.66 m, its fins aft."""
    y, s0, L, r = side * 2.05, 7.75, 4.65, 0.33
    hc = WING_H - 0.03 - 0.30 - r
    prof = [(s0 + L, 0.0), (s0 + L - 0.15, 0.10), (s0 + L - 0.6, 0.26), (s0 + L - 1.3, r), (s0 + 1.4, r), (s0 + 0.7, 0.25),
            (s0 + 0.2, 0.12), (s0, 0.0)]
    lathe(bm, prof, 20, M["gen_skin"], (y, hc))
    # the pylon: a thin streamlined blade from the wing's underside to the tank
    top, bot = WING_H - 0.02, hc + r - 0.02
    sa, sb = s0 + 1.2, s0 + 3.6
    vs = []
    for d in (-0.05, 0.05):
        vs.append([bm.verts.new(P(s, y + d * (0.4 if s in (sa, sb) else 1.0), hh)) for s, hh in
                   ((sa, bot), (sa + 0.3, bot), (sb, bot), (sb, top), (sa + 0.6, top))])
    a, b = vs
    bm.faces.new(a[::-1]).material_index = M["gen_skin"]; bm.faces.new(b).material_index = M["gen_skin"]
    for i in range(5):
        j = (i + 1) % 5
        bm.faces.new([a[i], a[j], b[j], b[i]]).material_index = M["gen_skin"]
    for k in range(3):                                                # its three tail fins
        ang = math.pi / 2 + k * 2 * math.pi / 3
        ca, sa_ = math.cos(ang), math.sin(ang)
        q = [(s0 + 0.15, 0.10), (s0 + 0.75, 0.25), (s0 + 0.55, 0.42), (s0 + 0.05, 0.36)]
        a = [bm.verts.new(P(ss, y + rr * ca - sa_ * 0.004, hc + rr * sa_ + ca * 0.004)) for ss, rr in q]
        b = [bm.verts.new(P(ss, y + rr * ca + sa_ * 0.004, hc + rr * sa_ - ca * 0.004)) for ss, rr in q]
        bm.faces.new(a).material_index = M["gen_skin"]; bm.faces.new(b[::-1]).material_index = M["gen_skin"]
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new([a[i], b[i], b[j], a[j]]).material_index = M["gen_skin"]


def blade(bm, s0, s1, h0, h1, w=0.012, under=False):
    """A blade aerial (the spine's UHF, the belly's): swept, thin."""
    sg = -1 if under else 1
    q = [(s0, h0), (s0 + 0.13, h0 + sg * (h1 - h0)), (s1, h0 + sg * (h1 - h0)), (s1 + 0.05, h0)]
    a = [bm.verts.new(P(s, -w, h)) for s, h in q]; b = [bm.verts.new(P(s, w, h)) for s, h in q]
    bm.faces.new(a).material_index = M["gen_skin"]; bm.faces.new(b[::-1]).material_index = M["gen_skin"]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([a[i], b[i], b[j], a[j]]).material_index = M["gen_skin"]


# ---------------------------------------------------------------- the objects
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection
MAT = {}
for k in MATS:
    MAT[k] = bpy.data.materials.new(k)


def obj(name, build, parent=None, origin=(0, 0, 0)):
    bm = bmesh.new()
    build(bm)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(35))   # smooth, its edges past 35 degrees kept sharp
    for k in MATS:
        me.materials.append(MAT[k])
    me.transform(__import__("mathutils").Matrix.Translation(-Vector(origin)))
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.location = origin
    if parent:
        o.parent = parent
    return o


root = bpy.data.objects.new("f16", None); col.objects.link(root)
obj("fuselage_body", body, root)
obj("fuselage_intake", intake, root)
obj("canopy", canopy, root)
obj("fuselage_canopy_bow", canopy_bow, root)
obj("fuselage_fairing", fairing, root)
obj("fuselage_cockpit", cockpit, root)
obj("fuselage_wings", lambda bm: (wing(bm, 1), wing(bm, -1)), root)
obj("fuselage_fin", fin, root)
obj("fuselage_ventrals", lambda bm: (ventral(bm, 1), ventral(bm, -1)), root)
obj("fuselage_nozzle", nozzle, root)
obj("fuselage_pitot", pitot, root)
obj("fuselage_rails", lambda bm: (rail(bm, 1), rail(bm, -1)), root)
obj("fuselage_aim9", lambda bm: (aim9(bm, 1), aim9(bm, -1)), root)
obj("fuselage_tanks", lambda bm: (tank(bm, 1), tank(bm, -1)), root)
obj("fuselage_aerials", lambda bm: (blade(bm, 9.89, 10.13, 2.52, 2.87), blade(bm, 6.9, 7.1, 1.0, 0.82, under=True)), root)
SPINDLE = {1: P(13.25, 1.30, 1.80 - 0.32 * math.tan(math.radians(10))), -1: P(13.25, -1.30, 1.80 - 0.32 * math.tan(math.radians(10)))}
obj("stab_R", lambda bm: stab(bm, 1), root, SPINDLE[1])
obj("stab_L", lambda bm: stab(bm, -1), root, SPINDLE[-1])
print("spindles", [tuple(round(c, 3) for c in SPINDLE[k]) for k in (1, -1)])

tris = 0
for o in col.objects:
    if o.type == "MESH":
        n = sum(len(p.vertices) - 2 for p in o.data.polygons); tris += n; print(o.name, n)
pts = [o.matrix_world @ Vector(c) for o in col.objects if o.type == "MESH" for c in o.bound_box]
print("triangles", tris, "extent y", round(min(p.y for p in pts), 3), round(max(p.y for p in pts), 3),
      "x", round(max(p.x for p in pts), 3), "z", round(min(p.z for p in pts), 3), round(max(p.z for p in pts), 3))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                          export_materials="EXPORT", export_animations=False)
print("written", OUT)
