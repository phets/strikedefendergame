# Garden kit

The strike game's garden and street-edge props for a 1985 village round Geisa and in the Harz, from the village AAA
look study (the owner picked A+B+C+D, 2026-12-02): fences, gates, hedges, letterboxes, washing lines and the yard's
clutter, at real proportions, worn and grimy. Each piece has two more levels: `<piece>_lod1`, a quarter of its
triangles, the level for the closest zoom of play (150 m, ~11 px a metre); and `<piece>_wrecked`, its cheap damaged
state, on the same footprint. The kit follows the yard, farm, village, border and forest kits' form.

## The file

- **`garden_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at its footprint's
  middle, +Y up, metres. Fences, gates and hedges run along X (a run's segments lie end to end along it).
- **Levels:** `<piece>_lod1` (extras `of`, `lod: 1`), `<piece>_card` (extras `of`, `lod: 2`), `<piece>_wrecked`
  (extras `of`). The card: two crossed upright quads and a flat one at half the piece's height, 6 triangles, carrying
  the piece's own render from the front, the side and above (the game looks 35-52 degrees down), on its own atlas
  `garden_cards.png` (8 × 8 tiles of 128, alpha-tested), material `garden_card`. On a piece: `wrecked`,
  `footprint` [x, z] in m, `height`, `triangles`, `source`.
- **Material:** two, `garden` and `garden_burnt` (the wrecks: base colour × 0.2), alpha-tested at 0.5 and
  double-sided, on one 1024 atlas (`garden_basecolor/normal/orm.png`, 5 × 5 tiles of 204 texels, a tile a material).
- **Fronts:** the generated pieces have no defined front: turn them freely, except the runs (along X; either side may
  face the road) and the washing line (its line along X). No piece is wall-mounted.

| Node | Half sizes x × z, m | Height, m | Triangles, near / lod1 | What |
|---|---|---|---|---|
| `wheelbarrow` | 0.32 × 0.75 | 0.73 | 1499 / 374 | a galvanised garden wheelbarrow, its tray dented and rusting at the rim, worn grey handles |
| `picket_fence` | 1.25 × 0.20 | 1.18 | 400 / 100 | a 2.5 m run of picket fence, grey-green paint peeling, a picket loose on the ground |
| `garden_gate` | 0.69 × 0.07 | 1.40 | 500 / 125 | a 1.4 m picket gate between two posts, black strap hinges |
| `wire_fence` | 1.50 × 0.06 | 1.72 | 18 / 18 | a 3 m run of chain-link on a precast concrete post (one post: the next run's start closes it) |
| `mailbox_post` | 0.18 × 0.16 | 1.30 | 500 / 125 | a house's letterbox on a wooden post, chipped dark green |
| `postbox_wall` | 0.21 × 0.24 | 1.50 | 600 / 150 | the yellow Deutsche Post box on its post, faded, rust streaks |
| `washing_line` | 2.00 × 0.62 | 2.06 | 2000 / 500 | a washing line between two T-posts, sheets, shirts and towels on it |
| `dustbins` | 0.65 × 0.33 | 1.15 | 1200 / 300 | two galvanised dustbins, dented, one lid ajar |
| `bicycle` | 0.28 × 0.90 | 1.06 | 2500 / 625 | a 1980s East German bicycle on its stand, rusting chrome |
| `garden_bench` | 0.80 × 0.45 | 0.95 | 1200 / 300 | a weathered slat bench on cast iron ends |
| `rabbit_hutch` | 0.80 × 0.41 | 1.05 | 1500 / 375 | a two-room rabbit hutch on legs, wire doors, tar-paper roof |
| `compost_heap` | 0.65 × 0.70 | 1.11 | 1500 / 375 | a slatted compost bin, garden waste heaped in it and spilling out |
| `flower_tubs` | 0.60 × 0.27 | 0.41 | 3000 / 750 | two concrete planters and a zinc washtub of red geraniums |
| `hand_cart` | 0.43 × 1.10 | 0.85 | 1800 / 450 | a wooden hand cart on two spoked wheels, its shaft |
| `rain_barrel` | 0.26 × 0.28 | 1.20 | 899 / 224 | a rusty rain barrel on two bricks |
| `hedge_hornbeam` | 2.50 × 0.48 | 1.64 | 1500 / 375 | a 5 m hornbeam hedge segment, untrimmed, sprigs out, woody stems at its foot |
| `hedge_privet` | 2.50 × 0.47 | 1.57 | 1500 / 375 | a 5 m clipped privet hedge segment, uneven top, bulging sides |

The wrecks: tipped over (wheelbarrow, letterboxes, bins, bicycle, cart, barrel) or crushed flat (fences, gate, line,
bench, hutch, compost, tubs, hedges), crumpled, burnt.

## Placing them (A's rules: tools/place_auto.py)

Per house, against its nearest road (in the game: the drive's line, drives.ts):
1. **The front:** a fence or hedge run across the line house-road, 1 m in from the road's edge, 8-14 m long: picket
   fence twice in three, wire fence once in three, and a hedge (hornbeam) on about a third of the houses instead. A
   gate in the middle (the drive's mouth), a letterbox beside the gate (the yellow postbox at about one corner in five).
2. **A side:** from one end of the front run, a run down the plot's edge away from the road, 8-15 m (hedge, privet,
   three times in ten; else picket or wire).
3. **The yard:** 3-6 pieces 5-14 m from the house's middle, on open ground (never a road, a roof or under a crown), each
   turned at random: bins, wheelbarrow, bicycle, bench, washing line, rabbit hutch, compost heap, flower tubs, hand
   cart, rain barrel, about evenly. In the game: bins and a bicycle by the door, the line, hutch and compost behind the
   house, tubs at the front.
4. **Levels:** `_lod1` from 150 m (the closest zoom), `_card` from ~300 m (8-30 px on screen), culled past ~600 m;
   no shadow past ~300 m (the LOD plan, village-aaa/LOD-PLAN.md).

## Made with

- **SINNON** (the local asset generator, project `strike-village-aaa`, realistic): every piece but the wire fence;
  `tools/dl.sh` fetches them. **`tools/wire_fence.py`**: the wire fence, built (a post and a chain-link card), and its
  texture. **`tools/kit.py`** (Blender): each piece's meshes joined (a hedge's soil plate dropped), decimated to its
  budget, scaled evenly to its real largest size, its origin on the ground; its materials into the shared atlas, its
  `_lod1` and `_wrecked`. **`tools/post.mjs`**: the materials finished (occlusion from the ORM, alpha-tested,
  double-sided, the burnt one darkened). **`../tools/cards.py`** (Blender, shared by the kits): each piece's card, rendered orthographic from
  three sides into `garden_cards.png`, and the kit written again with its cards.

```
bash assets/props/garden/tools/dl.sh            (into a models/ folder beside the tools)
blender -b --factory-startup -P assets/props/garden/tools/kit.py -- <models dir> assets/props/garden/garden_kit.glb <tiles/s.png>
blender -b --factory-startup -P assets/props/tools/cards.py -- assets/props/garden/garden_kit.glb <out dir>
node assets/props/garden/tools/post.mjs <out dir>/garden_kit.glb      (then copied over assets/props/garden/)
```
