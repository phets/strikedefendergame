# The strike game's house trim sheet

For a video game: a 1985 tower defence round Geisa. This is one texture atlas for every house the game generates on the
villages' real outlines, made for Rendering's brief of 2026-11-25.

## The files

- **Textures:** 2048 × 2048, physically based, metalness 0.
  - `trim_albedo.png`: sRGB colour. Its alpha is the plaster's tint mask: 255 where the generator may tint for village
    variety (the plaster, and the half-timbering's infill), 0 elsewhere.
  - `trim_normal.png`: tangent-space normal, OpenGL's convention (+Y up), as glTF reads it.
  - `trim_orm.png`: R ambient occlusion, G roughness, B metalness (0).
- **`trim.json`:** every strip and opening in metres. u and v are fractions of the sheet from its top-left corner, as
  glTF reads uvs.
- **`sample_house.glb`:** one two-storey half-timbered house with a gable roof, mapped from the sheet exactly as the
  generator would. It names the three PNGs beside it and is 7 KB. It is a reference for step 6, not a game asset.

## The strips

Each strip spans the sheet's full width, at 64 texels a metre.

| Strip | Height | Tile width | Repeats up | Notes |
|---|---|---|---|---|
| `wall_plaster` | 3 m | 31.5 m | 1.5 m | light lime plaster, tintable: Geisa's photos show off-white, pale pink, ochre, pale yellow and pale grey |
| `wall_halftimber` | 3 m | 32.4 m | 3 m | one storey: oak posts every 1.2 m, rails at 0.9 m (sills) and 2.1 m (lintels), braces in each 3.6 m bay's outer panels, sill and plate beams; the infill tintable |
| `wall_brick` | 3 m | 32 m | 1 m | red brick, a course 7 cm |
| `wall_roughcast_grey` | 3 m | 31.5 m | 1.5 m | grey rough-cast, the GDR side |
| `wall_barn_boards` | 3 m | 31.5 m | 1.5 m | weathered boards, upright |
| `roof_clay` | 3 m | 33 m | 3 m | red-brown clay tiles, a row 25 cm; v runs up the slope, the eaves at the strip's bottom |
| `roof_slate` | 3 m | 33 m | 3 m | slate, a row 19 cm |
| `roof_corrugated` | 2 m | 32 m | 2 m | grey fibre-cement, for sheds |
| `plinth` | 1 m | 32 m | 1 m | dressed stone blocks |
| `eaves` | 0.5 m | 32 m | 0.5 m | a zinc gutter (the top 0.15 m) over a fascia board |

`trim.json` gives each strip's exact figures. How the generator maps a wall:
- **Across:** u = metres along the wall ÷ `tileWidthMetres`. The sampler repeats it across.
- **Up:** v is taken by metres within the strip: `heightMetres` from its bottom edge, `v1`, to its top, `v0`.
- **Taller walls:** a wall taller than a strip starts a new strip at a multiple of `repeatMetres`, so storeys and
  roof bands stack without a seam.

## What the villages look like

Checked against photos of Geisa (Wikimedia Commons: Thomagraphy's aerial view of the old town, Trabert's market square,
Metilsteiner's streets) and a half-timbered house in Hilders on the Hessian side of the Rhön (Bybbisch94). The photos
were looked at for reference only and are not shipped.

- **Plastered houses are the rule**, often over a timber frame, in the pale colours above. Exposed half-timbering is a
  minority, more common in the smaller villages and on outbuildings.
- **Red clay roofs** are almost everywhere: from above, the villages are red.
- **Windows** are mostly white-framed; shutters appear on the older houses.
- **Placing windows:** on a half-timbered storey, put the windows on the posts' 1.2 m rhythm, with their sills on the
  breast rail at 0.9 m.

## The openings

The openings are on a row of their own, at 160 texels a metre. Each is one rectangle, its size in metres as it is on
the wall:

| Opening | Size | Notes |
|---|---|---|
| `window_shutters` | 2.0 × 1.3 m | a two-leaf casement with a transom, louvred green shutters open either side |
| `window_small` | 0.8 × 1.0 m | stair, bath or stable |
| `window_wide` | 1.4 × 1.4 m | three leaves, 1960s–70s, no shutters |
| `door_front` | 1.0 × 2.1 m | panelled and glazed (ambientCG Door001) |
| `door_barn` | 2.8 × 2.8 m | two leaves of boards with Z braces |
| `door_garage` | 2.5 × 2.2 m | an up-and-over door of upright boards |

## Making them again

- **The sheet:** `python assets/houses/tools/build_trim.py <folder of the CC0 sets> assets/houses`.
  - The folder holds the sets in `sources.json`: the ambientCG sets unzipped as ambientCG ships them, for example
    `Bricks085_1K-JPG/`, and Poly Haven's `roof_tiles` at 1K in `PH_roof_tiles/`.
  - Python 3 with Pillow and numpy.
  - Each strip's scale was measured from its source: its courses' spacing, found by autocorrelation, set against the
    real course size. The figures are in the script's comments.
- **The sample house:** `blender -b --factory-startup -P assets/houses/tools/sample_house.py -- assets/houses assets/houses/sample_house.glb`, headless.

## Sources

Every texture is CC0 1.0, from ambientCG or Poly Haven. `sources.json` lists each with its URL. The half-timbering's
pattern, the windows and shutters, the barn and garage doors, and the eaves are painted by the build script.
