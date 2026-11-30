# The nest team (built here)

A video game asset for the strike game: the BMP-2's dismounted SAM team (type id `nest`, the owner's rule), three 1985
Soviet motor-rifle soldiers who run from the carrier to a house and take a roof or a window: the gunner with a 9K32
Strela-2 (SA-7) launcher, his assistant with the spare round's tube on his back, a rifleman with an AK-74.
`tools/gen_nest.py` builds them in Blender. Made for the battle camera: the silhouette reads (the helmet's dome, the
tube on the shoulder), not the detail.

## The file

- **`nest.glb`:** glTF Y-up, metres at life size (the game draws units 1.5 × life), the team facing +Z.
  - One mesh, `nest_team`, 1,354 triangles, rigidly skinned to one armature, `nest`: every part on one bone, so a team
    is one draw.
  - One material, `nest` (roughness 0.85), on a 64 px palette, `nest_albedo.png`: flat cells of the field kit's
    colours (the M69 uniform's olive khaki, the SSh-68 helmet's green, the boots, the launcher's green, the rifle's
    metal and wood).
- **Bones:** each soldier's are prefixed `gunner_`, `loader_`, `rifle_`: `root` (on the ground under his hips), `hips`,
  `spine`, `head`, `arm_L/R`, `fore_L/R`, `thigh_L/R`, `shin_L/R` and `kit` (what he carries: the launcher, the rifle).
  Move or turn a soldier by his `root`, so one, two or all three can be placed apart (a roof, a window).
- **Team at rest:** the gunner at the origin, the loader 1.2 m to his right and 1.1 m behind, the rifleman 1.1 m to his
  left and 0.6 m behind.

| Animation | Length | What |
|---|---|---|
| `run` | 0.64 s, a loop | the run-in from the carrier, two strides, in place (Rendering moves the roots); the gunner carries the launcher low across him |
| `kneel` | 0.8 s, once | from the run's first frame into the firing position: on the right knee, the gunner's tube up on his right shoulder, the others' rifles up, looking out to either side |
| `aim` | 2 s, a loop | held in the firing position, a slight sway |

- **The launcher:** 1.47 m long, its tube 10 % fatter than the real 72 mm so it holds a pixel; the front cap, the
  pistol grip with the battery under it, the sight. Rendering draws the launch.
- **Packed:** `npm run pack:assets` writes `packed/props/nest.glb`, its palette as ETC1S.

## Making it again

```
blender -b --factory-startup -P assets/props/nest/tools/gen_nest.py -- <absolute path to assets/props/nest>
```
