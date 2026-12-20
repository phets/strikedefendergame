# The map room's concrete

The chapter screen's bunker (src/ui/table/room.ts): the floor's and the walls' materials, 1024 px, seamless.

| file | made with |
|---|---|
| `floor_*` | SINNON texture, recipe `concrete`, seed 5, tile 4 m, macro 35, grime 25, detail 35 (asset a8vv3b4w, project strike-room) |
| `wall_*` | SINNON texture, recipe `concrete_cast`, seed 23, tile 2.5 m, macro 45, grime 35, detail 40 (asset audtbqrr, project strike-room) |

`*_orm.png`: the generator's ambient occlusion in red, its roughness in green, no metal (blue 0). `npm run pack:assets`
packs them to packed/room/*.ktx2 (colour and data ETC1S, normals UASTC).

# The operations room (P4: shell, bays, map table)

The ops-room main screen's room (the owner's decision of 2026-12-17; the game's main screen with no flag since 2026-12-20, the old sand table behind `?room=table`), made by us in
Blender by script, round the map the chapter's sand table lays. **Shown in game by src/ui/room/opsRoom.ts and
roomModules.ts**, which lay the modules out by the room's layout (its walls' runs, its floor) and merge them.

## The files

- **`ops-room.glb`:** modules, each a node at the origin (glTF +Y up), on one material `room` and the table on its own,
  `map_table` (so the table projector's light can be kept to it):

| Node | What | Origin, frame | Triangles |
|---|---|---|---|
| `wall_bay` | one bay's width (2.3 m) of wall up to the ceiling (5.6 m), a cream steel skirting | bottom left, its face on z = 0 looking +Z | 20 |
| `bay` | one cream steel bay before a wall: its post (left), the top beam, the ledge rail, the apron, and the wooden ledge across its whole width in front of the post (a run's ledges make one) | bottom left at the wall's face; it stands 0.02 to 0.23 m out | 224 |
| `bay_post` | the post that closes a run, as deep as the ledge so the ledge ends flush against it | x 0..0.09, just after the last bay | 42 |
| `floor_tile`, `ceiling_tile` | a 2.3 m square of teal carpet (top at y = 0) and of dark ceiling (face at y = 0, looking down) | the square's corner, x and z 0..2.3 | 6, 20 |
| `map_table` | an empty node: the table's holder (the York table, the owner's of 2026-12-18, is all `map_table_bed`) | the map's middle at the map's level; the floor 0.9 m under | 0 |
| `map_table_bed` | York's map table: a flat cream steel top a margin round the map, a thin varnished-wood edge strip, a grey phone panel past the map's near (+x) end, a thin apron, square-section legs (long enough to reach the floor at any drop) and a lower stretcher frame; roomModules.ts `bedUnder` sets its top just under the relief's lowest ground, so the terrain stands on it, and carries the phone and the papers on its panel | its top at its origin | 1,384 |

  Every steel and dark-steel edge is rounded 8 mm (three segments, shaded smooth), the wood 12 mm: under one dim spot
  those edges are what read; the steel's rounding is mapped on the sheet's `edge` row (chips to bare steel). The floor is
  a grid of 0.23 m cells, its vertex colour (COLOR_0) the worn path roomModules.ts lays; the steel's foot darker (grime).
- **UV1:** the trim sheet's rows. **UV2 (`lightmap`):** each module alone in 0..1, no overlaps; roomModules.ts gives each
  placed piece its own cell of the lightmap for P6's bake.
- **`ops-room_{albedo,normal,orm}.png`:** the 2K trim sheet, rows top first: carpet tiles 544 px, wall 192, wall at
  hand height 416, steel 320, apron (kick band) 160, edge (chips) 96, wood 160, dark 160, each with 16 px of its own
  content wrapped at its top and bottom (no bleeding between rows). ORM: occlusion red, roughness green, metal blue
  (only the edge row's bare steel).
- **`ops-room.blend`:** the scene the script leaves (the modules on the sheet), for looking and for P6's bake.
- **`sinnon/<row>/`:** the SINNON tiles the sheet is made from (albedo, normal OpenGL +Y, roughness, ao; 512 px, the
  dark 256), their assets in `sources.json`.

## Making it again

```
python assets/room/tools/trim_sheet.py <absolute path of assets/room>
blender -b --factory-startup -P assets/room/tools/gen_ops_room.py -- <absolute path of assets/room>
blender -b --factory-startup -P assets/room/tools/render_room.py -- assets/room/ops-room.blend <out dir>
npm run pack:assets
```

`render_room.py` renders the review shots under the room's own light: dark, one warm spot on the table, a fainter cool
one on each screen's place. `npm run pack:assets` writes `packed/room/ops-room.glb` (colour and ORM ETC1S, the normal
map UASTC, the geometry meshopt-compressed).

# The operations room's props (P5)

Made by us in Blender by script (`tools/gen_ops_props.py`), each a node of `ops-props.glb` the room's code places. The look: the R5 mock-up and the York
photos (york-ref-1/2).

| Node | What | Origin | Triangles |
|---|---|---|---|
| `roller_screen` | the pull-down screen's grey steel case, end caps, wall brackets | the roller's axis | 612 |
| `roller_screen_fabric` | its fabric, 2.3 x 1.6 m, UV 0..1, material `screen` (the code projects onto it; it rolls up by its y scale) | its top edge's middle | 2 |
| `roller_screen_bar` | the bottom slat, the pull cord and its ring | its top's middle (kept at the fabric's foot) | 224 |
| `whiteboard`, `whiteboard_face` | an aluminium-framed board with its pen tray; its writing face (UV 0..1, material `whiteboard`) | its foot's middle on the wall | 420, 2 |
| `plotting_board` | the dark perspex plotting board, two sheets in a cream steel frame with a middle mullion; the plot on the atlas | its foot's middle on the wall | 404 |
| `chair_orange`, `chair_green` | a moulded shell chair on four steel legs; an office chair, green cloth on a five-star base | the floor under the seat | 2,848, 2,496 |
| `wall_phone`, `desk_phone` | beige phones, a keypad each, the wall one's coiled cord | its back on the wall; its foot | 1,404, 370 |
| `papers` | three typed forms | their foot | 6 |
| `bin` | a black plastic waste bin | its foot | 316 |
| `gallery_railing` | 3 m of the gallery's rail: two rails, three posts, cream steel; in the file, not placed (the owner, 2026-12-18: no railing in the gallery's frame) | its start on the deck, running +X | 1,024 |
| `display_plate_e`, `display_plate_t` | the red DISPLAY E and DISPLAY T plates | their back's middle | 52 each |
| `desk` | a grey steel office desk, a drawers' pedestal, its top 0.75 m up | the floor under its middle | 480 |
| `shelving` | grey steel shelving, 0.9 × 0.4 × 1.8 m, five shelves of binders and boxes | the floor at its back's middle | 468 |

11,180 triangles for one of each. Placed in game by `src/ui/room/opsRoom.ts` (`propSpots`, at the grey boxes'
spots) through `src/ui/room/roomProps.ts` (the still props merged into one mesh, the screens' fabric and slats and the
whiteboard's face kept apart by name). Every prop has UV2 (`lightmap`) alone in 0..1.

- **`ops-props_{albedo,normal,orm}.png`** (1024, `tools/props_atlas.py`): swatch cells from SINNON tiles (orange,
  green, beige, black, screen, board, red: `sinnon/<name>/`, `sources.json`; the cream steel and the grey metal from
  the room's steel tile) and cells drawn by code (the perspex plot, the DISPLAY plates' lettering in Arial Bold, two
  typed forms in Courier, a keypad).
- **Materials:** `props` (the atlas), `screen` and `whiteboard` (plain: the code draws on them).

```
python assets/room/tools/props_atlas.py <absolute path of assets/room>
blender -b --factory-startup -P assets/room/tools/gen_ops_props.py -- <absolute path of assets/room>
blender -b --factory-startup -P assets/room/tools/render_props.py -- <absolute path of assets/room> <out dir>
```

# The operations room's baked bounce (P6)

The room is lit only by its three projectors; what lights it beyond their beams is the light their three bright areas
throw back (each screen's picture, the table's pool on the map). That bounce is baked once, in Blender Cycles, into one
lightmap over the meshes' UV2.

- **`bake/ops-room-scene.json`** (`tools/roomBakeExport.mjs`, from the running game: `window.__table.roomBake()`,
  `src/ui/room/roomBakeScene.ts`): the room as the game lays it out (world positions, UV2 alone in 0..1 a mesh) and the
  three bright areas' rectangles. The bake and the game share one layout: after the layout, a module or a prop
  changes, export and bake again.
- **`ops-room-bounce.png`** (2048, 8-bit, `tools/bake/roomBake.py`): R the left screen's bounce (none since the one screen, 2026-12-18: its tint stays off), G the middle
  screen's, B the table's; each bright area baked alone as a white one-sided emitter of unit radiance, every surface
  a mid-grey diffuse (0.5), eight bounces, 2,048 samples; the screens' fabric and slats baked but casting no shadow
  (they roll away), and every mesh baked on its file's UV2, not the game's mended one (roomLightmap.ts mendSlivers). A texel is its irradiance over its
  channel's scale, as its square root (more steps in the dark); its first row is UV2's v = 0.
- **`ops-room-bounce.json`**: each lightmapped mesh's region of the texture (by its name in the game: the shell, the
  still props, the map table and its bed, the screens' fabric and slats, the whiteboard's face) and the three scales.
- **In game** (`src/ui/room/roomLightmap.ts`, `roomLights.ts`): room = albedo × Σ channel × the bright area's tint now
  (`roomBounce.ts`: each projector's state and slide's colour; a projector off, its bounce gone). A mesh without a
  region (the doorway's grey box) keeps the point lights' fill.

```
node tools/roomBakeExport.mjs assets/room/bake/ops-room-scene.json          (under the heavy queue)
blender -b --factory-startup -P tools/bake/roomBake.py -- <absolute path of the repo> [samples] [size]
```

# The York round (the owner, 2026-12-18)

The room remade after the York operations room photo (the lead's notes, planning-room/york/): the map table turned a
quarter (src/ui/table/mapTurn.ts), the see-through plotting map on the north wall, the one big pull-down screen on the
east wall, cabinets with clipboards beside it, fluorescent troughs hung from the ceiling.

- **`york-map.png`** (4096 x 2560, `tools/paint_york_map.py`): 1985 Germany as York's backlit perspex map, from
  Natural Earth 1:10m (public domain; `sources.json`): dark blue, a white grid with sector codes, pale coast and
  country lines, the inner-German border bold (the state lines between a former GDR state and an FRG one), West
  Berlin west of the Wall (drawn by eye at this scale), no grease-pencil marks (the owner, 2026-12-19), amber lights at the game's places: four
  round Point Alpha / Geisa, one each at the Harz and Lübeck areas (`york-map-lights.json`).
- **New props** in `ops-props.glb` (`tools/gen_ops_props.py`; the atlas now 2048, its old cells unchanged, new cells
  wood, form_pink, form_white, diffuser): `cabinet`, `clipboards`, `fluorescent_trough` and its
  `fluorescent_trough_diffuser` (material `lamp`), `york_board` (frame, one pane, a wide right-hand stile for its phone, a ledge rail; no mullion, no transom) and
  `york_board_map` (material `yorkmap`, UV 0..1). The roller screen is now 2.2 x 1.9 m.
- **The bake**: four channels, RGBA (`tools/bake/roomBake.py`): R the map's glow, G the screen, B the table, A the
  troughs; the map's perspex and the troughs' covers are drawn unlit (roomLights.ts GLOW).

```
python assets/room/tools/paint_york_map.py <folder of the Natural Earth 10m files> <absolute path of assets/room>
python assets/room/tools/props_atlas.py <absolute path of assets/room>
blender -b --factory-startup -P assets/room/tools/gen_ops_props.py -- <absolute path of assets/room>
```
