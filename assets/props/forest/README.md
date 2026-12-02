# Forest and roads kit

The strike game's props of the woods and the roads through them, for 1985 round Geisa and in the Harz: roadside
timber piles, a hunting stand, the kilometre posts and the guard rails. Each piece also has a wrecked state, its cheap
damaged look, which is swapped in where a strike lands. The kit follows the yard kit's form (`assets/yard`) and the
other prop kits' (`assets/props`).

## The file

- **`forest_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at the footprint's middle,
  except a guard rail's segment: its origin is at its first post, and it runs along +X. The front faces +Z (the road),
  +Y up, in metres.
- **Wrecked state:** `<piece>_wrecked`, on the same footprint. Node extras: `wrecked` on a piece and `of` on its wreck,
  plus `footprint`, `height`, `triangles`, `what` and, for the rail, `length`.
- **Far level (the LOD plan):** `<piece>_card` for every piece and wreck (extras `of`, `lod: 2`): two crossed upright
  quads and a flat one at half the piece's height, carrying its own render from the front, the side and above, on
  `forest_cards.png` (8 × 8 tiles of 128, alpha-tested), material `forest_card`. Made by `../tools/cards.py` and added to the
  kit by `../tools/add_cards.mjs` (the kit's own nodes untouched):

  ```
  blender -b --factory-startup -P assets/props/tools/cards.py -- <abs path>/forest_kit.glb <abs out dir>
  node assets/props/tools/add_cards.mjs assets/props/forest/forest_kit.glb <out dir>/cards.glb assets/props/forest/forest_kit.glb
  ```

| Node | Footprint | Height | Triangles, whole / wrecked | What |
|---|---|---|---|---|
| `log_pile` | 5.0 × 2.6 m | 1.6 m | 348 / 338 | a roadside polter of felled spruce: 5 m logs lying lengthwise in five rows, each row in the hollows of the one below, real six-sided rounds with the bark running along them and a sawn end each, their ends uneven and the top line broken, a dark core between; wrecked: thrown down into two low rows, logs rolled out, some burnt |
| `hunting_stand` | 2.2 × 3.0 m | 5.4 m | 136 / 46 | a hunting stand: legs splayed to a closed hide of grey boards at 3.5 m, its open window, its ladder at the front; wrecked: the legs broken, the hide fallen on its side |
| `km_post` | 0.24 × 0.12 m | 0.8 m | 10 / 20 | a kilometre post at the road's edge, white, its black band and number; wrecked: snapped, lying |
| `guard_rail` | 4.0 m run | 0.75 m | 32 / 32 | a steel W-beam on posts every 2 m, the road toward +Z; wrecked: stove in and down in its middle, a post knocked flat |

- **Material:** one, `forest`, alpha-tested at 0.5 (the scorched ground's soft edge) and double-sided.

## Real-world density (for placing them)

- **Timber piles:** along forest roads in a working wood, one every few hundred metres, more near a felling.
- **Hunting stands:** at the edges of woods facing fields and clearings, one every 300–500 m of edge.
- **Kilometre posts:** one at every 100 m or kilometre along the main roads, on the right-hand verge.
- **Guard rails:** on embankments, bends and bridges along the main roads, in runs of tens of metres.

## The textures

- **`forest_albedo.png`:** 1024, sRGB.
- **`forest_normal.png`:** OpenGL convention.
- **`forest_orm.png`:** R occlusion, G roughness, B metalness.
- **`forest_atlas.json`:** the regions.
- **From the yard kit's atlas** (`assets/yard`): the bark and the boards (weathered silver-grey for the stand).
- **Drawn here:**
  - the logs' ends, as the farm kit's firewood: pale cream-tan sawn wood with bark rims (`logs_face`), and one log's sawn end (`log_end`), its rings and bark rim, for each log of the pile;
  - the pile's long sides: logs lying one on another, staggered;
  - the kilometre post's paint, the rail's galvanised W-beam, and everything burnt.

## Making it again

```
python assets/props/forest/tools/paint_forest.py assets/props/forest
python assets/props/forest/tools/build_forest.py assets/props/forest
```
