# The strike game's house trim sheet

For a video game: a 1985 tower defence round Geisa. This is one texture atlas for every house and outbuilding the game
generates on the villages' real outlines, made for Rendering's brief of 2026-11-25. Version 2 adds weathering, what the
roofs need from above, and the outbuildings' surfaces.

## The files

- **Textures:** 2048 × 4096, physically based, metalness 0.
  - The strips run down the sheet, then the openings in rows below them.
  - **Gutters:** every strip and opening sits in a 16-texel gutter (`gutter`), filled by extending its own edge texels,
    so the shader may wrap a tile inside its rectangle without mips bleeding one strip into the next.
    `trim.json` gives each rectangle in texels (`rect`) as well as in uv.
  - `trim_albedo.png`: sRGB colour. Its alpha is the tint mask: 255 where the generator may tint per house, 0
    elsewhere. The tintable parts are the plaster, the half-timbering's infill, the clay and slate roofs and the ridge.
  - `trim_normal.png`: tangent-space normal, OpenGL's convention (+Y up), as glTF reads it.
  - `trim_orm.png`: R ambient occlusion, G roughness, B metalness (0).
  - `trim_weather.png`: four weathering masks in the same layout at half the resolution (1024 × 2048), linear data,
    which the generator dials per house (see Weathering).
- **`trim.json`** (version 2) holds:
  - every strip and opening in metres, with u and v as fractions of the sheet from its top-left corner, as glTF reads
    uvs;
  - the `weathering` numbers and formulas, the `tints` palettes, the outbuildings' `looks`, and the `pieces`.
- **`chimneys.glb`:** nodes `chimney_brick` and `chimney_plaster`.
  - 0.5 m square and 1.2 m tall, with a concrete cap and a dark flue.
  - The pivot is at the base's middle. Each reaches 1.5 m below the pivot so it can be sunk into any roof's slope.
  - On the sheet and its material.
