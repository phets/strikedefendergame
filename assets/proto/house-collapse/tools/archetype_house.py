"""The building-collapse prototype's archetypes (the strike video game; destruction-prototypes.md, part A): the few
kinds of building the map's generator draws, each built standing and mapped from the houses' trim sheet the way the
sample house is (assets/houses/tools/sample_house.py), so tools/collapse.py can break it. Rectangular ones stretch to
fit a footprint up to about 1.5 times along a side (Rendering's playback); an L-shape and a barn need bakes of their own.

    blender -b --factory-startup -P archetype_house.py -- <assets/houses dir> <out dir> [names, all]

Writes <out>/<name>.glb: one mesh `house`, material `house`, the trim sheet's uvs; extras: its kind, length (x), depth
(y), eave, top and outline (x, y). Metres, the origin on the ground at the footprint's middle, +Y up (glTF).

| Name | What |
|---|---|
| house1 | a one-storey house, 10 x 8 m, 45-degree gable |
| house2 | the two-storey house, 12 x 10 m, 45-degree gable (the round-1 and round-2 bakes' house) |
| house3 | a three-storey town house, 14 x 10 m, 45-degree slate gable |
| houseL | an L-shaped two-storey farmhouse, 12 x 13 m over all, a flat felt roof (the generator's way with an outline
           that is not nearly a rectangle) |
| barn | a barn, 24 x 14 m, one tall storey of boards, a 35-degree gable |
| garage | a garage, 7 x 5 m, concrete block, a flat felt roof |
| shed | a shed, 4 x 3 m, rough planks, a pent roof |

@module
"""
import bpy, bmesh, json, math, os, sys

a = sys.argv[sys.argv.index("--") + 1:]
DIR, OUT = a[0], a[1]
ONLY = a[2].split(",") if len(a) > 2 else None
spec = json.load(open(os.path.join(DIR, "trim.json"), encoding="utf-8"))
S = {s["name"]: s for s in spec["strips"]}
O = {o["name"]: o for o in spec["openings"]}
PLINTH, STOREY, OVER, VERGE = 0.6, 3.0, 0.4, 0.3

ARCH = {
    "house1": dict(kind="house", outline=[(-5, -4), (5, -4), (5, 4), (-5, 4)], storeys=1, roof="gable", pitch=45,
                   walls=["wall_plaster"], roofs="roof_clay", window="window_shutters", door="door_front"),
    "house2": dict(kind="house", outline=[(-6, -5), (6, -5), (6, 5), (-6, 5)], storeys=2, roof="gable", pitch=45,
                   walls=["wall_plaster", "wall_halftimber"], roofs="roof_clay", window="window_shutters", door="door_front"),
    "house3": dict(kind="house", outline=[(-7, -5), (7, -5), (7, 5), (-7, 5)], storeys=3, roof="gable", pitch=45,
                   walls=["wall_roughcast_grey"], roofs="roof_slate", window="window_wide", door="door_front"),
    "houseL": dict(kind="house", outline=[(-6, -5), (6, -5), (6, 8), (1, 8), (1, 2), (-6, 2)], storeys=2, roof="flat",
                   walls=["wall_plaster"], roofs="roof_felt", window="window_shutters", door="door_front"),
    "barn": dict(kind="barn", outline=[(-12, -7), (12, -7), (12, 7), (-12, 7)], storeys=1, storey=5.0, roof="gable",
                 pitch=35, walls=["wall_barn_boards"], roofs="roof_clay", window="vent_barn", door="door_barn"),
    "garage": dict(kind="garage", outline=[(-3.5, -2.5), (3.5, -2.5), (3.5, 2.5), (-3.5, 2.5)], storeys=1, storey=2.6,
                   roof="flat", walls=["wall_concrete_block"], roofs="roof_felt", window=None, door="door_garage"),
    "shed": dict(kind="shed", outline=[(-2, -1.5), (2, -1.5), (2, 1.5), (-2, 1.5)], storeys=1, storey=2.2, roof="pent",
                 pitch=12, walls=["wall_planks_rough"], roofs="roof_corrugated", window=None, door="door_shed"),
}


