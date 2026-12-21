# Border kit

The strike game's military and border props for 1985 on the inner-German border round Geisa and in the Harz: the
watchtower, the border pillars, sandbags, wire, the border fence and the road blocks. Each piece also has a wrecked
state, its cheap damaged look, which is swapped in where a strike lands. The kit follows the yard kit's form
(`assets/yard`) and the farm and village kits' (`assets/props`).

## The file

- **`border_kit.glb`:** one node per piece, all at the origin. Each origin is on the ground at the footprint's
  middle; a run's segment and a barrier's origin is at its post, and it runs along +X. The front faces +Z (the West),
  +Y up, in metres.
- **Wrecked state:** `<piece>_wrecked`, on the same footprint. Node extras: `wrecked` on a piece and `of` on its wreck,
  plus `footprint`, `height`, `triangles`, `what` and, for runs, `length`.
- **Far level (the LOD plan):** `<piece>_card` for every piece and wreck (extras `of`, `lod: 2`): two crossed upright
  quads and a flat one at half the piece's height, carrying its own render from the front, the side and above, on
  `border_cards.png` (8 × 8 tiles of 128, alpha-tested), material `border_card`. Made by `../tools/cards.py` and added to the
  kit by `../tools/add_cards.mjs` (the kit's own nodes untouched):

  ```
  blender -b --factory-startup -P assets/props/tools/cards.py -- <abs path>/border_kit.glb <abs out dir>
  node assets/props/tools/add_cards.mjs assets/props/border/border_kit.glb <out dir>/cards.glb assets/props/border/border_kit.glb
  ```

| Node | Footprint | Height | Triangles, whole / wrecked | What |
|---|---|---|---|---|
| `watchtower` | 3.0 × 3.0 m | 10.1 m | 82 / 84 | the GDR's round BT-11: a shaft of concrete rings, the windowed cabin, the searchlight; wrecked: snapped at 3 m, the shaft and the burnt cabin lying along +X |
| `watchtower_square` | 2.6 × 2.6 m | 12.2 m | 166 / 32 | the GDR's square BT-9, the one beside Point Alpha (OSM way 135260819, about 2.4 m a side): a shaft of square concrete sections, the cabin's window band, the flat roof with its railing, searchlight and aerials; wrecked: snapped at 3 m, the shaft and the burnt cabin lying along +X |
| `border_pillar` | 0.2 m | 1.8 m | 10 / 18 | the GDR's border pillar in black-red-gold bands, its emblem near the top; wrecked: snapped off, the top lying |
| `sandbag_wall` | 2.0 × 0.6 m | 0.75 m | 1,512 / 952 | five courses of real bags: each a rounded, slumped sack laid header-wise, its tied ends to front and back, every course a half bag along, the top ragged; wrecked: torn down to two courses, bags thrown |
| `concertina` | 5.0 m run | 0.9 m | 6 / 6 | a coil of concertina wire, three crossed cut-out cards; wrecked: crushed flat |
| `border_fence` | 3.0 m run | 3.4 m | 12 / 12 | a panel of the expanded-metal border fence on its concrete post; wrecked: a hole blown through, the post leaning |
| `boom_barrier` | 5.7 m | 1.15 m | 28 / 36 | a red-and-white boom across a road; wrecked: snapped, half of it on the road |
| `tank_trap` | 1.4 × 1.4 m | 1.25 m | 24 / 26 | a steel tank trap of three crossed beams; wrecked: thrown over, scorched, rusting |
| `road_block` | 2.0 × 0.8 m | 0.8 m | 10 / 22 | a concrete road block; wrecked: cracked, a corner blown off beside it, shoved askew |

- **Material:** one, `border`, alpha-tested at 0.5 and double-sided. The mesh and the wire are cut-out cards.

## Real-world density (for placing them)

- **Watchtowers:** on the GDR's border strip, one about every 1 to 2 km, more at roads and villages near it.
- **Border pillars:** along the line itself, about every 500 m and at every bend, the emblem facing the West.
- **The border fence:** continuous along the strip, a post every 3 m.
- **Concertina wire:** along fences at crossings, round positions.
- **Sandbag walls:** at positions and checkpoints, a few segments each.
- **Boom barriers:** one per road where it crosses a checkpoint or the restricted zone.
- **Tank traps and road blocks:** in groups at roads into the strip, a few metres apart.

## On the Geisa campaign's big table

`tools/course.py` places the kit along the border between Rasdorf and Geisa (`patch-geisa-wide`) and writes
`geisa_course.json`. `src/render/props/borderCourse.ts` draws it through the props' layer, plus the control strip's
ribbon. From the line eastward, as the fortifications stood in 1985:

- the border pillars, 2 m behind the line, every 500 m (6);
- the expanded-metal fence, 12 m on the line's side of the patrol road's middle, a panel every 3 m (1,106 panels, 3.3 km
  across the table);
- the control strip (K6), 6 m of raked bare earth from 1 to 7 m behind the fence;
- the patrol road (Kolonnenweg: `geisa_kolonnenweg.json`, OpenStreetMap relation 15752337, ODbL; the area's own track
  draws it);
- the towers 11 m beyond the patrol road: the square BT-9 where it stands at Point Alpha, and three round BT-11s about
  every 1 to 1.4 km;
- three concrete blocks across the cut Rasdorf - Geisa road, on the line's side of the fence.

```
python assets/props/border/tools/course.py
npx vite-node tools/bake/border.ts pointalpha-1985
```

"The line" here is the state boundary as the map has it (border.json's `state`, the old parcels' zigzag). The line the
game draws and its rules read (border.json's `lines`) runs on this fence: tools/bake/border.ts takes the fence's foot
from `geisa_course.json`, so run it after course.py.

The rules ignore it: nothing in it is a target. A strike wrecks the pieces it reaches (each piece's `_wrecked`), as it
does every prop. The tanks of a mission drive through it.

## The textures

- **`border_albedo.png`:** 1024, sRGB; its alpha is the mesh's, the wire's and the scorched ground's cut-out.
- **`border_normal.png`:** OpenGL convention.
- **`border_orm.png`:** R occlusion, G roughness, B metalness.
- **`border_atlas.json`:** the regions.
- **From the house trim sheet** (`assets/houses`): the concrete.
- **Drawn here:** the pillar's bands and emblem, the boom's stripes, the steel and its rust, the tower's windows and
  searchlight, the sandbags' hessian (a weave, creases, the seam), the mesh, the wire, and everything burnt.

## Making it again

```
python assets/props/border/tools/paint_border.py assets/props/border
python assets/props/border/tools/build_border.py assets/props/border
```
