"""In the strike video game: the operations room's trim sheet (ops-room_{albedo,normal,orm}.png, 2048), the rows
gen_ops_room.py maps onto (its TRIM), each seamless along U and across its own height, so a strip of floor or wall tiles
both ways. Made from the local SINNON generator's seamless tiles (assets/room/sinnon/<row>/, their assets in
assets/room/sources.json), the wear drawn here by code. Python with numpy and Pillow:

    python assets/room/tools/trim_sheet.py <absolute path of assets/room>

Rows, top of the image first (ROWS: their heights in px; Blender's v from the bottom in gen_ops_room.py TRIM):
- carpet: an atlas of 16 x 4 teal loop-pile carpet tiles, 128 px each (0.575 m, a quarter of a bay), the room's own
  tiles in every state they are in after years of use (the AAA round, 2026-12-19, after the owner's reference ref3 and
  his "the floor looks pristine, like it was just installed"). A cell's turn is its checker parity, (column + row from
  the row's foot) odd: a quarter turn (CARPET.turn of value either way, the nap's direction turned). Each parity's 32
  cells hold the kinds in CARPET_KINDS's order, raster from the foot row up (roomModules.ts CARPET_KINDS picks one a
  tile by where it lies: worn on the paths, a stain by the table, castor rings under the chairs): plain, worn (nap
  crushed, lighter and greyer), heavily worn, a replacement tile of a newer dye lot, a lifted edge, a coffee ring,
  cigarette burns, castor rings, chair-leg dents, a dark patch. Every mark a few cm, never a cloud;
- wall: matt emulsion on plaster, pale grey-cream; evened out (WALL_CALM: the owner, 2026-12-19, its cloudy blotches
  and streaks read as black mould in the dim corners): clean, evenly painted plaster as at York;
- wall_hand: the same plaster at hand height (the band just over the bays' ledge, gen_ops_room.py HAND): a few small,
  faint hand smudges (a little glossier) and short chair-back scuffs over the ledge (MARKS). Small, natural marks
  only, never a cloud (the owner read blotches as mould twice);
- steel: cream stove enamel; calmed too (STEEL_CALM: the owner, 2026-12-19, khaki enamel read as mould): pale cream as
  at York, the chips softened, its roughness broken up a little (STEEL_ROUGH: polish and handling);
- apron: the bays' cream steel apron panel, its whole height a row: a kick band at its foot (KICK: rubber scuffs and a
  few chips to the primer, darker dust in the last few cm);
- edge: the steel's rounded edges (gen_ops_room.py maps every steel bevel face here, U along the edge): the enamel
  chipped through to dark bare steel along the edge (EDGE: metal, glossier), dust beside the chips;
- wood: varnished hardwood, the grain along U (its height squeezed into the row's);
- dark: the dark ceiling and the painted dark steel (squeezed likewise).

Each row's content is PAD px shorter than the row and wrapped into the PAD px at its top and bottom, so the filtering
and the mip levels near a row's edge read the row's own content, never its neighbour's; the geometry maps v onto the
inner part only. A tile is fitted to its row by Fourier resampling, so it stays seamless at the new size; the drawn
wear is made of periodic noise (blurred in the Fourier domain) and wrapping stamps, seamless the same way. ORM:
occlusion red, roughness green, metal blue (only the edges' bare steel).
"""
import os, sys
import numpy as np
from PIL import Image

ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
W, PAD = 2048, 16
# Each row: its height in px and how many tiles of its SINNON source run along its 2048 px (the carpet: its own tiles).
ROWS = [("carpet", 544, 8), ("wall", 192, 4), ("wall_hand", 416, 4), ("steel", 320, 4), ("apron", 160, 4),
        ("edge", 96, 4), ("wood", 160, 4), ("dark", 160, 2)]
assert sum(h for _, h, _ in ROWS) == W
# The SINNON tile each row is made from.
SOURCE = {"carpet": "carpet", "wall": "wall", "wall_hand": "wall", "steel": "steel", "apron": "steel", "edge": "steel",
          "wood": "wood", "dark": "dark"}

