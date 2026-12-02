# The Ecker dam's breach

A video game asset for DAM (the Harz). When the rules breach the Ecker dam, Rendering hides the standing `wall` node
of `ecker.glb` (#371) and plays this file in its place. The flood solver opens the same hole.

## The files

- **`ecker_breach.glb`:** the `wall` node cut into blocks round the old bed, as one skinned mesh `wall`. Bone
  `standing` holds the intact rest and each block has its own bone. One clip, `breach`, runs 20 s; its last frame is
  held.
- **`ecker_breach_far.glb`:** the same breach at about a third of the triangles (`far_lod.mjs`).
- **Material:** the wall's own, `eckerdam`. The uvs are the wall's, so it takes `ecker_albedo.png` as the standing
  wall does. The blocks follow the wall's own 8 m grid, so no textured face is cut anew.
- **Frame:** `ecker.glb`'s. The origin is the crest's middle at 559 m NN, with glTF +X east, +Y up, +Z south. It drops
  into the same root (`eckerdam`, placed by `damSites.ts`).

| File | Blocks | Triangles | Size |
|---|---|---|---|
| `ecker_breach` | 89 | 5,451 | 202 KB |
| `ecker_breach_far` | 86 bones | 1,787 | 162 KB |

## The breach

As Rendering's flood solver opens it:
- **Where:** centred on the old bed, the overflow bay's station s = +27.5 m from the crest's middle (east positive;
  `gen_ecker.py`'s `S_RIVER`).
- **Size:** 40 m wide at the crest, narrowing to 25 m at its floor, from the crest (559 m) down to 506 m NN.
- **Timing:** each block is held still until the breach reaches it, then joins Blender's rigid-body bake:
  - at 0 s, a 12 m notch through the crest;
  - by 8 s, the full depth;
  - by 20 s, the full width.
- **The lake:** a steady push from the upstream side at mid-depth carries the blocks out and downstream (median 23 m,
  at most 47 m). A second push high in the breach from 10 s keeps the late side blocks from wedging across the V. A
  few big blocks stay downstream, for the flood to carry.

`docs/shots/ecker-breach/breach.webp` shows it from downstream at 0, 8, 15 and 20 s.

## Making it again

```
blender -b --factory-startup -P assets/landmarks/ecker-dam-1985/tools/breach.py -- <ecker.glb> <out dir>
CLIP=breach node assets/destruction/house-collapse/tools/merge_anim.mjs <out dir>/collapse_breach.glb
node assets/destruction/house-collapse/tools/far_lod.mjs <out dir>/collapse_breach.glb
npx gltf-transform meshopt <each> <each> --level high
```
(`far_lod.mjs` is on #406; the push's strength is `PUSH`, 3e4 by default.)
