# The unit shelf's stands (built here)

Video game asset: the stands on the battle's unit shelf, the strike game's diegetic HUD, where the player's units stand
as desk models (the owner's design, 2026-11-28). It matches the depot's look: a turned bronze base with brass trim, a
short brass rod, and dark felt underneath. There is no downloaded model: `tools/gen_stands.py` builds it in Blender.
There is no text anywhere: the game paints the ring and lights the pips.

## The file

- **`stands.glb`:**
  - glTF Y-up, metres in the depot table's units: the base is 0.110 across (radius 0.055) and 0.016 high, the rod 0.040,
    so a 0.30 desk aircraft dwarfs it, as the lead's review asked;
  - each stand stands on y = 0 with its axis on its node's origin, its front (the pips) towards +Z, the camera's side;
  - two top-level nodes, `stand_air` at the origin and `stand_gun` one stand pitch (0.32) along +X, for viewing only:
    the game clones and places them.

| Node | What | Triangles | Moves / switched |
|---|---|---|---|
| `base` | the turned plinth: bronze band and boss, brass foot, rim and groove, the pips' brass bezels | 2,736 | |
| `ring` | the inlay in the groove, radius 0.0404 to 0.0496 | 144 | the game draws the timing ring on it |
| `pip_1`..`pip_6` | dark glass beads on the front, left to right seen from the front | 160 each | lit by the game; hidden past a type's maximum |
| `band` | the mourning band: pleated black crepe round the base, a rosette with two ribbon tails at the front-left | 1,568 | shown only for a lost unit (it covers the pips: hide them) |
| `rod` | `stand_air` only: the brass rod and its cup, any heading | 432 | |
| `seat` | an empty: where the model's middle sits (`stand_air`: the cup's top; `stand_gun`: the boss's top) | | |
| `rack` | `stand_gun` only: a brass strip behind the base with four collars | 748 | |
| `shell_1`..`shell_4` | `stand_gun` only: 105 mm rounds standing in the rack, brass case and olive shell, origin at the foot | 520 each | shown and hidden one by one |

- **Totals:** `stand_air` 5,840 triangles, `stand_gun` 8,236 (14,076 in the file).
- **The ring's UVs:** U is the angle from 12 o'clock (-Z, the back), clockwise seen from above, 0 to 1; V runs across
  the ring, 0 inside and 1 outside. The stands' `extras` say so too.
- **Materials:**

| Material | On | Look | Texture |
|---|---|---|---|
| `brass` | foot, rim, bezels, rod, rack, shell cases | handled brass | `stands_orm.png`, 512 px: turning marks, scratches, tarnish (occlusion, roughness) |
| `bronze` | the base's band and boss | dark bronze | none |
| `ring_inlay` | `ring` | near-black enamel, ready for the game's own drawing | none |
| `pip` | pips | dark amber glass; the game sets the emissive | none |
| `crepe` | `band` | matte black | none |
| `shell_olive` | the shells' heads | olive drab | none |

- **Packed:** `npm run pack:assets` writes `packed/props/stands.glb`, its one texture as ETC1S.

## Making it again

```
blender -b --factory-startup -P assets/props/shelf/tools/gen_stands.py -- assets/props/shelf/stands.glb
```

It writes the GLB and `stands_orm.png` beside it. The wear is drawn by a seeded random, so it comes out the same each
time.