def build(name, ar):
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")

    def face(pts, uvs):
        f = bm.faces.new([bm.verts.new(p) for p in pts])
        for l, uv in zip(f.loops, uvs):
            l[uvl].uv = (uv[0], 1 - uv[1])                            # glTF's v from the top; Blender's from the bottom
        return f

    def clip(poly, k, above):
        out = []
        ins = (lambda p: p[1] >= k - 1e-9) if above else (lambda p: p[1] <= k + 1e-9)
        for i, cur in enumerate(poly):
            prev = poly[i - 1]
            if ins(cur) != ins(prev):
                t = (k - prev[1]) / (cur[1] - prev[1])
                out.append((prev[0] + (cur[0] - prev[0]) * t, k))
            if ins(cur):
                out.append(cur)
        return out

    def clip_s(poly, k, above):
        return [(b, a_) for a_, b in clip([(t, s) for s, t in poly], k, above)]

    def tiles(poly, st):
        tw = st["tileWidthMetres"]
        lo, hi = min(p[0] for p in poly), max(p[0] for p in poly)
        for j in range(math.floor(lo / tw + 1e-9), math.ceil(hi / tw - 1e-9)):
            part = clip_s(clip_s(poly, j * tw, True), (j + 1) * tw, False)
            if len(part) >= 3:
                yield part, (lambda s, j=j: st["u0"] + (s / tw - j) * (st["u1"] - st["u0"]))

    def wall(origin, along, up, poly, strip, base):
        """A planar face mapped on a strip as the sample house maps it (sample_house.py's `wall`)."""
        st = S[strip]; H = st["heightMetres"]; R = st["repeatMetres"]
        lo, hi = min(p[1] for p in poly), max(p[1] for p in poly)
        k = base + math.floor((lo - base) / R + 1e-9) * R
        while k < hi - 1e-9:
            part = clip(clip(poly, k, True), k + R, False)
            if len(part) >= 3:
                for piece, U in tiles(part, st):
                    pts = [tuple(origin[i] + along[i] * s + up[i] * t for i in range(3)) for s, t in piece]
                    uvs = [(U(s), st["v1"] - ((t - k) / H) * (st["v1"] - st["v0"])) for s, t in piece]
                    face(pts, uvs)
            k += R

    def opening(kind, origin, along, s0, t0):
        o = O[kind]; w, h = o["widthMetres"], o["heightMetres"]
        n = (along[1], -along[0], 0)                                  # out of the wall (outline anticlockwise)
        p = lambda s, t: tuple(origin[i] + along[i] * s + (0, 0, 1)[i] * t + n[i] * 0.02 for i in range(3))
        face([p(s0, t0), p(s0 + w, t0), p(s0 + w, t0 + h), p(s0, t0 + h)],
             [(o["u0"], o["v1"]), (o["u1"], o["v1"]), (o["u1"], o["v0"]), (o["u0"], o["v0"])])

    out = ar["outline"]; xs = [p[0] for p in out]; ys = [p[1] for p in out]
    hx, hy = max(xs), max(ys)
    storey = ar.get("storey", STOREY)
    eave = storey * ar["storeys"]
    pitch = math.radians(ar.get("pitch", 0))
    rect = len(out) == 4
    ridge = eave + hy * math.tan(pitch) if ar["roof"] == "gable" else eave
    low = eave - 2 * hy * math.tan(pitch) if ar["roof"] == "pent" else eave   # the pent roof's low (back) edge
    UP = (0, 0, 1)
    longest = max(range(len(out)), key=lambda i: math.dist(out[i], out[(i + 1) % len(out)]))
    for i in range(len(out)):
        p0, p1 = out[i], out[(i + 1) % len(out)]
        ln = math.dist(p0, p1); al = ((p1[0] - p0[0]) / ln, (p1[1] - p0[1]) / ln, 0); org = (p0[0], p0[1], 0)
        top0 = top1 = eave
        if ar["roof"] == "pent":                                      # the pent roof falls from front (y -) to back
            top0 = eave + (low - eave) * (p0[1] + hy) / (2 * hy); top1 = eave + (low - eave) * (p1[1] + hy) / (2 * hy)
        wall(org, al, UP, [(0, -0.3), (ln, -0.3), (ln, PLINTH), (0, PLINTH)], "plinth_stone", 0.0)
        for k in range(ar["storeys"]):
            z0, z1 = max(PLINTH, k * storey), (k + 1) * storey
            strip = ar["walls"][min(k, len(ar["walls"]) - 1)]
            if ar["roof"] == "pent" and k == ar["storeys"] - 1:
                poly = [(0, z0), (ln, z0), (ln, top1), (0, top0)]
            else:
                poly = [(0, z0), (ln, z0), (ln, z1), (0, z1)]
            wall(org, al, UP, poly, strip, k * storey)
        if ar["roof"] == "gable" and rect and abs(al[0]) < 0.5:       # the gables on the short ends
            wall(org, al, UP, [(0, eave), (ln, eave), (ln / 2, ridge)], ar["walls"][0], eave)
        # the openings: the door on the longest wall's ground floor, windows along every storey of a long enough wall
        if i == longest:
            dw = O[ar["door"]]["widthMetres"]
            opening(ar["door"], org, al, ln / 2 - dw / 2, 0.0 if ar["kind"] in ("barn", "garage", "shed") else PLINTH)
        if ar["window"]:
            ww = O[ar["window"]]["widthMetres"]
            n = int((ln - 1.0) // 3.0)
            for k in range(ar["storeys"]):
                for j in range(n):
                    s0 = (j + 0.5) * ln / n - ww / 2
                    if i == longest and k == 0 and abs(s0 + ww / 2 - ln / 2) < 1.6:
                        continue                                       # not over the door
                    opening(ar["window"], org, al, s0, k * storey + (1.5 if k == 0 else 0.9))
    # the roof
    if ar["roof"] == "gable":
        run = hy + OVER; slope = run / math.cos(pitch); drop = OVER * math.tan(pitch); L = 2 * hx
        for side in (-1, 1):
            e = (0, side * (hy + OVER), eave - drop)
            along = (-side, 0, 0) if side > 0 else (1, 0, 0)
            upv = (0, -side * math.cos(pitch), math.sin(pitch))
            origin = (-(hx + VERGE) * along[0], e[1], e[2]) if side < 0 else ((hx + VERGE), e[1], e[2])
            wall(origin, along, upv, [(0, 0), (L + 2 * VERGE, 0), (L + 2 * VERGE, slope), (0, slope)], ar["roofs"], 0.0)
            wall((origin[0], origin[1], origin[2] - 0.5), along, UP, [(0, 0), (L + 2 * VERGE, 0), (L + 2 * VERGE, 0.5),
                                                                       (0, 0.5)], "eaves", 0.0)
    elif ar["roof"] == "flat":                                        # felt, flush with the walls' top
        wall((0, 0, eave), (1, 0, 0), (0, 1, 0), [(x, y) for x, y in out], ar["roofs"], 0.0)
    else:                                                             # pent: one plane, front high, back low
        c, s_ = math.cos(pitch), math.sin(pitch)
        slope = (2 * hy + 2 * OVER) / c
        origin = (-hx - VERGE, -hy - OVER, eave + OVER * math.tan(pitch))
        wall(origin, (1, 0, 0), (0, c, -s_), [(0, 0), (2 * hx + 2 * VERGE, 0), (2 * hx + 2 * VERGE, slope), (0, slope)],
             ar["roofs"], 0.0)
    me = bpy.data.meshes.new("house"); bm.normal_update(); bm.to_mesh(me); bm.free()
    mat = bpy.data.materials.get("house") or bpy.data.materials.new("house")
    me.materials.append(mat)
    ob = bpy.data.objects.new("house", me); bpy.context.scene.collection.objects.link(ob)
    ob["kind"] = ar["kind"]; ob["length"] = 2 * hx; ob["depth"] = 2 * hy; ob["eave"] = eave
    ob["top"] = max(ridge, eave + OVER * math.tan(pitch)) if ar["roof"] != "flat" else eave
    ob["outline"] = [list(p) for p in out]; ob["roof"] = ar["roof"]; ob["pitch"] = ar.get("pitch", 0)
    return ob


os.makedirs(OUT, exist_ok=True)
for name, ar in ARCH.items():
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ob = build(name, ar)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_extras=True,
                              export_image_format="NONE", export_texcoords=True)
    print("ARCH", name, len(ob.data.polygons), "faces", "eave", ob["eave"], "top", round(ob["top"], 2))
