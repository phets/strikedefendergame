# The Ecker dam, 1985 (built here)

A video game asset for the strike game's Harz chapter (mission DAM): the Ecker dam (Eckertalsperre) as it stood in
1985, the concrete gravity wall of 1939–43 across the Ecker, cut by the inner German border. `tools/gen_ecker.py`
builds it in Blender from the Harzwasserwerke's published section, OpenStreetMap's footprint and the photos; nothing is
downloaded. The facts, with their sources and estimates, and the 40 reference photos are in the notes:
`graphics-quality/models/ecker-dam/` (FACTS.md, refs/).

## The file

- **`ecker.glb`:** glTF binary.
  - **Axes:** metres, +X east, +Y up, +Z south, as the Brocken.
  - **Nodes:** each structure is its own node under the root `eckerdam`: one mesh, one material, one draw.
  - **Placement:** the origin is the crest's middle at the crest's height, 559.00 m NN. Each node's `extras.at`
    (metres east, north) and `extras.z` (up) give its origin from there, so the file previews as the whole dam. The
    root's `extras.bearing` is the crest's line, 41° from north, west end to east end; `extras.crestNN` is 559.
    Rendering places the root on OpenStreetMap's dam (way 32790672, the crest's middle). Nodes with `extras.osm` are
    those OSM buildings (the valve house, the foot house, the waterworks): draw these, not houses of their own; the
    foot house and the waterworks stand on the ground at their places.
- **Material:** one, `eckerdam`, roughness 0.9, on a 1024 atlas (`ecker_albedo.png`) painted by
  `tools/paint_atlas.py` for a view from 300 to 1,500 m.
  - **Surfaces:** the downstream face as one 64 m strip in two 32 m tiles (`downstream` above, `downstream_low`
    below 32 m): dark weathered concrete, its 16 m blocks in vertical bands of their own tone, the 1.5 m lifts, water
    streaks from the crest's grime and seepage from the lifts, big damp blotches, moss and a darker, wetter foot. The
    overflow's chute (`chute`) has its steps a metre apart. Then the upstream face's waterline stain, the parapets'
    grime and moss, the walk's worn concrete, the GDR's brick, the houses' white render and dark slate.
  - **Layout:** `ecker_atlas.json` gives each region's rectangle and the metres it covers. Faces map onto their
    region by size in metres, and the big faces are cut every 8 m, so lifts and joints run on level from face to face.

| Node | What | Height | Triangles |
|---|---|---|---|
| `wall` | the gravity section along the crest's 48 stations: the vertical upstream face; the 2 m walk between the lake side's lower parapet (1.1 m, coped, with square pier blocks every 9.4 m) and the downstream cornice: a heavy band standing 0.8 m out over the face on corbels every 2.5 m, divided into long panels by square pilasters every 13 m standing proud and above it; the downstream face at 0.66 down to OSM's toe; the 25 m overflow bay over the old bed with its dark roller under a deck on piers; the stepped chute between its two ribs, curving out in a bucket into the basin | 54.7 m visible, 65 m over the foundation | 3,146 |
| `foot_house` | the white house with its dark-brown hipped roof beside the basin, on OSM building 179218438's footprint (`extras.osm`) | 9 m | 20 |
| `waterworks` | the waterworks down the valley: a two-storey white block under a steep dark-brown hipped roof with four dormers a side, on OSM building 240276791's footprint (`extras.osm`) | 13.5 m | 308 |
| `valve_house` | the Schieberhaus (OSM building 179218342): a white 7 × 7 × 6 m house under a hipped dark-brown tile roof, a tall window in each face, on its 12 × 8.5 m platform at crest level cantilevered over the lake, its pier down into the water | 9 m | 120 |
| `basin` | the overflow's stilling basin at the foot, its walls and sill | 3 m | 60 |
| `border` | the 1985 inner German border on the crest: the GDR's 3 m brick wall across the walk and parapets with barbed wire on angle posts, and the GDR's black-red-gold border post east of it | 3.6 m | 196 |
| `gdr_fence` | one panel of the GDR's border fence (expanded metal, 3.2 m, between concrete posts), to set along `extras.course` (east, north from the crest's middle): an estimated line down the east flank and along the valley | 3.4 m | 36 |

- **Estimates (FACTS.md):** the border wall's place, two thirds along from the west end (s = +39 m), from "the eastern
  third" in the sources; the fence's course; the foot house's place.
- **Not modelled:** the lake and the valley, which are the terrain's; the control galleries inside.
- **Packed:** `npm run pack:assets` writes `packed/landmarks/ecker.glb`, its atlas as ETC1S.

## Making it again

```
python assets/landmarks/ecker-dam-1985/tools/paint_atlas.py assets/landmarks/ecker-dam-1985
blender -b --factory-startup -P assets/landmarks/ecker-dam-1985/tools/gen_ecker.py -- <absolute path to assets/landmarks/ecker-dam-1985>
```
