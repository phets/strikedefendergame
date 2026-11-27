# BTR-60PB (built here): the amphibious carrier

A video game asset: the Soviet amphibious eight-wheeled armoured personnel carrier of 1985, which swims ashore in chapter 2 (Lübeck Bay). No downloaded model: `tools/gen_btr60.py` builds it in Blender from simple parts at the
published dimensions, and the ground adoption tool packs and paints it like the T-72.

## The file

- **`btr60.glb`:** levels near, middle and far under the root `btr60`. Each level has the same pivots: `hull` (the eight wheels in it) › `turret` (the small cone; traverses about +Y) › `gun` (the KPVT and the PKT; elevate about +X) › `muzzle`.
- **Triangles:** near 1,822, middle 899, far 312 (the T-72: 4,404, 1,038, 156). Packed
  (`npm run pack:assets`), about 0.52 MB.
- **`waterline` on the root:** 1.1 m above the origin, the water's height when it swims (the wheels under water): the renderer
  sinks an afloat unit by it, so the rules only say a unit is afloat.
- **The pose:** driving: the guns level, the trim vane folded on the bow.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the hull's middle. It is built at 1:1
  scale and measures 7.59 m over the hull and the rear rail.
- **Material:** one, `btr60`, on a 2048 set beside the GLB (`btr60_albedo.png`, `btr60_normal.png`, `btr60_orm.png`). The
  layout is in `btr60.json`.
- **`source/btr60_shape.glb`:** the generator's output that the adoption reads.

## The measures

- **Hull:** 7.56 m long, 2.825 m wide, 2.31 m high to the turret's roof; ground clearance 0.475 m.
- **Boat hull:** a sharp wedge bow carrying the folded trim vane, the sides sloping in above the wheels, a flat roof with four hatches over the troops, the engine deck sloping down to the water jet's door at the rear.
- **Wheels:** eight of about 1.07 m on four axles 1.35, 1.525 and 1.35 m apart, a track of 2.37 m.
- **Front:** the driver's and commander's windows under their raised armoured flaps, and their hatches.
- **Turret:** the small cone with the 14.5 mm KPVT and the 7.62 mm PKT beside it.

These are the published figures. No drawing was traced and nothing was downloaded: the game draws the vehicle from
above at 20 to 200 px, and the cards show it as a side portrait, where the silhouette and the paint matter more than
small parts.

## The paint

The T-72's protective green, with the same wear, dust, streaks and mud (no `camo` in `adopt.json`).

## Making it again

```
blender -b --factory-startup -P assets/vehicles/btr60/tools/gen_btr60.py -- assets/vehicles/btr60/source/btr60_shape.glb
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/btr60/adopt.json <CC0 folder> <absolute path to assets/vehicles/btr60>
```

Then `npm run pack:assets` (with `KTX_BIN`), `node tools/look/portraits.mjs` and `node tools/consoleBake.mjs`.
