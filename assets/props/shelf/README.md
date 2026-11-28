# The unit shelf's stands (built here)

Video game asset: the stands on the battle's unit shelf, the strike game's diegetic HUD, where the player's units stand
as desk models (the owner's design, 2026-11-28). The bases are turned, varnished walnut, the shelf's own wood (the
owner's choice: "I like wood better than these golden metal pedestals"), with a darker end-grain rim; the only metal is
a short rod and cup in aged brass. There is no downloaded model: `tools/gen_stands.py` builds it in Blender.
There is no text anywhere: the game paints the ring and lights the pips.

## The file

- **`stands.glb`:**
  - glTF Y-up, metres in the depot table's units: the base is 0.110 across (radius 0.055) and 0.0225 high, the rod 0.040,
    so a 0.30 desk aircraft dwarfs it, as the lead's review asked;
  - each stand stands on y = 0 with its axis on its node's origin, its front (the pips) towards +Z, the camera's side;
  - two top-level nodes, `stand_air` at the origin and `stand_gun` one stand pitch (0.32) along +X, for viewing only:
    the game clones and places them.

| Node | What | Triangles | Moves / switched |
|---|---|---|---|
| `base` | the turned walnut plinth: a foot bead, the pips' band (14 mm high), a darker end-grain rim, the ring's groove, the pips' dark sockets | 3,168 | darken it for a lost unit (multiply the base colour by about 0.13) |
| `ring` | the inlay in the groove, radius 0.0404 to 0.0496 | 144 | the game draws the timing ring on it |
| `pip_1`..`pip_6` | dark glass beads 10 mm across, 15° apart on the front arc, left to right seen from the front | 160 each | lit by the game; hidden past a type's maximum |
| `band` | the mourning band: pleated black crepe round the base, a rosette with two ribbon tails at the front-left | 1,568 | shown only for a lost unit (it covers the pips: hide them) |
| `rod` | `stand_air` only: the aged brass rod and its cup, any heading | 432 | |
| `seat` | an empty: where the model's middle sits (`stand_air`: the cup's top; `stand_gun`: the boss's top) | | |
| `rack` | `stand_gun` only: a walnut strip behind the base with four collars | 748 | |
| `shell_1`..`shell_4` | `stand_gun` only: 105 mm rounds standing in the rack, brass case and olive shell, origin at the foot | 520 each | shown and hidden one by one |

- **Totals:** `stand_air` 6,272 triangles, `stand_gun` 8,668 (14,940 in the file).
- **The ring's UVs:** U is the angle from 12 o'clock (-Z, the back), clockwise seen from above, 0 to 1; V runs across
  the ring, 0 inside and 1 outside. The stands' `extras` say so too.
- **Materials:**

| Material | On | Look | Texture |
|---|---|---|---|
| `wood` | the base, the rack | varnished walnut | `stands_wood_{albedo,normal,orm}.png`, 512 px: the shelf's walnut (SINNON, project strike-room, asset `amjfxrhp` v1), halved |
| `wood_end` | the base's rim | the same walnut, darker (end grain) | the same |
| `bezel` | the pips' sockets | near-black metal | none |
| `brass` | rod and cup, shell cases | aged, darker brass | `stands_orm.png`, 512 px: turning marks, scratches, tarnish (occlusion, roughness) |
| `ring_inlay` | `ring` | near-black enamel, ready for the game's own drawing | none |
| `pip` | pips | dark amber glass; the game sets the emissive | none |
| `crepe` | `band` | matte black | none |
| `shell_olive` | the shells' heads | olive drab | none |

- **Packed:** `npm run pack:assets` writes `packed/props/stands.glb`, its one texture as ETC1S.

## Making it again

```
blender -b --factory-startup -P assets/props/shelf/tools/gen_stands.py -- assets/props/shelf/stands.glb
```

It needs `stands_wood_*.png` beside the GLB, and it writes the GLB and `stands_orm.png`. Give Blender an absolute path. The wear is drawn by a seeded random, so it comes out the same each
time.
