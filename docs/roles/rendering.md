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

- **In flight:** the shelf gun's firing on the rules' event (a flash at `muzzle`, a stronger grey puff, a dust ring on
  the stand's base), building on UI's recoil and puff in `shelf.ts`. The owner chose the shelf only: there are no
  guns on the map.
- **Next:**
  - Marks PR 3 (the forecast loss by gun and missile, and the hit vignette).
  - The debris wiring for #154 (wreck parts).
- `look/start-frame` was closed: #274's fix made it unnecessary.
