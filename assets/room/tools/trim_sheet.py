"""In the strike video game: the operations room's trim sheet (ops-room_{albedo,normal,orm}.png, 2048), the rows
gen_ops_room.py maps onto (its TRIM), each seamless along U and across its own height, so a strip of floor or wall tiles
both ways. Made from the local SINNON generator's seamless tiles (assets/room/sinnon/<row>/, their assets in
assets/room/sources.json). Python with numpy and Pillow:

    python assets/room/tools/trim_sheet.py <absolute path of assets/room>

Rows, top of the image first (ROWS: their heights in px; Blender's v from the bottom in gen_ops_room.py TRIM):
- carpet: teal loop-pile, 1 m a tile, four tiles along the row;
- wall: matt emulsion on plaster, pale grey-cream, 1 m a tile; evened out (WALL_CALM: the owner, 2026-12-19, its
  cloudy blotches and streaks read as black mould in the dim corners): clean, evenly painted plaster as at York;
- steel: cream stove enamel, sparse chips, 0.5 m a tile; calmed too (STEEL_CALM: the owner, 2026-12-19, the bays'
  khaki enamel and its grain still read as mould in the north-east corner): pale cream as at York, the chips softened;
- wood: varnished hardwood, the grain along U, 0.5 m a tile along U (its height squeezed into the row's);
- dark: the dark ceiling and the painted dark steel, 1 m a tile along U (squeezed likewise).

Each row's content is PAD px shorter than the row and wrapped into the PAD px at its top and bottom, so the filtering
and the mip levels near a row's edge read the row's own content, never its neighbour's; the geometry maps v onto the
inner part only. A tile is fitted to its row by Fourier resampling, so it stays seamless at the new size.
"""
import os, sys
import numpy as np
from PIL import Image

ROOT = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
W, PAD = 2048, 16
# Each row: its height in px and how many tiles run along its 2048 px.
ROWS = [("carpet", 544, 4), ("wall", 544, 4), ("steel", 544, 4), ("wood", 208, 4), ("dark", 208, 2)]
assert sum(h for _, h, _ in ROWS) == W


# The wall row calmed (the owner, 2026-12-19: evenly painted plaster, as in the York photo): the share of its albedo's,
# normal's, occlusion's and roughness's own variation kept, and its albedo's mean (linear 0..1 of the PNG's values).
WALL_CALM = {"albedo": 0.2, "normal": 0.25, "ao": 0.15, "rough": 0.3, "mean": (0.70, 0.68, 0.62)}
# The steel row likewise: its khaki mean (0.81, 0.78, 0.64) taken to a pale cream enamel, half its variation kept (the
# chips still there, softer), its grain's normal halved.
STEEL_CALM = {"albedo": 0.5, "normal": 0.5, "ao": 0.4, "rough": 0.6, "mean": (0.84, 0.81, 0.72)}
CALM = {"wall": WALL_CALM, "steel": STEEL_CALM}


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


def load(row, name, grey=False):
    """A SINNON map of `row`, 0..1 (its 16-bit maps scaled as such)."""
    im = Image.open(os.path.join(ROOT, "sinnon", row, f"{name}.png"))
    scale = 65535.0 if im.mode.startswith("I") else 255.0
    a = np.asarray(im if im.mode.startswith("I") else im.convert("L" if grey else "RGB"), np.float64) / scale
    if grey and a.ndim == 3:
        a = a[..., 0]
    return a[..., None] if grey else a


albedo, orm, normal = [], [], []
wrap = lambda x: np.pad(x, ((PAD, PAD), (0, 0), (0, 0)), mode="wrap")
for row, h, n in ROWS:
    ch, tw = h - 2 * PAD, W // n
    fit = lambda a: np.tile(resample(a, ch, tw), (1, n, 1))
    a = fit(load(row, "albedo"))
    r, ao = fit(load(row, "roughness", True)), fit(load(row, "ao", True))
    nm = fit(load(row, "normal") * 2 - 1)
    if row in CALM:
        C = CALM[row]
        a, r = calm(a, C["albedo"], C["mean"]), calm(r, C["rough"])
        ao = 1 - (1 - ao) * C["ao"]
        nm = nm * C["normal"] + np.array([0, 0, 1]) * (1 - C["normal"])
    nm /= np.linalg.norm(nm, axis=2, keepdims=True) + 1e-9
    albedo.append(wrap(a)); orm.append(wrap(np.dstack([ao, r, np.zeros_like(r)]))); normal.append(wrap(nm * 0.5 + 0.5))
save = lambda rows, name: Image.fromarray((np.clip(np.vstack(rows), 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(ROOT, name))
save(albedo, "ops-room_albedo.png"); save(orm, "ops-room_orm.png"); save(normal, "ops-room_normal.png")
print("trim sheet written", ROOT)
