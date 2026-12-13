"""The upgrade sheets' drawings (a video game, the strike game's wall sheets): the hand that draws a unit's picture
from its Blender passes (blend.py). The unit's edges as pen strokes, its light and paint as pencil hatching, the ground
in ink-weight strokes, the lane's chevrons, the burning target, the smoke and the debris in the same hand; ghosts (what
an upgrade adds) as hollow outlines in a dashed pen. Ink and graphite on a clear film. From the art director's mock-up
kit (hog7_art.py, hog8_art.py, hog9_art.py), gathered into one class."""
import os, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import camera as HP
import pen as PN

W, H = HP.RES
SS = 2
K = W / 1800.0


def blur(a, r):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), dtype=np.float32) / 255.0


# the lane: drawn 3 times as wide as true and its chevrons 1.5 times as long (the illustrator's cheat, round 9)
WIDE, LONG = 3.0, 1.5
HALF = HP.HALF * WIDE
POINT, DEEP, PITCH = 0.8 * HP.HALF * LONG, 0.55 * HP.HALF * LONG, 0.95 * HP.HALF * LONG


class Art:
    def __init__(self, P, passes, seed):
        """P: the unit's pose (camera.py), passes: the folder of its Blender passes (tone.png, strokes.jsonl)"""
        self.P = P; self.dir = passes
        self.ink = PN.Pen(W, H, SS, seed); self.gr = PN.Pen(W, H, SS, seed + 100); self.rng = random.Random(seed)
        t = np.asarray(Image.open(os.path.join(passes, 'tone.png')).convert('RGBA'), dtype=np.float32) / 255.0
        self.shade, self.paint, self.alpha = t[..., 0], t[..., 1], t[..., 3]

    def plane(self, sil_w=3.0, crs_w=1.5):
        st = PN.load_strokes(os.path.join(self.dir, 'strokes.jsonl'), H)
        rng = self.rng
        for tag, p in st:
            L = PN.length(p)
            if tag == 'sil':
                if L < 10: continue
                for q in PN.split_corners(p, 60):
                    if PN.length(q) < 6: continue
                    self.ink.stroke(q, w=sil_w * rng.uniform(0.8, 1.15), jit=1.0, wl=120, over=min(9, 0.25 * PN.length(q)), taper=0.35, press=0.35)
                    if PN.length(q) > 40 and rng.random() < 0.7:   # the second go of the pen
                        self.ink.stroke(q, w=sil_w * 0.45, val=200, jit=2.2, wl=90, over=min(14, 0.3 * PN.length(q)), taper=0.6, press=0.4)
            else:
                if L < 22: continue
                for q in PN.split_corners(p, 50):
                    if PN.length(q) < 14: continue
                    self.ink.stroke(q, w=crs_w * rng.uniform(0.7, 1.1), val=215, jit=0.9, wl=80, over=min(6, 0.2 * PN.length(q)), taper=0.6, press=0.4)

    def plane_mask(self, grow=7):
        m = Image.fromarray((self.alpha * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(grow | 1))
        return m.resize((W * SS, H * SS), Image.BILINEAR)

    # ---- the ground's eye -----------------------------------------------------------------------------------------
    def gproj(self, pts):
        G = self.P['gcam']
        return np.array(HP.project(G, G['lens'], [tuple(p) for p in pts]))

    @staticmethod
    def terrain(x, y):
        return 3.6 * np.sin(x / 63.0 + 1.3) * np.cos(y / 81.0) + 1.3 * np.sin((x + 0.6 * y) / 29.0 + 0.4)

    def ground_mask(self, blobs, feather=60 * K):
        """an irregular patch of ground round the lane and the target: the drawing runs out loose at its edge"""
        m = Image.new('L', (W, H), 0); d = ImageDraw.Draw(m)
        for (x, y, rx, ry) in blobs:
            d.ellipse([x - rx, y - ry, x + rx, y + ry], fill=255)
        a = np.asarray(m.filter(ImageFilter.GaussianBlur(feather)), dtype=np.float32) / 255.0
        nz = blur(np.random.default_rng(9).random((H, W)).astype(np.float32), 25 * K) - 0.5
        return np.clip(a * 1.6 - 0.3 + nz * 0.9, 0, 1)

    def masked_runs(self, pen, pts, mask, thr=None, w=1.2, val=120, jit=1.0, over=5, wl=80, minlen=8, dr=None):
        rng = self.rng
        p = PN.resample(pts, 2.0)
        ins = (p[:, 0] >= 0) & (p[:, 0] < W - 1) & (p[:, 1] >= 0) & (p[:, 1] < H - 1)
        mv = np.zeros(len(p)); mv[ins] = mask[p[ins, 1].astype(int), p[ins, 0].astype(int)]
        on = mv > (thr if thr is not None else rng.uniform(0.3, 0.7))
        i = 0; n = len(p)
        while i < n:
            if not on[i]: i += 1; continue
            j = i
            while j < n and on[j]: j += 1
            k = i
            while k < j:
                m = min(j, k + int(rng.uniform(25, 110)))
                if m - k > minlen / 2:
                    if dr is not None: pen.fast_stroke(dr, p[k:m], w=w, val=val, jit=jit, over=over, wl=wl)
                    else: pen.stroke(p[k:m], w=w, val=val, jit=jit, over=over, wl=wl, taper=0.5, press=0.3)
                k = m + int(rng.uniform(0, 6))
            i = j

    def ground(self, mask, ys=(-200, 420), xs=(-260, 260), px=13.0):
        """rolling ground in sketchy parallel lines across the run, closer together as they recede"""
        lay = self.gr.layer(); dr = ImageDraw.Draw(lay)
        G = self.P['gcam']
        fh = np.array([G['look'][0] - G['eye'][0], G['look'][1] - G['eye'][1]]); fh /= np.linalg.norm(fh)
        ac = np.array([-fh[1], fh[0]])
        base = np.array([0.0, HP.LANE / 2])
        u = -400.0
        while u < 500:
            v = np.arange(-450, 450, 3.0)
            xy = base[None, :] + fh[None, :] * u + ac[None, :] * v[:, None]
            xy[:, 1] += 6 * np.sin(v / 70.0 + u * 0.03) + 3 * np.sin(v / 23.0 + u)          # the furrows wander
            pts = np.stack([xy[:, 0], xy[:, 1], self.terrain(xy[:, 0], xy[:, 1])], 1)
            q = self.gproj(pts)
            ok = q[:, 2] > 3
            if ok.sum() > 2:
                self.masked_runs(self.gr, q[ok, :2], mask, w=self.rng.uniform(0.9, 1.5), val=int(self.rng.uniform(70, 140)), jit=2.2, over=8, wl=150, dr=dr)
            a = self.gproj([tuple(list(base + fh * u) + [0])])[0]; b = self.gproj([tuple(list(base + fh * (u + 1)) + [0])])[0]
            dpx = max(0.3, math.hypot(b[0] - a[0], b[1] - a[1]))
            u += max(1.0, px / dpx * self.rng.uniform(0.5, 1.9))
        self.gr.img.paste(ImageChops.lighter(self.gr.img, lay))
        # tufts of scrub and a few dark furrows
        rng = self.rng
        for _ in range(0):          # the scrub tufts read as weeds: left out
            x, y = rng.uniform(*xs) * 0.8, rng.uniform(ys[0] * 0.6, ys[1] * 0.8)
            if abs(x) < HP.HALF * 2.6 and -25 < y < HP.LANE + 30: continue
            q = self.gproj([(x, y, self.terrain(x, y))])[0]
            if not (0 <= q[0] < W and 0 <= q[1] < H) or mask[int(q[1]), int(q[0])] < 0.5: continue
            s = 60.0 / q[2] * 9 * K
            for k in range(rng.randint(2, 4)):
                a = math.radians(rng.uniform(-140, -40))
                self.gr.fast_stroke(dr, [(q[0], q[1]), (q[0] + math.cos(a) * s, q[1] + math.sin(a) * s)], w=1.1, val=150, jit=0.3, over=0)
        self.gr.img.paste(ImageChops.lighter(self.gr.img, lay))

    def puff_poly(self, c, r, seed, lump=0.16, n=90):
        rng = np.random.default_rng(seed)
        th = np.linspace(0, 2 * np.pi, n, endpoint=False)
        k = rng.integers(4, 8)
        rr = r * (1 + lump * np.sin(k * th + rng.uniform(0, 6)) + lump * 0.6 * np.sin((k + 3) * th + rng.uniform(0, 6)))
        return np.stack([c[0] + rr * np.cos(th), c[1] + rr * np.sin(th)], 1)

    def tank(self, at, yaw=25, s=1.0):
        """hull, turret and gun as boxes drawn in pen"""
        def box(cx, cy, cz, lx, ly, lz, a):
            ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
            P = []
            for dz in (0, lz):
                for dx, dy in ((-lx / 2, -ly / 2), (lx / 2, -ly / 2), (lx / 2, ly / 2), (-lx / 2, ly / 2)):
                    P.append((cx + dx * ca - dy * sa, cy + dx * sa + dy * ca, cz + dz))
            return P
        x, y, z = at
        parts = [box(x, y, z, 3.6 * s, 7.0 * s, 1.4 * s, yaw), box(x + 0.0, y - 0.3 * s, z + 1.4 * s, 2.6 * s, 3.0 * s, 0.8 * s, yaw + 8)]
        edges = [(0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)]
        for P in parts:
            q = self.gproj(P)
            # fill the faces white first (the hull hides the ground behind it), then the edges
            hull = q[:, :2]
            from PIL import Image as _I
            m = Image.new('L', (W * SS, H * SS), 0); md = ImageDraw.Draw(m)
            for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)):
                md.polygon([tuple(hull[i] * SS) for i in f], fill=255)
            self.ink.erase(m); self.gr.erase(m)
            body = np.asarray(m.resize((W, H)), dtype=np.float32) / 255.0
            self.gr.hatch(body, 35, 2.4, w=1.3, val=200, jit=0.3, dash=(8, 30), over=1, seed=41, bbox=m.resize((W, H)).getbbox())
            for i, j in edges:
                self.ink.stroke([hull[i], hull[j]], w=1.8, val=230, jit=0.4, over=2, wl=20, taper=0.4)
            # the shadow side hatched
            sh = np.zeros((H, W), np.float32)
            mm = Image.new('L', (W, H), 0); ImageDraw.Draw(mm).polygon([tuple(hull[i]) for i in (1, 2, 6, 5)], fill=255)
            self.gr.hatch(np.asarray(mm, dtype=np.float32) / 255.0, 70, 3.0, w=1.1, val=180, jit=0.3, dash=(10, 40), over=1, seed=31, bbox=mm.getbbox())
        a = math.radians(yaw + 8 + 90)
        g0 = (x - 0.3 * s * math.sin(math.radians(yaw)), y, z + 1.8 * s)
        g1 = (g0[0] + 6.5 * s * math.cos(a), g0[1] + 6.5 * s * math.sin(a), g0[2] + 0.8 * s)
        q = self.gproj([g0, g1])
        self.ink.stroke(q[:, :2], w=2.6, val=235, jit=0.3, over=1, taper=0.2)

    def smoke(self, at, height=45.0, drift=(0.35, 0.1), n=34, light=(-0.55, -0.7), seed=21, fire=True, scale=1.0):
        """the billow: puffs rising from the wreck, painted back to front into a tone map (each a lumpy ball lit from
        the upper left, darkest low down by the fire), then hatched in the same hand as the aircraft; each puff's
        outline in pen where no nearer puff hides it"""
        rng = random.Random(seed)
        x0, y0, z0 = at
        puffs = []
        for i in range(n):
            h = (i / (n - 1)) ** 1.15 * height * rng.uniform(0.85, 1.1)
            r = (2.8 + 0.24 * h) * rng.uniform(0.75, 1.2) * scale
            c = (x0 + drift[0] * h + rng.uniform(-1, 1) * r * 0.7, y0 + drift[1] * h + rng.uniform(-1, 1) * r * 0.7, z0 + 1.5 + h)
            puffs.append((c, r, h))
        for k in range(9):                          # the low roll of smoke and dust round the wreck
            a = rng.uniform(0, 2 * math.pi); d_ = rng.uniform(4, 12) * scale
            puffs.append(((x0 + d_ * math.cos(a), y0 + d_ * math.sin(a), z0 + 1.0), rng.uniform(2.6, 5.0) * scale, 0.0))
        C = self.P['gcam']; lens = C['lens']
        k_ = lens / 36.0 * W
        sc = []
        for c, r, h in puffs:
            q = HP.project(C, lens, [c])[0]
            sc.append((q[2], (q[0], q[1]), r * k_ / q[2], h))
        sc.sort(key=lambda t: -t[0])
        Ld = np.array([light[0], light[1], 0.75]); Ld /= np.linalg.norm(Ld)
        tone = np.zeros((H, W), np.float32); idm = np.full((H, W), -1, np.int32)
        polys = []
        for idx, (z, c, rp, h) in enumerate(sc):
            poly = self.puff_poly(c, rp, seed * 100 + idx, lump=0.13)
            polys.append(poly)
            mk = Image.new('L', (W, H), 0); ImageDraw.Draw(mk).polygon([tuple(v) for v in poly], fill=255)
            bb = mk.getbbox()
            if bb is None: continue
            x0b, y0b, x1b, y1b = bb
            m = np.asarray(mk, dtype=np.float32)[y0b:y1b, x0b:x1b] > 127
            yy, xx = np.mgrid[y0b:y1b, x0b:x1b].astype(np.float32)
            nx, ny = (xx - c[0]) / rp, (yy - c[1]) / rp
            nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0, 1))
            lam = np.clip(nx * Ld[0] + ny * Ld[1] + nz * Ld[2], 0, 1)
            base = 1.1 - 0.45 * min(1.0, h / height)
            val = base * (1.0 - 0.8 * lam ** 1.6) + 0.1
            tone[y0b:y1b, x0b:x1b][m] = val[m]
            idm[y0b:y1b, x0b:x1b][m] = idx
        cover = idm >= 0
        # clear what the smoke hides
        cm = Image.fromarray((cover * 255).astype(np.uint8)).resize((W * SS, H * SS), Image.BILINEAR)
        self.ink.erase(cm); self.gr.erase(cm)
        # fire: the tongues left bare
        tongues = []
        if fire:
            base = HP.project(C, lens, [(x0, y0, z0 + 1.0)])[0]
            top = HP.project(C, lens, [(x0, y0, z0 + 10 * scale)])[0]
            fh = math.hypot(top[0] - base[0], top[1] - base[1])
            fm = Image.new('L', (W, H), 0); md = ImageDraw.Draw(fm)
            for t in range(7):
                bx = base[0] + rng.uniform(-0.8, 0.8) * fh * 0.55
                hh = fh * rng.uniform(0.45, 1.05)
                lean = rng.uniform(-0.3, 0.3) * fh
                poly = [(bx - fh * 0.15, base[1]), (bx - fh * 0.06 + lean * 0.4, base[1] - hh * 0.55), (bx + lean, base[1] - hh),
                        (bx + fh * 0.06 + lean * 0.4, base[1] - hh * 0.5), (bx + fh * 0.15, base[1])]
                md.polygon(poly, fill=255); tongues.append(poly)
            fa = np.asarray(fm.filter(ImageFilter.GaussianBlur(3)), dtype=np.float32) / 255.0
            tone *= (1 - fa)
        nz2 = blur(np.random.default_rng(seed).random((H, W)).astype(np.float32), 4) - 0.5
        t2 = np.clip(tone + nz2 * 0.25, 0, 1) * cover
        # hatch the tone: three levels, the deepest in ink
        bb = Image.fromarray((cover * 255).astype(np.uint8)).getbbox()
        l1 = blur((t2 > 0.33).astype(np.float32), 1.2); l2 = blur((t2 > 0.55).astype(np.float32), 1.2); l3 = blur((t2 > 0.74).astype(np.float32), 1.2)
        self.gr.hatch(l1, 38, 4.2, w=1.3, val=150, jit=1.6, dash=(14, 50), gap=(0, 8), over=3, wl=30, seed=seed + 1, bbox=bb, wave=3.0)
        self.gr.hatch(l2, -32, 4.0, w=1.3, val=170, jit=1.6, dash=(12, 45), gap=(0, 8), over=3, wl=30, seed=seed + 2, bbox=bb, wave=3.0)
        self.ink.hatch(l3, 8, 3.4, w=1.4, val=200, jit=1.4, dash=(10, 40), gap=(0, 6), over=3, wl=25, seed=seed + 3, bbox=bb, wave=2.5)
        # the outlines, where this puff is the nearest
        for idx, ((z, c, rp, h), poly) in enumerate(zip(sc, polys)):
            P = PN.resample(np.vstack([poly, poly[:1]]), 2.0)
            inward = P + (np.array(c) - P) * (2.5 / max(rp, 3))
            ix = np.clip(inward[:, 0].astype(int), 0, W - 1); iy = np.clip(inward[:, 1].astype(int), 0, H - 1)
            vis = idm[iy, ix] == idx
            dn = (P - np.array(c)) / max(rp, 1)
            shadow = (dn @ np.array(light) / np.linalg.norm(light)) < 0
            dark = 0.95 - 0.6 * min(1.0, h / height)
            i = 0
            while i < len(P):
                if not vis[i]: i += 1; continue
                j = i
                while j < len(P) and vis[j]: j += 1
                if j - i > 4:
                    sh = shadow[i:j].mean()
                    self.ink.stroke(P[i:j], w=1.0 + 1.6 * sh * dark + 0.4, val=int(160 + 75 * dark), jit=1.0, over=3, wl=40, taper=0.4, press=0.5)
                i = j
        for poly in tongues:
            self.ink.stroke(np.array(poly[:4]), w=1.4, val=215, jit=0.8, over=2, wl=20, taper=0.5)
        return sc

    def debris(self, at, n=46, seed=33, reach=1.0):
        """pieces thrown out of the blast on their arcs, a faint trail behind each"""
        rng = random.Random(seed)
        x0, y0, z0 = at
        for i in range(n):
            a = rng.uniform(0, 2 * math.pi); v = rng.uniform(8, 26) * reach; vz = rng.uniform(6, 26) * reach
            T = rng.uniform(0.6, 1.6)
            ts = np.linspace(0, T, 16)
            P = [(x0 + v * math.cos(a) * t, y0 + v * math.sin(a) * t, z0 + 2 + vz * t - 4.9 * t * t) for t in ts]
            P = [(x, y, max(z, 0.3)) for x, y, z in P]
            q = self.gproj(P)[:, :2]
            if rng.random() < 0.35:
                tr = q[int(len(q) * 0.75):]
                self.ink.stroke(tr, w=rng.uniform(0.7, 1.1), val=170, jit=0.3, over=0, wl=30, taper=0.9, press=0.2)
            # the piece: a small jagged blob
            c = q[-1]; s = rng.uniform(2.0, 9.0) * K * 1.3 * (1.5 if rng.random() < 0.15 else 1.0)
            if rng.random() < 0.3:      # a splinter: a short thick dash
                a2 = rng.uniform(0, math.pi)
                self.ink.stroke([(c[0] - s * math.cos(a2), c[1] - s * math.sin(a2)), (c[0] + s * math.cos(a2), c[1] + s * math.sin(a2))], w=rng.uniform(1.5, 3), val=230, jit=0.5, over=0, taper=0.6)
                continue
            el = rng.uniform(0.35, 1.0); a2 = rng.uniform(0, math.pi)
            nv = rng.randint(3, 5)
            pts = []
            for t_ in np.sort(np.array([rng.uniform(0, 2 * math.pi) for _ in range(nv)])):
                rr = s * rng.uniform(0.5, 1.1)
                px_, py_ = rr * math.cos(t_), rr * math.sin(t_) * el
                pts.append((c[0] + px_ * math.cos(a2) - py_ * math.sin(a2), c[1] + px_ * math.sin(a2) + py_ * math.cos(a2)))
            ImageDraw.Draw(self.ink.img).polygon([(u * SS, v * SS) for u, v in pts], fill=228)

    def clear_under_plane(self, grow=7):
        m = self.plane_mask(grow)
        self.ink.erase(m); self.gr.erase(m)

    def dashed(self, pts, on=9.0, off=6.0, w=1.5, val=200):
        r = PN.resample(np.asarray(pts, float), 1.0)
        i = 0; n = len(r); rng = self.rng
        while i < n - 1:
            j = min(n, i + int(on * rng.uniform(0.8, 1.2)))
            if j - i > 2: self.ink.stroke(r[i:j], w=w, val=val, jit=0.4, over=1.0, wl=20, taper=0.5, press=0.2)
            i = j + int(off * rng.uniform(0.8, 1.2))

    def rings_at(self, ats):
        out = []
        for at in ats:
            o = [(HALF, at), (0, at + POINT), (-HALF, at), (-HALF, at - DEEP), (0, at + POINT - DEEP), (HALF, at - DEEP)]
            ring = []
            for (x0, y0), (x1, y1) in zip(o, o[1:] + o[:1]):
                for u in np.linspace(0, 1, 8, endpoint=False):
                    x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
                    ring.append((x, y, float(self.terrain(x, y)) + 0.05))
            out.append(self.gproj(ring)[:, :2])
        return out

    def solid(self, qs, seed=3000):
        m8 = 8
        for j, q in enumerate(qs):
            arms = [np.vstack([q[0:m8 + 1], q[m8 * 4:m8 * 6]]), np.vstack([q[m8:m8 * 4 + 1]])]
            for arm, (i0, i1) in zip(arms, ((0, m8), (m8, m8 * 2))):
                ang = math.degrees(math.atan2(q[i1, 1] - q[i0, 1], q[i1, 0] - q[i0, 0]))
                mk = Image.new('L', (W, H), 0); ImageDraw.Draw(mk).polygon([tuple(v) for v in arm], fill=255)
                bb = mk.getbbox()
                if bb is None: continue
                w_ = max(1.6, min(4.5, (bb[3] - bb[1] + bb[2] - bb[0]) / 40.0))
                self.ink.hatch(np.asarray(mk, dtype=np.float32) / 255.0, ang, w_ * 0.55, w=w_, val=228, jit=0.5, dash=(400, 900),
                               gap=(0, 0), over=w_ * 1.2, wl=80, minrun=2, seed=seed + j * 2 + (i0 > 0), bbox=bb)

    def ghost_outline_layer(self, qs, erase_inside=True):
        lay = Image.new('L', (W * SS, H * SS), 0)
        keep = self.ink.img
        self.ink.img = lay                          # draw the dashes into their own layer
        for q in qs:
            span = max(np.ptp(q[:, 0]), np.ptp(q[:, 1]))
            on = max(6.0, span / 3.2)
            self.dashed(np.vstack([q, q[:1]]), on=on, off=max(4.0, on * 0.35), w=3.4, val=252)
        self.ink.img = keep
        return lay

    def ghost_extension(self, qs):
        """hollow, dashed: the film left clear inside"""
        for q in qs:
            mk = Image.new('L', (W * SS, H * SS), 0); ImageDraw.Draw(mk).polygon([tuple(v * SS) for v in q], fill=255)
            self.ink.erase(mk); self.gr.erase(mk)
        lay = self.ghost_outline_layer(qs)
        self.ink.img.paste(ImageChops.lighter(self.ink.img, lay))

    def gun_line(self, p0, p1):
        """one clear dashed ink line from the muzzle to the lane's start"""
        p0, p1 = np.array(p0, float), np.array(p1, float)
        L = np.linalg.norm(p1 - p0); n = max(2, int(L / 2))
        pts = np.stack([np.linspace(p0[0], p1[0], n), np.linspace(p0[1], p1[1], n)], 1)
        self.dashed(pts, on=14, off=8, w=2.2, val=235)

    # ---- ghosts: what an upgrade adds, hollow and in a dashed pen ------------------------------------------------
    def _hollow(self, polys):
        """clear the film inside each polygon (screen px): a ghost is hollow"""
        mk = Image.new('L', (W * SS, H * SS), 0); d = ImageDraw.Draw(mk)
        for q in polys: d.polygon([tuple(v * SS) for v in q], fill=255)
        self.ink.erase(mk); self.gr.erase(mk)

    def pointed_dashes(self, V, closed=True, w=4.2, val=250, solid_below=26.0):
        """a heavy pen in long dashes round the corners V (screen px): every corner drawn through whole, so the shape
        stays clearly pointed; a short side drawn whole, a long one broken once in its middle (a fifth of it)"""
        V = [np.asarray(v, float) for v in V]
        n = len(V); m = n if closed else n - 1
        arm = []
        for k in range(m):
            a, b = V[k], V[(k + 1) % n]; L = float(np.linalg.norm(b - a))
            arm.append(0.5 * L + 1.0 if L < solid_below else 0.4 * L)
        def along(a, b, d):
            v = b - a; L = float(np.linalg.norm(v)); return a + v * min(1.0, d / max(L, 1e-6))
        for k in range(n):
            pk = (k - 1) % n if closed else k - 1
            nk = k if (closed or k < m) else None
            pts = []
            if pk >= 0 and (closed or k > 0): pts.append(along(V[k], V[(k - 1) % n], arm[pk]))
            pts.append(V[k])
            if nk is not None and nk < m: pts.append(along(V[k], V[(k + 1) % n], arm[nk]))
            if len(pts) > 1: self.ink.stroke(np.array(pts), w=w, val=val, jit=0.3, over=0, wl=30, taper=0.15, press=0.15)

    def ghost_chevrons(self, qs, w=4.2):
        """the lane carried on: hollow chevrons, the dark ones' shape and size, in a heavy pen with long dashes"""
        self._hollow(qs)
        for q in qs: self.pointed_dashes(q[0::8], closed=True, w=w)

    def widen_ext(self, qs):
        """the lane widened: each chevron's two arms carried on outward as far again (screen quads, from the dark
        chevron's end side outward)"""
        ext = []
        for q in qs:
            V = q[0::8]
            ext.append([V[0], V[0] + (V[0] - V[1]), V[5] + (V[5] - V[4]), V[5]])
            ext.append([V[2], V[2] + (V[2] - V[1]), V[3] + (V[3] - V[4]), V[3]])
        return [np.array(e) for e in ext]

    def widen_ghost(self, ext, w=3.0):
        """the added arms' outlines in the dashed pen (call after the dark chevrons; clear their ground first with
        _hollow(ext)); the side each shares with its dark chevron is the dark one's own end"""
        for e in ext: self.pointed_dashes(e, closed=False, w=w)

    def follower(self, passes, dashed=True):
        """a following aircraft from its own passes: its outline only, knocked out of the ground behind it; dashed
        (a ghost, what the upgrade adds) or in a plain pen (one the player has)"""
        st = PN.load_strokes(os.path.join(passes, 'strokes.jsonl'), H)
        gm = Image.open(os.path.join(passes, 'tone.png')).split()[3].resize((W * SS, H * SS))
        self.ink.erase(gm); self.gr.erase(gm)
        for tag, p in st:
            if PN.length(p) < (10 if tag == 'sil' else 24): continue
            for q in PN.split_corners(p, 60):
                if PN.length(q) <= 8: continue
                if dashed: self.dashed(q, on=8, off=5, w=2.6 if tag == 'sil' else 1.8, val=245)
                else: self.ink.stroke(q, w=2.4 if tag == 'sil' else 1.3, val=245 if tag == 'sil' else 215, jit=0.8, wl=100,
                                      over=min(6, 0.2 * PN.length(q)), taper=0.4, press=0.3)

    def cart(self, at, yaw=0.0, s=3.0, w=2.4):
        """a ground crew's loading cart, ghosted: a low bed on four wheels with a drum of rounds lying on it, dashed"""
        x, y, z = at
        ca, sa = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
        def P(dx, dy, dz): return (x + (dx * ca - dy * sa) * s, y + (dx * sa + dy * ca) * s, z + dz * s)
        lx, ly, h0, h1 = 1.0, 1.9, 0.35, 0.6           # the bed, half sizes and its height (m before s)
        bed = [P(sx_ * lx, sy_ * ly, hz) for hz in (h0, h1) for sx_, sy_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        q = self.gproj(bed)[:, :2]
        hull = [q[i] for i in (0, 1, 2, 6, 7, 4)]
        polys = [np.array(hull)]
        # the drum lying along the bed: two end rings and its two sides
        r = 0.55; rings = []
        for dy in (-1.5, 1.5):
            rings.append(self.gproj([P(r * math.cos(t), dy, h1 + r + r * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 25)])[:, :2])
        polys += rings
        self._hollow(polys)
        for e in ((0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4), (0, 4), (1, 5), (2, 6), (3, 7)):
            self.dashed(np.array([q[e[0]], q[e[1]]]), on=7, off=4, w=w, val=240)
        for rg in rings: self.dashed(rg, on=7, off=4, w=w, val=240)
        tops = [self.gproj([P(0, dy, h1 + 2 * r)])[0][:2] for dy in (-1.5, 1.5)]
        bots = [self.gproj([P(0, dy, h1)])[0][:2] for dy in (-1.5, 1.5)]
        self.dashed(np.array(tops), on=7, off=4, w=w, val=240); self.dashed(np.array(bots), on=7, off=4, w=w, val=240)
        for wx, wy in ((-1, -1.3), (1, -1.3), (1, 1.3), (-1, 1.3)):
            c = self.gproj([P(wx * (lx + 0.05), wy, 0.25)])[0]
            rr = 0.25 * s * (self.P['gcam']['lens'] / 36.0 * W) / c[2]
            self.dashed(np.array([(c[0] + rr * math.cos(t), c[1] + rr * math.sin(t)) for t in np.linspace(0, 2 * math.pi, 13)]), on=5, off=3, w=w * 0.8, val=240)

    def plane_tone_light(self, a_paint=62, a_sh=28, a_deep=-38):
        """round 7's pencil, lighter: the top lit, only the dark paint and the real shadow hatched (so a copy keeps air)"""
        A = self.alpha > 0.5
        sh = self.shade
        pa = blur(self.paint * self.alpha, 2.5) / np.maximum(blur(self.alpha, 2.5), 1e-3)
        q1 = np.percentile(pa[A], 30)
        nz = blur(np.random.default_rng(5).random((H, W)).astype(np.float32), 6) - 0.5
        dark = ((pa + nz * 0.05) < q1) & A
        dark_f = blur(dark.astype(np.float32), 2.0)
        self.gr.hatch(dark_f, a_paint, 3.8, w=1.25, val=140, jit=0.8, dash=(30, 110), gap=(0, 8), over=4, seed=11)
        s_f = blur(((sh < np.percentile(sh[A], 42)) & A).astype(np.float32), 1.5)
        d_f = blur(((sh < np.percentile(sh[A], 14)) & A).astype(np.float32), 1.5)
        self.gr.hatch(s_f, a_sh, 4.4, w=1.3, val=170, jit=1.0, dash=(40, 160), gap=(0, 8), over=5, seed=14)
        self.ink.hatch(d_f, a_deep, 4.4, w=1.3, val=170, jit=1.0, dash=(30, 120), gap=(0, 6), over=4, seed=15)


    # ---- output ------------------------------------------------------------------------------------------------
    def image(self):
        """the drawing: RGBA, ink and graphite colours, its alpha the darkness (laid on the film by multiplication)"""
        di = self.ink.darkness(); dg = self.gr.darkness()
        g = PN.paper_grain(W, H, 7)
        dg = np.clip(dg * (0.85 + 0.22 * g), 0, 1)
        di = np.clip(di * (0.97 + 0.05 * g), 0, 1)
        a = 1 - (1 - di) * (1 - dg)
        # nothing meets the room's edge in a straight cut: the drawing thins out before it
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        e = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy))
        nz = blur(np.random.default_rng(17).random((H, W)).astype(np.float32), 12) - 0.5
        f = np.clip((e - 6 + nz * 40) / 30.0, 0, 1)
        a = a * f
        wi = di / np.maximum(di + dg, 1e-4)
        col = (np.array([22, 21, 24])[None, None, :] * wi[..., None] + np.array([78, 78, 84])[None, None, :] * (1 - wi[..., None]))
        rgba = np.dstack([col, a * 255]).astype(np.uint8)
        return Image.fromarray(rgba, 'RGBA')
