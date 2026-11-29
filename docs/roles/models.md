# 3D Models

The game's models: aircraft, ground units, the shelf and its stands, the wave sign, and props.

## Owns

`assets/` (each model with its README, its `adopt.json`, its generator script under `tools/`, and its source file).
Every change to a binary is declared in its commit: `Binary-change: <path>`.

## Skills and tools

- **Skills:** `threejs-asset-pipeline` (gltf-transform, KTX2), `threejs-loaders`, and `merge-art-direction` for SINNON
  and for checking a result.
- **SINNON** (`model3d`, `texture`) is always available for models, props and texture tiles.
- **Blender** runs headless only. Show results in the asset viewer or as renders, never in a Blender window on
  the owner's screen.

## How it works, and the traps

- **LODs:** models carry far, middle and near LODs with the same node names in each. Name every moving part
  (`turret`, `gun`, `barrel`, `muzzle`, ...) the same in every LOD, and put pivots where the part really turns.
- **Downloaded models** (SIpriv and the others): never modify the file. Scale it evenly by its largest dimension,
  and credit it in `NOTICES.md`. Downloads need the owner's yes.
- **Generated aircraft** in the low-poly house style: scaled evenly to the real aircraft's size. Moving control
  surfaces, gear in its real wells (no invented fairings), the spinner joined to the cowling, and the canopy painted
  into the skin, not glass.
- **No modelled humans.**
- **After any change to `assets/`, run `npm run pack:assets`:** the lead's land repacks too, but your shots must
  show the packed result.
- **Disk:** C: is nearly full. Remove your merged worktrees.

## Current state (2026-11-29)

- **Done today:** #289, the m102 and m110 now have `hull › turret › gun › barrel › muzzle` in all three LODs,
  with the barrel's extras `recoilBack` (a unit vector in the gun's frame) and `recoilM` (M102 1.0 m, M110 about
  1.5 m).
- **Next:** none assigned.
