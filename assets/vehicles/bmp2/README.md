# BMP-2 (1985)

The strike game's Soviet infantry fighting vehicle of 1985: a video game asset in the hi-fi look, built in the T-72's
format (PR #18) with the ZSU-23-4's tools (PR #47).

## The file

- **`bmp2.glb`:** three levels under the root `bmp2`, the same pivots in each.

| Level | Triangles | Nodes |
|---|---|---|
| `near` | 3,462 | `hull` › `turret` › `gun` › `muzzle`; `hull` › `wheels_L`, `wheels_R`, `tracks_L`, `tracks_R` |
| `middle` | 806 | the same, the wheels in `hull` |
| `far` | 82 | `hull` (the tracks as blocks) › `turret` › `gun` › `muzzle` |

- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle.
- **Pivots:** `turret` at its ring, turning about +Y; `gun`, the 30 mm gun, at its trunnions, elevating about +X between
  −5° and +74° (`gunElevation` on the root); `muzzle` an empty at its end. The anti-tank missile's launcher is fixed on
  the turret's roof.
- **Wheels and tracks:** as the T-72's (`_WHEEL`, scrolling track tiles; `bmp2.json`). Six road wheels a side, the
  sprocket forward (the engine is at the front), the idler aft, three return rollers.
- **Material:** one, `bmp2`, on a 2048 set: `bmp2_albedo.png`, `bmp2_normal.png`, `bmp2_orm.png`.

## The look

The T-72's worn field paint of 1985: the period's green, darker and cooler than the meadow; worn edges, darker sides,
dusty tops, streaks, mud low down, the occlusion baked.

## Measures

`sources.json`: the published figures and the Commons photos used. The side outline was checked against a side photo.

## Making it again

```
python assets/vehicles/bmp2/tools/detail_maps.py <tmp>
blender -b --factory-startup -P assets/vehicles/bmp2/tools/build_bmp2.py -- <CC0 folder> <tmp> <absolute path to assets/vehicles/bmp2>
blender -b --factory-startup -P assets/vehicles/bmp2/tools/render_bmp2.py -- <bmp2 dir> <t72 dir> <house dir> <out dir>
```
