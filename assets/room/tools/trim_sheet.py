"""In the strike video game: the operations room's trim sheet (ops-room_{albedo,normal,orm}.png, 2048), the rows
gen_ops_room.py maps onto (its TRIM), each seamless along U and across its own height, so a strip of floor or wall tiles
both ways. Made from the local SINNON generator's seamless tiles (assets/room/sinnon/<row>/, their assets in
assets/room/sources.json), the wear drawn here by code. Python with numpy and Pillow:

    python assets/room/tools/trim_sheet.py <absolute path of assets/room>

Rows, top of the image first (ROWS: their heights in px; Blender's v from the bottom in gen_ops_room.py TRIM):
- carpet: teal loop-pile carpet tiles (the AAA round, 2026-12-19, after the owner's reference ref3), a quarter turn
  from their neighbours' (a checker of the pile's direction: CARPET.turn of value either way), a directional nap, a
  faint seam between tiles, each tile its own dye lot; 8 x 2 tiles of 256 px (gen_ops_room.py: 0.575 m, a quarter
  of a bay, so the checker runs on across the floor's modules);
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

# The carpet tiles: px a side (2 tiles in the row's 512 px of content), the value step either way between the two
# turns, each tile's own dye lot (spread), the nap's strength in the albedo and its relief, the seam's darkening.
CARPET = {"tile": 256, "turn": 0.06, "lot": 0.025, "nap": 0.05, "napNormal": 1.0, "seam": 0.22, "seed": 31}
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


def carpet_tiles(a, r, ao, nm, ch):
    """The carpet row as tiles a quarter turn from their neighbours': the source fitted to a tile, each tile shifted
    (decorrelated), turned on the checker's odd cells, its nap streaked along its pile, a seam at its top and left."""
    C, rng = CARPET, np.random.default_rng(CARPET["seed"])
    T, ny, nx = C["tile"], ch // CARPET["tile"], W // CARPET["tile"]
    A, R, O, N = (np.zeros((ch, W, k)) for k in (3, 1, 1, 3))
    nap0 = noise(rng, (T, T), 0.7, 2.0)                       # the pile laid one way: short streaks along x
    s = np.zeros((T, T)); s[0, :] = s[:, 0] = 1.0             # the seam at the tile's top and left
    s[1, :] = np.maximum(s[1, :], 0.45); s[:, 1] = np.maximum(s[:, 1], 0.45)
    for j in range(ny):
        for i in range(nx):
            odd = (i + j) % 2
            dy, dx = rng.integers(0, T, 2)
            ta, tr, to, tn = (np.roll(q, (dy, dx), (0, 1)) for q in (a, r, ao, nm))
            nap = np.roll(nap0, (dx, dy), (0, 1))
            if odd:                                            # a quarter turn: the pile and the loops turned
                ta, tr, to, nap = (np.rot90(q) for q in (ta, tr, to, nap))
                tn = np.rot90(tn); tn = np.dstack([-tn[..., 1], tn[..., 0], tn[..., 2]])
            lot = 1 + C["turn"] * (1 if odd else -1) + C["lot"] * rng.standard_normal()
            ta = ta * lot * (1 + C["nap"] * nap[..., None])
            tn = tn + height_normal(nap, C["napNormal"] * 0.05)
            # The seam: a darker line, a groove in the relief, a little occlusion.
            ta = ta * (1 - C["seam"] * s[..., None])
            to = to * (1 - 0.3 * s[..., None])
            tn = tn + height_normal(-s, 0.35)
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
