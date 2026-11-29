# M102 (built here): the light battery's piece

A video game asset: the 105 mm towed howitzer of the strike game's light battery, 1985. No downloaded model:
`tools/gen_m102.py` builds it in Blender from simple parts at the published dimensions, and the ground adoption tool
packs and paints it like the M1 and the Bradley.

## The file

- **`m102.glb`:** levels near (856 triangles), middle (the same) and far (156) under the root `m102`. Each level has the
  same pivots: `hull` (the round firing base on the ground) › `turret` (the carriage and its trail; traverses about +Y
  on the base) › `gun` (its trunnions; elevates about +X) ›
  `barrel` (the tube and breech, which recoil; it slides back along the bore: its extras give `recoilBack`, the unit
  direction back along the bore in the gun's frame, and `recoilM`, the full recoil, 1.0 m) › `muzzle`.
- **The pose:** firing position. The gun sits on its firing base with the wheels just off the ground, the bow-shaped
  trail behind on its roller, and the gun raised 20°.
- **Axes:** glTF +Y up, forward −Z, +X the right; the origin on the ground under the firing base. It is built at 1:1
  scale and measures 5.89 m from the roller to the muzzle.
- **Material:** one, `m102`, on a 2048 set beside the GLB (`m102_albedo.png`, `m102_normal.png`, `m102_orm.png`).
- **`source/m102_shape.glb`:** the generator's output that the adoption reads.

## The measures

- **Width:** 1.96 m.
- **Tube:** L/32, 3.37 m, plain, with no muzzle brake.
- **Carriage:** the wheels and the box trail.

These are the published figures. No drawing was traced; the cards show the model as a 512 × 320 portrait.

## The paint

The MERDC four-colour verdant pattern, as on the M1, with its patches a little smaller for the small gun.

## Damage

- **`m102_damage.png`:** the scorched gun's mask (1024, linear), on the same layout as the albedo, with the aircraft's
  rule: R holes, G soot, B scorch. Each texel shows its channel once the damage passes its value (levels 0.33, 0.66
  and 1.0); 1 never shows. `m102.json` (`damage`) holds the rule.
- **Smoke:** the points are in `assets/attach.json`. The packed model carries them as `smoke_1` ... under its root.

## Making it again

```
blender -b --factory-startup -P assets/vehicles/m102/tools/gen_m102.py -- assets/vehicles/m102/source/m102_shape.glb
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/m102/adopt.json <CC0 folder> <absolute path to assets/vehicles/m102>
```

The ground adoption tool gains `mud`: the heights in metres where the mud starts and where it is full. The default,
[1.15, 0.25], keeps every earlier vehicle unchanged. The M102 stands low, so it uses [0.45, 0.05]; otherwise the mud
would cover it all.

The damage mask is baked apart from the adoption, so bake it again after adopting the gun again:

```
blender -b --factory-startup -P assets/vehicles/tools/damage_mask.py -- <absolute path to assets/vehicles/m102/m102.glb> <absolute path to assets/vehicles/m102/m102_damage.png> 1024 1.0
```
