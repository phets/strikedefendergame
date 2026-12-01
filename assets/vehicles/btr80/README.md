# BTR-80 (1985), adopted: the smoke-grenade carrier

A video game asset: the Soviet amphibious eight-wheeled armoured personnel carrier. It is Harz mission 4's
smoke-grenade carrier, with six 902V smoke dischargers on its turret's rear. It is adopted from ivandzhoccer's "BTR-80"
(CC BY 4.0, the owner's find of 2026-11-30) and packed in the T-72's format. Until now the game drew the BTR-80 with
the BTR-60PB's model.

- **The source, regrouped:** the download is in millimetres, and its meshes are merged by material, so the turret sits
  inside the hull's meshes. `tools/prep_source.py` regroups its faces, untouched, by their connected parts into the
  game's nodes, in metres, and writes `source/btr80_ivandzhoccer.glb`:
  - the turret: everything above the roof within the BPU-1's reach, its origin on the ring's axis;
  - the gun: the KPVT and the PKT, its origin at the trunnions;
  - the corners welded and the needle faces dropped.
- **Paint:** the T-72's protective green over the download's plain colours; the tyres rubber, the guns steel.
- **Markings:** the tactical number 426 in white on the upper hull sides (`markings.py`).

## The file

- **`btr80.glb`:** levels near 15,997, middle 3,599 and far 432 triangles under the root `btr80`, each with the same
  pivots: `hull` (the eight wheels in it) › `turret` (traverses about +Y) › `gun` (elevates about +X) › `muzzle`.
- **Axes:** glTF +Y up, forward −Z; the origin on the ground under the hull's middle.
- **`waterline`** (root extras): the water's height above the origin when it swims, 1.1 m.
- **Material:** one, on a 2048 set (`btr80_albedo.png`, `btr80_normal.png`, `btr80_orm.png`).

## Making it again

```
blender -b --factory-startup -P assets/vehicles/btr80/tools/prep_source.py -- <the download's btr_80.glb> <absolute path to assets/vehicles/btr80/source/btr80_ivandzhoccer.glb>
blender -b --factory-startup -P assets/vehicles/tools/adopt_ground.py -- assets/vehicles/btr80/adopt.json <CC0 folder> <absolute path to assets/vehicles/btr80>
```
