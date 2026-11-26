# Geisa's parish church, the patch's landmark

For a video game: a 1985 tower defence round Geisa. This is the Catholic parish church St. Philippus und Jakobus in
Geisa's old town, an authored model placed by hand, in the game's textured look.

## The file

- **`geisa_church.glb`:** glTF binary, built in place.
  - **Axes:** metres, +X east, +Y up, +Z south.
  - **Origin:** Rendering's, (705.0, −4459.0) in the area's frame, on the ground at 293.8 m. The game puts it there
    with no turn. The extras repeat the origin (`areaX`, `areaY`, `ground`) and give the size.
  - **Skirt:** the walls go 0.5 m below the ground, for the slope.
- **Nodes:**
  - `near`: about 1,430 triangles. Walls, the steep slate roof hipped over the east end and its small dormers, the
    buttresses, the windows and portal, and the stair turret. The tower with its quoins, gallery, octagonal clock
    storey, domed cap, small lantern and cross.
  - `middle`: about 390 triangles. The same masses and openings, without the buttresses and fine parts.
  - `far`: about 270 triangles. The silhouette and the roof's colour, for the view from 3 km. Its cap is a simple
    cone rather than the dome.
- **Material:** one, `church`, metalness 0, on its own 2048 atlas (`church_albedo.png`, `church_normal.png` in OpenGL's
  convention, `church_orm.png`). The GLB names those files beside it.
  - The slate and plaster share the house trim sheet's sources and tones, so the church sits in the village's palette.
- **`church_atlas.json`:** the atlas's strips and openings in metres, like the trim sheet's.

## Measures and sources

- **The plan:** the area package's ring, as Rendering gave it (OpenStreetMap way 135322425, © OpenStreetMap
  contributors, ODbL).
  - One hall, 24 × 15.5 m, with a three-sided east end; 35.5 m in all.
  - The tower's base, 7.5 × 7.2 m, at the west end north of the axis.
- **The heights:** measured on photos from Wikimedia Commons, looked at for reference only and not shipped. They are
  scaled to the map's eaves of 9.3 m:

| Measure | Height | From |
|---|---|---|
| Eaves | 9.3 m | the area package's map |
| Ridge, where it meets the tower | 21.2 m (2.28 × the eaves) | Michael Sander's south-east view, "Kirche Geisa.JPG" (CC BY-SA 3.0) |
| Tower's gallery | 23.3 m (2.5 × the eaves) | the same view |
| Clock storey | 4.2 m above the gallery | the same view |
| Top of the cross | about 34 m | the same view |

- **Cross-checks:**
  - **The pitch:** the ridge's height is the one a 15.5 m hall with a 60° roof gives.
  - **Tilman2007's north view**, "Kirchenplatz, kath. Kirche Geisa 20180302 001.jpg" (CC BY-SA 4.0), shows the eaves
    level all round. The east end only looks taller in the south-east view because it is nearest the camera. The same
    view gives the five bays and the stair turret.
- **Also looked at:** GerritR's and Michael Sander's views of the tower (CC BY-SA 4.0 and 3.0), Metilsteiner's views
  (CC BY-SA 3.0), and Tilman2007's 2025 photos (CC BY-SA 4.0).
- **Textures:** all CC0 1.0. `sources.json` lists each with its URL.
  - The walls' rubble: ambientCG Bricks084.
  - The red sandstone dressings: Poly Haven `large_sandstone_blocks_01`.
  - The slate: ambientCG RoofingTiles001, as the trim sheet's.
  - The clock storey's plaster: ambientCG Plaster003.
  - The windows, portal, louvres, clock storey, balustrade and cornice are painted by the build script.
- **Left out:** the weathercock on the east end's ridge.

## Making it again

- **The atlas:** `python assets/landmarks/geisa-church/tools/build_atlas.py <folder of the CC0 sets> assets/landmarks/geisa-church`.
- **The church:** `blender -b --factory-startup -P assets/landmarks/geisa-church/tools/build_church.py -- assets/landmarks/geisa-church assets/landmarks/geisa-church/geisa_church.glb`,
  headless.
