"""The upgrade sheets' drawings (a video game, the strike game's wall sheets): the copy step, a 1985 shop's thermal
transparency maker or plain-paper copier putting the drawing onto film. Only the drawing goes through it; the sheet's
type and its right-hand column are the game's own layers. From the art director's mock-up kit (hog8_sheet.py copied),
with its grain held at the mock-up's size whatever the drawing's resolution (`scale`).

- pencil greys drop out or go to speckle, dense hatching fills black, thin lines break a little;
- the edges roughen and the density wanders across the sheet;
- a very faint fog near the image, a few fine grains in it.
"""
import numpy as np
from PIL import Image, ImageFilter

# the mock-up copied its drawing at the sheet shot's scale: 198 mm of sheet at 4.6 px/mm over a 1200 px drawing
MOCKUP_PX = 198 * 4.6 / 1200.0


def blur(a, r):
    return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)),
                      dtype=np.float32) / 255.0


def _at(a, size):
    """a field made at the mock-up's scale, brought to the drawing's pixels"""
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize(size, Image.BILINEAR), dtype=np.float32)


def copied(art, seed=85, scale=1.0 / MOCKUP_PX):
    """art: RGBA (draw.Art.image()); scale: the drawing's px per mock-up px. Returns the copy: RGBA, one dark toner
    colour, its alpha the darkness"""
    A = np.asarray(art, dtype=np.float32) / 255.0
    lum = A[..., :3].mean(-1)
    D = A[..., 3] * (1 - lum) / 0.92                       # darkness, the pen's black about 1
    h, w = D.shape
    hn, wn = max(8, int(round(h / scale))), max(8, int(round(w / scale)))
    rng = np.random.default_rng(seed)
    Db = blur(D, 0.9 * scale)                              # dense hatching closes up
    low = blur(rng.random((hn, wn)).astype(np.float32), 60) - 0.5
    low = _at(low / (np.abs(low).max() + 1e-6), (w, h))
    fine = _at(blur(rng.random((hn, wn)).astype(np.float32), 0.7) - 0.5, (w, h))
    th = 0.40 + 0.05 * low + 0.10 * fine                   # uneven density, rough edges
    out = np.clip((Db - th) / 0.10 + 0.5, 0, 1)
    # pencil mid-greys: dropped, or speckle (one speck the mock-up's pixel)
    mid = (D > 0.10) & (out < 0.5)
    spk = _at((rng.random((hn, wn)) < 0.012).astype(np.float32), (w, h)) > 0.5
    spk = mid & spk & (rng.random((h, w)) < np.clip((D - 0.15) / 0.3, 0, 1))
    out = np.maximum(out, spk * 0.85)
    # thin lines break up a little
    br = _at(blur((rng.random((hn, wn)) > 0.985).astype(np.float32), 0.8), (w, h)) > 0.12
    out = out * np.where(br, 0.15, 1.0)
    # the black is not quite even
    out = out * (0.90 + 0.06 * low)
    # a very faint fog close to the image, a few fine grains in it
    near = blur(blur((out > 0.5).astype(np.float32), 30 * scale) > 0.01, 45 * scale)
    fog = 0.012 * near
    grain = _at((rng.random((hn, wn)) < 0.00015).astype(np.float32), (w, h)) * near * 0.35
    dark = 1 - (1 - out) * (1 - fog) * (1 - grain)
    rgba = np.dstack([np.full((h, w, 3), 30.0), dark * 255]).astype(np.uint8)
    return Image.fromarray(rgba, 'RGBA')
