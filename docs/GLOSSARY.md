# Glossary: the short names the strike video game allows on purpose

A name in `src/`, `tests/` and `tools/` is spelled out (`camera`, `geometry`, `material`, `index`, `random`), with its
unit at the end when it has one (`dtS`, `gapM`, `azimuthRad`, `fadeMs`, `heightPx`). The short names below are the
exceptions: each is the name the browser or three.js itself uses, so spelling it out would make the code read less like
the APIs it calls. A new one is added here, with its reason, in the PR that first needs it.

| Short name | Means | Why it stays short |
|---|---|---|
| `dpr` | the screen's device pixel ratio (`devicePixelRatio`) | the browser's own term; three's `renderer.setPixelRatio` takes it |
| `gfx` | the graphics settings and their panel (`tableGraphics`, `isLowGfx`) | the player-facing word on the G panel; one short noun used across the UI |
| `ctx` | a canvas's 2D context, or the page's `AudioContext` | the name every browser API example uses (`getContext('2d')`) |
| `uv` | a texture coordinate, and three's `uv` attribute | three's own attribute name |
| `id` | an identifier (a unit's, an asset's, a model's) | universal |
| `x`, `y`, `z` | coordinates in metres (the game's world: x east, z south, y up) | universal; the unit is the world's |
| `i`, `j`, `k`, `n` | loop counters and counts | universal |

## Spelled out (Wave 4 of the code review)

These were short in the picture's and the rules' code and are now written in full; don't bring them back:
`cam` → `camera`, `geo` → `geometry`, `mat` → `material`, `rnd` → `random`, `idx` → `index`, `col` → `column` or
`colour` (whichever it is), `pc` → `piece`, and their compounds (`ringMat` → `ringMaterial`). A new angle carries
`Rad` (`azimuthRad`, `elevationRad`).

Other short names still in the code (`pos`, `dir`, `len`, `rng`; the camera's `az`, `el` and `dist`, which the shot
tools write through `window.__strike.lookFrom`) are spelled out in their own PR or when their file is next touched,
not added here. `fx` and `fy` as a point's fractional cell are fine: they are a pair with `x` and `y`.
