# The Brocken summit, 1985 (built here)

A video game asset for the strike game's Harz chapter: the 1,141 m summit as it stood in 1985, a closed site of the
Soviet GRU (station "Jenissej") and the Stasi (object "Urian") inside a concrete wall. `tools/gen_brocken.py` builds
it in Blender from the period's photos and published facts; nothing is downloaded. The facts, with their sources and
estimates, and the 21 reference photos are in the notes: `graphics-quality/models/brocken/` (FACTS.md, refs/).

## The file

- **`brocken.glb`:** glTF binary.
  - **Axes:** metres, +X east, +Y up, +Z south, as the Geisa church.
  - **Nodes:** each structure is its own node under the root `brocken`: one mesh, one material, one draw.
  - **Origins:** each node's origin is on the ground in the middle of its footprint. Bases and wall feet go 1 m below
    it, for the slope.
  - **Placement:** the nodes stand at their 1985 places, `extras.at` (metres east, north of the summit stone,
    51.7991 N, 10.6156 E), so the file previews as the whole summit. Rendering re-places the standing ones on
    OpenStreetMap's footprints in `areas/harz-1985`.
- **Material:** one, `brocken`, roughness 0.9, on a 1024 atlas (`brocken_albedo.png`) of the photos' surfaces, painted
  by `tools/paint_atlas.py` for a view from 300 to 1,500 m: readable surfaces and panel lines, not close-up detail.
  - **Surfaces:** the dark weathered vertical boarding with its joints and battens; the wall's bare concrete with its
    1.2 m joints and rain streaks; the antenna carrier's galvanised grey with its seams and rust runs; the radomes'
    panelled white, mapped round each dome; granite courses; roofing felt; the huts' panels; flat cells for the rest.
  - **Layout:** `brocken_atlas.json` gives each region's rectangle and the metres it covers. Faces map onto their
    region by size in metres, so boards and joints run on from one face to the next.

| Node | What | Height | Triangles |
|---|---|---|---|
| `newtower` | the antenna carrier of 1973–76: four splayed concrete legs, three working decks with railings and dishes, the wide top saucer on the 53 m base, the steel tube in red and white bands to 123 m with its gallery ring | 123 m | 1,388 |
| `oldtower` | the 1936/37 TV tower, cut to 40 m in 1948: granite foot, dark boarded 14 m shaft with small windows, the flared top storey and its framed window band, the 43 m roof mast; the sloping annex east and the two-storey technical block west | 84 m | 1,956 |
| `moschee` | the Stasi radio intelligence building (1983–86, shown finished): a dark boarded box 19 × 13 m (boarded, as the 1991 photo shows it), three rows of small windows, its radome of about 13.6 m, nearly as wide as the block, as in the photo | 21 m | 1,126 |
| `gru` | the Soviet station: two white radomes of about 14 m on drums, three barracks huts, two lattice masts. The layout is estimated: no plan was found | 30 m | 1,260 |
| `hvamast` | the Stasi HV A lattice mast, dark green, its antennas facing west | 40 m | 864 |
| `weather` | the 1939 weather station: granite foot under a skirt roof, dark boarded shaft, copper cornice, instrument mast | 27 m | 440 |
| `station` | the 1924 granite railway station, steep dark hipped roof, dormers | 9 m | 168 |
| `post` | the Deutsche Post building by the station, its gantry and two horn antennas | 12 m | 208 |
| `wolkenhaeuschen` | the 1736 stone hut by the old tower | 6 m | 24 |
| `wall_element` | one Stützwandelement UL 12.11: 1.2 m wide, 3.6 m high, bare concrete, plain top, its foot inward (+Z in its own frame). About 1,280 of them ring the summit | 3.6 m | 24 |
| `gate` | the road gate: two steel-mesh leaves between concrete posts | 5 m | 60 |

- **The wall's course:** `extras.wallCourse` on the root is an outline of 36 points (east, north) round the summit,
  about 610 × 355 m and 1.5 km long. It is inferred from today's Gipfelrundweg, which very probably follows the wall;
  take that path from OSM where it exists.
- **Not modelled:**
  - the SED's relay tower ("A-Turm"): no photo was found;
  - the Stasi's small radomes: their places are unknown;
  - the plateau's pale gravel, which is the ground's.
- **Packed:** `npm run pack:assets` writes `packed/landmarks/brocken.glb`, its palette as ETC1S.

- **Far levels (the LOD plan):** `gru`, `moschee`, `newtower`, `oldtower`, `post`, `station` and `weather` each carry a child `<structure>_far` (extras `of`, `lod: 2`), the structure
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
python assets/landmarks/brocken-1985/tools/paint_atlas.py assets/landmarks/brocken-1985
blender -b --factory-startup -P assets/landmarks/brocken-1985/tools/gen_brocken.py -- <absolute path to assets/landmarks/brocken-1985>
```
