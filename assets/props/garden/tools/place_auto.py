"""The strike video game's village study, treatment A at 150 m and 300 m: dense clutter placed automatically round
every house the frame shows, on the ground's pixels only (scene.py's placements and decals).

    python place_auto.py <before dir> <view> <out dir> [lod suffix, e.g. _lod1]

Per house (a red or grey roof's blob):
- a front fence run of 8-14 m with a gate in it, between the house and the nearest road, across that line;
- 3-6 pieces of yard clutter (bins, wheelbarrow, bicycle, bench, washing line, hutch, compost, tubs, cart, barrel)
  4-14 m from the house's middle on ground pixels, each turned at random;
- a mailbox at the gate; about one house in three a hedge run along a side instead of a fence.
Decals: a trodden yard patch at the house's door side, a puddle now and then, worn verges along the roads near houses.
Everything is chosen by a fixed seed, so the same frame gets the same street.
"""
import sys, os, json, math
import numpy as np
from PIL import Image

B, VIEW, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
SUF = sys.argv[4] if len(sys.argv) > 4 else ""
os.makedirs(OUT, exist_ok=True)
cam = (lambda d: d.get("views", d))(json.load(open(os.path.join(B, "camera.json"))))[VIEW]["camera"]
im = np.asarray(Image.open(os.path.join(B, VIEW + ".png")).convert("RGB"), np.int16)
H, W = im.shape[:2]
depth = np.frombuffer(open(os.path.join(B, VIEW + "-depth.bin"), "rb").read(), np.float32).reshape(H, W)
mpp = depth * 2 * math.tan(math.radians(cam["fovYDeg"]) / 2) / H            # metres per pixel at each pixel
r, g, b = im[..., 0], im[..., 1], im[..., 2]
roof = ((r > 120) & (r - g > 22) & (r - b > 40)) | ((abs(r - g) < 12) & (abs(g - b) < 14) & (r > 60) & (r < 150))
crown = (g > r) & (g > b) & (r < 100)
road = (r > 175) & (abs(r - g) < 14) & (abs(g - b) < 18)
hud = np.zeros((H, W), bool); hud[480:, :140] = True; hud[0:280, 1060:] = True; hud[640:, :900] = True; hud[480:600, 1120:1240] = True
# the surface's facing from the depth: each pixel's point (three's frame, Y up), the normal from its neighbours; only
# what faces up (a yard, a lawn, a road) is ground, never a wall or a steep roof
qx, qy, qz, qw = cam["quaternion"]
R = np.array([[1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
              [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
              [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)]])
ty = math.tan(math.radians(cam["fovYDeg"]) / 2); tx = ty * W / H
jj, ii = np.mgrid[0:H, 0:W]
ray = np.stack([((ii + 0.5) / W * 2 - 1) * tx, (1 - (jj + 0.5) / H * 2) * ty, -np.ones((H, W))], -1)
P = (ray @ R.T) * depth[..., None]
dx = np.roll(P, -2, 1) - np.roll(P, 2, 1); dy = np.roll(P, -2, 0) - np.roll(P, 2, 0)
nrm = np.cross(dx, dy); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True) + 1e-9
up = np.abs(nrm[..., 1]) > 0.85
road &= up & (r > 185)                                                # (a sunlit slate roof is as pale: a road lies flat)
ground = up & ~(roof | crown | road | hud)
open_ = up & ~(roof | road | hud)                                     # (a fence may stand by a hedge)
Image.fromarray(((up & ~(roof | crown | hud)) * 255).astype(np.uint8)).save(os.path.join(OUT, "ground.png"))
road_px = np.argwhere(road & ~hud)
rng = np.random.default_rng(1985)

# houses: blobs of roof pixels
seen = np.zeros((H, W), bool); houses = []
for y0, x0 in zip(*np.nonzero(roof & ~hud)):
    if seen[y0, x0]:
        continue
    st = [(y0, x0)]; seen[y0, x0] = True; px = []
    while st:
        y, x = st.pop(); px.append((y, x))
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            yy, xx = y + dy, x + dx
            if 0 <= yy < H and 0 <= xx < W and roof[yy, xx] and not seen[yy, xx]:
                seen[yy, xx] = True; st.append((yy, xx))
    cy, cx = np.mean(px, 0); area_m2 = len(px) * mpp[int(cy), int(cx)] ** 2
    if 40 < area_m2 < 600:
        houses.append((cx, cy))


