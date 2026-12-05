"""The strike video game's houses: the slate roof's colour (`roof_slate`, the lead on #422 and #439: "the odd
grey-green-purple blotchy one"). Its slates were drawn each a little purple or green, as Welsh slate is; under the
game's painted grade (saturation 1.2) and with the moss over it they read as a camouflage pattern. Thuringian slate,
the Rhön's, is blue-grey: each slate's colour is taken CHROMA of the way back to the strip's own mean colour, its
light and dark kept (the slates still read one by one), the strip's mean (the tints' baseMean) unchanged, the gutter
round it extended. Run once, from the repo:

    python assets/houses/tools/slate.py assets/houses     (rewrites trim_albedo.png in place)
"""
import json, os, sys
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
DIR = sys.argv[1]
CHROMA = 0.3
spec = json.load(open(os.path.join(DIR, "trim.json")))
G = spec["gutter"]
x0, y0, w, h = next(s for s in spec["strips"] if s["name"] == "roof_slate")["rect"]
img = Image.open(os.path.join(DIR, "trim_albedo.png")).convert("RGBA")
a = np.asarray(img, np.float32).copy()
c = a[y0:y0 + h, x0:x0 + w, :3]
Y = np.array([0.2126, 0.7152, 0.0722], np.float32)
mean = c.reshape(-1, 3).mean(0); luma = c @ Y; grey = mean[None, None, :] * (luma / (mean @ Y))[..., None]
c = grey + CHROMA * (c - grey)
c *= (mean / c.reshape(-1, 3).mean(0))[None, None, :]
a[y0:y0 + h, x0:x0 + w, :3] = c
a[y0 - G:y0, x0:x0 + w] = a[y0:y0 + 1, x0:x0 + w]; a[y0 + h:y0 + h + G, x0:x0 + w] = a[y0 + h - 1:y0 + h, x0:x0 + w]
a[y0 - G:y0 + h + G, x0 - G:x0] = a[y0 - G:y0 + h + G, x0:x0 + 1]; a[y0 - G:y0 + h + G, x0 + w:x0 + w + G] = a[y0 - G:y0 + h + G, x0 + w - 1:x0 + w]
Image.fromarray(np.uint8(np.clip(np.rint(a), 0, 255)), "RGBA").save(os.path.join(DIR, "trim_albedo.png"), optimize=True)
print("slate: chroma", CHROMA, "mean", np.round(mean, 1))
