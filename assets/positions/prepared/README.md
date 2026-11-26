# The prepared position: an empty slot for a placed vehicle

A video game asset of the build's own: the marked spot where the player places a tank or an anti-tank missile vehicle,
filled with kill money. It is a built-up fighting position of the period:
- a cleared pad of dug earth with two track ruts running in from the open rear;
- an earth parapet in a horseshoe round its front and sides, 1.45 m at the front and 1.0 m on the sides;
- a row of sandbags on the front crest;
- two marker stakes with white tape at the entrance.

Empty, it reads as a fresh-earth slot in the meadow: "a unit goes here". Filled, the vehicle sits hull-down behind the
parapet, its turret over the sandbags. It is built up, not dug, so the terrain needs no cut: it stands on the ground
like any other model.

## The file

- **`position.glb`:** levels near (1,352 triangles), middle (424) and far (74) under the root `position`, one mesh
  each.
- **Axes:** glTF +Y up, forward −Z (the parapet's front), +X right; the origin on the ground at the pad's middle.
- **`extras.slot` on the root:** where a placed vehicle goes:
  - its origin at the pad's middle, `floorY` (0.04 m) up;
  - facing `facing` (−Z, the parapet's front);
  - the pad's `padWidth` (5.4 m) and `padLength` (9.2 m), room for an M1 with a margin;
  - the crest heights.
- **`extras.size`:** 12.75 m long and 11.9 m wide overall, 1.73 m high with the sandbags.
- **Material:** one, `position`, on a 2048 set beside the GLB (`position_albedo.png`, `position_normal.png`,
  `position_orm.png`); the layout is in `position.json`.

## The look

- **Earth:** the parapet is fresh, mid-brown dug earth: drier and paler on the crest, darker clods on the slopes, its
  outer toe greening into the meadow.
- **Pad:** darker earth with smoother, darker ruts, fading into the grass at its edges.
- **Sandbags:** hessian tan, with a woven grain.
- **Grain:** from ambientCG (CC0); the colours are the build's own.

## Making it again

```
blender -b --factory-startup -P assets/positions/prepared/tools/build_position.py -- <CC0 folder with Ground048_2K-JPG and Fabric026_2K-JPG> <absolute path to assets/positions/prepared>
```

## Open for Rendering

The rear apron's edge is a step of 4 cm onto the terrain. If the terrain under it is uneven, sinking the model a few
centimetres hides it.
