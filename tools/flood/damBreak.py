"""The Ecker valley's dam-break flood, simulated offline (a video game prototype; the owner, 2026-12-01: "Buildings, and
floods too"; the lead's destruction-prototypes.md, B). Not played in the game: a prototype to measure.

A 2D shallow-water solver on patch-eckerdam's drawn ground (areas/harz-1985/patch-eckerdam/heights.bin, 4 m): first
order finite volumes, HLL fluxes over a hydrostatic reconstruction (Audusse et al., 2004: wet and dry fronts, the bed's
slopes kept still at rest), Manning's friction, semi-implicit. The reservoir is the patch's mapped water at its 1985
level; its bed, which the survey's model does not have (it holds the water's surface), estimated from the distance to
its shore. The dam gone at once (a full breach). Closed edges but the north one, down the valley, where the water leaves.

Written:
- `<out>/flood.bin`: every FRAME_S s, the water's depth (uint16, cm) and its velocity east and north (int8, 0.25 m/s),
  OUT_STEP m cells, rows south to north; `<out>/flood.json` its grid, frames and sizes.
- `<out>/arrival.bin`: the rules' table, 10 m cells: when the water first stands RULES_WET m deep there (uint16, s;
  65535 never) and how deep it ever stands (uint16, cm).

- `<out>/bed.bin`: the ground the water ran on (the reservoir's estimated bed, the breach), m, float32, the frames' cells:
  the picture draws the water's surface on it, not on the drawn ground.

    python tools/flood/damBreak.py <out folder> [seconds, 600]      (seconds 0: the bed alone)
"""
import json
import sys
import time

import numpy as np

G = 9.81
MANNING = 0.05          # a forested valley floor, s/m^(1/3)
DRY = 1e-3              # a cell drier than this (m) holds no velocity
CFL = 0.45
LEVEL = 553.7           # the 1985 reservoir's level, m NN (tools/bake/dams.ts found it from the water's own heights)
BED_SLOPE, BED_MAX = 0.35, 50.0  # the reservoir's estimated bed: deeper by this per metre from its shore, to at most this
FRAME_S, OUT_STEP = 2.0, 8       # the saved frames' interval, s, and cell, m
RULES_STEP, RULES_WET = 10, 0.3  # the rules' table's cell, m, and the depth that counts as arrived, m
# The dam's footprint (OpenStreetMap way 32790672, m in the area frame), and the breach: the ground within BREACH_PAD m of
# it cut down to the valley's floor below it, BREACH_FLOOR m NN (the survey's model has the wall in it as a bank; left so,
# the water only spilled over its low points, 0.4 of 9.3 million m3 in ten minutes).
DAM = [(-824.4, 6692.5), (-835.1, 6679.4), (-836.4, 6680.8), (-837.5, 6682.1), (-833.6, 6687), (-821.7, 6711.4), (-809.5, 6750.8), (-779.5, 6807.4), (-766.7, 6821), (-719.1, 6842.8), (-704.9, 6849.5), (-692.1, 6853.8), (-689.9, 6851.4), (-695.8, 6845.3), (-724, 6811.1), (-739.7, 6793.1), (-732.4, 6786.8), (-736.2, 6782.4), (-741.5, 6776), (-748.8, 6782), (-776.6, 6749.4), (-802.8, 6718.4), (-824.4, 6692.5)]
BREACH_PAD, BREACH_FLOOR = 25.0, 506.0


def load(patch):
    pj = json.load(open(f"{patch}/patch.json"))
    n, step = pj["heights"]["n"], pj["heights"]["step"]
    z = np.fromfile(f"{patch}/heights.bin", dtype=np.float32).reshape(n, n).astype(np.float64)
    wn = pj["edges"]["n"]
    e2 = np.fromfile(f"{patch}/edges2.bin", dtype=np.uint8).reshape(wn, wn, 4)
    water = (e2[:, :, 3] / 10 - 12.8) < 0
    # The water mask onto the heights' cells (every other weight cell).
    water = water[:: step // pj["edges"]["step"], :: step // pj["edges"]["step"]][:n, :n]
    return pj, z, water, step


def breach(z, box, step):
    """The ground under the dam's footprint and BREACH_PAD m round it cut to BREACH_FLOOR (a full breach)."""
    n = z.shape[0]
    xs = box["x0"] + np.arange(n) * step
    ys = box["y0"] + np.arange(n) * step
    X, Y = np.meshgrid(xs, ys)
    d = np.full(z.shape, np.inf)
    for (ax, ay), (bx, by) in zip(DAM[:-1], DAM[1:]):
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy
        if L2 < 1e-9:
            continue
        t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0, 1)
        d = np.minimum(d, np.hypot(X - ax - t * dx, Y - ay - t * dy))
    cut = d <= BREACH_PAD
    return np.where(cut, np.minimum(z, BREACH_FLOOR), z), int(cut.sum())


