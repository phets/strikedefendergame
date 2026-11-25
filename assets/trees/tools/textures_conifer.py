"""Scratch: a tree species' textures from CC0 sources, for the strike game's trees.

python tex_conifer.py <leafset dir> <leafset id> <bark dir> <bark id> <out dir> <prefix> [stem side]

- leaves: the leaf set's sprays (or leaves), each cropped by its alpha, stood upright (base at the bottom) and packed
  side by side into a 1024 atlas: albedo with alpha, a tangent-space normal (rotated with the image), and ORM
  (R occlusion 1, G roughness, B metal 0). slots.json lists each slot's uv rectangle and aspect.
- bark: albedo (JPEG) and normal (PNG) at 1K, as they come (they tile).
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

ldir, lid, bdir, bid, out, prefix = sys.argv[1:7]
STEM = sys.argv[7] if len(sys.argv) > 7 else "bottom"     # which side of the source image the stems are on
TARGET = [float(v) for v in sys.argv[8].split(",")] if len(sys.argv) > 8 else None   # the leaves' mean colour
os.makedirs(out, exist_ok=True)
pick = lambda d, key: next(os.path.join(d, f) for f in os.listdir(d) if f.endswith(key))
col = Image.open(pick(ldir, "_Color.png")).convert("RGB")
opa = Image.open(pick(ldir, "_Opacity.png")).convert("L")
nrm = Image.open(pick(ldir, "_NormalGL.png")).convert("RGB")
rgh = Image.open(pick(ldir, "_Roughness.png")).convert("L")

# find the separate pieces in the alpha (connected blobs, on a reduced mask)
small = np.array(opa.resize((256, 256))) > 100
lab = np.zeros(small.shape, int); n = 0
for y, x in zip(*np.nonzero(small)):
    if lab[y, x]:
        continue
    n += 1; stack = [(y, x)]; lab[y, x] = n
    while stack:
        cy, cx = stack.pop()
        for dy in (-2, -1, 0, 1, 2):
            for dx in (-2, -1, 0, 1, 2):
                yy, xx = cy + dy, cx + dx
                if 0 <= yy < 256 and 0 <= xx < 256 and small[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n; stack.append((yy, xx))
k = col.width / 256
boxes = []
for i in range(1, n + 1):
    ys, xs = np.nonzero(lab == i)
    if len(ys) < 40:
        continue
    boxes.append((int(xs.min() * k) - 8, int(ys.min() * k) - 8, int((xs.max() + 1) * k) + 8, int((ys.max() + 1) * k) + 8))
boxes.sort(key=lambda b: (b[1], b[0]))


def rotate_normal(img, quarter_turns):
    """An image of tangent-space normals turned by quarter turns anticlockwise, its vectors turned with it."""
    a = np.asarray(img).astype(np.float32) / 127.5 - 1
    for _ in range(quarter_turns % 4):
        a = np.rot90(a, 1).copy()
        x, y = a[..., 0].copy(), a[..., 1].copy()
        a[..., 0], a[..., 1] = -y, x
    return Image.fromarray(np.clip((a + 1) * 127.5, 0, 255).astype(np.uint8))


SPLIT = int(os.environ.get("SPLIT", "1"))           # cut each spray into this many lengths (smaller, finer cards)
pieces = []
for b in boxes:
    c, o, nn, r = (im.crop(b) for im in (col, opa, nrm, rgh))
    w, h = c.size
    # quarter turns anticlockwise (PIL's sense) that bring the stem's side to the bottom
    turns = {"bottom": 0, "right": 3, "top": 2, "left": 1}[STEM]
    c, o, nn, r = c.rotate(90 * turns, expand=True), o.rotate(90 * turns, expand=True), rotate_normal(nn, turns), r.rotate(90 * turns, expand=True)
    W0, H0 = c.size
    for k in range(SPLIT):                              # from the stem up: piece k spans its share of the length
        y1, y0 = H0 - round(H0 * k / SPLIT), H0 - round(H0 * (k + 1) / SPLIT)
        box = (0, max(0, y0 - H0 // 20), W0, y1)
        pc = [im.crop(box) for im in (c, o, nn, r)]
        bb = pc[1].point(lambda v: 255 if v > 100 else 0).getbbox()
        if bb:
            pieces.append(tuple(im.crop(bb) for im in pc))

S = 2048
albedo = Image.new("RGBA", (S, S), (0, 0, 0, 0)); normal = Image.new("RGB", (S, S), (128, 128, 255))
orm = Image.new("RGB", (S, S), (255, 200, 0))
ROWS = 1 if len(pieces) <= 4 else 2
per_row = (len(pieces) + ROWS - 1) // ROWS
slot_w, slot_h = S // per_row, S // ROWS; slots = []
for i, (c, o, nn, r) in enumerate(pieces):
    w, h = c.size
    f = min((slot_w - 12) / w, (slot_h - 12) / h)
    W, H = max(1, int(w * f)), max(1, int(h * f))
    row, colm = i // per_row, i % per_row
    x0, y0 = colm * slot_w + (slot_w - W) // 2, (row + 1) * slot_h - 6 - H
    cc = c.resize((W, H), Image.LANCZOS).convert("RGBA"); cc.putalpha(o.resize((W, H), Image.LANCZOS))
    albedo.alpha_composite(cc, (x0, y0))
    mask = o.resize((W, H), Image.LANCZOS)
    normal.paste(nn.resize((W, H), Image.LANCZOS), (x0, y0), mask)
    rr = r.resize((W, H), Image.LANCZOS).point(lambda v: 191 + v * 64 // 255)    # leaves are matte: 0.75 to 1
    orm.paste(Image.merge("RGB", (Image.new("L", (W, H), 255), rr, Image.new("L", (W, H), 0))),
              (x0, y0), mask)
    slots.append({"u0": x0 / S, "u1": (x0 + W) / S, "v0": 1 - (y0 + H) / S, "v1": 1 - y0 / S, "aspect": W / H})
# the alpha softened to a 2-3 texel falloff (Rendering cuts at 0.5 and lifts the alpha with each mip), then the colour
# bled into the transparent texels so mipmaps do not darken the edges
albedo.putalpha(albedo.getchannel("A").filter(ImageFilter.GaussianBlur(1.2)))
a = np.asarray(albedo).astype(np.float32)
rgb, al = a[..., :3], a[..., 3:] / 255
blur = np.asarray(Image.fromarray(np.uint8(rgb * al)).resize((64, 64), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)
wgt = np.asarray(Image.fromarray(np.uint8(al[..., 0] * 255)).resize((64, 64), Image.BOX).resize((S, S), Image.BILINEAR)).astype(np.float32)[..., None] / 255
fill = np.where(wgt > 0.01, blur / np.maximum(wgt, 0.01), 0)
rgb = np.where(al > 0.5, rgb, fill)
# the species' colour: the opaque texels' mean moved to TARGET (an optional argument, "r,g,b"), the variation kept
if TARGET:
    opaque = a[..., 3] > 128
    lum = rgb @ np.array([0.3, 0.59, 0.11], np.float32)
    rel = lum / max(lum[opaque].mean(), 1)                      # each texel's brightness against the mean
    rgb = rel[..., None] * np.array(TARGET, np.float32)[None, None, :]
    TIP = [float(v) for v in os.environ["TIP"].split(",")] if "TIP" in os.environ else None
    if TIP:                                                     # new growth: the slot's last fifth toward TIP
        t = np.zeros(lum.shape, np.float32)
        for sl in slots:
            x0, x1 = int(sl["u0"] * S), int(sl["u1"] * S)
            ya, yb = int((1 - sl["v1"]) * S), int((1 - sl["v0"]) * S)         # image rows: top (tip) to bottom
            h = max(1, yb - ya)
            ramp = np.clip(1 - (np.arange(h) / h) / 0.22, 0, 1)[:, None]      # 1 at the tip, 0 a fifth down
            t[ya:yb, x0:x1] = np.maximum(t[ya:yb, x0:x1], ramp)
        rgb = rgb * (1 - 0.55 * t[..., None]) + rel[..., None] * np.array(TIP, np.float32) * 0.55 * t[..., None]
albedo = Image.fromarray(np.uint8(np.clip(np.dstack([rgb, a[..., 3]]), 0, 255)), "RGBA")
albedo.save(os.path.join(out, prefix + "_leaves_albedo.png"))
normal.save(os.path.join(out, prefix + "_leaves_normal.jpg"), quality=92)
orm.save(os.path.join(out, prefix + "_leaves_orm.jpg"), quality=92)
json.dump({"slots": slots, "source": lid}, open(os.path.join(out, prefix + "_leaves_slots.json"), "w"), indent=1)

bc = Image.open(pick(bdir, "_Color.png")).convert("RGB").resize((1024, 1024), Image.LANCZOS)
BARK = [float(v) for v in sys.argv[9].split(",")] if len(sys.argv) > 9 else None   # the bark's mean colour
if BARK:
    ba = np.asarray(bc).astype(np.float32)
    bc = Image.fromarray(np.uint8(np.clip(ba * (np.array(BARK, np.float32) / ba.reshape(-1, 3).mean(axis=0)), 0, 255)))
bc.save(os.path.join(out, prefix + "_bark_albedo.jpg"), quality=90)
Image.open(pick(bdir, "_NormalGL.png")).convert("RGB").resize((1024, 1024), Image.LANCZOS).save(os.path.join(out, prefix + "_bark_normal.jpg"), quality=92)
print(prefix, "leaf slots", len(slots), [round(s["aspect"], 2) for s in slots])
