"""The trim sheet's roofs, drawn course by course (a video game: 1985, the villages round Geisa), for build_trim.py.

The owner's verdict on the first sheet: the grey roofs' patterns were too regular, plainly computer-made. So the roofs
are not a photo tiled: every slate and tile is laid one by one, each its own size, tone and set, a few slipped or
replaced, lichen and moss where water lies, streaks running down from the ridge. The strips are unique over their
whole width (31.5 m) and 6 m up the slope, so a house's roof (about 6 m of slope) never shows a repeat and two
neighbours take different windows of it.

Both functions return {"c": RGB, "n": RGB (OpenGL), "r": L (roughness), "a": L (occlusion)} at w x h texels, periodic
across (the last slate or tile wraps onto the first) and up (a whole number of courses). Rows run from the strip's top
(the ridge) to its bottom (the eaves).
"""
import math
import numpy as np
from PIL import Image, ImageFilter


def _blur(a, r):
    return np.asarray(Image.fromarray(np.uint8(np.clip(a * 255, 0, 255))).filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255


def _noise(rng, h, w, cells):
    """Smooth noise, periodic across (bicubic from a grid that wraps)."""
    gh, gw = max(2, h // cells), max(2, w // cells)
    g = rng.random((gh, gw)).astype(np.float32)
    g = np.concatenate([g, g[:, :3]], axis=1)                          # the wrap across
    im = Image.fromarray(np.uint8(g * 255)).resize((int(w * (gw + 3) / gw), h), Image.BICUBIC)
    return np.asarray(im).astype(np.float32)[:, :w] / 255


def _normal(height, strength):
    dx = np.roll(height, -1, 1) - np.roll(height, 1, 1); dy = np.roll(height, -1, 0) - np.roll(height, 1, 0)
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(height)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return Image.fromarray(np.uint8(np.dstack([(nx / l + 1) * 127.5, (ny / l + 1) * 127.5, (nz / l + 1) * 127.5])))


def _spots(rng, h, w, count, r_px, weight):
    """Round lichen spots, `weight` (a row profile, 0..1 per row) choosing where they grow."""
    m = np.zeros((h, w), np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    rows = rng.choice(h, size=count, p=weight / weight.sum())
    for y in rows:
        x = rng.integers(0, w); r = r_px * (0.5 + rng.random())
        y0, y1, x0, x1 = max(0, int(y - r - 1)), min(h, int(y + r + 2)), int(x - r - 1), int(x + r + 2)
        for xs in (0, -w, w):                                          # wrapped across
            sl = (slice(y0, y1), slice(max(0, x0 + xs), min(w, x1 + xs)))
            if sl[1].start >= sl[1].stop:
                continue
            d = np.hypot(yy[sl] - y, xx[sl] - (x + xs)) / r
            m[sl] = np.maximum(m[sl], np.clip(1.2 - d, 0, 1))
    return m


def slate(w, h, px_m, seed, base=(78, 82, 88)):
    """Rectangular slates in courses (the region's own and the GDR's fibre-cement look alike from above): 20 cm a course,
    widths 22 to 40 cm, each slate its own tone; one in fifty replaced (bluer, cleaner), one in eighty slipped (a dark
    gap above it); lichen on the lower courses; streaks from the ridge down."""
    rng = np.random.default_rng(seed)
    course = max(6, round(0.20 * px_m)); rows = max(1, round(h / course)); h = rows * course
    height = np.zeros((h, w), np.float32); tone = np.zeros((h, w), np.float32); new = np.zeros((h, w), np.float32)
    gap = np.zeros((h, w), np.float32)
    for r_ in range(rows):
        y0 = r_ * course
        x = rng.integers(0, w)                                         # each course starts somewhere else
        xs = []
        while sum(xs) < w:
            xs.append(int(rng.uniform(0.22, 0.40) * px_m))
        xs[-1] -= sum(xs) - w                                          # the last slate meets the first across the wrap
        for sw in xs:
            if sw <= 2:
                continue
            t = rng.normal(0, 0.06); repl = rng.random() < 0.02; slip = rng.random() < 0.006
            dy = rng.integers(2, max(3, course // 3)) if slip else 0
            cols = (np.arange(x, x + sw) % w)
            ramp = np.linspace(0.35, 1.0, course)[:, None]             # thicker toward its foot: the lap
            ramp = ramp + rng.normal(0, 0.03)                          # a slate not quite flat
            if dy:
                height[y0:y0 + dy, cols] = 0.0; gap[y0:y0 + dy, cols] = 1.0
                height[y0 + dy:y0 + course, cols] = ramp[:course - dy]
            else:
                height[y0:y0 + course, cols] = ramp
            tone[y0:y0 + course, cols] = t + (0.12 if repl else 0)
            new[y0:y0 + course, cols] = 1.0 if repl else 0.0
            height[y0:y0 + course, cols[0]] *= 0.3                     # the joint between slates
            x = (x + sw) % w
    yrow = (np.arange(h) + 0.5) / h                                    # 0 at the ridge, 1 at the eaves
    lichen = _spots(rng, h, w, int(w * h / 4000), px_m * 0.05, 0.1 + yrow ** 2)
    moss = _spots(rng, h, w, int(w * h / 2600), px_m * 0.07, yrow ** 3 + 0.02) * 0.9
    streak = np.clip(_noise(rng, 4, w, 1)[0:1, :] * 0 + _noise(rng, h, w, 40)[0:1, :], 0, 1)
    streak = np.clip(streak.repeat(h, 0) * 1.8 - 1.0, 0, 1) * np.clip(1.2 - yrow * 1.4, 0, 1)[:, None]
    grain = _noise(rng, h, w, 24) * 0.06 + _noise(rng, h, w, 6) * 0.02
    c = np.array(base, np.float32)[None, None, :] * (1 + tone[..., None] + grain[..., None] - 0.05)
    c = c * (1 - 0.25 * streak[..., None])
    c = np.where(new[..., None] > 0, c * np.array([0.98, 1.02, 1.08], np.float32), c)
    c = c * (1 - lichen[..., None] * 0.35) + np.array([138, 140, 118], np.float32) * lichen[..., None] * 0.35
    c = c * (1 - moss[..., None] * 0.7) + np.array([74, 86, 46], np.float32) * moss[..., None] * 0.7
    edge = np.clip(1 - height * 3, 0, 1)                               # the course's shadowed top edge
    c = c * (1 - 0.35 * edge[..., None]) * (1 - 0.45 * gap[..., None])
    hh = _blur(height + lichen * 0.08 + moss * 0.15, 0.6)
    return {"c": Image.fromarray(np.uint8(np.clip(c, 0, 255))), "n": _normal(hh, 4.0),
            "r": Image.fromarray(np.uint8(np.clip((0.62 + 0.15 * lichen + 0.25 * moss - 0.08 * new + grain) * 255, 0, 255))),
            "a": Image.fromarray(np.uint8(np.clip((0.75 + 0.25 * hh - 0.4 * gap) * 255, 0, 255))), "rows": rows}


def clay(w, h, px_m, seed, base=(132, 70, 50)):
    """Interlocking clay tiles, the region's common roof since the 1950s: 22 cm wide, 34 cm a course, each with its
    pan and roll across it and a lip at its foot; each its own red, one in thirty burnt dark, one in forty replaced
    (brighter, newer), the odd one slipped; moss in the pans toward the eaves; soot and rain streaks."""
    rng = np.random.default_rng(seed)
    course = max(8, round(0.34 * px_m)); rows = max(1, round(h / course)); h = rows * course
    tw_ = max(6, round(0.22 * px_m)); n_tiles = max(1, round(w / tw_))
    height = np.zeros((h, w), np.float32); tone = np.zeros((h, w), np.float32); hue = np.zeros((h, w), np.float32)
    gap = np.zeros((h, w), np.float32)
    xs = np.linspace(0, w, n_tiles + 1).astype(int)
    for r_ in range(rows):
        y0 = r_ * course
        off = rng.integers(-1, 2)                                      # tiles never sit quite in line
        for k in range(n_tiles):
            x0, x1 = xs[k] + off, xs[k + 1] + off
            cols = np.arange(x0, x1) % w; tw = len(cols)
            u = np.linspace(0, 1, tw)[None, :]
            across = 0.55 + 0.45 * np.sin(u * 2 * math.pi - math.pi / 2) * -1      # pan then roll
            v = np.linspace(0, 1, course)[:, None]
            along = 0.6 + 0.4 * v                                       # thicker toward the lip
            lip = np.where(v > 0.9, 0.15, 0.0)
            ht = (across * 0.55 + along * 0.45 + lip) * (1 + rng.normal(0, 0.04))
            slip = rng.random() < 0.01
            dy = rng.integers(2, course // 3) if slip else 0
            if dy:
                height[y0:y0 + dy, cols] = 0; gap[y0:y0 + dy, cols] = 1
                height[y0 + dy:y0 + course, cols] = ht[:course - dy]
            else:
                height[y0:y0 + course, cols] = ht
            burnt, repl = rng.random() < 1 / 70, rng.random() < 1 / 60
            tone[y0:y0 + course, cols] = rng.normal(0, 0.05) - (0.22 if burnt else 0) + (0.1 if repl else 0)
            hue[y0:y0 + course, cols] = rng.normal(0, 0.05) + (0.08 if repl else 0)
            height[y0:y0 + course, cols[0]] *= 0.5                      # the side joint
    yrow = (np.arange(h) + 0.5) / h
    pans = np.clip(1 - height * 1.4, 0, 1)                             # where water runs: the pans
    moss = np.clip(_spots(rng, h, w, int(w * h / 1800), px_m * 0.06, yrow ** 2.5 + 0.03) * (0.5 + pans), 0, 1)
    lichen = _spots(rng, h, w, int(w * h / 2200), px_m * 0.04, 0.3 + yrow)
    streak = np.clip(_noise(rng, h, w, 40)[0:1, :].repeat(h, 0) * 1.8 - 1.0, 0, 1) * np.clip(1.1 - yrow, 0, 1)[:, None]
    grain = _noise(rng, h, w, 24) * 0.06
    b = np.array(base, np.float32)
    c = b[None, None, :] * (1 + tone[..., None] + grain[..., None])
    c[..., 0] *= 1 + hue; c[..., 1] *= 1 + hue * 0.6
    c = c * (1 - 0.3 * streak[..., None])
    c = c * (1 - lichen[..., None] * 0.5) + np.array([160, 156, 120], np.float32) * lichen[..., None] * 0.5
    c = c * (1 - moss[..., None] * 0.75) + np.array([70, 82, 42], np.float32) * moss[..., None] * 0.75
    shade = np.clip(1.0 - (1 - height) * 0.18, 0.8, 1.0)                # the pans a touch darker in the albedo
    c = c * shade[..., None] * (1 - 0.45 * gap[..., None])
    hh = _blur(height + moss * 0.2, 0.7)
    return {"c": Image.fromarray(np.uint8(np.clip(c, 0, 255))), "n": _normal(hh, 6.0),
            "r": Image.fromarray(np.uint8(np.clip((0.7 + 0.2 * moss + grain) * 255, 0, 255))),
            "a": Image.fromarray(np.uint8(np.clip((0.7 + 0.3 * hh - 0.4 * gap) * 255, 0, 255))), "rows": rows}


def verge(w, h, px_m, seed, base=(92, 90, 88)):
    """The gable's verge: a mortared edge under a row of narrow slates or verge tiles, read as a dark-and-light line
    along the roof's edge; across the strip from its outer edge (top) inward."""
    rng = np.random.default_rng(seed)
    hh = np.zeros((h, w), np.float32); c = np.zeros((h, w, 3), np.float32)
    x = 0
    while x < w:
        sw = int(rng.uniform(0.18, 0.26) * px_m)
        cols = np.arange(x, min(w, x + sw))
        t = rng.normal(0, 0.08)
        c[:, cols] = np.array(base, np.float32) * (1 + t)
        hh[:, cols] = np.linspace(1.0, 0.5, h)[:, None]
        hh[:, cols[0]] *= 0.3
        x += sw
    mortar = slice(int(h * 0.7), h)
    c[mortar] = np.array([168, 162, 150], np.float32) * (1 + _noise(rng, h, w, 2)[mortar][..., None] * 0.1)
    hh[mortar] = 0.2
    return {"c": Image.fromarray(np.uint8(np.clip(c, 0, 255))), "n": _normal(_blur(hh, 0.6), 3.0),
            "r": Image.new("L", (w, h), 200), "a": Image.fromarray(np.uint8(np.clip((0.7 + 0.3 * hh) * 255, 0, 255)))}
