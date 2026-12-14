"""The upgrade sheets' drawings (a video game, the strike game's wall sheets): a hand's pen and pencil in numpy and PIL.
Every mark is a polyline drawn with a jittered path, an overshoot at its ends, a varying width (pressure) and, for the
pencil, a paper grain. The marks build a darkness map (0 = nothing, 1 = full ink), later laid on the clear film by
multiplication. (From the art director's round 7 mock-up kit, hog7_pen.py, unchanged but for this note.)"""
import math, random, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def noise1d(n, rng, wl, oct=2):
    """smooth value noise, n samples, wavelength wl samples, about -1..1"""
    out = np.zeros(n); amp = 1.0; tot = 0
    for o in range(oct):
        w = max(2.0, wl / (2 ** o))
        k = int(n / w) + 3
        knots = np.array([rng.uniform(-1, 1) for _ in range(k)])
        x = np.arange(n) / w + rng.uniform(0, 1)
        i = np.floor(x).astype(int); f = x - i; f = f * f * (3 - 2 * f)
        out += amp * (knots[i] * (1 - f) + knots[i + 1] * f); tot += amp; amp *= 0.5
    return out / tot


def resample(pts, step):
    pts = np.asarray(pts, float)
    if len(pts) < 2: return pts
    d = np.hypot(*np.diff(pts, axis=0).T); s = np.concatenate([[0], np.cumsum(d)])
    if s[-1] < 1e-6: return pts[:1]
    n = max(2, int(math.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, pts[:, 0]), np.interp(t, s, pts[:, 1])], 1)


