# The occupied house's kit (built here)

Video game assets for the strike game: four small props the house code adds to a house the paratroopers hold, made for
Rendering's brief of 2026-11-28 ("props, please": they stand out of the wall, catch the sun and cast a shadow). There are
no people anywhere. `tools/gen_occupied.py` builds them in Blender, painted flat in the sand table's manner to sit
with the houses.

## The file

- **`occupied.glb`:** glTF Y-up, metres, each prop's front facing +Z. One material, `occupied` (two-sided, roughness
  0.85), on its one 256 px atlas, `occupied_albedo.png`, so each kind is one InstancedMesh. The file sets the props side
  by side for viewing; the house code places each.

| Node | What | Origin | Triangles |
|---|---|---|---|
| `sandbags` | five filled bags in three rows, for a 1.2 m window, 0.4 m high | the middle of the sill's front edge; the stack stands about 0.15 m out of the wall (+Z) | 220 |
| `shutter` | one plank leaf, 0.6 × 1.4 m, with two battens on its front, painted green and worn | its hinge line is the Y axis through the origin, the leaf along +X | 36 |
| `flag` | the pole, 2.2 m, with its ball | the pole's foot | 64 |
| `cloth` (child of `flag`) | the flag's cloth, 0.9 × 0.6 m, at the pole's top, fluorescent orange | the flag's | 48 |
| `panel` | a VS-17 recognition panel, 1.8 × 0.6 m, 2 cm thick, lying in XZ: fluorescent orange up, cerise below | its middle | 56 |

- **The cloth's wave:** its second uv set (`TEXCOORD_1`, `wave`) has u = 0 at the pole and 1 at the free edge, and v = 0
  at the bottom and 1 at the top. The first uv set is the atlas's. No animation is baked.
- **Packed:** `npm run pack:assets` writes `packed/props/occupied.glb`, its atlas as ETC1S.

## Making it again

```
blender -b --factory-startup -P assets/props/occupied/tools/gen_occupied.py -- <absolute path to assets/props/occupied>
```

The atlas is painted by a seeded random, so it comes out the same each time.
