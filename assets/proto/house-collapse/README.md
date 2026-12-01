# The building-collapse prototype (built here; not for main)

The strike video game's destruction prototype, part A (the notes' destruction-prototypes.md): one common house broken
and dropped offline, played back in the game as animation. It is here to measure the cost and judge the look; it is not
a game asset, and it lives on its own branch, `proto/house-collapse`.

## The house

`house_12x10.glb` is the houses' sample house (`assets/houses/tools/sample_house.py`) built 12 × 10 m: two storeys, a
45° gable roof (ridge 11 m), plinth, plaster, half-timbering and clay roof mapped from the trim sheet exactly as the
game's house generator maps them. To make it again, run that script with `L, D = 12.0, 10.0`.

## The collapse

`tools/collapse.py` (Blender, headless) makes the shell solid (walls 0.4 m, roof 0.25 m, an upper-floor slab), then
cuts it into 45 Voronoi cells. Cell Fracture is an extension no longer shipped with Blender, so the cells are cut here
the same way: each cell is the house cut by the half-planes between its seed and every other seed, with its cut faces
capped. The seeds are scattered over the walls and the roof, with more low down. Each piece is shrunk 3% about its
centre so neighbouring hulls don't start out overlapped.

Bullet then simulates each variant for 5 s at 30 fps: convex hulls, 1,800 kg/m³, a thick ground slab.

| Variant | What starts it | The end |
|---|---|---|
| `a` in place | nothing: the cut house crumbles under its own weight | a heap on the footprint, pieces within about 8 m |
| `b` blast | a force field's pulse from 1.5 m inside the ground floor, frames 1–5 | a wide ring of rubble; a few pieces thrown up to 65 m |
| `c` side hit | a pulse from low on the east gable, frames 1–5 | the pile pushed west; pieces thrown up to 30 m |

`tools/merge_anim.mjs` gathers the exporter's per-chunk animations into one, `collapse`, and drops the keys that a
straight line already gives (gltf-transform's resample).

## The files

Each `collapse_<v>.glb` has:
- one root, `collapse_<v>`, with 45 chunk nodes, each its own mesh in its own frame;
- the house's faces on material `house`, with the trim sheet's uvs (the game's house material goes on it);
- the cut faces on material `core`, broken brick and plaster;
- one animation, `collapse`: translation and rotation for every chunk, 150 frames resampled, its last frame the
  standing rubble pile.

| Variant | Triangles | File | Keys (after resample) | Cut | Bake (150 frames) |
|---|---|---|---|---|---|
| `a` | 4,380 | 486 KB | 11,059 | 0.1 s | 0.3 s |
| `b` | 4,380 | 468 KB | 10,065 | 0.1 s | 0.2 s |
| `c` | 4,380 | 466 KB | 9,676 | 0.1 s | 0.2 s |

The bake times are Bullet in Blender 5.2 on the build machine (45 bodies). The packed sizes are in the pack report:
`tools/bake/pack.ts` writes `packed/proto/collapse_<v>.glb`.

## Making it again

```
blender -b --factory-startup -P assets/proto/house-collapse/tools/collapse.py -- <house_12x10.glb> <out dir> 45 abc
node assets/proto/house-collapse/tools/merge_anim.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
```