def shore_distance(mask, step):
    """Each wet cell's distance to the nearest dry one, m (a chamfer pass both ways)."""
    big = 1e9
    d = np.where(mask, big, 0.0)
    a, b = step, step * 2 ** 0.5
    for _ in range(2):
        for j in range(1, d.shape[0]):
            d[j] = np.minimum(d[j], d[j - 1] + a)
            d[j, 1:] = np.minimum(d[j, 1:], d[j - 1, :-1] + b)
            d[j, :-1] = np.minimum(d[j, :-1], d[j - 1, 1:] + b)
        for j in range(d.shape[0] - 2, -1, -1):
            d[j] = np.minimum(d[j], d[j + 1] + a)
            d[j, 1:] = np.minimum(d[j, 1:], d[j + 1, :-1] + b)
            d[j, :-1] = np.minimum(d[j, :-1], d[j + 1, 1:] + b)
        for i in range(1, d.shape[1]):
            d[:, i] = np.minimum(d[:, i], d[:, i - 1] + a)
        for i in range(d.shape[1] - 2, -1, -1):
            d[:, i] = np.minimum(d[:, i], d[:, i + 1] + a)
    return d


def hll(hl, hr, ul, ur, vl, vr):
    """HLL fluxes of the mass, the normal and the tangential momentum across faces (normal velocity u)."""
    cl, cr = np.sqrt(G * hl), np.sqrt(G * hr)
    sl = np.minimum(ul - cl, ur - cr)
    sr = np.maximum(ul + cl, ur + cr)
    fl = (hl * ul, hl * ul * ul + 0.5 * G * hl * hl, hl * ul * vl)
    fr = (hr * ur, hr * ur * ur + 0.5 * G * hr * hr, hr * ur * vr)
    ql, qr = (hl, hl * ul, hl * vl), (hr, hr * ur, hr * vr)
    den = np.where(sr - sl > 1e-9, sr - sl, 1e-9)
    out = []
    for k in range(3):
        mid = (sr * fl[k] - sl * fr[k] + sl * sr * (qr[k] - ql[k])) / den
        out.append(np.where(sl >= 0, fl[k], np.where(sr <= 0, fr[k], mid)))
    return out


def face_fluxes(h, hu, hv, z, axis):
    """The fluxes across the faces along `axis` (1: east-west faces, 0: north-south), as (left cell's, right cell's):
    the hydrostatic reconstruction's pressure kept apart for each side."""
    take = (lambda a: (a[:, :-1], a[:, 1:])) if axis == 1 else (lambda a: (a[:-1, :], a[1:, :]))
    hl, hr = take(h)
    zl, zr = take(z)
    un, ut = (hu, hv) if axis == 1 else (hv, hu)
    with np.errstate(divide="ignore", invalid="ignore"):
        u_n = np.where(h > DRY, un / h, 0.0)
        u_t = np.where(h > DRY, ut / h, 0.0)
    ul, ur = take(u_n)
    vl, vr = take(u_t)
    zf = np.maximum(zl, zr)
    hls, hrs = np.maximum(0, hl + zl - zf), np.maximum(0, hr + zr - zf)
    f = hll(hls, hrs, ul, ur, vl, vr)
    left = [f[0], f[1] + 0.5 * G * (hl * hl - hls * hls), f[2]]
    right = [f[0], f[1] + 0.5 * G * (hr * hr - hrs * hrs), f[2]]
    return left, right, (np.abs(ul) + np.sqrt(G * hl)).max(initial=0), (np.abs(ur) + np.sqrt(G * hr)).max(initial=0)


def step_once(h, hu, hv, z, dx, dt):
    """One explicit step; the north edge open (its last row copied out), the others walls."""
    lx, rx, _, _ = face_fluxes(h, hu, hv, z, 1)
    ly, ry, _, _ = face_fluxes(h, hu, hv, z, 0)
    dU = [np.zeros_like(h) for _ in range(3)]
    # (East-west: the face's normal momentum is hu; north-south: hv. Each cell loses its right face's left flux and
    # gains its left face's right flux.)
    mx, my = [0, 1, 2], [0, 2, 1]
    for k in range(3):
        dU[mx[k]][:, :-1] -= lx[k]
        dU[mx[k]][:, 1:] += rx[k]
        dU[my[k]][:-1, :] -= ly[k]
        dU[my[k]][1:, :] += ry[k]
    # The walls (west, east, south): only the water's pressure on them.
    p = 0.5 * G * h * h
    dU[1][:, 0] += p[:, 0]
    dU[1][:, -1] -= p[:, -1]
    dU[2][0, :] += p[0, :]
    # The north edge open (as if the valley went on alike): what reaches the last row leaves at its own speed.
    out = np.maximum(hv[-1], 0)
    with np.errstate(divide="ignore", invalid="ignore"):
        vn = np.where(h[-1] > DRY, hv[-1] / h[-1], 0)
    dU[0][-1] -= out
    dU[2][-1] -= out * vn + p[-1]
    h = np.maximum(0, h + dt / dx * dU[0])
    hu, hv = hu + dt / dx * dU[1], hv + dt / dx * dU[2]
    # Manning's friction, semi-implicit; no velocity in a dry cell.
    with np.errstate(divide="ignore", invalid="ignore"):
        speed = np.where(h > DRY, np.hypot(hu, hv) / h, 0)
        damp = 1 + dt * G * MANNING ** 2 * speed / np.where(h > DRY, h, 1) ** (4 / 3)
    wet = h > DRY
    hu, hv = np.where(wet, hu / damp, 0), np.where(wet, hv / damp, 0)
    return h, hu, hv


