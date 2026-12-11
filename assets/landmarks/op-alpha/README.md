# Observation Post Alpha, 1985 (built here)

A video game asset for the strike game's Geisa campaign: the US Army's border observation post on the Rasdorfer Berg
between Rasdorf and Geisa, as it stood in 1985 (manned by the 11th Armored Cavalry Regiment from 1972; its concrete
tower built in 1985). It stands on the big Geisa table (`patch-geisa-wide`) as a landmark set
(`src/render/houses/landmarkSet.ts`, `src/render/areaSpecials.ts`) in place of the stand-in farm buildings the map
drew there (the area package's buildings 30721, 30728, 30737, 30738, 30746 to 30750). `tools/build_camp.py` builds it
from the camp's OpenStreetMap footprints (the area package's own, from the preserved camp, listed as a monument in
1995) and the photos in `sources.json`. Nothing is downloaded into the repository.

## The file

- **`op_alpha.glb`:** glTF binary, its atlas inside.
  - **Axes:** metres, +X east, +Y up, +Z south.
  - **Nodes:** the root `op_alpha` (extras `origin`: the area frame's point, -540, -3430, its children are placed
    from); each building its own child: one mesh, one material, one draw.
  - **Placement:** each child's origin is on the ground at its footprint's middle; `extras.at` is its place in metres
    east and north of the root; `extras.osm` the OSM way it is; `extras.replaces` the area's buildings it stands for.
- **Material:** one, `op_alpha`, opaque, on a 1024 atlas painted by `tools/paint_camp.py`.

| Node | What | Height | Triangles |
|---|---|---|---|
| `barrack_a` | Barrack A (OSM way 121544874, ref 7700): a one-storey prefab barrack, 30.9 x 10.8 m, panel walls in 3 m bays, windows, two doors, a flat roof under a white fascia | 3.8 m | 180 |
| `barrack_b` | Barrack B (way 121544873, ref 7701): the same, 36.7 x 11.2 m | 3.8 m | 202 |
| `barrack_c` | Barrack C (way 121544876, ref 7705): the same on its L-shaped footprint | 3.8 m | 130 |
| `annex` | the building beside it (way 135260825), 15 x 6 m | 3.8 m | 94 |
| `hall` | the vehicle hall (way 135260823), 30 x 15 m: ribbed steel walls, a low gable roof, big doors in both ends | 7.4 m | 146 |
| `container` | a steel container (way 1453735873) | 2.6 m | 10 |
| `shelter` | an open shelter on steel posts (way 1453735874) | 3.2 m | 52 |
| `tower` | the 1985 concrete observation tower (way 135260820, 15 m): four columns on a 4.4 m square with braces, the closed cabin with its window band, the open deck with its railing under a flat steel roof, the aerial, the stair flights on its west side; and the guardhouse beside it (way 220875078) | 15.0 m | 488 |

The whole camp is 1,302 triangles, 8 draws (16 with the sun's shadow).

## In the game

- **Strikes:** the camp is not a target and not indestructible. The rules keep the map's buildings under it, so a strike
  damages and fells them as it does any house. When the rules fell one, the node standing in for it falls with
  `landmarkFall.ts`: it sinks under dust and leaves a rubble mound. The tower has no building of its own in the area's
  data. It is one node with the guardhouse beside it (building 30750), so it falls when the guardhouse falls.
- **Far level:** none. Every node is under 500 triangles.

## The finishes

The paint is the parameters in `tools/paint_camp.py` (`FINISH`). A finish is changed there and both scripts are run
again; the geometry does not change. The defaults follow the owner's look direction of 2026-12-11, the field kit's 1985
army materials (its exact palette is still being fixed):
- pale grey-green painted panels under an off-white fascia;
- the hall's galvanised steel;
- olive-drab doors, railings and container;
- the tower's painted concrete.

No wood and no brass. The camp's 1985 colours are not documented in the sources found (today it is painted blue-grey),
so they are an estimate. So are the barracks' eave (3.8 m) and the hall's eave and ridge (5.2 and 7.4 m), which were
read from the photos.

## Making it again

```
python assets/landmarks/op-alpha/tools/paint_camp.py assets/landmarks/op-alpha
python assets/landmarks/op-alpha/tools/build_camp.py assets/landmarks/op-alpha
npm run pack:assets
```
