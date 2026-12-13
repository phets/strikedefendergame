"""The owner's mission borders traced (a video game's mission chooser; the owner, 2026-12-13: "correct the mission
selection projection with these borders"): his thick black felt lines on the whole-table map picture turned into
three polylines in the area's metres, for src/ui/table/missionBorders.ts. Not shipped; run by hand:

    python tools/traceBorders.py <owner's picture> [overlay.png]

The picture is 2000 px across 7000 m: x = -3300 + 3.5 px, y = -1750 - 3.5 py (its edge numbers agree). Near-black
pixels only (the woods are dark green), the biggest piece kept (the four circled numbers stand apart), thinned to a
one-pixel skeleton (Zhang-Suen), its two junctions and four ends found, its five branches followed, spurs dropped,
each branch smoothed (a Gaussian of SIGMA_PX: the hand's tremor gone, the wiggles along the border and the Ulster
kept), thinned (Douglas-Peucker, TOL_M) and the ends run on past the picture's edges. Prints the TypeScript.
"""
import sys
from collections import deque

import numpy as np
from PIL import Image

M_PX, X0, Y0 = 3.5, -3300.0, -1750.0
SIGMA_PX, TOL_M, RUN_ON_M, JOIN_PX = 5.0, 2.0, 400.0, 14


def to_m(p):
    x, y = p
    return (X0 + M_PX * x, Y0 - M_PX * y)


def ink_of(path):
    a = np.asarray(Image.open(path).convert('RGB')).astype(int)
    return closed((a.max(2) < 26) & ((a[:, :, 1] - a[:, :, 2]) < 14), 7)


def closed(m, r):
    """`m` closed by a disc of radius `r` px: the map's thin white glyphs printed over his strokes filled (they made
    holes, so loops in the skeleton)."""
    offs = [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if dy * dy + dx * dx <= r * r]

    def shifted(a, dy, dx):
        p = np.pad(a, r, mode='edge')
        return p[r + dy:r + dy + a.shape[0], r + dx:r + dx + a.shape[1]]

    grown = np.zeros_like(m)
    for dy, dx in offs:
        grown |= shifted(m, dy, dx)
    shrunk = np.ones_like(m)
    for dy, dx in offs:
        shrunk &= shifted(grown, dy, dx)
    return shrunk


def biggest_piece(m):
    h, w = m.shape
    seen = np.zeros_like(m)
    best = []
    ys, xs = np.nonzero(m)
    for y0, x0 in zip(ys, xs):
        if seen[y0, x0]:
            continue
        q, piece = deque([(y0, x0)]), []
        seen[y0, x0] = True
        while q:
            y, x = q.popleft()
            piece.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
        if len(piece) > len(best):
            best = piece
    out = np.zeros_like(m)
    for y, x in best:
        out[y, x] = True
    return out


def thinned(m):
    """Zhang-Suen thinning, vectorised."""
    s = np.pad(m.astype(np.uint8), 1)
    while True:
        changed = False
        for step in (0, 1):
            p2, p3, p4 = s[:-2, 1:-1], s[:-2, 2:], s[1:-1, 2:]
            p5, p6, p7 = s[2:, 2:], s[2:, 1:-1], s[2:, :-2]
            p8, p9 = s[1:-1, :-2], s[:-2, :-2]
            ring = [p2, p3, p4, p5, p6, p7, p8, p9, p2]
            b = sum(ring[:8].__iter__())
            a = sum(((ring[k] == 0) & (ring[k + 1] == 1)).astype(np.uint8) for k in range(8))
            if step == 0:
                c1, c2 = p2 * p4 * p6, p4 * p6 * p8
            else:
                c1, c2 = p2 * p4 * p8, p2 * p6 * p8
            core = s[1:-1, 1:-1]
            drop = (core == 1) & (b >= 2) & (b <= 6) & (a == 1) & (c1 == 0) & (c2 == 0)
            if drop.any():
                changed = True
                core[drop] = 0
        if not changed:
            return s[1:-1, 1:-1].astype(bool)


NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def shortest(pts, starts, goals):
    """The shortest 8-connected way over skeleton pixels `pts` from any of `starts` to any of `goals` (pixel list,
    start first). Shortest ways ignore the thinning's spurs and the little triangles at its staircase corners."""
    import heapq
    goals = set(goals)
    dist, prev, q = {}, {}, []
    for st in starts:
        dist[st] = 0.0
        heapq.heappush(q, (0.0, st))
    while q:
        d, c = heapq.heappop(q)
        if d > dist[c]:
            continue
        if c in goals:
            out = [c]
            while out[-1] in prev:
                out.append(prev[out[-1]])
            return out[::-1]
        for dy, dx in NB:
            n = (c[0] + dy, c[1] + dx)
            if n in pts:
                nd = d + (1.4142 if dy and dx else 1.0)
                if nd < dist.get(n, 1e18):
                    dist[n], prev[n] = nd, c
                    heapq.heappush(q, (nd, n))
    raise ValueError('no way')


def nearest(pts, x, y):
    return min(pts, key=lambda p: (p[1] - x) ** 2 + (p[0] - y) ** 2)


def smoothed(xy, sigma):
    xy = np.asarray(xy, float)
    n = len(xy)
    r = int(sigma * 3)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    out = xy.copy()
    for i in range(1, n - 1):
        lo, hi = max(0, i - r), min(n, i + r + 1)
        # (Mirror the window at the ends so they do not drift: an end stays put.)
        reach = min(i - lo, hi - 1 - i)
        ww = k[r - reach:r + reach + 1]
        out[i] = (xy[i - reach:i + reach + 1] * ww[:, None]).sum(0) / ww.sum()
    return out


