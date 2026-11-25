# T-72 (1985)

This is the strike game's Soviet main battle tank of 1985. It is a new model in the hi-fi look and a trial piece for the
patch. The old game's downloaded T-72 is not used or restyled.

## The file

- **`t72.glb`:** two levels, each a node, side by side under the root `t72`:

| Node | Triangles | Holds |
|---|---|---|
| `near` | 4,268 | the hull, glacis and splash board, side skirts, fender boxes and tanks, the rear drums and log, six road wheels, idler, sprocket and three return rollers a side, a track of 97 links a side, the turret with cupola, machine gun, searchlight, twelve smoke dischargers, snorkel and stowage box, the gun with its fume extractor |
| `middle` | 1,002 | the same masses: hull, skirts, drums, wheels, a coarse track, the turret and the gun |

- **Inside each level:** `<level>_hull`, then its child `<level>_turret`, then its child `<level>_gun`.
  - The turret's pivot is the turret ring's centre on the deck.
  - The gun's pivot is its trunnions.
  - So the turret traverses about its own +Y, and the gun elevates about its own +X.
- **Axes:** glTF +Y is up, forward is −Z, and +X is the tank's right. The origin is on the ground under the hull's middle.
- **Extras on `t72`:** `length` 6.95, `lengthGunForward` 9.53, `widthOverSkirts` 3.59, `heightTurretRoof` 2.19, and
  `muzzle` (in the gun's frame).
- **Material:** one, `t72`, on a 2048 set beside the GLB:
  - `t72_albedo.png`: sRGB;
  - `t72_normal.png`: tangent space, OpenGL's convention;
  - `t72_orm.png`: R occlusion, G roughness, B metalness.

  Near's islands fill the atlas above v = 0.24, and middle's fill the strip below it.

## The look

Worn field paint of 1985:
- the period's protective green, from a CC0 painted-metal grain;
- edges chipped through to steel and some rust;
- streaks down the sides;
- a little dust on what faces up;
- mud caked low on the hull, the track and the wheels' lower halves.

The wheels' faces, the sprocket, the idler and the track links carry painted detail maps, baked into the normal and
colour.

## Measures

`sources.json` lists where each measure comes from: the published T-72A figures and the Commons photos, scaled by
the 750 mm road wheel. No three-view drawing under a free licence was found.

## Making it again

```
python assets/vehicles/t72/tools/detail_maps.py <tmp>
blender -b --factory-startup -P assets/vehicles/t72/tools/build_t72.py -- <CC0 folder> <tmp> assets/vehicles/t72
blender -b --factory-startup -P assets/vehicles/t72/tools/render_t72.py -- assets/vehicles/t72 <house dir> <out dir>
```

- The CC0 folder holds the ambientCG sets named in `sources.json`, each unzipped in a folder of its own name.
- The bake runs in Cycles. Use the GPU if there is one.
