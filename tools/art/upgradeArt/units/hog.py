"""The HOG's upgrade drawings (a video game, the strike game's wall sheets). The HOG dives along its lane, a dashed gun
line to the lane's start; the bold chevrons run into a burning tank with smoke over ink ground strokes.
Dark = what the player has, ghost (hollow, dashed) = what the node adds. The tree: src/missions/trees.json (hog):
  hog                 the base: 1 run, the 150 m lane (balance.json: pattern length 150, width 12)
  hog-second-run      +1 RUN (standard): a ghost second HOG following
  hog-third-run       path B's +1 RUN: the second HOG in plain pen, a ghost third
  hog-quick-rearm     path B's QUICK REARM (80 s > 69 s): the three HOGs, nothing ghosted (the readouts carry it)
  hog-long-run        path A's LONG RUN (150 m > 250 m): the lane carried on to 250 m as hollow chevrons, ticked
  hog-rockets         path A's ROCKETS (pattern width 12 m > 24 m): the 250 m lane dark; the wider lane's two outer edges
                      as long dashed lines (twice the width; footprint chevrons crowded); two ghosted rocket streaks
                      from the wing pylons toward those flanks
"""
import math
import numpy as np
from PIL import Image, ImageDraw
import camera as HP
import draw as D

GLB = 'assets/aircraft/a10/a10.glb'
# the framing (the art director's round 9, try 5: hog9_k3.json)
FRAME = dict(az=66.0, el=36.0, dist=260.0, look_y=125.0, F=6.6, lens=15.78, sx=0.2459, sy=0.0662, alt=34.0,
             anchor_back=-7, pitch=-54, gsx=-0.05, hsx=-0.03, hsy=-0.02)
FOLLOW2 = (-110.0, 112.0, 2.7)      # the second HOG: up and to the left on the picture, smaller
FOLLOW3 = (-10.0, 105.0, 2.9)       # the third: to the right of the second, above the HOG's wing

PASSES = {
    'hog': HP.make_two_eyes(**FRAME),
    'hog@2': HP.make_two_eyes(follower=FOLLOW2, **FRAME),
    'hog@3': HP.make_two_eyes(follower=FOLLOW3, **FRAME),
}

N150 = max(1, round((150.0 - D.POINT - D.DEEP) / D.PITCH) + 1)
STEP = (150.0 - D.POINT - D.DEEP) / (N150 - 1)
MM = 6.06          # drawing px per sheet mm (the illustration's room on the A4 sheet)
TYPE_PITCH = 4.4   # the typed face's pitch, sheet mm
TYPE_CAP = 4.2


def scene(A, long_lane, extra=None):
    """the HOG's scene: ground, the dark lane (150 m, or 250 m with long_lane: its last 100 m as fixed-size chevrons),
    the target; returns (dark chevrons, chevrons past 150 m, labels)"""
    L_end = 250.0 if long_lane else 150.0
    T_off = 16.0 if long_lane else 30.0
    T = (0.0, L_end + T_off, float(A.terrain(0.0, L_end + T_off)))
    pts = [(0, y, 0) for y in np.linspace(-20, L_end + 30, 11)] + [(D.HALF * 2, L_end / 2, 0), (-D.HALF * 2, L_end / 2, 0)]
    key = A.gproj(pts); k_ = []
    for q in key:
        r = 22000.0 * D.K / q[2]
        k_.append((q[0], q[1], min(330 * D.K, max(90 * D.K, r * 2.2)), min(200 * D.K, max(60 * D.K, r * 1.1))))
    tq = A.gproj([T])[0]; k_.append((tq[0], tq[1], 260 * D.K, 150 * D.K))
    gmask = A.ground_mask([(x, y, rx * 1.5, ry * 1.6) for x, y, rx, ry in k_])
    yy_, xx_ = np.mgrid[0:D.H, 0:D.W].astype(np.float32)
    edge = np.minimum(np.minimum(xx_, D.W - 1 - xx_), np.minimum(yy_, D.H - 1 - yy_))
    nz_ = D.blur(np.random.default_rng(23).random((D.H, D.W)).astype(np.float32), 18) - 0.5
    gmask = gmask * np.clip((edge - 30 + nz_ * 160) / 130.0, 0, 1)
    A.ground(gmask, px=6.5)
    # the ground in ink weight (the copy eats pencil tone, not the scene)
    from PIL import ImageChops
    g_ = A.gr.img.point(lambda v: min(255, int(v * 1.75)))
    A.ink.img.paste(ImageChops.lighter(A.ink.img, g_)); A.gr.img = A.gr.layer()
    dark = A.rings_at([D.DEEP + j * STEP for j in range(N150)])
    on, labels = [], {}
    T_screen = None
    if long_lane:
        # past 150 m: hollow chevrons of the dark ones' shape as the eye reads it (the near ones, whose arms run
        # clearly slanted; a far one's arms stand nearly upright and its outline reads as a ladder), at a size between
        # the near and the far, three of them laid on along the lane's line on the picture, each clear of the next
        c = [q.mean(0) for q in dark]
        u = (c[-1] - c[-4]); u = u / np.linalg.norm(u)
        n_ = np.array([-u[1], u[0]])
        shape = dark[0] - c[0]
        shape = shape * (0.95 * float(np.ptp(dark[-1] @ n_)) / float(np.ptp(shape @ n_)))   # about the last dark one's height
        ext = float(np.ptp(shape @ u))
        step = u * ext * 1.04
        on = [shape + c[-1] + u * ext * 1.0 + step * k for k in range(3)]
        T_screen = on[-1].mean(0) + step * 1.35              # the target clear past the last one
    if T_screen is not None:
        ys_ = np.linspace(200, 900, 701)
        qq = A.gproj([(0, y_, 0) for y_ in ys_])
        yb = ys_[int(np.argmin(np.hypot(qq[:, 0] - T_screen[0], qq[:, 1] - T_screen[1])))]
        T = (0.0, float(yb), float(A.terrain(0.0, yb)))
    return T, dark, on, labels


