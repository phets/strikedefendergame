# PT-76B (built here): the amphibious light tank

A video game asset: the Soviet naval infantry's amphibious light tank of 1985, which swims ashore in chapter 2 (Lübeck Bay). No downloaded model: `tools/gen_pt76.py` builds it in Blender from simple parts at the
published dimensions, and the ground adoption tool packs and paints it like the T-72.

## The file

- **`pt76.glb`:** levels near, middle and far under the root `pt76`. Each level has the same pivots: `hull` › `turret` (the flattened cone; traverses about +Y) › `gun` (its trunnions; elevates about +X) › `muzzle`.
- **Triangles:** near 2,424, middle 998, far 348 (the T-72: 4,404, 1,038, 156). Packed
  (`npm run pack:assets`), about 0.57 MB.
- **`waterline` on the root:** 1.0 m above the origin, the water's height when it swims (the track tops just under water): the renderer
  sinks an afloat unit by it, so the rules only say a unit is afloat.
- **The pose:** driving: the gun level, the trim vane folded on the glacis.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. It is built at 1:1
  scale and measures 7.71 m from the water-jet ports to the muzzle.
- **Material:** one, `pt76`, on a 2048 set beside the GLB (`pt76_albedo.png`, `pt76_normal.png`, `pt76_orm.png`). The
  layout is in `pt76.json`.
- **`source/pt76_shape.glb`:** the generator's output that the adoption reads.

## The measures

- **Hull:** 6.91 m long (7.63 m with the gun forward), 3.15 m wide, 2.33 m high to the turret's hatch; ground clearance 0.37 m.
- **Boat hull:** a narrow lower hull between the tracks and a wide upper hull over them like a pontoon; a long shallow glacis carrying the folded trim vane; the two water-jet ports in the rear plate.
- **Running gear:** six hollow road wheels a side, no return rollers, the drive sprocket at the rear.
- **Turret and gun:** the flattened cone set forward, its big oval hatch; the 76.2 mm D-56TM with its fume extractor and double-baffle brake.
- **Rear deck:** the engine grilles and the two long-range tanks.

These are the published figures. No drawing was traced and nothing was downloaded: the game draws the vehicle from
above at 20 to 200 px, and the cards show it as a side portrait, where the silhouette and the paint matter more than
small parts.

## The paint

The T-72's protective green, with the same wear, dust, streaks and mud (no `camo` in `adopt.json`).

## Making it again

```
blender -b --factory-startup -P assets/vehicles/pt76/tools/gen_pt76.py -- assets/vehicles/pt76/source/pt76_shape.glb
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/pt76/adopt.json <CC0 folder> <absolute path to assets/vehicles/pt76>
```

Then `npm run pack:assets` (with `KTX_BIN`), `node tools/look/portraits.mjs` and `node tools/consoleBake.mjs`.