# The wall rows calmed (the owner, 2026-12-19: evenly painted plaster, as in the York photo): the share of its albedo's,
# normal's, occlusion's and roughness's own variation kept, and its albedo's mean (0..1 of the PNG's values).
WALL_CALM = {"albedo": 0.2, "normal": 0.25, "ao": 0.15, "rough": 0.3, "mean": (0.70, 0.68, 0.62)}
# The steel rows likewise: its khaki mean (0.81, 0.78, 0.64) taken to a pale cream enamel, half its variation kept.
STEEL_CALM = {"albedo": 0.5, "normal": 0.5, "ao": 0.4, "rough": 0.6, "mean": (0.84, 0.81, 0.72)}
# The apron's row stretches the steel tile's chips four times up its 0.64 m (128 px): calmer still, so only the kick
# band's own marks read.
APRON_CALM = {**STEEL_CALM, "albedo": 0.15, "normal": 0.25}
CALM = {"wall": WALL_CALM, "wall_hand": WALL_CALM, "steel": STEEL_CALM, "apron": APRON_CALM, "edge": STEEL_CALM}

# The carpet tiles: px a side (16 x 4 in the row's 2048 x 512 px of content), the value step either way between the two
# turns, each tile's own dye lot (spread), the nap's strength in the albedo and its relief, the seam's darkening.
CARPET = {"tile": 128, "cols": 16, "turn": 0.06, "lot": 0.025, "nap": 0.06, "napNormal": 1.0, "seam": 0.25, "seed": 31}
# The kinds of each parity's 32 cells, in order (roomModules.ts CARPET_KINDS: the same list).
CARPET_KINDS = ["plain"] * 12 + ["worn"] * 3 + ["heavy"] * 3 + ["replaced"] * 2 + ["lifted"] * 2 + ["coffee"] * 2 + \
    ["burns"] * 2 + ["castor"] * 2 + ["dents"] * 2 + ["patch"] * 2
assert len(CARPET_KINDS) == 32
# The hand-height marks: smudge clusters along the row (4 m), their size (px, 512 px a m), darkening and roughness
# drop; the chair-back scuffs just over the ledge: how many, their length and darkness.
MARKS = {"clusters": 5, "smudge": (14, 26), "dark": 0.045, "gloss": 0.12, "scuffs": 9, "scuffLen": (18, 46), "scuffDark": 0.16, "seed": 7}
# The apron's kick band: its height (share of the row, from the foot), rubber scuffs (how many, length px, darkness),
# chips to the primer (how many), the dust at the foot (share of the row, darkening).
KICK = {"band": 0.28, "scuffs": 110, "len": (14, 70), "dark": 0.5, "chips": 14, "dust": 0.06, "dustDark": 0.12, "seed": 11}
# The edges' wear: the chipped share of the edge, the chips' colour (bare dark steel, 0..1 PNG), roughness and metal,
# the dust beside the chips.
EDGE = {"share": 0.16, "steel": (0.42, 0.41, 0.39), "rough": 0.42, "metal": 0.75, "halo": 0.1, "seed": 19}
# The steel's roughness broken up: mid-size patches of polish and handling, ± this much.
STEEL_ROUGH = 0.07


def calm(a, keep, mean=None):
    """`a` pulled toward its mean (or to `mean`), only `keep` of its variation kept."""
    m = a.reshape(-1, a.shape[-1]).mean(0)
    return (np.array(mean) if mean is not None else m) + (a - m) * keep


def resample(a, h, w):
    """Periodic image `a` (h0, w0, c) resampled to (h, w) in the Fourier domain: seamless at the new size."""
    out = []
    for c in range(a.shape[2]):
        F = np.fft.fftshift(np.fft.fft2(a[..., c]))
        h0, w0 = F.shape
        G = np.zeros((h, w), complex)
        hh, ww = min(h, h0), min(w, w0)
        G[(h - hh) // 2:(h - hh) // 2 + hh, (w - ww) // 2:(w - ww) // 2 + ww] = F[(h0 - hh) // 2:(h0 - hh) // 2 + hh, (w0 - ww) // 2:(w0 - ww) // 2 + ww]
        out.append(np.real(np.fft.ifft2(np.fft.ifftshift(G))) * (h * w) / (h0 * w0))
    return np.dstack(out)


def blur(a, sy, sx):
    """2D array `a` blurred by a Gaussian of sigma `sy`, `sx` px, periodically (seamless)."""
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-2 * np.pi ** 2 * ((fy * sy) ** 2 + (fx * sx) ** 2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))


