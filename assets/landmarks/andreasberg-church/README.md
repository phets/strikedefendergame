# The Martini-Kirche of Sankt Andreasberg and its bell tower (built here)

A video game asset for the strike game's Harz mission SILVER: the Martini-Kirche of 1811 in Sankt Andreasberg and its
bell tower of 1792 on the Glockenberg. Destructible in the game; its collapse bake comes from the collapse prototype's
tools (branch `proto/house-collapse`). `tools/gen_church.py` builds it in Blender from OpenStreetMap's footprints and
the photos in the notes (`graphics-quality/models/andreasberg-church/refs`, with their licences in INDEX.md); nothing
is downloaded.

## The file

- **`church.glb`:** glTF binary.
  - **Axes:** metres, +X east, +Y up, +Z south.
  - **Nodes:** each structure is its own node under the root `martinikirche`: one mesh, one material, one draw.
  - **Placement:** the origin is the church's middle on the ground. The root's `extras.lat`, `lon` are that point, and
    `extras.bearing` is the church's long axis (102°). Each node's `extras.at` is its place, in metres east and north.
    Each node's `extras.osm` is the OSM building it is: draw this, not a house of the map's own.
- **Material:** one, `martinikirche`, on a 1024 atlas (`church_albedo.png`, `church_normal.png`, `church_orm.png`)
  painted by `tools/paint_atlas.py`, so the church reads as one of the village's houses:
  - from the village's own trim sheet (`assets/houses`), its colour, relief and roughness at the same metres: the clay
    tiles (the houses' own colour, a touch older), the slate, the plinth's stone, and the boards' grain under the pale
    yellow, each texel the mean of 4 x 4 samples;
  - the boards' laps drawn in the normal map;
  - painted: the white sash windows, the doors, the clock face and the flat cells.

| Node | What | Height | Triangles |
|---|---|---|---|
| `church` | OSM way 88280807, the 1811 hall church:<br>- the hall, 33.6 × 17.8 m on a stone plinth;<br>- its long sides of pale yellow weatherboarding, two rows of seven tall white sash windows;<br>- its ends slate-hung;<br>- a half-hipped roof of orange-red clay tiles (eave 10 m, ridge 15.8 m);<br>- the octagonal slate roof turret over the ridge's western part, with an open lantern, a bell cap and a vane;<br>- the gabled porch in the middle of the north side, and the low annexes at both ends. | 23 m | 999 |
| `bell_tower` | OSM way 205222951, the 1792 Glockenturm on the Glockenberg, about 440 m south-west: a square tower of yellow boards 6 m a side, a clock and a window on each face, a slate helm flaring at its eave and curving to a spire and vane. The house joined to it is the map's own. | 18 m | 220 |

- **Estimates:**
  - **Colour:** the long sides' 1985 colour. Today they are yellow, and a 2007 photo shows them grey-blue. Yellow
    follows the lead's brief.
  - **Heights:** the eave and the roof's pitch (33°) are measured from the photos.
  - **The turret:** its place over the western part of the ridge, from the photos.
- **Packed:** `npm run pack:assets` writes `packed/landmarks/andreasberg_church.glb`, its atlas as ETC1S.

- **Far levels (the LOD plan):** `church` and `bell_tower` each carry a child `<structure>_far` (extras `of`, `lod: 2`), the structure
  welded and decimated to the lowest of 30, 40, 50 or 65% of its triangles whose silhouette still agrees with the near
  level's by 0.95 from the game's camera and 0.92 from the side and front (0.90 from above); the rest (under 100
  triangles, or a lattice no ratio keeps) have one level. The loaders hide the `_far` children
  (`summit.ts` `hideFarLevels`) until the renderer switches levels by size on the screen. Made by
  `../far_levels.py` (Blender, with its silhouette sheet) and hung in the model by `../far_levels.mjs`:

  ```
  blender -b --factory-startup -P assets/landmarks/far_levels.py -- <abs model.glb> <abs far.glb> <abs sheet.png> wall_element
  node assets/landmarks/far_levels.mjs <model.glb> <far.glb> <model.glb>
  ```

## Making it again

```
python assets/landmarks/andreasberg-church/tools/paint_atlas.py assets/landmarks/andreasberg-church
blender -b --factory-startup -P assets/landmarks/andreasberg-church/tools/gen_church.py -- <absolute path to assets/landmarks/andreasberg-church>
```

The atlas cannot wrap, so `gen_church.py` cuts every textured face where its region's picture repeats (`cut_periods`)
before mapping it. A roof face longer than its 16 × 8 m region was held at the region's edge, and read as smooth
diagonal bands in the battle view (`docs/shots/andreasberg-church/roof-tiles.webp`: before, left; after, right).
