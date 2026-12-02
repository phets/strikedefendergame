"""The strike video game's houses: two corrections to the weathering masks (trim_weather.png, the lead on #439):

- the walls' grime streaks (channel r) halved about their mean on every wall strip: at the closest zoom they read as
  one upright pattern repeated on every house, over the plaster's own mottling and patches; the grime's amount (its
  mean) and the shader's gradients under the eaves and at the foot are kept;
- the slate roof's moss (channel b) cut to 10%: the moss mask's large clumps, green over dark blue-grey slate, read
  as a camouflage blotch (the lead on #422 and #439); slate keeps a trace of lichen, the clay roofs their moss.

The mask is half the sheet's resolution (trim.json `weathering.size`), its rects half the strips'. Run once, from the
repo:

    python assets/houses/tools/weather_tune.py assets/houses     (rewrites trim_weather.png in place)
"""
import json, os, sys
import numpy as np
from PIL import Image

DIR = sys.argv[1]
spec = json.load(open(os.path.join(DIR, "trim.json")))
STREAKS, SLATE_MOSS = 0.5, 0.1
img = Image.open(os.path.join(DIR, "trim_weather.png")).convert("RGBA")
w = np.asarray(img, np.float32).copy()
g = spec["gutter"] // 2
done = []
for s in spec["strips"]:
    x0, y0, sw, sh = [v // 2 for v in s["rect"]]
    region = (slice(y0 - g, y0 + sh + g), slice(x0 - g, x0 + sw + g))
    if s["name"].startswith("wall_"):
        r = w[region][..., 0]; m = r[g:-g, g:-g].mean()
        w[region + (0,)] = m + STREAKS * (r - m); done.append(s["name"])
    elif s["name"] == "roof_slate":
        w[region + (2,)] *= SLATE_MOSS; done.append(s["name"])
Image.fromarray(np.uint8(np.clip(np.rint(w), 0, 255)), "RGBA").save(os.path.join(DIR, "trim_weather.png"), optimize=True)
print("weather: streaks halved on", ", ".join(n for n in done if n.startswith("wall_")), "; slate moss", SLATE_MOSS)