def noise(rng, shape, sy, sx):
    """Periodic noise of `shape`, blurred by sigma `sy`, `sx` px, normalised to mean 0, deviation 1."""
    n = blur(rng.standard_normal(shape), sy, sx)
    return (n - n.mean()) / (n.std() + 1e-9)


def smoothstep(e0, e1, x):
    """Hermite step of `x` from `e0` to `e1` (either way round)."""
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def stamp(field, cy, cx, ry, rx, value):
    """An ellipse of radii `ry`, `rx` px at (cy, cx) laid on `field` (the greater of the two) with a soft edge, wrapping
    round (seamless)."""
    h, w = field.shape
    y = (np.arange(h)[:, None] - cy + h / 2) % h - h / 2
    x = (np.arange(w)[None, :] - cx + w / 2) % w - w / 2
    d = (y / ry) ** 2 + (x / rx) ** 2
    np.maximum(field, value * smoothstep(1.0, 0.25, d), out=field)


def load(row, name, grey=False):
    """A SINNON map of `row`, 0..1 (its 16-bit maps scaled as such)."""
    im = Image.open(os.path.join(ROOT, "sinnon", row, f"{name}.png"))
    scale = 65535.0 if im.mode.startswith("I") else 255.0
    a = np.asarray(im if im.mode.startswith("I") else im.convert("L" if grey else "RGB"), np.float64) / scale
    if grey and a.ndim == 3:
        a = a[..., 0]
    return a[..., None] if grey else a


def height_normal(h, k):
    """The tangent-space normal's change (x, y, 0) from height field `h` (px units) at strength `k`."""
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    # (The image's rows run down while +Y of an OpenGL normal map runs up: hence +gy.)
    return np.dstack([-gx * k, gy * k, np.zeros_like(h)])


def disc(T, cy, cx, r, soft=1.5):
    """A soft-edged disc of radius `r` px at (cy, cx) in a T x T cell (no wrap: a mark stays inside its tile)."""
    y, x = np.mgrid[0:T, 0:T]
    return np.clip((r - np.hypot(y - cy, x - cx)) / soft + 0.5, 0, 1)


