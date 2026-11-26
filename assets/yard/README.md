# Yard kit

The clutter of a 1985 village garden round Geisa, for Rendering's rule-based gardens. It follows the wall-foot kit's
form.

## The file

- **`yard_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at the footprint's middle,
  with the front toward +Z, +Y up, in metres.

| Node | Footprint | Height | Triangles | What |
|---|---|---|---|---|
| `shed` | 2.5 × 2.0 m | 2.2 m | 16 | a board garden shed with a pent felt roof falling to the back, a door, a small window |
| `woodpile` | 1.5 × 0.5 m | 1.0 m | 20 | split logs stacked, their sawn ends to the front and back, boards over them |
| `hand_cart` | 0.75 × 1.9 m | 0.85 m | 38 | a box of boards on two iron-tyred spoked wheels, its handle forward |
| `washing_line` | 4.3 × 0.7 m | 1.95 m | 36 | two iron T-posts, two lines of laundry, `_WIND` on the laundry |
| `rabbit_hutch` | 1.2 × 0.6 m | 1.06 m | 46 | a box of boards on legs, a wire-mesh front, a felt lid |
| `water_butt` | 0.66 m across | 0.92 m | 34 | a ribbed green plastic butt and its lid |

- **Material:** one, `yard`, alpha-tested at 0.5 and double-sided. The wheels, the laundry and the hutch's mesh are
  cut-out cards.
- **`_WIND`** (VEC2) is on every vertex. It is 0 except on the laundry, which stirs more toward its hem.
- **Node extras:** `footprint`, `height`, `triangles`.

## The textures

- **`yard_albedo.png`:** 2048, sRGB. Its alpha is the cut-out, softened with the colour bled into the clear texels;
  the hutch's mesh is kept crisp.
- **`yard_normal.png`:** OpenGL convention.
- **`yard_orm.png`:** R occlusion, G roughness, B metalness (the cart's iron only).
- **`yard_weather.png`:** the house trim sheet's masks at half the resolution, in linear data, dialled by the plot's
  house's `wear`.
- **`yard_atlas.json`:** the regions and the weathering's formulas.

## Sources

All CC0 1.0:
- ambientCG Planks012: the boards, one plank cut out and stretched;
- ambientCG Bark001: the logs' bark;
- ambientCG Concrete017: the iron's grain;
- Poly Haven `bitumen`: the felt.

The log ends, the wheel, the laundry, the mesh and the butt are drawn by `tools/build_atlas.py`.

## Making it again

```
python assets/yard/tools/build_atlas.py <folder of the CC0 sets> assets/yard
python assets/yard/tools/build_kit.py assets/yard
blender -b --factory-startup -P assets/yard/tools/render_yard.py -- assets/yard <house dir> <out dir>
```
