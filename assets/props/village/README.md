# Village kit

The strike game's street props for a 1985 village round Geisa and in the Harz: parked cars, a telephone box, a bus
shelter, the road signs and a corrugated shed. Each piece also has a wrecked state, its cheap damaged look, which is
swapped in where a strike lands. The kit follows the yard kit's form (`assets/yard`) and the farm kit's
(`assets/props/farm`).

## The file

- **`village_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at the footprint's middle,
  with the front toward +Z (a car's nose), +Y up, in metres.
- **Wrecked state:** `<piece>_wrecked`, on the same footprint, so the swap needs no other placing. Node extras:
  `wrecked` on a piece and `of` on its wreck, plus `footprint`, `height`, `triangles` and `what`.
- **Far level (the LOD plan):** `<piece>_card` for every piece and wreck (extras `of`, `lod: 2`): two crossed upright
  quads and a flat one at half the piece's height, carrying its own render from the front, the side and above, on
  `village_cards.png` (8 × 8 tiles of 128, alpha-tested), material `village_card`. Made by `../tools/cards.py` and added to the
  kit by `../tools/add_cards.mjs` (the kit's own nodes untouched):

  ```
  blender -b --factory-startup -P assets/props/tools/cards.py -- <abs path>/village_kit.glb <abs out dir>
  node assets/props/tools/add_cards.mjs assets/props/village/village_kit.glb <out dir>/cards.glb assets/props/village/village_kit.glb
  ```

| Node | Footprint | Height | Triangles, whole / wrecked | What |
|---|---|---|---|---|
| `car_trabant` | 1.51 × 3.56 m | 1.42 m | 176 / 160 | Trabant 601, the GDR's commonest car: small and short, its rear rounded and sloping, pastel blue |
| `car_wartburg` | 1.63 × 4.22 m | 1.48 m | 172 / 156 | Wartburg 353: a longer, flat-sided three-box saloon with a long boot, beige |
| `car_lada` | 1.61 × 4.07 m | 1.43 m | 172 / 156 | Lada 2105: a squarer three-box, its flat bonnet, a plain black front, red |
| `phone_box` | 1.0 × 1.0 m | 2.38 m | 18 / 20 | a yellow public telephone box, panes all round |
| `bus_shelter` | 4.2 × 1.6 m | 2.6 m | 56 / 56 | a precast concrete shelter, its bench, the stop's H sign on a pole |
| `sign_town` | 1.0 m | 2.0 m | 18 / 18 | the yellow place-name sign on two posts |
| `sign_direction` | 2.5 m | 2.5 m | 12 / 12 | a white direction post with two arrows |
| `shed_corrugated` | 3.0 × 4.0 m | 2.45 m | 10 / 16 | a corrugated-iron shed or garage, a pent roof falling to the back |

- **The cars:** each is built from its own side profile, measured from the car's figures and side views, so they read
  apart at battle height by size and shape.
- **Wrecks:**
  - cars: burnt out, each its own outline blackened and settled on its rims, the glass gone, on scorched ground;
  - the telephone box: blown over onto its front;
  - the shelter: a side wall down, the roof slab dropped at one end, the sign bent;
  - the signs: knocked flat or bent over;
  - the shed: flattened, sheets thrown.
- **Material:** one, `village`, alpha-tested at 0.5 (the scorched ground's soft edge) and double-sided.

## Real-world density (for placing them)

- **Parked cars:** a GDR village of the period had about one car to every four or five people. One or two stand in
  front of or beside about one house in three, more round the square, the church and the inn.
- **Telephone box:** one per village, at the square or the post office.
- **Bus shelter:** one or two per village on the through road, facing each other across it.
- **Place-name signs:** one on each road at the village's edge.
- **Direction posts:** at the main junctions.
- **Corrugated sheds and garages:** behind about one house in four.

## The textures

- **`village_albedo.png`:** 1024, sRGB.
- **`village_normal.png`:** OpenGL convention.
- **`village_orm.png`:** R occlusion, G roughness, B metalness.
- **`village_atlas.json`:** the regions.
- **From the house trim sheet** (`assets/houses`): the corrugated iron and the felt, and the concrete's grain, so the
  props read as the village's. The concrete is the precast slabs' smooth grey, its joints a metre apart.
- **Drawn here:** the cars' paint (with road grime low down), glass, tyres and wheels, the telephone box, the signs,
  and everything burnt.

## Making it again

```
python assets/props/village/tools/paint_village.py assets/props/village
python assets/props/village/tools/build_village.py assets/props/village
```
