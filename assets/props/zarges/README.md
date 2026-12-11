# Transport case (built here): the chapter screen's case

Video game prop: the olive-painted aluminium case, in the style of a Zarges box, that the strike game's opening drops
on the table under the projector's light and opens flat into the mission chooser (the owner's design, 2026-12-11): the
sand map lies in the open lid, the base holds the cut foam with the player's unit models, and the chapter's name is
stencilled on the lid's top. There is no downloaded model: `tools/gen_zarges.py` builds it in Blender, headless.

**How it was made:** the local SINNON generator was asked first (project `strike-case`, asset `atkjsp3a` v1,
`model3d`, realistic). Its parts split cleanly, but it came at 0.846 × 0.632 m, with one 512 px atlas for the whole case
(about 2 mm a texel, soft on a hero prop seen close), a brighter green than the paint asked for, and its handles named
the wrong way round. So the geometry and textures here are Blender's, by script, and SINNON's case was the reference for
the parts and their look (`sources.json`).

## The file

- **`zarges.glb`:**
  - real size in metres (the game scales it evenly to its map). **Native size:** the box 0.80 (X) × 0.60 (Z) over its
    corner caps, the base 0.30 deep, the lid 0.08 (0.38 shut, 0.40 to the runners' bolts); with the handles 0.83 long;
  - glTF +Y up, the latches' side toward +Z (the viewer), the hinge at the back (−Z), the root's origin at the middle of
    the floor; the corner caps' feet at y = 0 (the base's bottom panel 4 mm above them);
  - one root node, `zarges`, holding:

| Node | Parent | What | Moves |
|---|---|---|---|
| `base` | `zarges` | the open box: ribbed walls with two pressed beads, the rolled rim, the bottom; bare aluminium inside | |
| `base_fittings` | `base` | the eight cast corner caps of the base, the latches' plates and knuckle cheeks, the hinge's base knuckles and leaf, the handles' brackets | |
| `base_inner_floor` | `base` | the flat floor inside, 0.78 × 0.58 at y = 0.0045, facing +Y: where the foam goes | |
| `latch_1`, `latch_2`, `latch_3` | `base` | the clamp latches, left to right (x −0.25, 0, +0.25): a lever on its knuckle and a wire hook over the lid's keeper | about local X: 0 shut, **+1.9 rad** swung open, its top out toward +Z |
| `handle_l` (−X end), `handle_r` (+X end) | `base` | the folding bail handles with their grips | about local Z: 0 hanging; lifted level at **−PI/2** (`handle_l`) and **+PI/2** (`handle_r`) |
| `lid` | `zarges` | the shallow tray of the lid; **its origin on the hinge's axis** (0, 0.300, −0.304) | about local X: 0 shut, −PI/2 upright, **−PI open flat** behind the case |
| `lid_fittings` | `lid` | the lid's four corner caps, the latches' keepers, the hinge's lid knuckles and leaf, the runners' bolts | |
| `lid_inner_floor` | `lid` | the flat inside of the lid, 0.78 × 0.58, 4.5 mm under the lid's top: facing down shut, **up when open flat**: where the sand map goes | |
| `runner_1` (front), `runner_2` (back) | `lid` | the wooden runners along X on the lid's top, 0.74 × 0.046 × 0.020, their ends chamfered | |
| `lid_stencil_area` | `lid` | a flat quad on the lid's top between the runners, 0.66 × 0.30, 0.5 mm proud: where the game lays the stencilled chapter name | |

- **Open flat:** with `lid` at −PI the lid lies behind the case at the hinge's height, its inside up, 6 mm clear of the
  base; its runners' faces are then 0.20 above the floor (the game props or lowers it as it likes). Open the latches
  before the lid (shut, their hooks sit over the keepers).
- **UVs** (the dressed surfaces, each its own 0..1):
  - `base_inner_floor`: U along +X, V toward the back (−Z): upright seen from the front;
  - `lid_inner_floor`: U along +X, V away from the base when the lid is open flat (toward −Z then): upright seen from
    the front of the open case;
  - `lid_stencil_area`: U along +X, V toward the back: the lettering reads from the front of the shut case.
- **Triangles:** 9,654 in all (the fittings 5,088, the latches 468 each, the handles 384 each, the base 1,370, the lid 754, the runners 108 each), well under the 40k asked for a hero prop on one chapter screen.
- **Materials:**

| Material | On | Look | Textures |
|---|---|---|---|
| `paint` | `base`, `lid` (outside and the rims) | olive (#3c4326, mottled and a touch faded), worn to bare aluminium on the rims, the beads' crests, the edges and the corners, a few chips and scuffs, grime in the folds | `zarges_paint_albedo.png`, `zarges_paint_orm.png`, 2048 |
| `metal` | the fittings, latches, handles | cast and pressed aluminium, grimy in the corners | `zarges_metal_*.png`, 1024 |
| `wood` | the runners | weathered grey-brown wood, long grain along X, checks | `zarges_wood_*.png`, 512 |
| `stencil` | `lid_stencil_area` | the same olive, clean (no wear: the lettering goes on it) | `zarges_stencil_*.png`, 1024 × 512 |
| `alu_inner` | the bare inside walls | aluminium, no texture | none |
| `base_inner_floor`, `lid_inner_floor` | the inner floors | plain dark grey, no texture: the game dresses them | none |

  ORM: occlusion in red, roughness in green, metalness in blue (the bare metal in the paint's wear is metallic).
- **Packed:** `npm run pack:assets` writes `packed/props/zarges.glb` (all its maps ETC1S, no normal maps), **once the
  chapter screen's code names that path**: the pack drops any packed file no code loads (tools/packedNames.mjs). Until
  then, `node -e "import('./tools/bake/pack.ts').then(p => p.packModel(['assets/props/zarges/zarges.glb'], 'packed/props/zarges.glb', 'etc1s'))"`
  packs it alone.

## Making it again

```
blender -b --factory-startup --python assets/props/zarges/tools/gen_zarges.py -- <absolute path of assets/props/zarges> [--gpu]
blender -b --factory-startup --python assets/props/zarges/tools/render_zarges.py -- <absolute path of zarges.glb> <out folder>
```

Give Blender absolute paths. The generator writes the GLB and its eight PNGs (baked in Cycles from its own procedural
shaders; the wear follows a per-vertex `wear` weight the generator gives the rims, beads and corners, broken up by
noise seeded by position, so it comes out the same each time) and prints each node's triangles. The second renders the
turnaround pictures (closed, open flat, the lid's top, a latch) in Cycles, headless. Run both through the heavy queue.