- **`house_detail.glb`:** the houses' relief, small pieces the generator places where it knows the openings, eaves,
  corners and plinths (the village look study's round 2), on the sheet and its material (`house`) so tint and grime
  carry over. Frame: +Z out of the wall, +Y up, m; the generator scales X and Y, never Z.

  | Node | Triangles | Origin, and what the generator scales |
  |---|---|---|
  | `window_surround` | 50 | the opening's centre on the wall's face; X, Y to its width and height (a 1 × 1 opening, an 8 cm surround 4 cm out, a wider lintel, a stone sill 10 cm out with a drip) |
  | `window_sill` | 20 | as a window's: the sill alone (barns, sheds, plain houses) |
  | `door_surround` | 40 | as a window's, round the door: sides, lintel and a stone step 35 cm out |
  | `door_canopy` | 60 | the door's top middle; X to its width (a felt-topped canopy 70 cm out on two brackets) |
  | `gutter_run` | 10 | the eaves board's lower front edge; X along the eaves (a half-round zinc gutter) |
  | `downpipe` | 22 | its foot on the wall's face; Y to the wall's height (a pipe 6 cm off the wall, its shoe turned out) |
  | `eaves_board`, `verge_board` | 10 each | the board's top back edge; X along the eaves or the gable's edge (20 and 24 cm deep) |
  | `plinth_cap` | 10 | the plinth's top on the wall's face; X along the wall (a stone course 6 cm tall, 5 cm out) |

  Surrounds on `wall_roughcast_grey`, sills, steps and the plinth cap on `plinth_stone`, gutters and pipes on
  `roof_corrugated`'s zinc, boards and brackets on `wall_planks_rough`, the canopy's top on `roof_felt`.
  `docs/shots/house-detail/demo.webp` shows them on a plain wall.
- **`sample_house.glb`:** a two-storey half-timbered house mapped as the generator would. It is a reference, not a game
  asset.
- **`tools/sample_village.py`:** builds and renders houses and outbuildings with the tints and weathering applied by
  `trim.json`'s formulas, written in Blender's nodes. It is a reference implementation for the generator's shader.

## The strips

Each strip spans the sheet's full width, at 64 texels a metre. Each tiles left to right and repeats upward every
`repeatMetres`.

| Strip | Height | Tile width | Repeats up | Notes |
|---|---|---|---|---|
| `wall_plaster` | 3 m | 31.5 m | 1.5 m | light lime plaster, tintable |
| `wall_halftimber` | 3 m | 32.4 m | 3 m | one storey: oak posts every 1.2 m, rails at 0.9 m and 2.1 m, braces in each 3.6 m bay's outer panels; the infill tintable |
| `wall_brick` | 3 m | 32 m | 1 m | red brick, a course 7 cm |
| `wall_roughcast_grey` | 3 m | 31.5 m | 1.5 m | grey rough-cast, the GDR side |
| `wall_barn_boards` | 3 m | 31.5 m | 1.5 m | weathered boards, upright |
| `roof_clay` | 3 m | 33 m | 3 m | red-brown clay tiles, a row 25 cm, tintable; v runs up the slope, the eaves at the strip's bottom |
| `roof_slate` | 3 m | 33 m | 3 m | slate, a row 19 cm, tintable |
| `roof_corrugated` | 2 m | 32 m | 2 m | grey fibre-cement, for sheds |
| `plinth` | 1 m | 32 m | 1 m | dressed stone blocks |
| `eaves` | 0.5 m | 32 m | 0.5 m | a zinc gutter (the top 0.15 m) over a fascia board |
| `roof_ridge` | 0.5 m | 32 m | 0.5 m | half-round clay ridge tiles 0.4 m long, tintable as the roof |
| `wall_concrete_block` | 3 m | 31.5 m | 1.5 m | grey concrete blocks 0.5 × 0.25 m: GDR garages, sheds and byres |
| `wall_corrugated` | 3 m | 32 m | 3 m | corrugated fibre-cement cladding, the ribs upright |
| `wall_planks_rough` | 3 m | 31.5 m | 1.5 m | rough horizontal boards: sheds and lean-tos |
| `roof_felt` | 2 m | 32 m | 2 m | bitumen roofing felt in rolls: flat and pent roofs |

How the generator maps a wall:
- **Across:** u = u0 + fract(metres along the wall ÷ `tileWidthMetres`) × (u1 − u0), inside the strip's rectangle. The
  sample scripts cut faces at the tile's edges to bake this into a GLB's uvs.
- **Up:** v is taken by metres within the strip: `heightMetres` from its bottom edge, `v1`, to its top, `v0`.
- **Taller walls:** a wall taller than a strip starts a new strip at a multiple of `repeatMetres`.
- **Ridge cap:** build one along every ridge, about 0.25 m across, mapped on `roof_ridge` with v across it.

## The openings

The openings are at 160 texels a metre. Each is one rectangle, its size in metres as it is on the wall. They are never
tinted.

| Opening | Size | Notes |
|---|---|---|
| `window_shutters` | 2.0 × 1.3 m | a two-leaf casement with a transom, louvred green shutters open either side |
| `window_small` | 0.8 × 1.0 m | stair, bath or stable |
| `window_wide` | 1.4 × 1.4 m | three leaves, 1960s–70s, no shutters |
| `door_front` | 1.0 × 2.1 m | panelled and glazed (ambientCG Door001) |
| `door_barn` | 2.8 × 2.8 m | two leaves of boards with Z braces |
| `door_garage` | 2.5 × 2.2 m | an up-and-over door of upright boards |
| `door_shed` | 1.0 × 2.0 m | a single board door with a Z brace |
| `door_garage_metal` | 2.4 × 2.1 m | the GDR up-and-over door of ribbed sheet metal, a little rusty at its foot |
| `window_stable` | 0.8 × 0.6 m | a small low stable window |
| `vent_barn` | 0.6 × 0.9 m | a louvred board vent |

## Weathering: 1985 in a border village, worn but not ruined

`trim_weather.png` has four masks, each from 0 to 1, in the sheet's layout. They tile with their strips: periodic noise
the sheet's width wide, repeating upward every `repeatMetres`. The generator dials them per house by `wear`: 0 is new,
1 is the worst; most houses of 1985 sit between 0.4 and 0.8. `trim.json` gives each channel's colour, strength and
formula.

| Channel | What | Applied to |
|---|---|---|
| R | grime: upright streaks and blotches, darkening toward a dirty brown | all surfaces |
| G | patches: repaired or flaking plaster, lighter or darker per house | tintable walls only |
| B | moss and lichen, toward a moss green | roofs fully; walls through the foot gradient |
| A | the tone of each roof tile, slate, brick, block, board or sheet; a fine mottle on plaster and render | all surfaces: albedo × (1 ± 0.12) |

Large, low-frequency patches (fade, sun-bleach, retiled areas) are not in the masks: a strip repeats every few metres,
so they would repeat with it. Rendering's shader makes them in world space, per house.

- **Gradients:** a tiling strip cannot know where its eaves are, so the generator adds two from each wall's own height.
  Grime gathers within `underEavesMetres` (1.2 m) of the wall's top and within `atFootMetres` (0.8 m) of the ground.
  The foot gradient also carries the moss onto walls.
- **Tints:** `tints` gives each tintable strip's `baseMean` and a palette. The shader moves a house's strip to its tint
  (albedo × tint ÷ baseMean where the alpha is 1):
  - the plaster's palette follows Geisa's photos: off-white, pale pink, ochre, pale yellow, pale grey;
  - the roofs' palettes are reds and browns of clay, and greys of slate.

## Outbuildings

Half of every village's footprints are barns, sheds and garages. `trim.json`'s `looks` names, for each, the strips,
openings and roof forms the generator picks from by footprint size and tag:
- **barn:** boards over a plinth, a clay or corrugated gable roof, a barn door, vents and stable windows;
- **shed:** rough boards or corrugated cladding, a corrugated or felt pent roof, a shed door;
- **garage:** concrete block or grey rough-cast, a felt flat or pent roof, a metal or board garage door.

There are also `house` and `house_gdr` recipes, with one or two chimneys each.

## What the villages look like

Checked against photos of Geisa (Wikimedia Commons: Thomagraphy's aerial view of the old town, Trabert's market square,
Metilsteiner's streets) and a half-timbered house in Hilders on the Hessian side of the Rhön (Bybbisch94). The photos
were looked at for reference only and are not shipped.

- **Plastered houses are the rule**, often over a timber frame, in pale colours. Exposed half-timbering is a minority.
- **Red clay roofs** are almost everywhere: from above, the villages are red.
- **Windows** are mostly white-framed; shutters appear on the older houses.
- **Placing windows:** on a half-timbered storey, the windows go on the posts' 1.2 m rhythm, with their sills on the
  breast rail.

## Making them again

- **The sheet and its masks:** `python assets/houses/tools/build_trim.py <folder of the CC0 sets> assets/houses`.
  - The folder holds the sets in `sources.json`.
  - Python 3 with Pillow and numpy.
  - Each strip's scale was measured from its source's course spacing.
- **The chimneys:** `blender -b --factory-startup -P assets/houses/tools/chimneys.py -- assets/houses assets/houses/chimneys.glb`.
- **The details:** `blender -b --factory-startup -P assets/houses/tools/house_detail.py -- assets/houses assets/houses/house_detail.glb`.
- **The sample house:** `blender -b --factory-startup -P assets/houses/tools/sample_house.py -- assets/houses assets/houses/sample_house.glb`.
- **The sample village renders:** `blender -b --factory-startup -P assets/houses/tools/sample_village.py -- assets/houses <out dir>`.
- All of them run headless.

## Sources

Every texture is CC0 1.0, from ambientCG or Poly Haven. `sources.json` lists each with its URL. These are painted by
the build script:
- the half-timbering's pattern;
- the windows and shutters, and the barn, shed and garage doors;
- the vents, the eaves and the ridge tiles;
- the block joints and the weathering masks.

## Tints and looks

- **Tints:** `trim.json`'s `tints` gives each tintable strip a palette, with names and weights. Geisa's plaster is mostly
  pale pink, ochre, pale yellow and pale grey; white is the exception. The tint is applied in linear light:
  albedo × linear(tint) ÷ linear(baseMean).
- **Looks:** each look in `looks` names the map tags it matches (`building=*`), the area range for untagged buildings
  (`untaggedArea`, m²) and the range it is drawn for (`areaM2`).
- **Chimneys:** 36 triangles each.

## Version 3: the roofs drawn, not tiled (the owner's verdict)

The owner said the grey roofs' patterns were too regular and looked computer-made. So `roof_clay` and `roof_slate`
are now laid course by course by `tools/roofs.py`, with no photo tiled:
- **Slate:** courses of 20 cm, each slate 22–40 cm wide in its own tone, one in fifty replaced, the odd one slipped,
  lichen and moss toward the eaves, and streaks down from the ridge.
- **Clay:** interlocking tiles 22 × 34 cm, with their pan and roll and lip in the normal map. Each tile has its own
  red; a few are burnt or replaced, and there is moss in the pans toward the eaves.
- **No repeat:** each strip is unique over its 31.5 m and about 6 m up the slope, so a house's roof shows no repeat.
  The strip's `variants` name three windows across it (`uOffsetMetres` 0, 10.5, 21), so neighbours differ. The
  generator can also take any offset.
- **Verge:** a new strip, `roof_verge`, is the gable's edge, 0.31 m across. Lay it along each verge, its top edge
  outward.
- **Plaster patches:** softened (strength 0.3, smaller and soft-edged). They read as white clouds before.
- **Renders:** `strikedefendergame-assets-trim4-roofs.png` in the shared notes shows a street of 12 × 8 m houses from
  treetop height, close up and from 300 m.
- **Plinths:** three new base courses replace the single `plinth` (the owner: the walls met the ground too sharply):
  - `plinth_stone`: dressed blocks;
  - `plinth_render`: a darker grey render;
  - `plinth_tar`: a black tar band, flaking here and there.

  Each is 0.8 m from the ground up. Damp rises from the foot to a ragged tide line 0.25–0.55 m up, and the rain's
  splash dirt fills the lowest 0.3 m; both are in the albedo and as grime in the weather masks. Rendering's generator
  stands the band 3–4 cm proud with a bevelled drip edge. Below the ground it repeats the strip's bottom row. The
  looks list which plinths each building may take.
- **Layout:** the openings are packed tallest first onto shelves, which makes room for the plinth strips.
