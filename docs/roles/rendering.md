# Rendering

The engine track: the world's picture, its terrain, houses, trees, units, effects, light and grading, and the frame
budget.

## Owns

`src/render/` (apart from the UI's marks logic; the marks layer `src/render/marks/` is shared with UI) and
`tools/bake/`. Performance and frame-time problems come here.

## Skills

All the `threejs-*` skills, chiefly `-performance`, `-shaders` (TSL), `-postprocessing`, `-lighting` and `-textures`.
This game is WebGPU (HOUSE-RULES 0).

## How it works, and the traps

- **Frame budget:** every frame under 16.6 ms on the RTX 5080, about 20 fps on the owner's laptop's integrated
  graphics, and the battle's first frame under 100 ms. Never quote a stress test's frame times as play.
- **Warm-up** (`src/render/look/warmUp.ts`): see [ui.md](ui.md). Every new material is warmed there.
- **Effects:** short world effects (flashes, puffs, dust rings, streaks) are drawn by `src/render/units/`
  (`booms.ts`, `gunFire.ts`, `flightFx.ts`). Keep them in the world, cheap, and on every quality rung.
- **Explosions** (`src/render/units/blast/`, drawn by `booms.ts` for every blast but a gun's): stateless GPU particles
  (`gpuFx.ts`: each particle worked out in the vertex shader from its blast's origin, start time and index; one draw
  per layer for all blasts), the layers in `blastLayers.ts`, the ground's scorch, light splat and flash in
  `blastGround.ts`. Three baked flipbook sheets (`assets/fx/*.png`, baked by `tools/fxBench.mjs bake`) are packed
  to `packed/fx/*.ktx2` (UASTC: their four channels are data) and loaded before the warm-up. A KTX2 isn't flipped on
  upload, so `frame()` reads `tex.flipY`. A layer that sends light to the glare sets `glowOf` (a WeakMap, not
  `userData`, which three would JSON-copy). The bench (`?fxbench=1`, `src/render/units/fxlab/bench.ts`) is dev only.
- **Glare** (`src/render/look/glare.ts`): the scene pass writes a third attachment, `glow` (only the effects' light;
  every other material writes 0 that covers by its alpha), bloomed by three's BloomNode and added before the grade.
  AgX greys bright orange to peach whatever the input (no linear colour comes out saturated orange through it), so
  the last pass gives back saturation where `glow` says fire. Only the full chain (rungs 0–2); the plain rungs have
  no glare and peachier fire.
- **Look:** the painted sand table. The battle's grading must match the chapter screen.
- **GTAO's normals** (`daylight.ts`, #300): the scene pass writes a second attachment, the normals GTAO reads, which
  three leaves unblended. Before #300, every transparent quad overwrote it across its whole square and left a pale
  square over the far water at rungs 0 and 1. Now an effect drawn without depth writes nothing there (`writesNormal`).
  A new effect material only needs `transparent: true, depthWrite: false`. Shots that judge GTAO must run at rung 0:
  rung 4, the shot tools' usual default, has no GTAO.
- **Device loss:** "Instance dropped in popErrorScope" is a known flake of the headless GPU check. Rerun once
  before you dig.
- **Tools on a local branch** (`sdg-table`, 1f94e1f, never pushed): `?logBuilds` (logs every pipeline built after
  Start) and a smoke start-profile. They're worth a tools-only PR when the next first-frame hunt needs them.

## Current state (2026-11-29)

- **The marks' colours** (`look/mark-colours`): the marks layer (`src/render/marks/markNode.ts`) is laid on the
  finished picture in dayPost's last pass, after the grade, TRAA, the mood (the pause's drain, the hit band), the
  tilt-shift and AgX, in the screen's own colours: `pipeline.outputColorTransform = false` and `renderOutput` called by
  `screen()` in daylight.ts. The overlay (watch, shelf) is tone-mapped with the world as before and stays in front: the
  marks' change weighed by `1 − overlay alpha`. Occlusion still reads the scene's depth (full chain: the TRAA-jittered
  depth; plain rungs: `plainDepth` at `lowScale`). No new material or pass: the same quad's shader, warmed by the
  warm-up's draws through the chain. Traps: the marks' old `paint` path (sat 1.4, display-like space) and the `keep`
  undrain in the shader are gone; `undrainSat/Gain` stay in markUniforms for the 3D wave board (app.ts). The marks are
  no longer blurred by the tilt-shift or darkened by the lamp's pool and the paused vignette: on purpose.
- **Landed:** #292, the shelf gun's firing (a muzzle flash, a stronger grey puff, a dust ring). Trap found there: three's
  GLTFLoader renames repeated node names (`turret`, `turret_1`, `turret_2`), and the near level, the one shown, gets
  the `_2` names, so a lookup by the plain name finds nothing. `partOf` in `shelf.ts` matches without the suffix.
  The shelf's propellers (`/^prop_\d$/`) may have the same trap; that's unchecked.
- **Landed:** #303, hurt enemy vehicles smoke and nearly dead ones burn (`src/render/units/hurtSmoke.ts`, drawn by
  `smoke.ts`). It reads the health share the rules give each `UnitPose`, with the cut points in `balance.json` (Gameplay's: 0.99, any hit smokes; 0.35, the second hit burns)
  `column.hurt` (`smokeBelow`, `burnBelow`). It reuses smoke.ts's puffs and glows, so there's no new material and
  nothing new to warm. A moving vehicle's puffs are laid behind it along its heading by its speed, so the stream
  trails it and never jumps. Shots: `node tools/hurtSmokeShots.mjs <out>`, using the test hook
  `__strike.hurtVehicles(shares)`.
- **Next:**
  - Marks PR 3 (the forecast loss by gun and missile, and the hit vignette).
  - The debris wiring for #154 (wreck parts).
- `look/start-frame` was closed: #274's fix made it unnecessary.
