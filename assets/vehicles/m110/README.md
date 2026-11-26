# M110A2 (built here): the heavy battery's piece

A video game asset: the 203 mm self-propelled howitzer of the strike game's heavy battery, 1985. No downloaded model:
`tools/gen_m110.py` builds it in Blender from simple parts at the published dimensions, and the ground adoption tool
packs and paints it like the M1 and the Bradley.

## The file

- **`m110.glb`:** levels near, middle and far under the root `m110`. Each level has the same pivots: `hull` › `turret`
  (the open mount; traverses about +Y) › `gun` (its trunnions; elevates about +X) › `muzzle`.
- **The pose:** firing position. The hydraulic spade is lowered behind and the gun raised 25° over the front.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. It is built at 1:1
  scale and measures 9.54 m from the spade to the muzzle.
- **Material:** one, `m110`, on a 2048 set beside the GLB (`m110_albedo.png`, `m110_normal.png`, `m110_orm.png`). The
  layout is in `m110.json`.
- **`source/m110_shape.glb`:** the generator's output that the adoption reads.

## The measures

- **Hull:** 5.72 m long and 3.15 m wide over the tracks.
- **Running gear:** five road wheels a side, 0.81 m across, with the drive sprocket forward and the idler lowered at
  the rear.
- **Gun:** the L/39 tube is about 8 m, with its double-baffle muzzle brake.

These are the M110A2's published figures. No drawing was traced; the cards show the model as a 512 × 320 portrait,
where the shape and the paint matter more than small parts.

## The paint

The MERDC four-colour verdant pattern, as on the M1 and the Bradley, with the same wear, dust, streaks and mud.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/m110/tools/gen_m110.py -- assets/vehicles/m110/source/m110_shape.glb
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/m110/adopt.json <CC0 folder> <absolute path to assets/vehicles/m110>
```

The CC0 folder holds ambientCG's PaintedMetal005, as for the T-72.
