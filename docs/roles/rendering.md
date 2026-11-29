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
- **In flight:** the near miss's wreck parts (#154's `packed/debris/wreck.glb`: plate, wheel, hatch), wired by
  `src/render/units/wreckParts.ts` into `debris.ts`'s near miss. The three are in the scene from the start, hidden, and
  lookView awaits them before the warm-up, so their one material is built behind the loading screen. The torn edges
  glow by the file's `_HOT` mask (three names it `_hot`) times a heat uniform that cools as the part flies. Near misses
  are on in the game now (`?nearmiss=0` turns them off). With no packed file, none is thrown.
  Shots: `node tools/nearMissShots.mjs <out>` pauses on the game's clock (wall-clock waits drifted: a shot outlasts the
  flight). The part flies to either side, so look at the whole frame, not a crop.
- **Next:**
  - Marks PR 3 (the forecast loss by gun and missile, and the hit vignette).
- `look/start-frame` was closed: #274's fix made it unnecessary.
