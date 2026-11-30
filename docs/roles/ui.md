# UI

Everything the player reads and touches, drawn in the three.js world: the map marks, the unit shelf, the wave board, the
stopwatch, the chapter table and the outer loop's screens.

## Owns

`src/ui/` (the shelf in `src/ui/shelf/`, the marks' logic in `order.ts`, `marks.ts`, `threatSign.ts` and
`columnMarks.ts`, the wave board in `waveSign.ts` and `waveFace.ts`, the stopwatch, `src/ui/table/` and `src/ui/outer/`),
the UI wiring in `src/game/app.ts`, and the UI shot tools (`tools/*Shots.mjs`). It shares `src/render/marks/`
(the marks layer) with Rendering: say who is editing it before you start.

## Skills

`threejs-fundamentals`, `-materials`, `-shaders` (TSL), `-animation`, `-interaction`, `-performance`, and
`merge-art-direction` for any generated art.

## How it works, and the traps

- **The marks layer** (`src/render/marks`): text through the MSDF atlas (`faces.ts`, `printOn`), terrain-shader
  marks and clamped geometry. An empty or wrong atlas region draws as solid black.
- **The overlay scene:** the stopwatch and the shelf draw in their own overlay scene, in front of the world.
  Nothing but near-miss debris goes in front of the watch's whole silhouette.
- **Warm-up** (`src/render/look/warmUp.ts`): every material is compiled behind the loading table (`compileAsync`
  for the colour, depth and shadow variants). A new material not warmed there spikes the battle's first frame.
  A nested glTF mesh needs its parent meshes shown while it is warmed (#274's fix). Measure with smoke:owner,
  the first-frame gate is 100 ms.
- **Shelf models:** a model can carry several LODs, each with the same node names. `getObjectByName` finds the
  first one, which may be a hidden LOD: pick the shown LOD's node. On the battery models (m102, m110) the bore
  points −z, so a positive `rotation.x` raises the barrel. Recoil: `barrel.position = recoilBack × recoilM × t`
  (the barrel's glTF extras).
- **Rules, not picture:** shelf states come from the rules (`src/rules/rearm.ts`: `rearmOf`, `storesShown`).
  The UI never decides a game outcome.

## Current state (2026-11-30)

- **The upgrade tree on the chapter table** (`ui/upgrade-tree`, the owner's pick of concept 4 "SHELF TREE"): a walnut
  lectern at the table's left, beside the funds' plate and above the shelf (`src/ui/table/treeStand.ts`, logic in
  `treeLook.ts`, tests in `tests/treeLook.test.ts`). It reads `ChapterModel.trees` (`treeViewOf` per tree,
  `outerModel.ts`); presses land on `data-lens="std:0|a:k|b:k|refit:0"` and `data-unit="<asset>"` hit areas; the first
  press picks, the second buys (`TableControls.buyTree`, `outerLoop.ts`). The rows come from the data (`stepsOf`), so
  the owner's two-nodes-a-path correction needs no UI change. The refit's price and restart are the rules' (Gameplay's
  #311); the board only shows `treeViewOf`'s `refit`. Shots: `node tools/tableShots.mjs <out> trees 0 WxH`,
  with made-up trees for every unit handed in through `window.__strikeTrees` (the game ships only the HOG's). Every
  mesh is built with the table, states change only colours and visibility (nothing new to warm).
- **Frames with the board** (`tableShots.mjs trees`, 300 frames twice, the 5080 headless, GPU waited): about 7 ms a
  frame without it, 7.5–8 ms with it. Worst frames over 16.6 ms show without the board too (17–24 ms); a ~80 ms frame
  some 5–10 s after the page opens shows in most runs with the board, and once with it hidden: the CPU profile puts the
  long frames in the world built behind the table (a garbage collection, `areaTreesInPieces`), the 80 ms one not on the
  CPU at all (a GPU wait). Not settled: for Rendering.
- **Next on the tree:** real node names and signs from Gameplay; the paint mark on the shelf models; the fielding
  price plate; the tree's own sounds (it uses `tile`, `buy`, `refused`).

## Earlier state (2026-11-29)

- **Done today:**
  - #274: the 3D wave board, and the warm-up's nested-mesh fix.
  - #291, the shelf motion: picked aircraft fly; launch off the bottom of the screen; return and settle on their
    stand; the guns aim and recoil; reload sits low and dim, with a click per round and, at full, a ring flash and
    the ready chime.
  - The call's marks all in the world (`ui/order-marks-in-world`): `order.ts` has no SVG left. `world(layer)` draws the
    calls' patterns and, while paused, the passes in the air (under the enemy's ghosts); `over(layer)`, called last in
    `app.ts` after the "!" sign, draws the countdown windows and tags, the cursor's ring and chip, our own units' warning
    rings, a guided weapon's target and launch. Shapes in `orderMarks.ts` (`placeWindow` is the pure side-picking).
    Tests read the marks through `tests/markRecorder.ts` (a recording layer) and `settled()` (mocks the clock so
    `appear` has finished). Trap: a window that has not begun to appear draws nothing, so a test must settle first.
    No new material: the marks layer's own pass draws them.
- **In flight:**
  - Removing the old SVG board (`waveEntry.ts`, `consoleBoard.ts`, and their fallback at `app.ts` ~711).
  - A helper agent is changing `order.ts` `holes()` (the box cut-outs around enemy markers) and the black squares
    by the "!".
- **Next:**
  - The reload's dim and low pose shows only when an aircraft returns empty. An aircraft returning with rounds
    left goes straight to ready, as the rules say. That pose is at `shelf.ts` ~302–332.
  - Shelf stands 7–8, which needs a rail relayout.
  - The world's paint and the pause's drain make the amber window and the green pass paler than the SVG drew them
    (the lane has the same). If the owner wants them stronger, that is the marks pass's colour handling
    (`markNode.ts`, shared with Rendering), not the shapes.
  - The overlay still draws the position's chip catch box and `threatSvg`; those are the last SVG marks.
