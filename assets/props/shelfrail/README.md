# The unit shelf's rail (built here)

Video game asset: the wooden shelf of the battle's unit shelf, the strike game's diegetic HUD (the owner's design,
2026-11-28). It is a varnished walnut rail with dark felt, a brass card frame on its lip in front of each stand, a money
end with a brass tray of counters, and a stars end with a cork strip, pins and pennants. The stands are in
`assets/props/shelf/`. There is no downloaded model: `tools/gen_shelf.py` builds it in Blender. There is no text
anywhere: the game paints the cards and the pennants' glyphs.

## The file

- **`shelf.glb`:**
  - glTF Y-up, metres in the depot table's units: the felt's top at y = 0, the rail along X, its lip (the cards) towards
    +Z, the camera's side; 0.33 deep from the lip's front to the back rail;
  - modules the game places side by side, each with its origin at its middle on the felt:

| Node | Width | Holds |
|---|---|---|
| `shelf_bay` | 0.32 (one stand pitch) | `rail` (wood and felt); `tag`, a brass card frame on the lip with a cream card, 0.130 × 0.024. The stand stands at the bay's origin |
| `shelf_end_money` | 0.26, closed on its left (−X) by the end-cap | `rail`; `tray`, brass, with five wells (their floors in the tray's extras, `wells`); `money_tag` on the lip, 0.110 × 0.024 |
| `shelf_end_stars` | 0.26, closed on its right (+X) by the end-cap | `rail`; `cork`, 0.21 × 0.05 × 0.012; `pin_1`..`pin_4`, brass, 0.150 from the cork's top to the head's centre; `star_tag_1`..`star_tag_4`, small cream cards leaning on the cork's front |

  - and the loose pieces the game clones:

| Node | What | Origin |
|---|---|---|
| `counter` | one brass counter (100), 0.035 across and 0.006 thick, a milled edge and a turned ring on its faces | its bottom's middle: stack them 0.006 apart in a well |
| `pennant` | a cloth triangle, 0.040 out from the pin and 0.026 at the hoist, with a sleeve round the pin; one material, `pennant` (recolour it: green met, white open) | the hoist's top, on the pin's axis: slide it up the pin |

- **The pennant's `droop`:** a morph target (weight 0 at rest, 1 hung down the pin) for a failed star.
- **UVs:** every card (`tag`, `money_tag`, `star_tag_N`) has UVs 0..1 over the card, with U along +X and V up the card;
  the frame's faces sit at (0.5, 0.5). The pennant's UVs fill 0..1 over the cloth, with U from the hoist to the tip and V
  across, the tip at V 0.5: a glyph decal goes near the hoist.
- **End-caps:** each end is closed by a pressed aluminium end-cap in the olive case's language (the battle shelf since
  2026-12-11: olive rail, grey foam, DYMO; the Zarges case, `assets/props/zarges/`): the old board's outline and 10 mm
  thickness, its corners rounded, a rib pressed round its outer face and two bare rivets. Its plate is `wood`, so the
  game paints it as the rail (`src/ui/shelf/foamBed.ts` `paintModules`).
- **Joins:** the wood's grain runs on across the modules' joins: one texture tile per bay, and the ends' grain continues
  from the bays'.
- **Triangles:** a bay 122, the money end 1,800, the stars end 1,818, the counter 768, the pennant 96.
- **Materials:**

| Material | On | Texture |
|---|---|---|
| `wood` | the rail | `shelf_wood_{albedo,normal,orm}.png`, 1024: varnished walnut |
| `cork` | the cork strip | `shelf_cork_{albedo,normal,orm}.png`, 512 |
| `felt` | the felt | dark green, none |
| `brass`, `pin_head`, `counter` | frames, tray, pins, counters | none |
| `rivet` | the end-caps' two rivets each, bare aluminium | none |
| `tag_card` | the cards | cream, none: the game paints them |
| `pennant` | the pennant | off-white, two-sided, none |

- **Packed:** `npm run pack:assets` writes `packed/props/shelf.glb`, colour and ORM as ETC1S and normals as UASTC.

## The textures

Both come from the local SINNON generator (project `strike-room`), as custom textures at 1024 with seed 7:
- **Wood:** asset `amjfxrhp`, v1, "varnished dark walnut, long straight grain along U, an aged amber varnish".
- **Cork:** asset `ag2sbg5x`, v1, "fine granulated pinboard cork".

`tools/prep_textures.py` (Blender) turns their maps into these files. It halves the cork to 512 and warms its albedo to a
lighter tan, and it packs ORM (occlusion in red, roughness in green, no metal).

## Making it again

```
blender -b --factory-startup -P assets/props/shelfrail/tools/prep_textures.py -- <wood maps dir> <cork maps dir> <absolute path of assets/props/shelfrail>
blender -b --factory-startup -P assets/props/shelfrail/tools/gen_shelf.py -- <absolute path of assets/props/shelfrail/shelf.glb>
```

Give Blender absolute paths: a relative path is not read against the current folder.
