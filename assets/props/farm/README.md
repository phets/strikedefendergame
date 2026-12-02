# Farm kit

The strike game's field and farmyard props for a 1985 village round Geisa and in the Harz: bales, a firewood stack, a
tractor and the pasture fence. Each piece also has a wrecked state, its cheap damaged look, which is swapped in where a
strike lands. The kit follows the yard kit's form (`assets/yard`).

## The file

- **`farm_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at the footprint's middle,
  with the front toward +Z, +Y up, in metres.
- **Wrecked state:** `<piece>_wrecked`, on the same footprint, so the swap needs no other placing. Node extras:
  `wrecked` on a piece and `of` on its wreck, plus `footprint`, `height`, `triangles` and `what`.
- **Far level (the LOD plan):** `<piece>_card` for every piece and wreck (extras `of`, `lod: 2`): two crossed upright
  quads and a flat one at half the piece's height, carrying its own render from the front, the side and above, on
  `farm_cards.png` (8 × 8 tiles of 128, alpha-tested), material `farm_card`. Made by `../tools/cards.py` and added to the
  kit by `../tools/add_cards.mjs` (the kit's own nodes untouched):

  ```
  blender -b --factory-startup -P assets/props/tools/cards.py -- <abs path>/farm_kit.glb <abs out dir>
  node assets/props/tools/add_cards.mjs assets/props/farm/farm_kit.glb <out dir>/cards.glb assets/props/farm/farm_kit.glb
  ```
- **Burnt ground:** every burnt wreck carries its own patch of scorched ground, an alpha-tested card just above it.

| Node | Footprint | Height | Triangles, whole / wrecked | What |
|---|---|---|---|---|
| `bale_round` | 1.2 × 1.5 m | 1.5 m | 44 / 38 | a round straw bale lying on its round; wrecked: burnt, slumped to a black heap |
| `bale_stack` | 3.6 × 0.9 m | 1.4 m | 40 / 52 | small square bales (0.9 × 0.45 × 0.35 m) stacked four high by hand, each course a little off the one below; wrecked: burnt to its lowest course, loose bales thrown |
| `firewood` | 3.0 × 1.0 m | 1.64 m | 20 / 40 | split metre logs under a sheet of boards; wrecked: thrown into a heap, logs scattered |
| `tractor` | 2.1 × 4.1 m | 2.76 m | 262 / 256 | the Fortschritt ZT 300, the GDR farms' common tractor: red, pale cab roof; wrecked: burnt out on its rims, the glass gone, settled to one side |
| `fence_pasture` | 3.0 m segment | 1.25 m | 10 / 10 | the post at x = 0, three strands of barbed wire to the next post, the field toward −Z; wrecked: the post snapped and leaning, the wire slack |
| `fence_pasture_end` | 0.16 m | 1.35 m | 8 | the stouter post that closes a run |

- **Fence segments:** they chain end to end like the garden kit's (`length` extra, 3.0 m). The faces are vertical, and
  posts reach 0.3 m below the ground, so Rendering can shear each instance to the slope.
- **Material:** one, `farm`, alpha-tested at 0.5 and double-sided. The wire is a cut-out card.

## Real-world density (for placing them)

- **Round bales:** in a harvested meadow or stubble field in summer, about 8–15 per hectare, lying in loose rows along
  the baler's path.
- **Bale stacks:** at a farmyard or field barn, one or two per farm.
- **Firewood:** one stack against nearly every house's or barn's sunny side.
- **Tractors:** one in the yard of most farms; in daytime, one at work in perhaps one field in five.
- **Pasture fences:** round every meadow with livestock, a post every 3 m.

## The textures

- **`farm_albedo.png`:** 1024, sRGB; its alpha is the wire's and the scorched ground's cut-out.
- **`farm_normal.png`:** OpenGL convention.
- **`farm_orm.png`:** R occlusion, G roughness, B metalness.
- **`farm_atlas.json`:** the regions.
- **The village's own wood:** the bark and the boards are taken from the yard kit's atlas, so farm and garden read as
  one village.
- **The log ends:** drawn here as pale cream-tan sawn wood, packed in rows, each with a darker bark rim. Sizes and tones
  vary; some rounds are split and some are greyed with age.
- **The bales' sides:** each bale is its own loose straw, ragged at the edges and set a little off its neighbours,
  with two strands of twine along it.
- **Drawn here:** the straw, the bales' ends with their twine, the tractor's paint (with field mud low down), tyres,
  rims and glass, the barbed wire, and everything burnt.

## Making it again

```
python assets/props/farm/tools/paint_farm.py assets/props/farm
python assets/props/farm/tools/build_farm.py assets/props/farm
```
