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

## The archetypes

The few kinds of building the map's generator draws, each built standing by `tools/archetype_house.py` on the trim
sheet the way the sample house is (`archetypes/<name>/house.glb`), then broken by `tools/collapse.py` in the three
variants. Rectangular houses stretch to fit a footprint up to about 1.5 times along a side (Rendering's playback). The
L-shape and the barn have bakes of their own.

The collapse tool reads each house's own description from its extras (kind, size, storeys, roof, outline):
- **Wall seeds:** one per 8 m² of wall.
- **Cuts:** along each rectangle's diagonals, and an L's inner corner.
- **Upper floors:** a slab at every storey.
- **Roof:** the house's own roof cut into about 80 tiles that keep its strip, lifted 0.15 m clear of the gables.
- **Timbers:** for a gable only.
- **Rubble:** inside the outline, one piece per 1.7 m² of floor.
- **Neighbours:** a house on each side, 3 m off.
- **Pushes:** weighted down for mid-sized buildings; under 40 m² a blast in every variant.

Each piece has 0.4 linear and angular damping.

Each bake is one skinned mesh (a bone per piece), materials `house` and `core`, one animation `collapse`, kept here
meshopt-compressed as baked (`archetypes/<name>/collapse_<v>.glb`). The pack copies them to
`packed/proto/archetypes/<name>_<v>.glb`.

| Name | What | Pieces | Triangles | File (meshopt) | Farthest piece (a / b / c) | Bake |
|---|---|---|---|---|---|---|
| `house1` | one storey, 10 × 8 m, 45° clay gable | 161 | 4,783 | 292–302 KB | 7.34–8.76 m | 0.6–0.7 s |
| `house2` | two storeys, 12 × 10 m, half-timbered upper floor, 45° clay gable | 218 | 8,062 | 433–447 KB | 11.07–11.3 m | 1.1–1.2 s |
| `house3` | three storeys, 14 × 10 m, roughcast, 45° slate gable | 267 | 11,961 | 572–586 KB | 14.2–14.66 m | 1.5–1.9 s |
| `houseL` | L-shaped, two storeys, 12 × 13 m over all, flat felt roof | 289 | 13,728 | 603–609 KB | 7.67–11.04 m | 1.4–1.6 s |
| `barn` | 24 × 14 m, one tall storey of boards, 35° clay gable | 255 | 9,464 | 484–486 KB | 9.25–9.43 m | 1.0–1.5 s |
| `garage` | 7 × 5 m, concrete block, flat felt roof | 84 | 3,061 | 153–156 KB | 14.72–17.12 m (blown apart) | 0.2–0.3 s |
| `shed` | 4 × 3 m, rough planks, corrugated pent roof | 25 | 2,063 | 74–75 KB | 6.66–7.41 m (blown apart) | 0.1–0.1 s |

**Small buildings blow apart.** Under 40 m² of floor (the garage, the shed), every variant is a blast that throws
the pieces, with nothing left standing (the lead's call). Variant `a` is pushed from inside low, `b` from inside, `c`
from the street.

## The landmarks

**The Martini-Kirche** (`landmarks/andreasberg-church`):
- **Source:** the `church` node of `assets/landmarks/andreasberg-church/church.glb` (branch
  `models/andreasberg-church`).
- **Preparation:** `tools/prep_church.py` turns it to run along +X and tags it as a building.
- **Bake:**
  - `tools/collapse.py` bakes it in the three variants, with `TURN=12.24` turning the rig back to the church's
    bearing;
  - the turret breaks with the walls, not as roof tiles.
- **Result per variant:** 270 pieces, 11,860 triangles, 566–576 KB meshopt-compressed.
  - Its farthest piece lands 19 m away: the turret falling from 20 m.
  - Its material is the church's own, `martinikirche`, which takes `church_albedo.png`.
- **Packed:** `packed/proto/landmarks/andreasberg_church_<v>.glb`.

## The far level of detail

`collapse_<v>_far.glb` beside every bake, made from it by `tools/far_lod.mjs` (Rendering's request: a block-levelling
blow drew every house's every piece at full detail). It has the same layout as the bake: one skinned mesh, the materials
`house` and `core`, and one clip `collapse`. It also has the same pile, as it keeps the same motion.

- **Rubble fewer:** only the largest quarter of the contents' pieces is kept.
- **Cells merged:** neighbouring pieces that move together become one piece on the bigger one's bone, and the other
  bones and their keys go. The test: each piece's corners, carried by the other's motion, stay within a tolerance of
  their own path. The tolerance is raised in steps (0.25 to 4 m) until a quarter of the bones are left or nothing more
  merges. The last frame, the pile, is held to half of it.
- **Inner faces dropped:** where two merged cells' cut faces lie back to back, both go.
- **Simplified:**
  - the normals are dropped and the `core` faces' uvs zeroed (`core` is one plain colour), so the faces weld across
    their edges;
  - meshoptimizer simplifies the whole mesh, then each bone's own triangles again, across the seams, to their share of
    the quarter, with no piece under 12 triangles and no triangle spanning two bones;
  - the normals come back flat.

Most pieces really fly apart, so the bones fall only to 45–85% of the full counts; the triangles fall to 27–36%:

| Building | Bones, full → far | Triangles, full → far | Rubble kept | Size |
|---|---|---|---|---|
| `barn` | 255 → 118–125 | 9,464 → 2,637–2,674 (28%) | 23 | 207–218 KB |
| `garage` | 84 → 51–61 | 3,061 → 1,006–1,104 (33–36%) | 5 | 88–101 KB |
| `house1` | 161 → 72–91 | 4,783 → 1,383–1,508 (29–32%) | 12 | 126–157 KB |
| `house2` | 218 → 124–136 | 8,062 → 2,472–2,516 (31%) | 18 | 220–243 KB |
| `house3` | 267 → 168–176 | 11,961 → 3,650–3,697 (31%) | 21 | 314–333 KB |
| `houseL` | 289 → 149–163 | 13,728 → 3,819–3,971 (28–29%) | 17 | 282–303 KB |
| `shed` | 25 → 19–21 | 2,063 → 588–630 (29–31%) | 1 | 44–47 KB |
| `andreasberg-church` | 270 → 139–158 | 11,860 → 3,168–3,327 (27–28%) | 23 | 267–301 KB |

Packed beside the full bakes, as `packed/proto/archetypes/<name>_<v>_far.glb` and
`packed/proto/landmarks/andreasberg_church_<v>_far.glb`.

## Making it again

```
blender -b --factory-startup -P assets/proto/house-collapse/tools/collapse.py -- <house_12x10.glb> <out dir> 32 abc
node assets/proto/house-collapse/tools/merge_anim.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
node assets/proto/house-collapse/tools/far_lod.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
npx gltf-transform meshopt <out dir>/collapse_a_far.glb <out dir>/collapse_a_far.glb --level high   (and b, c)
```
