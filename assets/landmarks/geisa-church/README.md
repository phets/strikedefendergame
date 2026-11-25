# Geisa's parish church, the patch's landmark

For a video game: a 1985 tower defence round Geisa. This is the Catholic parish church St. Philippus und Jakobus in
Geisa's old town, an authored model placed by hand, in the game's textured look.

## The file

- **`geisa_church.glb`:** glTF binary. Metres, +Y up, the origin on the ground at the middle of OpenStreetMap's
  footprint (way 135322425).
  - **Placing it:** its extras give that origin in Point Alpha's frame (`frameX` 1,489.4 m east, `frameY` −524.6 m
    north), the footprint's length and depth, and the height.
  - **Orientation:** the nave runs east–west; the tower is at the west end.
- **Nodes:**
  - `near`: about 1,450 triangles. Walls, the steep slate roofs, the buttresses, the windows and portal, the tower with
    its quoins, gallery, octagonal clock storey, domed cap, small lantern and cross, and the stair turret.
  - `middle`: about 480 triangles. The same masses and openings, without the buttresses and the fine parts.
- **Material:** one, `church`, metalness 0, on its own 2048 atlas (`church_albedo.png`, `church_normal.png` in OpenGL's
  convention, `church_orm.png`). The GLB names those files beside it.
- **`church_atlas.json`:** the atlas's strips and openings in metres, built like the house trim sheet's.

## Measures and sources

- **The plan:** OpenStreetMap (© OpenStreetMap contributors, ODbL).
  - 35.4 m from the tower's west face to the choir's east end; the nave 15.9 m wide.
  - The tower is 7.3 × 6.9 m and stands north of the axis.
  - OSM's ring is coarse at the east end, so the choir's width (11.6 m) and the nave's length (14 m) are read from the
    photos.
- **The heights:** measured on photos from Wikimedia Commons, looked at for reference only and not shipped.
  - **Michael Sander, "Kirche Geisa.JPG" (CC BY-SA 3.0)**, the south-east view, scaled by the nave's eaves:
    - the nave's walls 10 m; the ridge 22.8 m where it meets the tower;
    - the tower's gallery at 25 m; the clock storey about 4.5 m over it;
    - the cap, lantern and cross to about 36.5 m.
  - **Tilman2007, "Kirchenplatz, kath. Kirche Geisa 20180302 001.jpg" (CC BY-SA 4.0)**, the north view: the choir
    taller than the nave (13 m walls), its five-sided end, the stair turret.
  - **Also looked at:** GerritR's and Michael Sander's views of the tower (CC BY-SA 4.0 and 3.0), Metilsteiner's
    views (CC BY-SA 3.0), and Tilman2007's 2025 photos (CC BY-SA 4.0).
  - The two views agree: the ridge measured where it meets the tower is the one a 16 m nave with 10 m walls and a 58°
    roof gives.
- **Textures:** all CC0 1.0. `sources.json` lists each with its URL.
  - The walls' rubble: ambientCG Bricks084.
  - The red sandstone dressings: Poly Haven `large_sandstone_blocks_01`.
  - The slate: ambientCG RoofingTiles001.
  - The clock storey's plaster: ambientCG Plaster003.
  - The windows, portal, louvres, clock storey, balustrade and cornice are painted by the build script.

## Making it again

- **The atlas:** `python assets/landmarks/geisa-church/tools/build_atlas.py <folder of the CC0 sets> assets/landmarks/geisa-church`.
- **The church:** `blender -b --factory-startup -P assets/landmarks/geisa-church/tools/build_church.py -- assets/landmarks/geisa-church assets/landmarks/geisa-church/geisa_church.glb`,
  headless.