def target(A, T, long_lane):
    A.smoke(T, height=60 if long_lane else 75, drift=(0.0, -0.9 if long_lane else 0.35), n=36,
            scale=1.15 if long_lane else 1.5, seed=21)
    A.tank(T, yaw=28, s=3.0)
    A.debris(T, reach=3.2, n=60)


def ticks(A, marks, avoid):
    """a short tick down from the lane's near edge at each mark, its typed label centred under it (the sheet types
    it: returned, not drawn); the ground cleared behind the label, the label moved down clear of every chevron"""
    labels = {}
    av = Image.new('L', (D.W, D.H), 0); d = ImageDraw.Draw(av)
    for q in avoid: d.polygon([tuple(v) for v in q], fill=255)
    av = np.asarray(av) > 0
    for (x, y), text in marks:
        w_ = (len(text) * TYPE_PITCH + 7) * MM; h_ = (TYPE_CAP + 3.0) * MM
        drop = 16.0
        while True:            # clear of the chevrons (and their pen)
            x0, y0, x1, y1 = int(x - w_ / 2 - 6), int(y + drop - 2), int(x + w_ / 2 + 6), int(y + drop + h_ + 4)
            if not av[max(0, y0):max(0, y1), max(0, x0):max(0, x1)].any() or drop > 80: break
            drop += 4.0
        A.ink.stroke([(x, y + 3), (x, y + drop)], w=2.2, val=240, jit=0.2, over=0, taper=0.2)
        A.cleared.append((x - w_ / 2, y + drop + 1, x + w_ / 2, y + drop + 1 + h_))
        labels[text] = [round(float(x), 1), round(float(y + drop), 1)]
    clear_labels(A)
    return labels


def clear_labels(A):
    """the ground and any stroke cleared behind the typed labels (again after the target: its debris flies far)"""
    er = Image.new('L', (D.W * D.SS, D.H * D.SS), 0); d = ImageDraw.Draw(er)
    for x0, y0, x1, y1 in getattr(A, 'cleared', []): d.rectangle([x0 * D.SS, y0 * D.SS, x1 * D.SS, y1 * D.SS], fill=255)
    A.ink.erase(er); A.gr.erase(er)


def finish(A):
    """the gun line from the muzzle to the lane's start, then the HOG itself over everything"""
    P = A.P; R = HP.plane_rot(P); t = P['at']
    mz = [t[i] + R[i][1] * 8.3 - R[i][2] * 0.38 for i in range(3)]
    m = HP.project(P['cam'], P['lens'], [mz])[0]; st = A.gproj([(0, 0.5, 0)])[0]
    A.gun_line((m[0], m[1]), (st[0], st[1]))
    A.clear_under_plane(grow=3)
    A.plane_tone_light(); A.plane()


def rockets(A, dark):
    """two ghosted rocket streaks from the near and far wing pylons down to the lane's outer flanks"""
    P = A.P; R = HP.plane_rot(P); t = P['at']
    near, far = A.wide_edges(dark)
    k = len(dark) // 2
    for side, flank in ((1, near[k]), (-1, far[k])):
        py = [t[i] + R[i][0] * 4.6 * side + R[i][1] * 0.8 - R[i][2] * 0.6 for i in range(3)]
        p0 = np.array(HP.project(P['cam'], P['lens'], [py])[0][:2])
        A.streak(p0 + (flank - p0) * 0.12, p0 + (flank - p0) * 0.55)


def compose(node, passes, seed=9):
    """the drawing of one node: (draw.Art, typed labels {text: [x, y] drawing px, the label's top centre})"""
    A = D.Art(PASSES['hog'], passes['hog'], seed); A.cleared = []
    long_lane = node in ('hog-long-run', 'hog-rockets')
    T, dark, on, labels = scene(A, long_lane)
    A.solid(dark)
    if node == 'hog-long-run':
        j150 = (dark[-1][0] + on[0][0]) / 2                 # the join, on the near edge
        e250 = on[-1][0] + (on[-1][0] - on[-2][0]) * 0.5    # the end, on the near edge
        labels = ticks(A, [(j150, '150 M'), (e250, '250 M')], dark + on)
        A.ghost_chevrons(on, w=3.8)
    elif node == 'hog-rockets':
        A.solid(on, seed=3100)
        A.edge_ghosts(A.wide_edges(dark + on))
    target(A, T, long_lane)
    clear_labels(A)
    if node == 'hog-second-run':
        A.follower(passes['hog@2'], dashed=True)
    elif node == 'hog-third-run':
        A.follower(passes['hog@2'], dashed=False); A.follower(passes['hog@3'], dashed=True)
    elif node == 'hog-quick-rearm':           # the change is in the readouts: path B's state, nothing ghosted
        A.follower(passes['hog@2'], dashed=False); A.follower(passes['hog@3'], dashed=False)
    finish(A)
    if node == 'hog-rockets': rockets(A, dark)
    return A, labels


NODES = ['hog', 'hog-second-run', 'hog-third-run', 'hog-quick-rearm', 'hog-long-run', 'hog-rockets']
