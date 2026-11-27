# The map room's concrete

The chapter screen's bunker (src/ui/table/room.ts): the floor's and the walls' materials, 1024 px, seamless.

| file | made with |
|---|---|
| `floor_*` | SINNON texture, recipe `concrete`, seed 5, tile 4 m, macro 35, grime 25, detail 35 (asset a8vv3b4w, project strike-room) |
| `wall_*` | SINNON texture, recipe `concrete_cast`, seed 23, tile 2.5 m, macro 45, grime 35, detail 40 (asset audtbqrr, project strike-room) |

`*_orm.png`: the generator's ambient occlusion in red, its roughness in green, no metal (blue 0). `npm run pack:assets`
packs them to packed/room/*.ktx2 (colour and data ETC1S, normals UASTC).
