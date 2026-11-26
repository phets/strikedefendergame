# ZSU-23-4 (1985)

This is the strike game's Soviet self-propelled anti-aircraft gun of 1985: a video game asset in the hi-fi look,
built in the T-72's format (PR #18), with the same tools, axes, texture layout and shared strip.

## The file

- **`zsu23_4.glb`:** three levels under the root `zsu23_4`. All have the same pivots.

| Level | Triangles | Nodes |
|---|---|---|
| `near` | 3,972 | `hull` › `turret` › `guns` › `muzzle_1`…`muzzle_4`; `turret` › `radar`; `hull` › `wheels_L`, `wheels_R`, `tracks_L`, `tracks_R` |
| `middle` | 1,034 | the same, the wheels in `hull`; `hull` › `tracks_L`, `tracks_R` |
| `far` | 144 | `hull` (the tracks as blocks) › `turret` › `guns` › `muzzle_1`…`muzzle_4`; `turret` › `radar` |

- **Axes:** glTF +Y up, forward −Z, +X the vehicle's right. The origin is on the ground under the hull's middle.
- **Pivots:**
  - `turret`: the turret ring's centre on the deck. It traverses about its own +Y.
  - `guns`: the cluster's trunnions. The four barrels elevate together about its own +X, between −4° and +85°
    (`gunElevation` on the root).
  - `muzzle_1`…`muzzle_4`: empties at the flash hiders' ends. 1 and 2 are the upper pair (left, right), 3 and 4 the
    lower pair, which reaches 0.2 m further forward.
  - `radar`: the dish and its yoke, on the mast's head. It turns about its own +Y; the dish faces the node's −Z.
- **Extras on `zsu23_4`:** `size` gives the real vehicle in metres: length 6.535, width 3.125, height 2.58 to the
  turret roof, `heightRadar` 3.56 with the dish up.
- **Wheels and tracks:** as the T-72's. `wheels_L` and `wheels_R` carry `_WHEEL` (each vertex's wheel centre and
  radius); every face of the tracks is whole links on one tile, scrolled by the formula in `zsu23_4.json`. Six road
  wheels, the idler and the sprocket a side, no return rollers: the top run rides on them.
- **Material:** one, `zsu23_4`, on a 2048 set beside the GLB: `zsu23_4_albedo.png` (sRGB), `zsu23_4_normal.png`
  (tangent space, OpenGL), `zsu23_4_orm.png` (R occlusion, G roughness, B metalness).
- **`zsu23_4.json`:** the layout. Each level has its own region; the shared strip at the bottom sits where the T-72's
  does. It also gives the number panels: on the pods' lower walls and the turret's back, near level only.

## From above

The game sees it mostly from above. Against the tank, it reads by:
- the long, flat, nearly square turret, the gun slot between its two pods;
- the dish on its mast at the turret's back;
- four short barrels in place of a long gun.

## The look

Worn field paint of 1985, the T-72's bake: the period's protective green from a CC0 painted-metal grain, darker and
cooler than the meadow; edges chipped to steel; recesses darkened by their own occlusion; sides a shade darker than the
tops; dust on the tops; mud low on the hull and the running gear. The barrels are dark steel. The road wheels' pressed
discs and twelve ribs are a painted detail map (`tools/detail_maps.py`).

## Measures

`sources.json` lists the published figures and the Commons photos used. The profile was measured from a near-square
side photo, scaled by the published length, and checked by laying the model's side outline over it. No three-view
drawing under a free licence was found.

## Making it again

```
python assets/vehicles/zsu23_4/tools/detail_maps.py <tmp>
blender -b --factory-startup -P assets/vehicles/zsu23_4/tools/build_zsu.py -- <CC0 folder> <tmp> <absolute path to assets/vehicles/zsu23_4>
blender -b --factory-startup -P assets/vehicles/zsu23_4/tools/render_zsu.py -- <zsu dir> <t72 dir> <house dir> <out dir>
```

- The CC0 folder holds the ambientCG sets named in `sources.json`, each unzipped in a folder of its own name, and
  `../houses/Wood051_1K-JPG` beside it.
- The output folder must be an absolute path: Blender saves the images relative to its own file otherwise.
- `ZSU_GEOMETRY_ONLY=1` stops after the shapes and saves `geometry_check.blend` to the output folder, without the bake.