def carpet_wear(kind, rng, T, a, r, nm):
    """Cell `kind`'s wear laid on its albedo `a`, roughness `r`, normal `nm` (T x T): returns them."""
    grey = lambda q, k: q * (1 - k) + q.mean(-1, keepdims=True) * k
    flat = lambda q, k: q * np.array([k, k, 1.0]) + np.array([0, 0, 0.0])
    if kind in ("worn", "heavy"):
        k = 0.5 if kind == "worn" else 1.0
        # (Crushed pile: lighter and greyer, its loops flattened; a little grit trodden in, in specks.)
        a = grey(a * (1 + 0.24 * k), 0.42 * k)
        nm = flat(nm, 1 - 0.55 * k)
        r = r - 0.06 * k
        grit = (rng.random((T, T)) > 1 - 0.01 * k)[..., None]
        a = a * (1 - 0.35 * grit)
    elif kind == "replaced":
        # (A newer dye lot: bluer, a touch darker and fuller, its nap crisp.)
        a = a * np.array([0.88, 0.98, 1.06]) * 0.96
        nm = flat(nm, 1.2)
    elif kind == "lifted":
        # (One edge curled up: it catches the light, a dark gap under it.)
        side = rng.integers(0, 4)
        e = np.zeros((T, T)); e[:, 2:6] = np.linspace(1, 0.2, 4); e[:, 0:2] = -1
        e = np.rot90(e, side)
        a = a * (1 + 0.28 * np.clip(e, 0, 1)[..., None]) * (1 - 0.45 * np.clip(-e, 0, 1)[..., None])
        nm = nm + height_normal(np.clip(e, 0, 1) * 2.0, 0.6)
    elif kind == "coffee":
        cy, cx = rng.uniform(30, T - 30, 2); R = rng.uniform(8, 10)
        ring = disc(T, cy, cx, R, 1.0) - disc(T, cy, cx, R - 1.6, 1.0)
        inner = disc(T, cy, cx, R - 1.6, 1.0)
        drip = disc(T, cy + rng.uniform(-14, 14), cx + rng.uniform(12, 18), rng.uniform(2, 3.5), 1.0)
        tea = np.array([0.55, 0.36, 0.2])
        for m, k in ((ring, 0.55), (inner, 0.18), (drip, 0.45)):
            a = a * (1 - k * m[..., None]) + a * tea * k * m[..., None]
    elif kind == "burns":
        for _ in range(rng.integers(3, 6)):
            cy, cx = rng.uniform(20, T - 20, 2); R = rng.uniform(0.9, 1.6)
            halo, core = disc(T, cy, cx, R * 2.4, 1.2), disc(T, cy, cx, R, 0.8)
            a = a * (1 - 0.35 * halo[..., None]) * np.array([1.0, 0.92, 0.85]) ** halo[..., None]
            a = a * (1 - 0.85 * core[..., None])
            nm = nm + height_normal(-core * 1.5, 0.5)
    elif kind == "castor":
        # (A chair's castors run round and round: a crushed ring and the pile flattened inside it.)
        c = T / 2 + rng.uniform(-6, 6, 2); R = rng.uniform(40, 48)
        y, x = np.mgrid[0:T, 0:T]; d = np.hypot(y - c[0], x - c[1])
        ring = np.clip(1 - np.abs(d - R) / 9, 0, 1) ** 1.5
        inside = np.clip((R - d) / 6, 0, 1) * 0.5
        w = np.maximum(ring, inside)
        a = grey(a * (1 + 0.22 * w[..., None]), 0.35 * w[..., None])
        nm = nm * (1 - 0.7 * w[..., None]) + np.array([0, 0, 1.0]) * 0.7 * w[..., None]
        r = r - 0.08 * w[..., None]
    elif kind == "dents":
        # (A chair's four feet stood here for years: small square dents, darker, the pile pressed down.)
        c, h = T / 2 + rng.uniform(-4, 4, 2), rng.uniform(34, 40)
        for sy in (-1, 1):
            for sx in (-1, 1):
                q = np.zeros((T, T)); y0, x0 = int(c[0] + sy * h), int(c[1] + sx * h)
                q[y0 - 3:y0 + 4, x0 - 3:x0 + 4] = 1
                q = blur(q, 0.7, 0.7)
                a = a * (1 - 0.4 * q[..., None]); nm = nm + height_normal(-q * 3, 0.5)
    elif kind == "patch":
        # (Something spilt by the bin, long dried: a small, defined, slightly darker patch, never a cloud.)
        cy, cx = rng.uniform(40, T - 40, 2)
        q = np.clip(disc(T, cy, cx, rng.uniform(15, 20), 6.0) + 0.6 * noise(rng, (T, T), 4, 4) - 0.3, 0, 1) * disc(T, cy, cx, 24, 4.0)
        a = a * (1 - 0.16 * q[..., None]) * np.array([1.0, 0.95, 0.9]) ** q[..., None]
    return a, r, nm


