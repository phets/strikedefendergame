# The houses' collapses (the strike video game's falling buildings)

In the strike video game, a building the battle brings down (the rules' `Battle.fallen`) is drawn as one of the seven
archetypes' baked collapses below, the nearest to it, played from its fall (src/render/destruction: collapsePlan.ts
chooses, collapse.ts plays). Built by 3D Models on the prototype branch `proto/house-collapse` (26405e4), brought here
as they are. The sample house of the first rounds (`house_12x10`) is not carried: `house2` is the same house.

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

`tools/bake/pack.ts` packs each to `packed/destruction/collapse_<v>.glb`, meshopt-compressed (EXT_meshopt_compression and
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
- **Pushes:** weighted down for small buildings.

Each piece has 0.4 linear and angular damping.

Each bake is one skinned mesh (a bone per piece), materials `house` and `core`, one animation `collapse`, kept here
meshopt-compressed as baked (`archetypes/<name>/collapse_<v>.glb`). The pack copies them to
`packed/destruction/archetypes/<name>_<v>.glb`.

| Name | What | Pieces | Triangles | File (meshopt) | Farthest piece (a / b / c) | Bake |
|---|---|---|---|---|---|---|
| `house1` | one storey, 10 × 8 m, 45° clay gable | 161 | 4,783 | 292–302 KB | 7.34–8.76 m | 0.6–0.7 s |
| `house2` | two storeys, 12 × 10 m, half-timbered upper floor, 45° clay gable | 218 | 8,062 | 433–447 KB | 11.07–11.3 m | 1.1–1.2 s |
| `house3` | three storeys, 14 × 10 m, roughcast, 45° slate gable | 267 | 11,961 | 572–586 KB | 14.2–14.66 m | 1.5–1.9 s |
| `houseL` | L-shaped, two storeys, 12 × 13 m over all, flat felt roof | 289 | 13,728 | 603–609 KB | 7.67–11.04 m | 1.4–1.6 s |
| `barn` | 24 × 14 m, one tall storey of boards, 35° clay gable | 255 | 9,464 | 484–486 KB | 9.25–9.43 m | 1.0–1.5 s |
| `garage` | 7 × 5 m, concrete block, flat felt roof | 84 | 3,061 | 154–156 KB | 4.24–7.53 m | 0.3–0.3 s |
| `shed` | 4 × 3 m, rough planks, corrugated pent roof | 25 | 2,063 | 72–75 KB | 1.54–2.15 m | 0.1–0.1 s |

The shed hardly breaks: its few large planks fold and the core shows. A small timber building may be better blown
over, or simply gone, than baked.

## The landmarks

`landmarks/<name>/collapse_<v>.glb` and `collapse_<v>_far.glb`: each landmark's own collapse, in place of the ruin heaped
from the rubble kit. They are baked as the houses are: one skinned mesh, the landmark's own material and `core`, one
clip `collapse`, meshopt. Each far level comes from `tools/far_lod.mjs`, which drops most of the rubble, merges cells
that move together, drops inner faces and simplifies (a quarter to a third of the triangles).

- **Prepared** by `tools/prep_*.py`: a landmark's node, its world placement applied, in the bake's frame (Blender's x
  east, y north, z up). The origin is where the game stands the node.
- **Tagged** with the measures `collapse.py` reads: kind, eave, roof, pitch, ridge and outline.
- **Textures a straight swap:** each bake keeps its model's own UVs on the landmark's own atlas, checked frame 1 against
  the standing model with that atlas on both.
- **Baked alone:** the Brocken's buildings stand alone on the summit, so their bake has no neighbours
  (`NEIGHBOURS=0`).

| Name | What | Pieces | Triangles | File | Far | How |
|---|---|---|---|---|---|---|
| `andreasberg-church` | the Martini-Kirche, Sankt Andreasberg (baked from its model with the village's tiles, #395 and #402) | 271 | 18,772 | 710–717 KB | 355–368 KB | its church node, turned to run along +X (`prep_church.py`), the rig turned back to its bearing of 102.2 (`TURN=-12.24`) |
| `geisa-church` | Geisa's parish church | 228 | 13,996 | 627–632 KB | 298–318 KB | its middle level (`prep_geisa.py`): the near one cut into 38–64k triangles; the hall with its east end as the outline, the tower broken by its cells |
| `brocken-station` | the Brocken station (1924) | 255 | 7,924 | 540–542 KB | 340–348 KB | `prep_landmark.py`, eave 4.5 m, hipped |
| `brocken-post` | the Deutsche Post building | 176 | 9,633 | 431–439 KB | 231–237 KB | eave 8 m, flat |
| `brocken-weather` | the weather station (1939) | 197 | 15,307 | 557–566 KB | 297–302 KB | a tower, eave 24 m, flat |
| `brocken-moschee` | the Stasi radio intelligence building | 239 | 19,358 | 691–696 KB | 373–376 KB | eave 10.5 m, flat, its radome |
| `brocken-wolkenhaeuschen` | the stone hut (1736) | 132 | 3,136 | 265–268 KB | 195–199 KB | eave 3.5 m, hipped; small, so blown apart |
| `brocken-oldtower` | the old TV tower (1936/37, cut 1948) | 213 | 33,603 | 832–838 KB | 396–400 KB | a tower kept whole to its top (`roof: none`: its flat roof as light tiles flew 115 m), 8 s (`SECONDS=8`) |
| `brocken-newtower` | the antenna carrier of 1973-76, 123 m | 5 | 1,780 | 31–31 KB | 21–22 KB | `topple.py`: cut at 22, 53, 78 and 100 m, toppled over its legs, its tube broken as it lands; 10 s |
| `brocken-hvamast` | the HV A lattice mast, 40 m | 4 | 1,144 | 23–23 KB | 12–12 KB | `topple.py`: cut at 12, 24 and 33 m; 7 s |
| `brocken-gru` | the Soviet station: two radomes, two masts, the huts | 13 | 1,260 | 35–35 KB | 25–25 KB | `fold.py`: each radome peeled open in four petals that fold out and down onto the ground, the masts toppled and broken at their middles, the drums and huts standing; 6 s |

**The masts and towers** topple rather than crumble: a 123 m tower that can't fall would be scenery the battle can't
touch.
- **`tools/topple.py`** cuts a structure up its height and keys its segments falling as a chain. The base pivots on its
  foot, and each joint above gives as it lands.
- **`tools/fold.py`** takes a cluster part by part: the GRU station's domes, masts and huts.

Each variant falls its own way. Both write the same layout as the crumbles, and the same far level follows.

To make one again:
```
blender -b --factory-startup -P assets/destruction/house-collapse/tools/prep_landmark.py -- assets/landmarks/brocken-1985/brocken.glb station <prep .glb> '{"kind": "station", "eave": 4.5, "ridge": 9.0, "roof": "hip"}'
NEIGHBOURS=0 blender -b --factory-startup -P assets/destruction/house-collapse/tools/collapse.py -- <prep .glb> <out dir> 0 abc
node assets/destruction/house-collapse/tools/merge_anim.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
npx gltf-transform meshopt <out dir>/collapse_a.glb <out dir>/collapse_a.glb --level high   (and b, c)
node assets/destruction/house-collapse/tools/far_lod.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
npx gltf-transform meshopt <out dir>/collapse_a_far.glb <out dir>/collapse_a_far.glb --level high   (and b, c)
```

## Making it again

```
blender -b --factory-startup -P assets/destruction/house-collapse/tools/collapse.py -- <house_12x10.glb> <out dir> 32 abc
node assets/destruction/house-collapse/tools/merge_anim.mjs <out dir>/collapse_a.glb <out dir>/collapse_b.glb <out dir>/collapse_c.glb
```
