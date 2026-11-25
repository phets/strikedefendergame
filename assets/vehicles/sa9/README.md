# SA-9 (1985)

This is the strike game's Soviet wheeled missile launcher of 1985: four launch boxes on an arm above a four-wheeled
scout car's hull. It is a video game asset in the hi-fi look, built in the T-72's format (PR #18) with the same tools,
axes, texture layout and shared strip.

## The file

- **`sa9.glb`:** three levels under the root `sa9`. All have the same pivots.

| Level | Triangles | Nodes |
|---|---|---|
| `near` | 1,312 | `hull` › `turret` › `launcher` › `box_1`…`box_4` › `box_1_mouth`…`box_4_mouth`; `hull` › `wheels_L`, `wheels_R` |
| `middle` | 562 | the same, the wheels in `hull` |
| `far` | 148 | the same, the wheels in `hull` |

- **Axes:** glTF +Y up, forward −Z, +X the vehicle's right. The origin is on the ground under the hull's middle.
- **Pivots:**
  - `turret`: the launcher's turning base, its ring on the roof 0.35 m behind the hull's middle. It turns about its
    own +Y.
  - `launcher`: the arm, from its trunnions 0.95 m above the roof. It elevates about its own +X, between −5° and +80°
    (`launcherElevation` on the root). At 0° the boxes lie level, pointing forward.
  - `box_1`…`box_4`: each launch box about its own middle, numbered left to right with `box_1` the outer left. Hide
    one once it is fired.
  - `box_1_mouth`…`box_4_mouth`: empties at each box's front end, where a missile leaves (the game cycles box_1 to
    box_4).
- **Extras on `sa9`:** `size` gives the real vehicle in metres: length 5.75, width 2.35, `heightRoof` 1.99, and height
  3.30 to the boxes' tops at 0°.
- **Wheels:** `wheels_L` and `wheels_R` (near) carry `_WHEEL`, as the tank's do: each vertex's wheel centre and radius,
  so a shader spins each wheel by metres driven / radius. On middle and far the wheels are in the hull.
- **Material:** one, `sa9`, on a 2048 set beside the GLB: `sa9_albedo.png` (sRGB), `sa9_normal.png` (tangent space,
  OpenGL), `sa9_orm.png` (R occlusion, G roughness, B metalness).
- **`sa9.json`:** the layout. Each level has its own region; the shared strip at the bottom sits where the T-72's does.
  It also gives the number panels: on the lower sides and the rear plate, near level only.

## From above

The game sees it mostly from above. It reads as a small, slim boat-shaped car with a pointed nose and the box pack on
its back: no tracks, no gun, and much smaller than the tank.

## The look

The T-72's bake: the period's protective green, darker and cooler than the meadow; edges chipped to steel; recesses
darkened by their own occlusion; dust on the tops; mud low on the hull and the tyres. The tyres' lugs and the rims'
bolts are a painted detail map (`tools/detail_maps.py`).

## Measures

`sources.json` lists the published figures and the Commons photos used. The hull's profile was measured from a side
photo and checked by laying the model's side outline over it. No three-view drawing under a free licence was found.

## Making it again

```
python assets/vehicles/sa9/tools/detail_maps.py <tmp>
blender -b --factory-startup -P assets/vehicles/sa9/tools/build_sa9.py -- <CC0 folder> <tmp> <absolute path to assets/vehicles/sa9>
blender -b --factory-startup -P assets/vehicles/sa9/tools/render_sa9.py -- <sa9 dir> <t72 dir> <house dir> <out dir>
```

- The CC0 folder holds the ambientCG sets named in `sources.json`, each unzipped in a folder of its own name, with
  `../houses/Wood051_1K-JPG` beside it.
- Every folder must be an absolute path: Blender saves files relative to its own file otherwise.
- `SA9_GEOMETRY_ONLY=1` stops after the shapes and saves `geometry_check.blend`, without the bake.
