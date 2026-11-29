# Wreck parts (built here): the near-miss debris

Video game assets: three pieces of a destroyed vehicle that the strike game throws past the camera for a fraction of a
second when a strike lands close. They are seen very large and very briefly. No downloaded model:
`tools/gen_debris.py` builds them in Blender in the house low-poly style.

## The file

- **`wreck.glb`:** three root nodes, real size in metres, glTF +Y up, each with its origin at its own centre of mass:

| Node | What | Triangles | Size, m |
|---|---|---|---|
| `plate` | a torn armour plate, 12 cm thick, torn on three sides (one straight cut edge), bent along two creases, bolt heads | 388 | 1.6 × 1.1 |
| `wheel` | a T-72 road wheel (750 mm, the twin discs and the gap for the guide horns), its axle sheared, six links of track and a torn half link | 480 | 0.83 across |
| `hatch` | the commander's hatch bent open past upright on its hinge, on a torn piece of the turret roof with its ring | 296 | 1.3 × 1.2 |

- **Material:** one, `wreck`, on a 512 set beside the GLB:
  - `wreck_albedo.png`: scorched olive (the T-72's green) sooted in patches and burnt black toward the tears, rust
    where the paint burnt through, the track's rusted steel, the tyres' rubber; the tears' bare steel tempered blue and
    straw by the heat;
  - `wreck_normal.png`: blistered paint, pitted steel;
  - `wreck_orm.png`: occlusion, roughness, metalness (the tears metallic).
- **The hot mask:** a vertex attribute, `_HOT` (three.js names it `_hot`): 1 on the tears' faces, which have vertices of
  their own, and 0 elsewhere, for the renderer's glow. The sheared axle's end and the torn half link's end count as
  tears. (Not the albedo's alpha: the packing drops alpha on an opaque material.)
- **Extras on each node:** `mass` (kg, a guess from its volume: plate 1,380, wheel 320, hatch 780 with its piece of
  roof) and `size` (m, glTF x, y, z).
- **Packed:** `npm run pack:assets` writes `packed/debris/wreck.glb`, its textures ETC1S at 512 (about 0.22 MB).

## Making it again

```
blender -b --factory-startup -P assets/debris/tools/gen_debris.py -- assets/debris/wreck.glb
```

It writes the GLB and the three PNGs beside it. The tears are drawn by a seeded random, so the shapes come out the same
each time.
