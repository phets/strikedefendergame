# M1A1 Abrams (adopted, repainted): the friendly tank

A video game asset: the player's placeable tank of 1985. It starts from SIpriv's "Low poly M1 Abrams" (CC BY 4.0), an
M1A2, adopted without changing its file. `source/low_poly_m1_abrams.glb` is the file exactly as in phets/merge, kept
and credited. `m1.glb` is a packed copy in the T-72's format: the A2's commander's independent viewer is left out, so it
stands in for the M1A1 of the period, and it carries a new paint.

## The file

- **`m1.glb`:** levels near (4,997 triangles), middle (1,186) and far (300) under the root `m1`, the same pivots in each:
  `hull` › `turret` (its ring; turns about +Y) › `gun` (its trunnions; elevates about +X) › `muzzle`.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. The model is scaled
  evenly to the real length, 9.83 m with the gun forward.
- **Material:** one, `m1`, on a 2048 set beside the GLB (`m1_albedo.png`, `m1_normal.png`, `m1_orm.png`). The layout
  is in `m1.json`.
- **Credit:** on the root (`extras.credit`) and in the file's `asset.copyright`.

## The paint

The US Army's MERDC four-colour verdant pattern, as worn in Europe in 1985:
- large patches of forest green, light green and field drab, with black bands;
- a little darker overall than the meadow, like the T-72, but patterned where the Soviet vehicles are plain green, so
  friend and foe read apart from above.

Over it go the T-72's wear, dust, streaks, mud and occlusion. The tracks are dark steel (they share the paint's
material in the source, so `kindsBySource` marks their subtree), the road wheels painted.

## Markings

US Army Europe's 1985 bumper codes, black stencil letters on a light painted panel, front and rear: "3AD 2-32" (the division and battalion) on the observer's
left, "B-23" (the company and vehicle) on the right (adopt.json `markings`, laid by
`assets/vehicles/tools/markings.py`). The plates under them get their own patch of the atlas (the `marks` region), so
the codes are crisp.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/m1/adopt.json <CC0 folder> <absolute path to assets/vehicles/m1>
```

The ground adoption tool gains:
- `camo`: colours, the pattern's scale and black bands;
- `kindsBySource`: a paint kind for a whole source subtree.

The T-80U and Tunguska configs do not use them and are unchanged.