def smooth(pts, k=2):
    if len(pts) < 5 or k < 1: return pts
    p = pts.copy()
    for _ in range(k):
        q = p.copy(); q[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4; p = q
    return p


def length(pts):
    return float(np.sum(np.hypot(*np.diff(pts, axis=0).T))) if len(pts) > 1 else 0.0


def split_corners(pts, ang=55, step=3.0):
    """lift the pen at sharp corners, as a hand does"""
    p = resample(pts, step)
    if len(p) < 5: return [p]
    d = np.diff(p, axis=0); a = np.arctan2(d[:, 1], d[:, 0])
    out = []; start = 0
    for i in range(2, len(a) - 1):
        da = abs((a[i + 1] - a[i - 2] + math.pi) % (2 * math.pi) - math.pi)
        if math.degrees(da) > ang and i - start > 3:
            out.append(p[start:i + 2]); start = i + 1
    out.append(p[start:])
    return [q for q in out if len(q) > 1]


class Pen:
    def __init__(self, W, H, ss=2, seed=1):
        self.W, self.H, self.ss = W, H, ss
        self.rng = random.Random(seed)
        self.img = Image.new('L', (W * ss, H * ss), 0)
        self.grain = None

    def layer(self):
        return Image.new('L', (self.W * self.ss, self.H * self.ss), 0)

    def stroke(self, pts, w=2.0, val=255, jit=1.5, wl=90, over=6.0, taper=0.3, press=0.3, layer=None,
               step=2.0, rough=0.0):
        """one hand stroke along pts (px). jit: wobble amplitude px; over: overshoot px at each end; taper: thin share
        at the ends; press: width variation"""
        rng = self.rng
        p = resample(pts, step)
        if len(p) < 2: return
        L = length(p)
        # overshoot: run on past both ends along the tangent
        for end in (0, 1):
            if over <= 0: break
            e = over * rng.uniform(0.2, 1.0)
            if end == 0:
                t = p[0] - p[min(3, len(p) - 1)]
                n = np.linalg.norm(t)
                if n > 1e-6: p = np.vstack([p[0] + t / n * e, p])
            else:
                t = p[-1] - p[max(-4, -len(p))]
                n = np.linalg.norm(t)
                if n > 1e-6: p = np.vstack([p, p[-1] + t / n * e])
        p = resample(p, step)
        n = len(p)
        d = np.gradient(p, axis=0); nl = np.linalg.norm(d, axis=1, keepdims=True); nl[nl < 1e-9] = 1
        tg = d / nl; nm = np.stack([-tg[:, 1], tg[:, 0]], 1)
        off = noise1d(n, rng, max(4, wl / step)) * jit + noise1d(n, rng, max(3, wl / step / 5), 1) * jit * 0.25
        p = p + nm * off[:, None]
        u = np.linspace(0, 1, n)
        tp = np.minimum(1, np.minimum(u, 1 - u) / max(1e-3, taper * 0.5)) if taper > 0 else np.ones(n)
        tp = 0.3 + 0.7 * np.clip(tp, 0, 1) ** 0.7
        wv = w * tp * (1 + press * noise1d(n, rng, max(4, 140 / step)))
        if rough > 0: wv *= (1 + rough * noise1d(n, rng, 3, 1))
        wv = np.maximum(wv, 0.35)
        s = self.ss
        Lp = (p + nm * (wv[:, None] / 2)) * s; Rp = (p - nm * (wv[:, None] / 2)) * s
        poly = [tuple(q) for q in Lp] + [tuple(q) for q in Rp[::-1]]
        tgt = layer if layer is not None else self.img
        lay = Image.new('L', tgt.size, 0); dr = ImageDraw.Draw(lay)
        dr.polygon(poly, fill=val)
        r0, r1 = wv[0] * s / 2, wv[-1] * s / 2
        dr.ellipse([Lp[0][0] / 2 + Rp[0][0] / 2 - r0, Lp[0][1] / 2 + Rp[0][1] / 2 - r0, Lp[0][0] / 2 + Rp[0][0] / 2 + r0, Lp[0][1] / 2 + Rp[0][1] / 2 + r0], fill=val)
        dr.ellipse([Lp[-1][0] / 2 + Rp[-1][0] / 2 - r1, Lp[-1][1] / 2 + Rp[-1][1] / 2 - r1, Lp[-1][0] / 2 + Rp[-1][0] / 2 + r1, Lp[-1][1] / 2 + Rp[-1][1] / 2 + r1], fill=val)
        from PIL import ImageChops
        tgt.paste(ImageChops.lighter(tgt, lay))

    def fast_stroke(self, dr, pts, w=1.5, val=255, jit=1.0, wl=60, over=4.0, taper=0.4, step=3.0):
        """the same hand, drawn straight into an ImageDraw (no per-stroke layer): for hatching by the thousand"""
        rng = self.rng
        p = resample(pts, step)
        if len(p) < 2: return
        for end in (0, 1):
            e = over * rng.uniform(0.0, 1.0)
            if e <= 0: continue
            if end == 0:
                t = p[0] - p[1]; nn = np.linalg.norm(t)
                if nn > 1e-6: p = np.vstack([p[0] + t / nn * e, p])
            else:
                t = p[-1] - p[-2]; nn = np.linalg.norm(t)
                if nn > 1e-6: p = np.vstack([p, p[-1] + t / nn * e])
        n = len(p)
        d = np.gradient(p, axis=0); nl = np.linalg.norm(d, axis=1, keepdims=True); nl[nl < 1e-9] = 1
        tg = d / nl; nm = np.stack([-tg[:, 1], tg[:, 0]], 1)
        p = p + nm * (noise1d(n, rng, max(3, wl / step), 1) * jit)[:, None]
        u = np.linspace(0, 1, n)
        tp = np.clip(np.minimum(u, 1 - u) / max(1e-3, taper * 0.5), 0, 1) if taper > 0 else np.ones(n)
        wv = np.maximum(w * (0.25 + 0.75 * tp), 0.3)
        s = self.ss
        Lp = (p + nm * (wv[:, None] / 2)) * s; Rp = (p - nm * (wv[:, None] / 2)) * s
        dr.polygon([tuple(q) for q in Lp] + [tuple(q) for q in Rp[::-1]], fill=val)

    def hatch(self, mask, angle, spacing, w=1.3, val=150, jit=1.0, dash=(40, 160), gap=(0, 10), over=5.0, wl=60,
              minrun=6, seed=None, wave=0.0, bbox=None):
        """parallel hand strokes inside mask (float HxW 0..1, final px), broken in dashes, loose at the region's edge"""
        rng = random.Random(seed if seed is not None else self.rng.random())
        H, W = mask.shape
        lay = self.layer(); dr = ImageDraw.Draw(lay)
        a = math.radians(angle); dx, dy = math.cos(a), math.sin(a); nx, ny = -dy, dx
        if bbox is None: bbox = (0, 0, W, H)
        diag = math.hypot(bbox[2] - bbox[0], bbox[3] - bbox[1]) + 4
        cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
        o = -diag / 2
        while o < diag / 2:
            oo = o + rng.uniform(-0.3, 0.3) * spacing
            t = np.arange(-diag / 2, diag / 2, 2.0)
            xs = cx + nx * oo + dx * t + wave * np.sin(t / 37.0 + oo * 0.05) ; ys = cy + ny * oo + dy * t
            ins = (xs >= 0) & (xs < W - 1) & (ys >= 0) & (ys < H - 1)
            mv = np.zeros(len(t))
            mv[ins] = mask[ys[ins].astype(int), xs[ins].astype(int)]
            on = mv > rng.uniform(0.35, 0.65)
            # runs
            i = 0
            while i < len(t):
                if not on[i]: i += 1; continue
                j = i
                while j < len(t) and on[j]: j += 1
                # break the run into dashes
                k = i
                while k < j:
                    m = min(j, k + int(rng.uniform(*dash) / 2.0))
                    if m - k >= minrun / 2.0:
                        pts = np.stack([xs[k:m], ys[k:m]], 1)
                        self.fast_stroke(dr, pts, w=w * rng.uniform(0.75, 1.2), val=int(val * rng.uniform(0.8, 1.0)), jit=jit,
                                         over=over, wl=wl)
                    k = m + int(rng.uniform(*gap) / 2.0)
                i = j
            o += spacing
        from PIL import ImageChops
        self.img.paste(ImageChops.lighter(self.img, lay))
        return lay

    def erase(self, mask_img):
        """clear the drawing where mask_img (L, supersampled) is white"""
        from PIL import ImageChops
        self.img.paste(ImageChops.multiply(self.img, ImageChops.invert(mask_img)))

    def darkness(self):
        return np.asarray(self.img.resize((self.W, self.H), Image.LANCZOS), dtype=np.float32) / 255.0


def paper_grain(W, H, seed=3, scale=1.0):
    rng = np.random.default_rng(seed)
    g = rng.random((H, W)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7 * scale))
    a = np.asarray(im, dtype=np.float32) / 255.0
    a = (a - a.mean()) / (a.std() + 1e-6)
    return a


def load_strokes(path, H):
    out = []
    for ln in open(path):
        tag, pts = json.loads(ln)
        p = np.array(pts, float)
        if len(p) < 2: continue
        p[:, 1] = H - p[:, 1]
        out.append((tag, p))
    return out