def carpet_tiles(a, r, ao, nm, ch):
    """The carpet row as an atlas of tiles (CARPET_KINDS a parity), each a quarter turn on the checker's odd cells:
    the source fitted to a tile, each tile shifted (decorrelated), its nap streaked along its pile, its own dye lot,
    a seam all round, its kind's wear."""
    C, rng = CARPET, np.random.default_rng(CARPET["seed"])
    T, ny, nx = C["tile"], ch // CARPET["tile"], CARPET["cols"]
    A, R, O, N = (np.zeros((ch, W, k)) for k in (3, 1, 1, 3))
    nap0 = noise(rng, (T, T), 0.5, 1.2)                       # the pile laid one way: short streaks along x
    s = np.zeros((T, T)); s[0, :] = s[-1, :] = s[:, 0] = s[:, -1] = 0.6   # the seam all round (half a seam a side)
    seen = [0, 0]
    for k in range(ny):                                        # k: the cell's row from the foot (Blender's v up)
        for i in range(nx):
            odd = (i + k) % 2
            kind = CARPET_KINDS[seen[odd]]; seen[odd] += 1
            dy, dx = rng.integers(0, T, 2)
            ta, tr, to, tn = (np.roll(q, (dy, dx), (0, 1)) for q in (a, r, ao, nm))
            nap = np.roll(nap0, (dx, dy), (0, 1))
            if odd:                                            # a quarter turn: the pile and the loops turned
                ta, tr, to, nap = (np.rot90(q) for q in (ta, tr, to, nap))
                tn = np.rot90(tn); tn = np.dstack([-tn[..., 1], tn[..., 0], tn[..., 2]])
            lot = 1 + C["turn"] * (1 if odd else -1) + C["lot"] * rng.standard_normal()
            ta = ta * lot * (1 + C["nap"] * nap[..., None])
            tn = tn + height_normal(nap, C["napNormal"] * 0.05)
            ta, tr, tn = carpet_wear(kind, np.random.default_rng(C["seed"] * 100 + k * nx + i), T, ta, tr, tn)
            # The seam: a darker line, a groove in the relief, a little occlusion.
            ta = ta * (1 - C["seam"] * s[..., None])
            to = to * (1 - 0.3 * s[..., None])
            tn = tn + height_normal(-s, 0.3)
            j = ny - 1 - k                                     # (the image's rows run down)
            cell = (slice(j * T, (j + 1) * T), slice(i * T, (i + 1) * T))
            A[cell], R[cell], O[cell], N[cell] = ta, tr, to, tn
    return A, R, O, N


def hand_marks(a, r, ch):
    """The wall at hand height: a few faint smudge clusters, a little glossier, and short chair-back scuffs just over
    the ledge (the row's foot: its last image rows, Blender's v from the bottom). Each mark a few cm, never a cloud."""
    M, rng = MARKS, np.random.default_rng(MARKS["seed"])
    smudge, scuff = np.zeros((ch, W)), np.zeros((ch, W))
    for k in range(M["clusters"]):
        cx, cy = (k + rng.uniform(0.15, 0.85)) * W / M["clusters"], rng.uniform(0.3, 0.85) * ch
        for _ in range(rng.integers(2, 5)):
            sz = rng.uniform(*M["smudge"])
            stamp(smudge, ch - (cy + rng.normal(0, 18)), cx + rng.normal(0, 26), sz * rng.uniform(0.6, 0.9), sz, rng.uniform(0.5, 1.0))
    # (Broken up, as a print is: the smudge only where the noise lets it.)
    smudge *= smoothstep(-1.2, 0.6, noise(rng, (ch, W), 4.0, 4.0))
    for _ in range(M["scuffs"]):
        stamp(scuff, ch - rng.uniform(6, 60), rng.uniform(0, W), rng.uniform(0.8, 1.6), rng.uniform(*M["scuffLen"]) / 2, rng.uniform(0.5, 1.0))
    scuff *= smoothstep(-0.8, 0.6, noise(rng, (ch, W), 1.0, 3.0))
    a = a * (1 - M["dark"] * smudge[..., None]) * (1 - M["scuffDark"] * scuff[..., None])
    a = a * (1 - np.array([0.0, 0.01, 0.03]) * smudge[..., None])          # (a touch warmer: skin grease)
    return a, r - M["gloss"] * smudge[..., None]


