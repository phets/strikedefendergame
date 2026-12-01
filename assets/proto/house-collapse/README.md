# The building-collapse prototype (built here; not for main)

The strike video game's destruction prototype, part A (the notes' destruction-prototypes.md): one common house broken
and dropped offline, played back in the game as animation. It is here to measure the cost and judge the look; it is not
a game asset, and it lives on its own branch, `proto/house-collapse`.

## The house

`house_12x10.glb` is the houses' sample house (`assets/houses/tools/sample_house.py`) built 12 × 10 m: two storeys, a
45° gable roof (ridge 11 m), plinth, plaster, half-timbering and clay roof mapped from the trim sheet exactly as the
game's house generator maps them. To make it again, run that script with `L, D = 12.0, 10.0`.

## The collapse (round 2)

`tools/collapse.py` (Blender, headless) breaks the house into four kinds of piece. Each kind of small piece is
instances of one shared mesh:

| Piece | How many | What |
|---|---|---|
| wall sections | 51 | the walls, gables and upper-floor slab made solid (0.4 m), cut into 32 Voronoi cells (more seeds low down), each cell cut again along the house's diagonals so each piece lies in one wall |
| roof tiles | 80 | the roof's slopes as tiles about 1.5 m a side, one shared mesh: its top the clay roof's strip, its edges the core |
| timbers | 6 | the ridge beam in two lengths, four rafters; two shared meshes, dark wood |
| rubble | 70 | the ground floor's contents, three shared rough shapes packed inside it, out of sight until it breaks; in the end they make the pile a mound |

Cell Fracture is an extension no longer shipped with Blender, so the cells are cut here the same way: each is the
house cut by the half-planes between its seed and every other seed, with its cut faces capped.

**Intact until the hit.** The visible pieces are full size and fit together without a seam, so frame 1 is the whole
house. Each one's body is a hidden copy, 3% smaller, so neighbouring hulls don't start out overlapped. The visible
pieces take the bodies' motion.

**In its row.** Bullet simulates 5 s at 30 fps:
- convex hulls, 1,800 kg/m³ (the rubble weighted 8 times), at least 400 kg a piece;
- a thick ground slab;
- the neighbours as walls: a 12 × 10 × 9 m house on each side, gable to gable, 3 m off, as in Geisa's rows.

What lands on a neighbour stays against it.

| Variant | What starts it | Farthest along the row / across | The end |
|---|---|---|---|
| `a` in place | nothing: the cut house crumbles under its own weight | 9 / 10 m | a mound on the footprint |
| `b` blast | a force field's pulse from 1.5 m inside the ground floor, frames 1–5 | 10 / 12 m | a lower mound, tiles strewn round it |
| `c` street hit | a pulse from the street, low on the front, frames 1–5 | 11 / 10 m | the front thrown in, the house down into its garden |

## The files

Each `collapse_<v>.glb` is ONE skinned mesh:
- an armature `collapse_<v>` with a bone per piece (207), its rest the house standing;
- each vertex wholly its piece's bone;
- two materials: `house`, the house's faces with the trim sheet's uvs (the game's house material goes on it), and
  `core`, the cut faces, the timbers and the rubble;
- one animation, `collapse`: each bone's translation and rotation at 15 fps, the keys a straight line already gives
  dropped to about 2 cm and 0.2° (`tools/merge_anim.mjs`); its last frame is the standing rubble pile.

`tools/bake/pack.ts` packs each to `packed/proto/collapse_<v>.glb`, meshopt-compressed (EXT_meshopt_compression and
KHR_mesh_quantization). The loader needs three's MeshoptDecoder.

| Variant | Triangles | Bones | File | Packed (meshopt) | Keys | Bake |
|---|---|---|---|---|---|---|
| `a` | 6,682 | 207 | 1.19 MB | 414 KB | 15,449 | 1.0 s |
| `b` | 6,682 | 207 | 1.18 MB | 412 KB | 14,828 | 0.9 s |
| `c` | 6,682 | 207 | 1.19 MB | 420 KB | 15,823 | 1.1 s |

Of the packed size, the geometry (about 20,000 skinned vertices) is now most; the animation is the rest.

## Making it again

```
blender -b --factory-startup -P assets/proto/house-collapse/tools/collapse.py -- <house_12x10.glb> <out dir> 32 abc
node assets/proto/house-collapse/tools/merge_anim.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
```
