"""The ops room's recon TV's pictures (in the strike video game; src/ui/room/roomTv.ts): the battle's ground round
Geisa shot from above (tools/reconFrames.mjs) made black-and-white reconnaissance prints, six frames in one atlas
(3 x 2, each 512 x 384, 4:3 as the TV's glass), written to assets/room/recon/recon-atlas.png.

Each print: grey, its contrast raised as a film's, a little soft, its grain, a vignette, the camera's fiducial marks
in its corners and a cross at its middle, and the data block (sortie, frame, time, place) burned in a corner.

    python tools/reconAtlas.py <raw frames folder> [out png]
"""
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

CELL = (512, 384)
"""Each print's size, px (the atlas holds 3 x 2)."""

# Each print: its raw frame and the box cut from it (x, y, w, h in the 1280 x 960 shot, above the HUD's strip; 4:3),
# and its frame number and time.
PRINTS = [
    (1, (40, 20, 880, 660), 412, "1431:52Z"),
    (3, (300, 10, 880, 660), 415, "1432:07Z"),
    (5, (100, 40, 880, 660), 419, "1432:31Z"),
    (7, (360, 30, 880, 660), 423, "1432:58Z"),
    (4, (0, 0, 720, 540), 427, "1433:20Z"),
    (6, (0, 0, 720, 540), 431, "1433:46Z"),
]

FONT = "C:/Windows/Fonts/consola.ttf"
"""The data block's letters (a fixed pitch, as a camera's data chamber prints)."""


def print_of(raw: Image.Image, box, frame: int, time: str, rng: random.Random) -> Image.Image:
    """One recon print from `raw`'s `box`, numbered `frame` at `time`."""
    x, y, w, h = box
    g = ImageOps.grayscale(raw.crop((x, y, x + w, y + h)).resize(CELL, Image.LANCZOS))
    # (A film's contrast: the blacks crushed a little, the highlights kept; then a little soft.)
    g = ImageOps.autocontrast(g, cutoff=1.5)
    g = g.point(lambda v: int(255 * ((v / 255) ** 1.15)))
    g = g.filter(ImageFilter.GaussianBlur(0.6))
    grain = Image.effect_noise(CELL, 22).filter(ImageFilter.GaussianBlur(0.5))
    g = Image.blend(g, grain, 0.12)
    vignette = Image.radial_gradient("L").resize(CELL).point(lambda v: int(255 - 150 * (v / 255) ** 2.2))
    g = Image.composite(g, Image.new("L", CELL, 0), vignette)
    d = ImageDraw.Draw(g)
    W, H = CELL
    # The fiducials: an L in each corner, a small cross at the middle.
    for cx, cy, sx, sy in ((14, 14, 1, 1), (W - 15, 14, -1, 1), (14, H - 15, 1, -1), (W - 15, H - 15, -1, -1)):
        d.line([(cx, cy), (cx + 22 * sx, cy)], fill=235, width=2)
        d.line([(cx, cy), (cx, cy + 22 * sy)], fill=235, width=2)
    m = (W // 2, H // 2)
    for a, b in (((m[0] - 14, m[1]), (m[0] - 5, m[1])), ((m[0] + 5, m[1]), (m[0] + 14, m[1])), ((m[0], m[1] - 14), (m[0], m[1] - 5)), ((m[0], m[1] + 5), (m[0], m[1] + 14))):
        d.line([a, b], fill=235, width=2)
    # The data block, burned in on black at the foot.
    font = ImageFont.truetype(FONT, 15)
    text = f"85-0613 RF-4C  CAM 2  FR {frame:04d}  {time}  N50 43 E009 57"
    tw = d.textlength(text, font=font)
    d.rectangle([(W - tw) / 2 - 6, H - 30, (W + tw) / 2 + 6, H - 10], fill=12)
    d.text(((W - tw) / 2, H - 29), text, fill=225, font=font)
    d.text((W - 92, 26), f"{rng.randint(4, 9)}.{rng.randint(0, 9)} KFT", fill=215, font=font)
    return g


def main() -> None:
    """The atlas from the raw frames' folder (argv 1) to the given file (argv 2)."""
    raw_dir = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "assets/room/recon/recon-atlas.png"
    rng = random.Random(1985)
    atlas = Image.new("L", (CELL[0] * 3, CELL[1] * 2), 0)
    for k, (raw, box, frame, time) in enumerate(PRINTS):
        p = print_of(Image.open(raw_dir / f"recon-raw-{raw}.png").convert("RGB"), box, frame, time, rng)
        atlas.paste(p, ((k % 3) * CELL[0], (k // 3) * CELL[1]))
    out.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(out, optimize=True)
    print(out, atlas.size)


if __name__ == "__main__":
    main()
