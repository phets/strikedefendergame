# M3 Bradley (adopted, repainted): the friendly anti-tank missile vehicle

A video game asset: the player's placeable TOW carrier of 1985. It starts from SIpriv's "Low poly M3a3 Bradley"
(CC BY 4.0), adopted without changing its file. `source/low_poly_m3a3_bradley.glb` is the file exactly as in
phets/merge, kept and credited. `m3.glb` is a packed copy in the T-72's format: the A3's commander's independent viewer
and three loose parts beside the vehicle are left out, so it stands in for the M3 of the period, and it carries the M1's
new paint.

## The file

- **`m3.glb`:** levels near (5,997 triangles), middle (1,777) and far (300) under the root `m3`, the same pivots in
  each:
  - `hull` › `turret` (its ring; turns about +Y);
  - `turret` › `gun` (the 25 mm gun; elevates about +X) › `muzzle`;
  - `turret` › `tow` (the TOW launcher on the turret's left; `extras.weapon` `tow`, `extras.hingeLimits` 0…90) ›
    `tow_mouth`. Its pivot is the launcher's rear, so turning it about its +X raises the front from stowed (0) to
    firing.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. The model is scaled
  evenly to the real length, 6.55 m.
- **Material:** one, `m3`, on a 2048 set beside the GLB (`m3_albedo.png`, `m3_normal.png`, `m3_orm.png`). The layout
  is in `m3.json`.
- **Credit:** on the root (`extras.credit`) and in the file's `asset.copyright`.

## The paint

- The M1's MERDC four-colour verdant pattern, with the T-72's wear, dust, mud and occlusion.
- The source's materials are dark, so they are all set to paint by name (the vision blocks stay black) and the value is
  raised to sit at the M1's.
- The tracks are dark steel, marked by their subtree.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/m3/adopt.json <CC0 folder> <absolute path to assets/vehicles/m3>
```

It needs the ground tool's `camo` and `kindsBySource` from the M1's PR; this branch carries the same file.

## The recognition panel

A fluorescent orange air-recognition panel, as NATO vehicles carried on exercise, lies on the rear deck (`panels` in `adopt.json`). It is a cue on the model that the vehicle is friendly; it shows as an orange mark down to about 45 px. Telling sides apart below that is left to the game.
