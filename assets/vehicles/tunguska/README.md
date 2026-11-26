# 2K22 Tunguska (adopted, repainted)

A video game asset: "Low poly 2k22 Tunguska" by SIpriv's downloaded model (CC BY 4.0), adopted without changing its file. `source/low_poly_2k22_tunguska.glb` is the
file exactly as in phets/merge, kept and credited. `tunguska.glb` is a packed copy in the T-72's format with a new paint.

## The file

- **`tunguska.glb`:** levels near (4,995 triangles), middle (1,966) and far (420) under the root `tunguska`, the same pivots in each:
  `hull` › `turret` (turns about +Y) › `guns_L`, `guns_R` (each side's guns and missiles; elevate about +X), `radar` (the search radar; turns about +Y).
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. The model is
  scaled evenly to the real length, 7.93 m.
- **Material:** one, `tunguska`, on a 2048 set beside the GLB (`tunguska_albedo.png`, `tunguska_normal.png`, `tunguska_orm.png`); the
  layout is in `tunguska.json`.
- **Credit:** on the root (`extras.credit`) and in the file's `asset.copyright`.

## The paint

New, baked the way the T-72's was:
- the period's protective green, darker and cooler than the meadow;
- sides a shade darker than the tops, dust on the tops, edges worn to steel;
- streaks, mud low down, the occlusion baked;
- tracks in dark steel.

The source's own drawn detail (hatches, grilles, bolts) is kept only as a brightness factor under it. From straight
above, it sits at the new tank's value: see the sheet `strikedefendergame-assets-adopted-1-sheet.png`.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/tunguska/adopt.json <CC0 folder> <absolute path to assets/vehicles/tunguska>
```

`adopt.json` holds the node map (each game node a source node's subtree and its pivot), the levels' budgets, the parts
left out, the paint kinds where a source material's colour misleads, and the value scale.
