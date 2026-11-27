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

- **Materials, no textures:**
  - `wreck`: its colour all in the vertex colours (`COLOR_0`): scorched olive (the T-72's green), sooted in patches,
    burnt black toward the tears; the track's rusted steel; the tyres' rubber.
  - `hot`: the faces of the tears themselves, bare steel, apart so the renderer can make them glow. The sheared axle's
    end and the torn half link's end are `hot` too.
- **Packed:** `npm run pack:assets` writes `packed/debris/wreck.glb`.

## Making it again

```
blender -b --factory-startup -P assets/debris/tools/gen_debris.py -- assets/debris/wreck.glb
```

The tears are drawn by a seeded random, so the file comes out the same each time.