def wave_speed(h, hu, hv):
    with np.errstate(divide="ignore", invalid="ignore"):
        s = np.where(h > DRY, np.hypot(hu, hv) / h, 0) + np.sqrt(G * h)
    return s.max()


def main(out, seconds):
    import os
    os.makedirs(out, exist_ok=True)
    pj, z, water, dx = load("areas/harz-1985/patch-eckerdam")
    depth = np.minimum(BED_MAX, BED_SLOPE * shore_distance(water, dx)) * water
    z = z - depth                       # the reservoir's estimated bed
    z, breached = breach(z, pj["box"], dx)
    h = np.where(water, np.maximum(0, LEVEL - z), 0.0)
    hu, hv = np.zeros_like(h), np.zeros_like(h)
    n = h.shape[0]
    k_out, k_rules = OUT_STEP // dx, RULES_STEP
    out_n = (n - 1) // k_out + 1
    z[::k_out, ::k_out][:out_n, :out_n].astype(np.float32).tofile(f"{out}/bed.bin")
    if seconds <= 0:
        return
    frames, t, next_frame, steps, t0 = [], 0.0, 0.0, 0, time.time()
    # The rules' table on 10 m cells (the 4 m depths sampled at each cell's middle).
    rn = pj["box"]["size"] // RULES_STEP
    ri = np.minimum(n - 1, np.round((np.arange(rn) + 0.5) * RULES_STEP / dx).astype(int))
    arrival = np.full((rn, rn), 65535, dtype=np.uint16)
    deepest = np.zeros((rn, rn))
    still = water[np.ix_(ri, ri)]          # (the reservoir's own cells are not "arrived")
    initial = h.sum() * dx * dx
    while t <= seconds + 1e-9:
        if t >= next_frame - 1e-9:
            hs = h[::k_out, ::k_out][:out_n, :out_n]
            with np.errstate(divide="ignore", invalid="ignore"):
                us = np.where(hs > DRY, hu[::k_out, ::k_out][:out_n, :out_n] / hs, 0)
                vs = np.where(hs > DRY, hv[::k_out, ::k_out][:out_n, :out_n] / hs, 0)
            frames.append((np.minimum(65535, np.round(hs * 100)).astype(np.uint16), np.clip(np.round(us * 4), -127, 127).astype(np.int8), np.clip(np.round(vs * 4), -127, 127).astype(np.int8)))
            next_frame += FRAME_S
        dt = min(CFL * dx / max(wave_speed(h, hu, hv), 1e-3), next_frame - t + 1e-9, 0.5)
        h, hu, hv = step_once(h, hu, hv, z, dx, dt)
        t += dt
        steps += 1
        hr = h[np.ix_(ri, ri)]
        newly = (hr >= RULES_WET) & (arrival == 65535) & ~still
        arrival[newly] = min(65534, int(round(t)))
        deepest = np.maximum(deepest, np.where(still, 0, hr))
    took = time.time() - t0
    with open(f"{out}/flood.bin", "wb") as f:
        for d, u, v in frames:
            f.write(d.tobytes()); f.write(u.tobytes()); f.write(v.tobytes())
    with open(f"{out}/arrival.bin", "wb") as f:
        f.write(arrival.tobytes()); f.write(np.minimum(65535, np.round(deepest * 100)).astype(np.uint16).tobytes())
    meta = {
        "about": "the Ecker valley's dam-break flood (a video game prototype; tools/flood/damBreak.py): per frame depth uint16 cm, then velocity east and north int8 0.25 m/s, cells rows south to north",
        "box": pj["box"], "cell": OUT_STEP, "n": out_n, "frameS": FRAME_S, "frames": len(frames), "level": LEVEL,
        "rules": {"cell": RULES_STEP, "n": int(rn), "wet": RULES_WET, "about": "arrival uint16 s (65535 never), then deepest uint16 cm"},
        "breach": {"cells": breached, "pad": BREACH_PAD, "floor": BREACH_FLOOR}, "solver": {"cell": dx, "steps": steps, "seconds": round(took, 1), "manning": MANNING, "bed": [BED_SLOPE, BED_MAX]},
        "volume": {"initial": round(initial), "left": round(float(h.sum() * dx * dx))},
    }
    json.dump(meta, open(f"{out}/flood.json", "w"), indent=1)
    print(json.dumps(meta))


if __name__ == "__main__":
    main(sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 600)
