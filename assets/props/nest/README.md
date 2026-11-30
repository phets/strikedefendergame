# The nest's kit (built here)

A video game asset for the strike game: the BMP-2's SAM site on a roof (type id `nest`). As the owner ruled for it and
for the paratroopers' houses, there are no people: it shows the kit the dismounted team has set up.
`tools/gen_nest.py` builds it in Blender, painted flat to sit with the houses. Rendering adds the red flag and the
sandbags.

## The file

- **`nest.glb`:** glTF Y-up, metres at life size (the game draws units 1.5 × life), the launcher aiming out along +Z;
  the origin on the roof under the set's middle.
  - One mesh, `nest_kit`, 368 triangles: the set is one draw.
  - One material, `nest` (roughness 0.85), on a 64 px palette, `nest_albedo.png`: flat cells.
- **What's in it:**

| Part | What |
|---|---|
| the launcher | a 9K32 Strela-2: its 1.47 m tube (10 % fatter than the real 72 mm so it holds a pixel), the grey front cover, the pistol grip with the battery under it, the sight, the sling; aimed out and 24° up, its tail on the roof |
| the stand | two sticks crossed and lashed under the tube's forward third |
| the crate | the round's transport crate, 1.78 × 0.46 × 0.30 m, olive-painted wood, its battens, latches and rope handles |
| the spare round | its tube on the crate's lid, both covers on |
| the tarp | a folded rain cape beside the crate |

- **Reading from the battle camera:** the tube's long dark line over the pale crate. At the battle camera's usual height
  the set at 1.5 × is a few pixels across, so Rendering gives it a least size on screen, as the flags have.
- **Packed:** `npm run pack:assets` writes `packed/props/nest.glb`, its palette as ETC1S.

## Making it again

```
blender -b --factory-startup -P assets/props/nest/tools/gen_nest.py -- <absolute path to assets/props/nest>
```
