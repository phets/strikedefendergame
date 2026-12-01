# The Oker dam, 1985 (built here)

A video game asset for the strike game's Harz chapter: the Oker dam (Okertalsperre), the arch-gravity wall of 1954–56
across the Oker above Romkerhalle, as it stood in 1985. `tools/gen_oker.py` builds it in Blender from the
Harzwasserwerke's sections and site plan, OpenStreetMap's crest and the photos; nothing is downloaded. The facts, with
their sources and estimates, and the 47 reference photos are in the notes: `graphics-quality/models/oker-dam/`
(FACTS.md, refs/).

## The file

- **`oker.glb`:** glTF binary.
  - **Axes:** metres, +X east, +Y up, +Z south, as the Brocken.
  - **Nodes:** each structure is its own node under the root `okerdam`: one mesh, one material, one draw.
  - **Placement:** the origin is the crest's middle, half way along it, at the crest's height, 418.20 m NN; the
    root's `extras.lat` and `extras.lon` are that point. Each node's `extras.at` (metres east, north) and `extras.z`
    (up) give its origin from there, so the file previews as the whole dam. `extras.chordBearing` is the line from the
    crest's west end to its east end.
  - **The foot:** the wall reaches down to the game's ground (`areas/harz-1985/patch-okerdam`, read by the generator)
    and 3 m into it, and at the spillway to the stilling basin's 353 m. The patch's ground fills the valley against the
    downstream face to about 390 m: carve it there to show the face's lower part, the spillway's foot and the basin.
- **Material:** one, `okerdam`, roughness 0.9, on a 1024 atlas (`oker_albedo.png`) painted by `tools/paint_atlas.py`
  for a view from 300 to 1,500 m.
  - **Surfaces:** the pale board-formed concrete with its 1.5 m lifts and streaks, the parapets' grey, the road's
    asphalt, the siphons' dark racks, the bay's darker panel, the winch house's pale walls and dark roof, flat cells.
  - **Layout:** `oker_atlas.json` gives each region's rectangle and the metres it covers; faces map by size in metres
    and are cut at the 32 m tiles' edges, so lifts run on level from face to face.

| Node | What | Height | Triangles |
|---|---|---|---|
| `wall` | the curved wall along OSM's crest, 65 stations: the 8 m crest road between 1 m parapets with the footway's kerb, the vertical upstream face, the downstream face plumb then sweeping out to its foot; the plazas where the arch meets its wings | 64 m over the basin, 75 m over the foundation | 3,064 |
| `spillway` | the siphon spillway: the recessed bay with its dark upper panel between two cheeks, its head over the outlets, three dividers between four chutes, the ski jump at the foot; on the lake side the intake racks under their hood | 66 m | 416 |
| `basin` | the stilling basin at 353 m NN: 22 m wide, 120 m of it running north-north-west with its two weirs; the outlet house beside its head | 7 m | 96 |
| `winch_house` | the winch house of the intake on the east shore: a pale tower, its window band under a flat roof, the inclined intake's rails into the lake | 12 m | 72 |

- **Packed:** `npm run pack:assets` writes `packed/landmarks/oker.glb`, its atlas as ETC1S.

## Making it again

```
python assets/landmarks/oker-dam-1956/tools/paint_atlas.py assets/landmarks/oker-dam-1956
blender -b --factory-startup -P assets/landmarks/oker-dam-1956/tools/gen_oker.py -- <absolute path to assets/landmarks/oker-dam-1956>
```