def ground_near(x, y, rmin, rmax, tries=30):
    """A ground pixel rmin..rmax metres from (x, y), or None."""
    m = mpp[int(min(H - 1, max(0, y))), int(min(W - 1, max(0, x)))]
    for _ in range(tries):
        a = rng.uniform(0, 2 * math.pi); d = rng.uniform(rmin, rmax) / m
        px, py = x + d * math.cos(a), y + d * math.sin(a)
        if 2 <= px < W - 2 and 2 <= py < H - 2 and ground[int(py), int(px)]:
            return px, py
    return None


CLUTTER = ["dustbins", "wheelbarrow", "bicycle", "garden_bench", "washing_line", "rabbit_hutch", "compost_heap",
           "flower_tubs", "hand_cart", "rain_barrel"]
place, decals = [], []
for cx, cy in houses:
    m = mpp[int(cy), int(cx)]
    if len(road_px):                                                    # the front: toward the nearest road pixel
        d2 = (road_px[:, 0] - cy) ** 2 + (road_px[:, 1] - cx) ** 2; ry, rx = road_px[np.argmin(d2)]
        dist_m = math.sqrt(d2.min()) * m
        if 2 < dist_m < 45:
            ux, uy = (rx - cx), (ry - cy); L = math.hypot(ux, uy); ux, uy = ux / L, uy / L
            fx, fy = rx - ux * 1.0 / m, ry - uy * 1.0 / m                  # the fence's middle: 1 m in from the road
            half = rng.uniform(4, 7) / m; tx, ty = -uy, ux                 # across the line house-road
            a = (fx - tx * half, fy - ty * half); bq = (fx + tx * half, fy + ty * half)
            if open_[int(min(H - 1, max(0, fy))), int(min(W - 1, max(0, fx)))]:
                kind = "hedge_hornbeam" if rng.random() < 0.33 else rng.choice(["picket_fence", "picket_fence", "wire_fence"])
                g = 0.9 / m
                place.append({"piece": kind + SUF, "px": a[0], "py": a[1], "to": [fx - tx * g, fy - ty * g], "seg": 5.0 if kind.startswith("hedge") else (3.0 if kind == "wire_fence" else 2.5)})
                place.append({"piece": kind + SUF, "px": fx + tx * g, "py": fy + ty * g, "to": list(bq), "seg": 5.0 if kind.startswith("hedge") else (3.0 if kind == "wire_fence" else 2.5)})
                # a side fence down the plot from the front fence's end, away from the road (the plot's edge)
                side = rng.uniform(8, 15) / m
                c0 = bq if rng.random() < 0.5 else a
                c1 = (c0[0] - ux * side, c0[1] - uy * side)
                if open_[int(min(H - 1, max(0, c1[1]))), int(min(W - 1, max(0, c1[0])))]:
                    sk = "hedge_privet" if rng.random() < 0.3 else ("picket_fence" if rng.random() < 0.6 else "wire_fence")
                    place.append({"piece": sk + SUF, "px": c0[0], "py": c0[1], "to": list(c1), "seg": 5.0 if sk.startswith("hedge") else (3.0 if sk == "wire_fence" else 2.5)})
                if not kind.startswith("hedge"):
                    place.append({"piece": "garden_gate" + SUF, "px": fx - tx * g, "py": fy - ty * g, "to": [fx + tx * g, fy + ty * g], "seg": 9})
                place.append({"piece": rng.choice(["mailbox_post", "mailbox_post", "postbox_wall"]) + SUF, "px": fx + tx * g * 1.6 + ux * 0.6 / m, "py": fy + ty * g * 1.6 + uy * 0.6 / m, "yaw": float(rng.uniform(0, 360))})
                decals.append({"tex": "doorstep.png", "px": cx + (rx - cx) * 0.45, "py": cy + (ry - cy) * 0.45, "w": 3.5, "l": 3.5, "ground": 2})
    for _ in range(int(rng.integers(3, 7))):
        q = ground_near(cx, cy, 5, 14)
        if q:
            place.append({"piece": str(rng.choice(CLUTTER)) + SUF, "px": q[0], "py": q[1], "yaw": float(rng.uniform(0, 360))})
    if rng.random() < 0.3:
        q = ground_near(cx, cy, 6, 16)
        if q:
            decals.append({"tex": "puddle.png", "px": q[0], "py": q[1], "w": 1.6, "l": 1.3, "rough": 0.15, "ground": 2})
    q = ground_near(cx, cy, 6, 12)
    if q:
        decals.append({"tex": "yard.png", "px": q[0], "py": q[1], "w": 9, "l": 9, "yaw": float(rng.uniform(0, 90)), "ground": 2})
json.dump(place, open(os.path.join(OUT, "place-%s.json" % VIEW), "w"), indent=0)
json.dump(decals, open(os.path.join(OUT, "decals.json"), "w"), indent=0)
print(len(houses), "houses,", len(place), "placements,", len(decals), "decals")
