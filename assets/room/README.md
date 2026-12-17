# The map room's concrete

The chapter screen's bunker (src/ui/table/room.ts): the floor's and the walls' materials, 1024 px, seamless.

| file | made with |
|---|---|
| `floor_*` | SINNON texture, recipe `concrete`, seed 5, tile 4 m, macro 35, grime 25, detail 35 (asset a8vv3b4w, project strike-room) |
| `wall_*` | SINNON texture, recipe `concrete_cast`, seed 23, tile 2.5 m, macro 45, grime 35, detail 40 (asset audtbqrr, project strike-room) |

`*_orm.png`: the generator's ambient occlusion in red, its roughness in green, no metal (blue 0). `npm run pack:assets`
packs them to packed/room/*.ktx2 (colour and data ETC1S, normals UASTC).

# The operations room (P4: shell, bays, map table)

The ops-room main screen's room (the owner's decision of 2026-12-17; behind `?room=ops` until P11), made by us in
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
| `map_table` | steel legs and frame, a wooden rim 0.12 m round the map's well (2.7885 x 2.0735 m), a dark tub 0.45 m deep under the rim | the map's middle at the map's level; the floor 0.9 m under | 1,434 |
| `map_table_bed` | the well's floor; roomModules.ts `bedUnder` sets it just under the relief's lowest ground (its foot), so no low ground is covered | its top at its origin | 42 |

  Every steel, wood and dark-steel edge is rounded 4 mm (two segments): under one dim spot those edges are what read.
- **UV1:** the trim sheet's rows. **UV2 (`lightmap`):** each module alone in 0..1, no overlaps; roomModules.ts gives each
  placed piece its own cell of the lightmap for P6's bake.
- **`ops-room_{albedo,normal,orm}.png`:** the 2K trim sheet, rows top first: carpet 544 px, wall 544, steel 544, wood
  208, dark 208, each with 16 px of its own content wrapped at its top and bottom (no bleeding between rows). ORM:
  occlusion red, roughness green, no metal.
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
