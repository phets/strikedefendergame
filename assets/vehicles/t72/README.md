# T-72 (1985)

This is the strike game's Soviet main battle tank of 1985. It is a new model in the hi-fi look and a trial piece for the
patch. The old game's downloaded T-72 is not used or restyled.

## The file

- **`t72.glb`:** three levels under the root `t72`, the levels Rendering asked for. All have the same pivots.

| Level | Triangles | Nodes |
|---|---|---|
| `near` | 4,404 | `hull` › `turret` › `gun` › `muzzle`; `hull` › `wheels_L`, `wheels_R`, `tracks_L`, `tracks_R` |
| `middle` | 1,038 | `hull` (the wheels in it) › `turret` › `gun` › `muzzle`; `hull` › `tracks_L`, `tracks_R` |
| `far` | 154 | `hull` (the tracks as blocks) › `turret` › `gun` › `muzzle` |

- **Detail:** near holds the glacis and its splash board, the skirts, fender boxes and tanks, the rear drums and log, and
  six road wheels, an idler, a sprocket and three return rollers a side. Its tracks have 97 links a side. Its turret
  carries the cupola, the machine gun, the searchlight, twelve smoke dischargers, the snorkel and the stowage box.
- **Axes,** as the Architect set them: glTF +Y up, forward −Z, +X the tank's right. The origin is on the ground under
  the hull's middle.
- **Pivots:**
  - `turret`: the turret ring's centre on the deck. It traverses about its own +Y.
  - `gun`: the trunnions. It elevates about its own +X.
  - `muzzle`: an empty at the muzzle.
- **Extras on `t72`:** `size` gives the real tank in metres: length 6.95, width 3.59 over the skirts, height 2.19 to the
  turret roof. `lengthGunForward` is 9.53.
- **Wheels:** `wheels_L` and `wheels_R` each hold a whole side's wheels in one mesh, with the node's origin on the road
  wheels' axle line. Each vertex's `_WHEEL` attribute is its wheel's centre (y, z in the node's frame) and radius, so a
  shader can spin every wheel about its own centre.
- **Tracks:** every face of `tracks_L` and `tracks_R` is whole links on one tile, with v along the belt, so the shader
  can scroll them. `t72.json` gives the tiles and the formula.
- **Material:** one, `t72`, on a 2048 set beside the GLB:
  - `t72_albedo.png`: sRGB;
  - `t72_normal.png`: tangent space, OpenGL's convention;
  - `t72_orm.png`: R occlusion, G roughness, B metalness.
- **`t72.json`:** the layout.
  - Each level has its own region.
  - A shared strip along the bottom holds the wheel faces, tread, rim, the track tiles and the tactical numbers' blank
    panels. A later vehicle of the same army can copy that strip.
  - It also gives the number panels' rectangles (left, right and rear of the turret). The game draws each number per
    instance.

## The look

Worn field paint of 1985, tuned to read from the game's camera:
- **Colour:** the period's protective green, darker and cooler than the meadow, from a CC0 painted-metal grain.
- **Wear:** edges chipped through to steel, with some rust.
- **Shading:**
  - recesses darkened by their own occlusion;
  - sides a shade darker than the tops;
  - lighter dust on the top panels;
  - a dark engine grille and darker rear drums.

  These keep the turret, gun and drums separate shapes from 300 m and more.
- **Mud:** low on the hull and the wheels. The track is dark steel with its links in relief, and only light mud, since
  one tile serves the whole belt.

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
