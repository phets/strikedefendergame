# BTR-80 (built here): the smoke-grenade carrier

A video game asset: the Soviet amphibious eight-wheeled armoured personnel carrier, the owner's smoke-grenade carrier
for Harz mission 4, its six smoke dischargers on the turret. No downloaded model: `tools/gen_btr80.py` grows our
BTR-60PB's generator into the BTR-80 at its published dimensions, and the ground adoption tool packs and paints it like
the T-72.

## The file

- **`btr80.glb`:** levels near, middle and far under the root `btr80`, each with the same pivots: `hull` (the eight
  wheels in it) › `turret` (the BPU-1's cone and the smoke dischargers; traverses about +Y) › `gun` (the KPVT and the
  PKT; elevate about +X) › `muzzle`.
- **Triangles:** near 2,306, middle 897, far 396.
- **`waterline` on the root:** 1.1 m, as the BTR-60's: the renderer sinks an afloat unit by it.
- **The pose:** driving: the guns level, the trim vane folded on the bow, the doors shut.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle; built at 1:1.
- **Material:** one, `btr80`, on a 2048 set beside the GLB (`btr80_albedo.png`, `btr80_normal.png`, `btr80_orm.png`),
  packed at 1024. The layout is in `btr80.json`.
- **`source/btr80_shape.glb`:** the generator's output that the adoption reads.

## The measures

- **Hull:** 7.65 m long over all, 2.90 m wide, 2.41 m high to the turret's roof; ground clearance 0.475 m.
- **Wheels:** eight of about 1.11 m (KI-80, 13.00-18) on four axles 1.35, 1.7 and 1.35 m apart (a 4.4 m wheelbase).
- **What tells it from the BTR-60PB:**
  - the six 81 mm 902V "Tucha" smoke dischargers in a row on the turret's rear, pointing back and up, spread a little;
  - the side doors between the second and third axles, split (the upper half opens forward, the lower one folds down
    into a step);
  - the raised engine compartment with its near-upright rear plate, the water jet's door, the rear lights and the
    exhaust on the right;
  - firing ports along the sides, a stowage box behind each door.
- **Turret:** the BPU-1's small cone with the 14.5 mm KPVT and the 7.62 mm PKT, as on the BTR-60PB and BTR-70.

These are the published figures; no drawing was traced and nothing was downloaded. The game draws it from above at 20
to 200 px, where the silhouette and the dischargers' row matter more than small parts.

## The paint

The T-72's protective green, with the same wear, dust, streaks and mud.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/btr80/tools/gen_btr80.py -- assets/vehicles/btr80/source/btr80_shape.glb
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/btr80/adopt.json <CC0 folder> <absolute path to assets/vehicles/btr80>
```

Then `npm run pack:assets` (with `KTX_BIN`).
