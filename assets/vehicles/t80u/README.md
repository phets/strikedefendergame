# T-80U (adopted, repainted)

A video game asset: "Low-poly T-80" by SIpriv's downloaded model (CC BY 4.0), adopted without changing its file. `source/low-poly_t-80.glb` is the
file exactly as in phets/merge, kept and credited. `t80u.glb` is a packed copy in the T-72's format with a new paint.

## The file

- **`t80u.glb`:** levels near (4,997 triangles), middle (1,180) and far (276) under the root `t80u`, the same pivots in each:
  `hull` › `turret` (its ring; turns about +Y) › `gun` (its trunnions; elevates about +X) › `muzzle`.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. The model is
  scaled evenly to the real length, 9.654 m with the gun forward.
- **Material:** one, `t80u`, on a 2048 set beside the GLB (`t80u_albedo.png`, `t80u_normal.png`, `t80u_orm.png`); the
  layout is in `t80u.json`.
- **Credit:** on the root (`extras.credit`) and in the file's `asset.copyright`.

## The paint

New, baked the way the T-72's was:
- the period's protective green, darker and cooler than the meadow;
- sides a shade darker than the tops, dust on the tops, edges worn to steel;
- streaks, mud low down, the occlusion baked;
- tracks in dark steel.

The source's own drawn detail (hatches, grilles, bolts) is kept only as a brightness factor under it. From straight
above, it sits at the new tank's value: see the sheet `strikedefendergame-assets-adopted-1-sheet.png`.

## Markings

The tactical number "214" in white on both turret-side stowage boxes, as 1985 Soviet tanks carried it (adopt.json
`markings`, laid by `assets/vehicles/tools/markings.py`). The boxes' faces get their own patch of the atlas (the
`marks` region, 218 px a metre on the 2048 set), so the number is crisp.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/t80u/adopt.json <CC0 folder> <absolute path to assets/vehicles/t80u>
```

`adopt.json` holds the node map (each game node a source node's subtree and its pivot), the levels' budgets, the parts
left out, the paint kinds where a source material's colour misleads, and the value scale.