def rdp(xy, tol):
    xy = np.asarray(xy, float)
    if len(xy) < 3:
        return xy
    a, b = xy[0], xy[-1]
    d = b - a
    ln = np.hypot(*d) or 1.0
    dist = np.abs(d[0] * (xy[:, 1] - a[1]) - d[1] * (xy[:, 0] - a[0])) / ln
    i = int(dist.argmax())
    if dist[i] <= tol:
        return np.array([a, b])
    return np.vstack([rdp(xy[:i + 1], tol)[:-1], rdp(xy[i:], tol)])


def main():
    src = sys.argv[1]
    sk = thinned(biggest_piece(ink_of(src)))
    h, w = sk.shape
    pts = set(zip(*np.nonzero(sk)))
    # The four ends: the skeleton's pixels nearest where his lines leave the picture.
    top_b, bot_b = nearest(pts, 960, 0), nearest(pts, 570, h)
    top_u, bot_g = nearest(pts, 1690, 0), nearest(pts, 1380, h)
    border = shortest(pts, [top_b], [bot_b])
    east = shortest(pts, [top_u], [bot_g])
    # The L1026 and the Ulster: from the Ulster's end to the border, the first border pixel reached is J1; where that
    # way leaves the Ulster-south way is J2.
    ulster = shortest(pts, [top_u], border)
    j1 = ulster[-1]
    on_east = set(east)
    k2 = next(i for i, p in enumerate(ulster) if p not in on_east) - 1
    j2 = ulster[k2]
    i1 = border.index(j1)
    i2 = east.index(j2)
    xy = lambda ps: np.array([(p[1], p[0]) for p in ps], float)
    # Each stroke smoothed whole (the border through J1, the L1026 on up the Ulster through J2), the line that ends on
    # another pinned to the smoothed junction, so the three meet at one point with no kink; thinned in pieces split at
    # the junctions so the junctions stay vertices.
    def bridged(a, i, r):
        """`a` with its samples within `r` of sample `i` laid on the chord across them: a thinned stroke is pulled
        toward a branch over about its own width where the branch leaves it."""
        a = a.copy()
        lo, hi = max(0, i - r), min(len(a) - 1, i + r)
        for k in range(lo + 1, hi):
            t = (k - lo) / (hi - lo)
            a[k] = a[lo] * (1 - t) + a[hi] * t
        return a

    def led_in(a, r):
        """`a`'s first `r` samples laid straight from its first (a junction) to its r-th."""
        a = a.copy()
        r = min(r, len(a) - 1)
        for k in range(1, r):
            a[k] = a[0] * (1 - k / r) + a[r] * (k / r)
        return a

    b_px = smoothed(bridged(xy(border), i1, JOIN_PX), SIGMA_PX)
    j1s = b_px[i1]
    ku = len(ulster) - 1 - k2
    u_px = bridged(xy(ulster)[::-1], ku, JOIN_PX)
    u_px[0] = j1s
    u_px = smoothed(led_in(u_px, JOIN_PX), SIGMA_PX)
    j2s = u_px[ku]
    s_px = xy(east[i2:])
    s_px[0] = j2s
    s_px = smoothed(led_in(s_px, JOIN_PX), SIGMA_PX)
    m = lambda a: np.array([to_m(p) for p in a])
    thin = lambda a: [tuple(p) for p in rdp(m(a), TOL_M)]

    def run_on(pts, at_start):
        """The end run on straight out past the picture's nearer edge, top or foot (his strokes leave it so)."""
        a = pts[0] if at_start else pts[-1]
        up = a[1] > Y0 - M_PX * h / 2
        far = (a[0], a[1] + (RUN_ON_M if up else -RUN_ON_M))
        return [far] + pts if at_start else pts + [far]

    border_m = run_on(thin(b_px[:i1 + 1])[:-1] + thin(b_px[i1:]), True)
    border_m = run_on(border_m, False)
    ulster_m = run_on(thin(u_px[:ku + 1])[:-1] + thin(u_px[ku:]), False)
    south_m = run_on(thin(s_px), False)
    lines = {'border': border_m, 'ulster': ulster_m, 'south': south_m}
    jpt = {'j1': tuple(j1s), 'j2': tuple(j2s)}

    def ts(pts):
        return '[' + ', '.join(f'[{round(x)}, {round(y)}]' for x, y in pts) + ']'

    for k, v in lines.items():
        print(f'  {k}: {ts(v)},')
    print(f'// J1 {tuple(round(v) for v in to_m(jpt["j1"]))}  J2 {tuple(round(v) for v in to_m(jpt["j2"]))}', file=sys.stderr)
    if len(sys.argv) > 2:
        im = Image.open(src).convert('RGB')
        from PIL import ImageDraw
        d = ImageDraw.Draw(im)
        colors = {'border': (255, 0, 0), 'ulster': (0, 120, 255), 'south': (255, 0, 255)}
        for k, v in lines.items():
            px = [((x - X0) / M_PX, (Y0 - y) / M_PX) for x, y in v]
            d.line(px, fill=colors[k], width=3)
        im.save(sys.argv[2])


if __name__ == '__main__':
    main()
