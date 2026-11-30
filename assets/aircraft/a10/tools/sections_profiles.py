"""HOG's fuselage sections, step 2 (the strike game's A-10A, a video game asset): the traces (sections_ru.json, from
sections_trace.py) as the builder's profiles: each section's half-width in metres at 21 heights from its bottom (0) to
its top (1); narrow notches closed (a break in the ink, a crossing line), the nose round, the canopy's stations cut at
its neck (the glass is its own part); the drawing's scale calibrated on the cockpit's 1.40 m.

    python sections_profiles.py assets/aircraft/a10/reference/sections.json
"""
import json, sys
import numpy as np

PX_M = 41.5 / 1.037                         # the drawing's pixels a metre, calibrated on the cockpit's 1.40 m
T = np.linspace(0, 1, 21)
src = json.load(open('sections_ru.json'))
out = {"about": "The A-10A's fuselage cross-sections (a video game model's shape): half-width (m) at 21 heights from "
                "the section's bottom (0) to its top (1), the heights then laid between the three-view's bottom and top "
                "at that station. Traced from the owner's drawing (refs: sections_owner_ru_a10_big.jpg, its hatched "
                "sections а to и, к, л, м, п, р), its stations read from its side view's marks.", "sections": []}
for k, v in src.items():
    rows = np.array([(t, f) for t, f in v["profile"]])               # t 1 at the top row, f the half-width / the widest
    hw_px = v["width_px"] / 2
    t, f = rows[:, 0], rows[:, 1] * hw_px / PX_M
    order = np.argsort(t); t, f = t[order], f[order]
    if 2.0 < v["st"] < 5.2:                                           # under the canopy: the body to its neck
        widest = np.maximum.accumulate(f)
        neck = np.nonzero((t > 0.45) & (f < 0.86 * widest))[0]
        if len(neck):
            cut = t[neck[0]]
            keep = t <= cut
            t, f = t[keep] / cut, f[keep]
    hw = np.interp(T, t, f)
    r_ = 3                                                            # narrow notches closed (a break in the ink, a line
    dil = np.array([hw[max(i - r_, 0):i + r_ + 1].max() for i in range(len(hw))])   # crossing), broad flares kept
    clo = np.array([dil[max(i - r_, 0):i + r_ + 1].min() for i in range(len(hw))])
    hw = np.where((np.arange(len(hw)) > r_) & (np.arange(len(hw)) < len(hw) - 1 - r_), clo, hw)   # (its corners its own)
    if k in ("a", "b"):                                               # the nose: round, its gun's housing not the body's
        ell = np.sqrt(np.clip(1 - (2 * T - 1) ** 2, 0, 1)) * hw.max()
        hw = np.maximum(hw, ell * (1.0 if k == "a" else 0.92))
    hw = np.convolve(np.pad(hw, 1, mode="edge"), [0.25, 0.5, 0.25], mode="valid")   # (the trace's pixel steps eased)
    hw[0] = min(hw[0], hw[1]); hw[-1] = min(hw[-1], 0.6 * hw[-2])     # (its very bottom and top rows: their flats)
    out["sections"].append({"name": k, "st": v["st"], "hw": [round(float(x), 3) for x in hw]})
    print(k, v["st"], "max", round(float(hw.max()), 3), "top", round(float(hw[-1]), 3))
json.dump(out, open(sys.argv[1], 'w'), indent=1)