def kick_band(a, r, ao, ch):
    """The apron's foot: dark rubber scuffs (mostly level), chips to the primer, dust in the last few cm (the row's
    foot is its last image rows)."""
    K, rng = KICK, np.random.default_rng(KICK["seed"])
    band = K["band"] * ch
    scuff, chip = np.zeros((ch, W)), np.zeros((ch, W))
    for _ in range(K["scuffs"]):
        stamp(scuff, ch - 1 - rng.uniform(2, band), rng.uniform(0, W), rng.uniform(0.7, 1.8), rng.uniform(*K["len"]) / 2, rng.uniform(0.35, 1.0))
    scuff *= smoothstep(-0.9, 0.5, noise(rng, (ch, W), 0.8, 4.0))
    for _ in range(K["chips"]):
        sz = rng.uniform(1.2, 3.2)
        stamp(chip, ch - 1 - rng.uniform(2, band * 0.7), rng.uniform(0, W), sz * rng.uniform(0.6, 1.0), sz * rng.uniform(1.0, 2.2), 1.0)
    y = np.arange(ch)[:, None] / ch
    dust = smoothstep(1 - K["dust"], 1.0, y) * (0.7 + 0.3 * smoothstep(-1, 1, noise(rng, (ch, W), 3, 12)))
    a = a * (1 - K["dark"] * scuff[..., None]) + np.array([0.20, 0.19, 0.18]) * K["dark"] * 0.3 * scuff[..., None]
    a = a * (1 - chip[..., None]) + np.array([0.36, 0.33, 0.29]) * chip[..., None]
    a = a * (1 - K["dustDark"] * dust[..., None])
    r = r + 0.08 * dust[..., None] - 0.05 * scuff[..., None]
    return a, r, ao * (1 - 0.15 * dust[..., None])


def edge_wear(a, r, ch):
    """The bevels' wear: chips through the enamel to bare dark steel along the edge (U), nearly the bevel's whole width
    (V across it), a little dust beside each; returns albedo, roughness, metal."""
    E, rng = EDGE, np.random.default_rng(EDGE["seed"])
    field = 0.6 * noise(rng, (ch, W), 14, 5) + 0.4 * noise(rng, (ch, W), 5, 1.6)
    # (A chip where the field is in its top `share`.)
    t = np.quantile(field, 1 - E["share"])
    chip = smoothstep(t, t + 0.12, field)
    halo = smoothstep(t - 0.45, t, field) * (1 - chip)
    a = a * (1 - E["halo"] * halo[..., None])
    a = a * (1 - chip[..., None]) + np.array(E["steel"]) * chip[..., None]
    r = r * (1 - chip[..., None]) + E["rough"] * chip[..., None]
    return a, r, E["metal"] * chip[..., None]


albedo, orm, normal = [], [], []
wrap = lambda x: np.pad(x, ((PAD, PAD), (0, 0), (0, 0)), mode="wrap")
for row, h, n in ROWS:
    src, ch = SOURCE[row], h - 2 * PAD
    if row == "carpet":
        fitT = lambda q: resample(q, CARPET["tile"], CARPET["tile"])
        a, r, ao, nm = carpet_tiles(fitT(load(src, "albedo")), fitT(load(src, "roughness", True)), fitT(load(src, "ao", True)),
                                    fitT(load(src, "normal") * 2 - 1), ch)
    else:
        fit = lambda q: np.tile(resample(q, ch, W // n), (1, n, 1))
        a = fit(load(src, "albedo"))
        r, ao = fit(load(src, "roughness", True)), fit(load(src, "ao", True))
        nm = fit(load(src, "normal") * 2 - 1)
    metal = np.zeros_like(r)
    if row in CALM:
        C = CALM[row]
        a, r = calm(a, C["albedo"], C["mean"]), calm(r, C["rough"])
        ao = 1 - (1 - ao) * C["ao"]
        nm = nm * C["normal"] + np.array([0, 0, 1]) * (1 - C["normal"])
    if row in ("steel", "apron", "edge"):
        r = r + STEEL_ROUGH * noise(np.random.default_rng(h), (ch, W), 22, 34)[..., None]
    if row == "wall_hand":
        a, r = hand_marks(a, r, ch)
    elif row == "apron":
        a, r, ao = kick_band(a, r, ao, ch)
    elif row == "edge":
        a, r, metal = edge_wear(a, r, ch)
    nm /= np.linalg.norm(nm, axis=2, keepdims=True) + 1e-9
    albedo.append(wrap(a)); orm.append(wrap(np.dstack([ao, r, metal]))); normal.append(wrap(nm * 0.5 + 0.5))
save = lambda rows, name: Image.fromarray((np.clip(np.vstack(rows), 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(ROOT, name))
save(albedo, "ops-room_albedo.png"); save(orm, "ops-room_orm.png"); save(normal, "ops-room_normal.png")
print("trim sheet written", ROOT)
