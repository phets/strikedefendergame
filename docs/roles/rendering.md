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
- **Warm-up** (`src/render/core/warmUp.ts`): see [ui.md](ui.md). Every new material is warmed there.
- **Effects:** short world effects (flashes, puffs, dust rings, streaks) are drawn by `src/render/units/`
  (`booms.ts`, `gunFire.ts`, `flightFx.ts`). Keep them in the world, cheap, and on every quality rung.
- **Explosions** (`src/render/units/explosions/`, drawn by `booms.ts` for every blast but a gun's): stateless GPU particles
  (`gpuFx.ts`: each particle worked out in the vertex shader from its blast's origin, start time and index; one draw
  per layer for all blasts), the layers in `blastLayers.ts`, the ground's scorch, light splat and flash in
  `blastGround.ts`. Three baked flipbook sheets (`assets/fx/*.png`, baked by `tools/fxBench.mjs bake`) are packed
  to `packed/fx/*.ktx2` (UASTC: their four channels are data) and loaded before the warm-up. A KTX2 isn't flipped on
  upload, so `frame()` reads `tex.flipY`. A layer that sends light to the glare sets `glowOf` (a WeakMap, not
  `userData`, which three would JSON-copy). The bench (`?fxbench=1`, `src/dev/fxlab/bench.ts`) is dev only;
  `&fxkind=bomb|light|gun|heavy` (FX_KIND for `tools/fxBench.mjs`) plays the PIG's stick, a 105 mm salvo, the HOG's
  burst or one 203 mm shell.
- **The explosions' look** (the owner, 2026-12-13, with six photos of real bomb impacts: "too many particles ... too
  much like fireworks"): a short, compact fireball low on the ground that dies within two seconds, dense dark smoke
  rolling up out of it that soon dominates, a tan dust skirt along the ground, a few dark chunks and a pale puff where
  each lands. No sparks, glittering streaks, embers, ground fires or radial bursts; a gun burst is dust and a flash.
  The fire's colour stops at a deep yellow-orange, never white (`FIRE_HOT`, `FIRE_MOST` in `blastLayers.ts`: the art
  director, 2026-12-13, after a bomb's fireball washed the close frames out; then a lobed orange, its crevices darker, after a
  capped ramp drew a smooth peach blob), dark billows drawn over it. 58 particles a
  blast (408 before). The strips: `docs/shots/real-explosions/`.
- **The dirt** (the owner, 2026-12-14: "the puffs of dirt are too obviously repetitions of the same sprite"): the
  skirt and the landing puffs draw clumps of the dirt atlas (`dirtAtlas.ts`: eight shapes, a lumpy cloud, a spray
  thrown along its card's x, a heap with clods and a torn sheet, two of each, drawn by code at load, no file; RG its
  slope, lit by the sun in the shader, B its grain, A its coverage). Each puff its own shape, turn, size, soil (dry and
  light to wet and dark), opacity, birth and life; most thrown along three spokes of each blast's own (`throwOf`),
  stretched along the throw (gpuFx.ts stretches a card along its own x, then turns it), the rest clustered round the
  foot; up to a quarter of a blast's left out, so the count varies. The chunks, and so their landing puffs, follow the
  same spokes. Same particle count as before.
  **Its flicker and its life** (the owner, 2026-12-15, mission 1: the puffs flicker, and last so long they read as
  sprites growing and drifting): the shape's number reaches the fragment through a perspective-correct varying, which
  is not exact; shape 4 came through as 3.9999998 on some frames and not others, read as row 0, column 3.99, past the
  atlas's edge, so a whole clump blinked out and back (TRAA, the soft fade and the shake ruled out one by one).
  `dirtTexel` now rounds it (`dirtCell`, pinned in `tests/blasts.test.ts`); **an integer through a varying is rounded
  before it picks anything.** Lives (`DIRT_LIFE`): the skirt 1.2–2.2 s (was 3.5–7.5), fading from 30 % of it, swelling
  in its first half second, no rise, a quarter of the wind's drift; the landing puffs 0.9–1.6 s (was 1.8–3.4).
  `node tools/fxBench.mjs seq <name> <out> [from] [n]` shoots n consecutive 60 fps frames with the game's frame loop held
  between them (so TRAA sees play's frames); `FX_QUERY` adds to the page's query (`notraa`).
- **The anti-aircraft's puffs** (the owner, 2026-12-14, "Yes, vary them"): the dust spurts along a gun's reach and its
  flak (`aaReach.ts`) are loose puffs marked `isShaped`, drawn by `smoke.ts` as one of the puff atlas's eight soft
  shapes (`smokeAtlas.ts`, drawn by code at load, noise helpers shared with the dirt's in `atlasNoise.ts`), its shape,
  turn and stretch (area kept) from its seed, its coverage SHAPED_GAIN over the texel's (the shapes cover two thirds
  of what the round did). The spurts come in clumps along the edge (`CLUMP`: rounds pulled toward their group's
  middle along the sweep), each its own life; the flak its own size, density, life and shade. A cue (the reach's
  edge, a limiting rule shown in the world): every spurt still on the edge, as many as before
  (`tests/aaReach.test.ts`). Every other smoke puff is still the soft round.
- **Glare** (`src/render/look/glare.ts`): the scene pass writes a third attachment, `glow` (only the effects' light;
  every other material writes 0 that covers by its alpha), bloomed by three's BloomNode and added before the grade.
  AgX greys bright orange to peach whatever the input (no linear colour comes out saturated orange through it), so
  the last pass gives back saturation where `glow` says fire. Only the full chain (rungs 0–2); the plain rungs have
  no glare and peachier fire.
- **Look:** the painted sand table. The battle's grading must match the chapter screen.
- **GTAO's normals** (`postChain.ts`, #300): the scene pass writes a second attachment, the normals GTAO reads, which
  three leaves unblended. Before #300, every transparent quad overwrote it across its whole square and left a pale
  square over the far water at rungs 0 and 1. Now an effect drawn without depth writes nothing there (`writesNormal`).
  A new effect material only needs `transparent: true, depthWrite: false`. Shots that judge GTAO must run at rung 0:
  rung 4, the shot tools' usual default, has no GTAO.
- **The far trees' stand-ins show their tree from the camera's elevation** (`look/tree-upright`; the owner, 2026-12-21:
  "trees ... change orientation as the camera changes inclination"): a stand-in is a quad turned full to the camera
  (forest.ts, G1), its up the world's up as the camera sees it. With one picture from the side, a far tree seen from
  above lay on the ground at its whole height, its trunk pointing away from the spot under the camera, and swung as the
  camera tilted. Now each tree is pictured from five elevations (`standInFrames.ts`, one texture, the frames stacked),
  the two either side of the camera's blended; the frames are chosen in the vertex stage and handed on whole. The
  shadow pass still uses the level frame. Pinned in `tests/render/standInFrames.test.ts`; shots:
  `node tools/treeTiltShots.mjs <look file> <out>` (`TILT_HOLD="e,n,h"` holds the camera and tilts it).
- **Device loss:** "Instance dropped in popErrorScope" is a known flake of the headless GPU check. Rerun once
  before you dig.
- **The profiling scene** (`profile-1`; the owner, 2026-12-10: "A dedicated mission with lots and lots of units and
  action should be set up for profiling"). The playable missions are about to change a lot, so **frame-time work
  measures this one fixed scene, not them.**
  - **What it is:** `src/missions/profile/m1.json`, a trial chapter of its own (`profile`, not in `outer.json`: off the
    sand table, no stars, no pay, never saved, no outcome), opened only by `?mission=profile-1`. Geisa's fields east of
    the town, the wood beyond: a front of six stretches with 12 enemy tanks and 9 of ours on each and 10 anti-aircraft
    vehicles with the enemy's line; columns of 12 on four roads at once every 40 s; our platoons every 40 s. About 190
    vehicles at the start, 250 by 45 s, 300 by 90 s (wrecks stay), against 82 for the busiest mission a player has
    left alone.
  - **It plays itself** (`src/game/profileDirector.ts`): the mission's `profiling.calls` are made by the game's time
    through the rules' own `orderStrike` (the HOG, PIG, VIPER and BUFF on the columns' leads, the HEAVY on the enemy's
    line), and `profiling.camera` is the camera's path by the game's time.
    No dice of its own, no wall clock: every run is the same battle from the same places
    (`tests/profileMission.test.ts` pins the state's hash over two runs). The frames are not the same frames: how many
    are drawn in a second of the game depends on the machine.
  - **The tool:** `node tools/lookGame.mjs` (the build), then through the heavy queue
    `node tools/profileMission.mjs [--size 1920x1080] [--runs 1] [--seconds 60] [--settle 10] [--preset N] [--out <prefix>] [--no-gpu]`.
    Headless on the GPU, uncapped. A run: 10 s of the game to settle, then 60 s timed (the view's frame log); it prints
    the median, p95, p99 and worst frame, the frames over 16.6 ms, the vehicles and the draw calls, then the GPU's mean
    from one more load with the renderer's timestamps on, and writes `<prefix>-<size>.json` and a picture a run. One
    run with its GPU load is about 3.5 minutes: one heavy-queue job a run.
  - **A stress scene, never play.** Its numbers say whether a change made the picture cheaper or dearer. Never quote
    them as a player's frame time, and never hold them against the 16.6 ms budget (that is for play).
  - **Its first figures** (the tower's RTX 5080, 1920x1080 at DPR 1, the full look, headless and uncapped, main
    711b5444, 2026-12-10; a stress scene, never play), two runs: median 6.2 and 6.0 ms, p95 8.9 and 8.8, p99 13.1 and
    12.1, worst 112 and 114 (the same game time both runs, 36 s; then 67 and 79 ms at 35.5 s, and 37 to 39 ms at 45.1 and 54.6 s in both: something built
    inside a frame, not yet looked into), 31 and 33 frames over 16.6 ms of about 9,200; 192 to 248 vehicles, about 350
    draw calls (most 554); the GPU's timestamps 2.3 ms mean. The picture: `docs/shots/profile-mission/`.
  - **Traps:** the GPU's figure is the timestamps' (they miss most of the world pass's shading, see G5 below: use it
    to compare, not as the frame's cost); a type's vehicles past 400 are not drawn (`lookUnits.ts MAX_UNITS`; the T-72s
    reach it after about 4 minutes, so keep a run inside the first 3); compare runs on one machine with nothing else
    on the card; change the mission's data and every earlier figure is void (say so in the PR that does).
- **A table's box is a rectangle** (`src/area/patchBox.ts`; the owner's big Geisa table of 2026-12-10): the code reads
  every box as `x0, y0, w, h` and every grid as `nx, ny` (`patchOf` in `patchGround.ts` for the page, `patchBox` for
  the bake and the tests). A square table's `patch.json` still gives `size` and one `n` a grid, so its files do not
  change; a rectangle's gives `w, h` and `nx, ny`. Never write `box.size` again: a data map's uv is `(east - x0) / w,
  (north - y0) / h`. The marks' layer (`src/render/marks/`) stays a square round the table (`marksSquare` in
  `lookScene.ts`: the longer side and 2 km each way). Trap: a bake helper's `n` is its cells a row; its rows are `ny`.
- **Tools on a local branch** (`sdg-table`, 1f94e1f, never pushed): `?logBuilds` (logs every pipeline built after
  Start) and a smoke start-profile. They're worth a tools-only PR when the next first-frame hunt needs them.

## The ops room live (layouts changed while the owner watches)

The owner's decision (2026-12-18): the ops room's layouts are iterated in a live, real-time-lit view that shows a
change within seconds. The bake runs only once he approves a layout.

- **The page:** `http://localhost:5199/look/game.html?opening=off&room=ops&live=1`, on the tower (`room=ops` is the
  default since 2026-12-20 and may be left out; `live=1` adds only the hot rebuild, the camera following the layout and
  the readout's key, `isLiveRoom`). It is served by the
  dev server in the worktree `C:/Users/fabio/Documents/sdg-live` (branch `art/ops-room-live` or its successor).
  - Start it: `node tools/roomLive.mjs start [port]`. It runs detached, with no window, and outlives the shell that
    started it. Its PID is in `live-server.pid` and its output in `live-server.log`, both at the checkout's root.
  - Stop it: `node tools/roomLive.mjs stop`. Check it: `node tools/roomLive.mjs status`.
- **The layout is data:** `src/ui/room/opsLayout.json` is the one place a layout is changed (`opsLayout.ts` types it).
  It holds the walls and bays, the screen, the see-through map, the phones, the doorway, the cabinets, the troughs, the
  desk and what is on it, the chairs, the gallery's camera, and the live light's levels.
  - Measures are metres and degrees. Floor places are from the map's middle (x east, z south). A wall's things give
    `along` it (the north wall: x; the east wall: z), so they move with their wall. The desk's things are from the desk
    and turn with it.
  - `opsRoom.ts` (`propSpots`, `buildOpsBox`, `galleryShot`) reads only from it.
- **The one-line change:** `node tools/roomLayout.mjs <path> <value>`. For example:
  - `cabinets.0.along +0.5` moves the first cabinet 0.5 m south;
  - `walls.east -0.3` moves the east wall and its screen and cabinets;
  - `camera.fov 48` sets the camera's field of view;
  - `desk.x =-0.4` sets a negative value;
  - `show` prints the layout.

  Editing the file by hand works too. The open page rebuilds the room in place (Vite's hot update, `opsLayout.ts`
  `onOpsLayout`, `room.ts` `liveRebuild`). The camera jumps to the layout's gallery shot and the page keeps its state,
  with no reload. The rebuild takes a few tens of milliseconds after the save.
- **The live light** (`roomLiveLights.ts`; since 2026-12-19 the bake's bounce is laid under it on the live page and the
  game alike, so the two pages light the room the same) was first built with no lightmap, to hold wherever things move:
  - each trough's cover is a RectAreaLight (WebGPU, LTC tables set once). `liveLight.trough.shadowed` of its light is a
    spot straight down instead, with a 512 shadow map, so the table, desk and chairs stand on the floor;
  - the see-through map's perspex is an area light facing the room;
  - a hemisphere fill stands in for the bake's bounce (`sky` lights what faces up, `ground` what faces down);
  - the screen's and the table's projectors are as baked, and their stand-in bounce points are scaled by `bounce`;
  - the levels sit in the JSON and were set against the baked York shot (`planning-room/york/live/`).
- **Cost:** a hidden key, the backquote (`` ` ``), toggles a small readout in the corner (`roomLiveDev.ts`). It shows a
  frame's start to the GPU's finish (mean, worst) and the pace. On the 5080 at 1920 × 1080 a frame takes about 3 ms,
  live and baked alike.
- **Checks:** run `node tools/roomLiveShots.mjs <out> [origin]` under the heavy queue against the running server. It
  takes the baked and live shots, measures both, moves a cabinet 0.5 m, times the rebuild, and moves it back.
  `... <out> <origin> shot <name>` takes the live shot alone, for tuning.
- **Only on approval, the bake:** bake once the owner approves a layout. Until then, the baked (non-live) page lights
  a moved layout with a stale lightmap, so set `BAKE_FITS_ROOM` false (`roomLightmap.ts`) in a PR that moves the
  layout. Then follow assets/room/README.md:
  - `node tools/roomBakeExport.mjs assets/room/bake/ops-room-scene.json` (under the heavy queue);
  - `blender -b --factory-startup -P tools/bake/roomBake.py -- <repo> [samples] [size]`;
  - `npm run pack:assets`;
  - set `BAKE_FITS_ROOM` true again;
  - the commit names the bounce PNG (`Binary-change:`).

  The still props' order in `propSpots` is their lightmap cell. Adding or removing a cabinet or trough changes the
  cells and needs a new bake.

## Current state (2026-12-20): the ops room is the main screen

The owner (2026-12-20): "The main screen room can go into main and become the game's main screen." The whole ops-room
stack (`art/ops-room-*`, #725 to #736) goes to main with it (branch `art/ops-room-mainscreen`).

- **The default:** `src/ui/room/mainRoom.ts` `roomAsked`: a page with no `room` flag (and `?room=ops`, still read) opens
  the operations room; only `?room=table` brings back the old sand table in its Zarges case. `isOpsRoom` (opsRoom.ts)
  and `isLiveRoom` (opsLayout.ts) read it; `tests/render/mainRoom.test.ts` pins it.
- **What `live=1` still does** (and nothing else: the light, the bake, haze, TRAA, reflections and the room's life are
  the same with and without it): the room rebuilt at each save of `opsLayout.json` (`room.ts` `liveRebuild`), the gallery's camera
  jumping to each new layout's shot (`tableScreen.ts` `liveDev`), the frame-time readout on the backquote
  (`roomLiveDev.ts`). It now works without `room=ops` too, never with `room=table`.
- **The sand table kept** behind `?room=table`: the ops room still builds the Zarges case's layout (the map lies where
  the open lid holds it, `mapHolder`), so the case's code stays either way. What could go later, once nothing needs
  the old screen: the Formica top, the case's drop and lid in the opening (`tableOpening.ts`'s non-ops branch), the
  fog and the hemisphere fill in `room.ts`, `TABLE_AO` in `tableChain.ts`, the title shot (`titleShot`).
- **The checks** (smoke, smoke:owner) now walk the ops room, since they open the page with no flag.
- **Trap:** the shot tools that pass `?room=ops` still work; a tool meant for the old table must now say `room=table`.
- **Tools:** `tools/mainScreenShots.mjs <out> [WxH] [query]` walks the built file with no flags (the opening, the
  room, every menu sheet, GRAPHICS with TRAA and REFLECTIONS pressed, a pick, the battle, the result's MAP, back);
  `tools/mainScreenFrames.mjs <out> [WxH] [query]` times every frame by phase (`PROFILE=1`: the opening's CPU profile).
- **Frames (2026-12-20, the 5080 headless, 1920x1080, vsync):** the room at rest paced 16.67 ms with no frame missed,
  its CPU 3.5 ms a frame (worst 7; the old table 3.0, worst 5). The battle's first 0.3 s drops a frame or two (30 ms;
  the old table 24 ms) and the hand-over about 117 ms (100), once. **Left open:** the opening stalls behind the loading
  sheet, ~14.8 s of slow frames in all (the old table 13.4 s), the worst 2.3 s: the world's warm-up
  (`worldLayer.ts` `warm`, `warmInSlices`), its node materials built on the main thread inside each slice's draw. The
  same on both screens; smoke:owner reports it ungated (`IS_LATE_GATED`).

## Current state (2026-12-20): the load's work off the page's thread

- **The owner, 2026-12-20:** "We definitely need to do this, even before it becomes a desktop app" (the load's work
  in workers). `tools/loadProfile.mjs <out> [WxH] [query]` profiles a cold start to gameReady, headless on the GPU,
  vsync on. It records a 1 ms CPU profile charged by module (`LOAD_MODE=dev`: the vite server, every module named) and
  by the library at the top, a trace of every thread, the long tasks, and when each world stage is first seen.
  Breakdown of 2026-12-20 (built file, 5080): the battle's load starts on the title's still frame (~19.9 s). The world is
  ready at ~38 s and gameReady at ~48.7 s, so the load is ~29 s. The page thread is busy 21 s and idle 24 s; when it is
  idle, the GPU process's compilers are working (async already). KTX2 and meshopt already decode in workers. The largest
  main-thread items: the briefings' canvas painting (~4 s), three's node building in the warm-ups (~2.7 s), the woods'
  trees (~2 s), the felt stroke (~1.6 s) and GC (1.3 to 1.9 s).
- **The load workers** (`src/render/core/workerPool.ts`, `jobs.ts`, `jobWorker.ts`, `?worker&inline` so the one-file
  page needs no file): `hardwareConcurrency / 2` workers (1 to 4), made on the first job. A job is a pure function of
  plain data (`JOBS`), its result's buffers transferred back. With no worker, or one that failed, `offThread` rejects
  and the caller runs its own old path, so the result is the same to the bit (`tests/render/areaTreesJob.test.ts`).
  First job: the woods' trees (`areaTreesJob`: the road corridors and `areaTreesInPieces`), worked out while the
  slopes' shade and the canopy hull are built on the page (woodsPart.ts). Second: the marks' woods footprints
  (`treeCoversJob`: woodsCover and crownsCover), started by `markLayer.startWoods` as soon as the trees are made
  (`WorldContext.treesMade`) and taken by `setWoods` for those very trees; the trees go over copied.
  Third: the blasts' dirt atlas (`dirtAtlasJob`), its pure texels split out of dirtAtlas.ts into dirtPixels.ts (no
  three: `tests/render/jobsThreeFree.test.ts` refuses any job whose imports reach three, which would put the renderer
  into every worker's inlined copy). The felt's fields (`feltOn`) are left to the UI lane's briefings worker: every
  caller is the briefings' or the slides' canvas painting.
  The trees' job starts at the world's very start (`world/woodsAhead.ts` `startWoodsAhead`, called first thing in
  `prepareLookWorld`), from the place's own files, so it runs beside the ground's build; the woods take it
  (`takeWoodsAhead`) only for that very place and play box, else make their own (`window.__look.treesAhead` says which;
  `tools/loadProfile.mjs` prints it).
  Fourth and fifth (`perf/houses-worker`): the houses' shapes (`houseShapes`: the patch's and the far villages', in two workers side by side,
  asked by `createVillage` through `ShapesElsewhere` once the trim sheet is read, while its textures load) and the props'
  places (`propPlan`, asked as soon as the drives and hedges are known; fields.bin and plots.bin go over transferred).
  Their closures are rebuilt in the worker from plain data: `heightsAt.ts` (the patch's surface, now lookScene's
  `bilinear`, and `farHeight`, moved out of farGround.ts with three's lerp and smoothstep written out) and
  `villageSite.ts` (`roadEdgeOf`, `houseEdgeOf`, `cellOf`; the outlines packed with `packRings`, since a ring is a view
  into the whole buildings.bin that a message would copy once a ring). Bit-identical on Geisa's files
  (`tests/render/villageJobs.test.ts`, against the old closures written out).
- **One warm-up walk for both chains** (`perf/warm-walk`): the world built behind the table was walked twice, first
  through the battle's chain (lookView.ts `warmBehind`), then, only once that had ended, through the table's
  (worldLayer.ts `warm`), and the table's pipelines were compiled with the page idle: 5.6 s from the world ready to
  its lay-in, the last 3 s of it one long compile alone. The two walks cannot run at once (each hides and shows the
  meshes), and the table's draws must be made with the world on the table: `setOnTable(true)` changes the node graphs
  (no fog, the static sun's light), so a battle-state draw would build the wrong variants. Now, at the start only
  (`isStarting`), the table lends its draw to the world's walk (`src/render/core/tableWarm.ts`, `joinTableWarm` /
  `tableWarmOf`; worldLayer.ts `joinedWalk`): each batch is drawn through the battle's chain, then the world is put on
  the table, the batch drawn through the table's chain, and the world put back, every object's `visible` restored, in
  the same task. The woods' bands are chosen for the table's camera once before the walk (not per batch: a choice can
  remake the band meshes), so the meshes walked are those the table draws. The table draws only what it shows
  (`setOnTable` hides the battle's own things), not the units it never draws. The lay-in then draws the table's own
  two frames only. Anywhere else (a map switch, a world laid in, `?noWorld`) the table walks it itself, as before.
  Figures (built file, 5080, vsync, `tools/loadProfile.mjs`, 2 runs each, on main 5b91d39f, before #745 and #746): the load, from the world's start to the
  game ready, 22.1/22.0 s before, 17.4/16.8 s after; from the world ready to the game ready, 5.65/5.65 s before,
  0.07/0.07 s after; the page only waiting on the GPU (half seconds under 25 % busy) over the load, 3.0/2.5 s before,
  0.5/1.5 s after. The world's own walk takes about 0.6 s longer (6.8 to 7.4 s). smoke:owner's worst early frame is
  unchanged within its noise (7 runs each, interleaved: median 20 ms before, 21 after). Merged with #745 and #746 (the
  briefings and the dirt in workers): the load 14.7 s, the world ready to the game ready 66 ms, worst early frame 20 ms. No picture changed
  (`docs/shots/warm-walk/`, before left, after right). The profiler (`tailOf`): the trace laid on the page's clock by
  its long tasks, the game ready as first seen by a frame (read after the trace stops, it came 4 to 5 s late), the
  trace's buffer 2 GB (Chrome's default dropped the load's last 4 s).
- **Next, biggest first:** with the tail gone, the world's build is the load's path: what is left of it on the page
  (three's node building in the warm-up, the relief paint, the woods cover, acetate and grain; network.json's parse,
  6 MB, for the props' roads). Starting slices stay `START_SLICE_MS` 1 s (the owner, 2026-12-20: keep them), so the
  load's long tasks are by design.

## Current state (2026-12-18)

- **The ops room's UNITS sheet** (`art/ops-room-p9`, `?room=ops` only, P9 of the build plan, the owner's answer 1 of
  2026-12-17). UNITS on the left screen's list (escMenu `units`, only in the ops room: `tableFrames.ts`) brings the
  roster's sheet down on the middle screen (`src/ui/board/unitsLayout.ts`). It shows two columns of four: the names and
  prices lettered (typed was unreadable from the gallery), what each unit does typed under its name, a tick once owned,
  the price struck through while too dear, FUNDS and BACK at the foot. A press or Enter on a name calls the tray's own
  `buy` (`tableInput.ts`, now returned; `tableUnits.ts`), so the rule is `buyOffer`. The ops room lays no offer hit
  buttons (`chapterTable.ts`), because its tray is not in the scene. Trap: `isFigure` paints in the typed figures' font,
  so lettered figures leave it off. The top band of the middle screen reads fainter than the rest (the same on the
  upgrade sheet), so the head line is light and FUNDS sits at the foot. Shots: `node tools/roomUnitsShots.mjs <out>`,
  in `docs/shots/ops-room-p9/`.
- **The ops room's opening** (`art/ops-room-p7`, `?room=ops` only, P7 of the build plan). There is no case drop. The room
  starts black and the left screen's projector clicks on at 0.15 s on the opening's clock. FEZ GAMES, the title and the
  loading sheet follow on that screen, which stays down throughout. Once the loaded sheet is pulled off, the table's
  projector clicks on and the map lies in its pool. The middle screen stays rolled up with its projector off. The lamps
  are pure numbers: `openingTimeline.ts` `LAMPS`, `lampAt` (a flash, a dip, full in 0.3 s), and `OpeningState.lamps`.
  They change intensities and uniforms only (`whiteboard.ts power`, `room.ts tableLamp`, the motes' `lamp`), so no
  pipeline is built again. Each projector's bounce follows its state. Each switch is heard as `strike:lamp` with the
  recorded `unlock-switch` click, but only once a press has started the sound. Shots:
  `node tools/opsOpeningShots.mjs <out>`, which takes one cold frame every 0.5 s into a contact sheet;
  `SHOTS=0` gives the timing only. The shots are in `docs/shots/ops-room-p7/`.
- **The ops room's screens and light** (`art/ops-room-p1p2`, `?room=ops` only, P1 and P2 of the build plan, the
  owner's rule of 2026-12-17: only three overhead projectors light the room, the rest is their bounce). The wall-screen
  slides now stand on the room's two pull-down screens in world space (`whiteboard.ts` `BoardMount.world`,
  `src/ui/room/roomScreens.ts`): the left screen always shows the ESC list, and the middle one rolls down with what the
  list opens or a mission's briefing (`escMenu.ts` docked mode, `sheet`). At rest it is rolled up and dark. A world
  board's presses are taken over its words only, so the table stays live. Light (`src/ui/room/roomLights.ts`): the
  table lamp's picture is a plain rectangle over the map (`createProjector(..., isSquare)`) and is in no room material's
  `lightsNode`, so its pool never reaches the floor. Each screen has a spot with the cut-corner frame and a halo for
  spill, no shadow. The bounce stand-in (`roomBounce.ts`, P3) is three point lights (in front of each screen, over the
  map), each coloured by its slide's average and gone when its projector is off. The room's own lights are kept out of
  the scene, so the relief and the world are lit by the lamp alone. The hemisphere fill and the fog are gone in the room.
- **Why the orange chair read red and the wood salmon:** three's AgX toe crushes a dark colour's weaker channels (the
  orange chair in the bounce came out (32, 1, 0)). The table grade's 1.2 saturation and per-channel contrast push the
  same way. The wood was salmon because the lamp's pool lit the dark brown rim at full strength. Fix: in the ops room
  the chain tone-maps itself (`tableChain.ts roomToned`, `pipeline.outputColorTransform = false`). Surfaces marked as
  the room's (`relief.ts ROOM_MARK` in the albedo alpha) keep their own hue at AgX's luminance, going over to AgX's
  colour in the highlights. The relief, the world and the screens' faces are tone-mapped as before (on the faces, kept
  hue turned the lens's colour split into cyan and red letters). The lamp's rectangle now stops at the map's edge.
  Frame time on the 5080 at 1920 × 1080: about 3.1 ms a frame (CPU plus GPU wait, `__table.frames(120)`; no
  timestamps headless). Shots: `node tools/roomShots.mjs <out> <prefix>`, `docs/shots/ops-room-p1p2/`.
- **Traps:** a light in a material's `lightsNode` but not in the scene needs its matrices set by hand (they are set
  once: the room's lights never move). A file's material must be made a node material before it is given lights (the
  renderer's own conversion drops `lightsNode`: `roomLights.ts asNodeMaterial`).

## Current state (2026-12-17)

- **No slope-scaled depth bias on the ground's layers** (`look/tank-under-road`; the owner, 2026-12-20: "a tank becomes
  hidden under a road as I zoom out"). Cause: the far roads (farGround.ts `farRoadsInPieces`, factor −6, units −12) and
  the far ground (−2/−4) overlap the patch's outer 260 m (`BLEND`), where the columns drive; a slope-scaled bias
  (`polygonOffsetFactor`) moves a surface toward the eye by a multiple of one pixel's depth span, which grows with the
  distance and the flatness of the view: about 3.6 m at 1000 m and 0.75 rad, so a tank there sank into the road from
  450 m out and was gone by 1000 m. Now `src/render/ground/groundBias.ts`: every layer laid on the ground (far ground,
  far roads, drives, the border strip, rubble, the vehicles' blob shadows) takes `biasTowardEye(material, steps)`, a
  constant bias in depth-buffer steps (`GROUND_BIAS`; one step is distance² / near × 2^-24 m, `biasMetres`: 3 cm at
  1000 m, 12 cm at 2000), and its height over the ground is geometric. The far roads on the patch lie
  `ROAD_LIFT_ON_PATCH` (10 cm) over the higher of the patch's surface and the far ground's drawn triangles
  (`farRoadHeight`), not ROAD_LIFT's 35 cm. The far ground's nodes on the patch are raised by the most the patch's
  surface stands over their triangles (`patchNodeHeight`, sampled every 3 m, cached per grid and surface): without the
  slope bias the 30 m triangles' sag showed the patch through as hard-edged pale blobs in the overlap. The battle camera's near plane is `BATTLE_NEAR` there (the bias's metres
  scale with 1 / near: raising near is the next lever if a layer ever fights). Pinned by
  `tests/render/groundBias.test.ts`. Shots: `node tools/roadZoomShots.mjs <look file> <out> [mission] [n]` (crops round
  the first road vehicles at `DISTS`). **Left:** the effects' ground layers (blastGround's scorch and splat, booms'
  disc and ring, smoke's shadow, farRivers) still carry a slope factor; they are brief or off the patch.

- **The air defence's reach as projector lines, its fire subtle** (`look/air-defence-reach-lines`; the owner, 2026-12-17:
  the AAA's reach a yellow line, the SAM's a purple one, the AAA still firing but in short realistic bursts).
  `src/ui/reachLines.ts` draws a ring of thrown ink in the one pen at the rules' range (`AaSpec.range`; the rules' reach
  is a plain circle, `air.ts reaches`) round every anti-aircraft vehicle running (zsu234, sa9, nest), every mission,
  from `battleMarks.ts`. Inks: gun `255,155,0`, missile `200,30,255` (the marks' AAA amber `255,170,40` and SAM violet
  `190,110,255`, deepened and saturated). The look is the owner's pick of the art
  director's concept I (2026-12-17; a Morse version came before it): round each unit a 22 m ring hatched on its inner
  side (`UNIT_RING`: hatches at 45 degrees, all leaning one way, 4.5 m deep, about 8 m apart, `hatchesOf`), and at its
  reach one solid line with a light shading just inside it as the front's zones have (`WASH`: bands ending at the line,
  about 0.15 at it, fading over some 30 m, a 0.02 tint over the inside). Every stroke the same: the pen close up, 2 px
  on the screen at the camera's target farther off (`lineWidth`, steps of the square root of 2 with hysteresis). The
  strokes are inked `solid` (shape flag 2048, `SOLID_FELT` 0.78 in markNode.ts): the felt's breaks made the small ring a
  string of beads. Thrown strokes given in `metres` have their colours parted no more than a pen's (a rainbow barcode
  otherwise). Trap: over a wood the 22 m ring lands on the crowns, as all projected ink does, so seen from the side it
  breaks up at the forest's edge. The yellow is a highlighter's ink
  (`Ink.bright`, shape flag 1024, `run.most` in markNode.ts): held to INK_MOST (0.42) a yellow came out olive; it may
  let through INK_BRIGHT (0.5), still only a multiply (no channel over 1, never lighter). `aaReach.ts` is now `aaFire.ts`: no
  sweep, no reach-edge spurts, no flak necklace, no SA-9 ranging shots; a gun at rest fires 0.5-1.1 s bursts in 60 % of
  9 s slots (tracer climbing 29-60 degrees, burning out at 0.6 of its reach), a muzzle flicker and a little gun smoke; a
  gun firing at an aircraft flashes at the muzzle and leaves flak hanging round that aircraft (kept frame to frame).
  `?aafire=0` (was `?reach=0`) leaves the fire out. The front's filled red/blue zones are not reach circles (each side's
  held ground, the front's rule) and stay. Shots: `node tools/reachLineShots.mjs <look file> <out>`; hook `aaPlaces()`.
  Traps: a felt line's yellow on yellow-green meadows reads only by the blue it takes away; at wide zoom the one pen is
  under a px and every line (front, reach) is faint, by the owner's one-pen rule.

## Current state (2026-11-30)

- **The try-out link loads in 20 s, not 50** (`look/link-load-time`, 2026-12-17; the laptop's ~60 s cold `?mission=`
  load). The link's warm-up (`lookView.ts warmLink`) is now the table's: the start's settings only, drawn off the screen
  through the battle's chain, a slice a frame in the start's slices (`warmInSlices` `isStart`: the link's page is not
  "starting"), its pipelines made by the GPU's compiler in the background; the staged collapses' bakes built in the same
  slices (no more `warmUp(scene)` of everything shown for them alone: 16.7 s on the 3070). The other sun's (SHADOWS
  ONCE) is no longer built behind the loading screen (25.6 s on the 3070) but in the battle's pauses (`warmAside`): the
  graphics are on the ESC menu, which pauses, so a press finds them built or waits for the rest in the pause. Not in
  play: its slices' new materials held frames up to 123 ms on the 5080. Tower, cold, spaced: link 48 to 52 s on main,
  20.4 to 26.5 s after; the table path unchanged (30 to 31 s). Still: the link's check reads {2, 1}, the post chain's
  SSR blur and AO quads made again after the warm-up (one more frame of the check). `tools/groundPaint.mjs`: `s` in
  `--presses` turns SHADOWS ONCE, `--pauseS` makes the presses in a pause, slow frames (in play and in all) counted.

- **The battle starts whole** (`look/battle-pipeline-ready`, 2026-12-17; the laptop's diagnosis: through the try-out
  link about 2 cold runs in 3 drew the ground as haze for the battle's first 6 to 7 s). three r187 passes over a draw
  whose pipeline the GPU's compiler is still making (`isReady`), and the battle's frames ask for theirs in the
  background (`collectingPipelines`), so a pipeline the warm-up missed or built for other shader code left its mesh out
  until it was made. On the tower 1 cold link run in 7 did it (its warm-up built 292 pipelines instead of ~380); every
  run also drew the first ~200 ms without the post chain's reflections and occlusion (their nodes built again for the
  battle's first frame). Now one check for every path, `core/drawReady.ts untilDrawable`: the battle's frame is drawn
  into its own target (`lookView.ts probeWith`) and every pipeline it lacks waited for, again, until a frame passes over
  nothing. It ends the warm-up behind the table (the world's last progress tick only then) and the link's (the loading
  screen stays), and comes before a change of settings is put in (`setWarmed`, `report.readyLive`). A safety net in
  `draw`: while the picture is held (the start, a change of settings; never live play otherwise) a frame that passed
  over a draw is not shown and the battle's clock waits (`View.isWhole`, battleLoop.ts). Nothing is timed. The shown
  frames that passed over a draw are logged in `window.__look.unready`; `tools/groundPaint.mjs` samples cold starts
  (link or table, `--presses` for presets) through the heavy queue.
  - Found with it: a press to preset 1 or 4 left the ground white ~2 s. The ground's material put in by the preset
    (`groundBake.ts setGround`) got the shadow casters' alpha test only from the view's 120-frame sweep, its shader
    changed then and was built again in play. Now each material put in is given it at once (`steadyCaster`).
  - The link's warm-up now also builds the staged collapses' bakes (`collapses.warmParts`, as the table's `warmLater`
    does): their pipelines were made by the battle's own hidden warm-up ~3 s into play.
  - Still held at the start (behind the loading screen or the table's hand-over frame, 80 to 140 ms on the 5080): the
    first draw builds again the post chain's reflections and occlusion, the cross-fade's copy, the projector's dust and
    the overlay's quads, which the probe (drawn as it stands, before the first draw's fit and layers) does not reach.

- **The vehicles' drawn turns** (2026-12-15, the owner's mission-1 review: the tanks turned corners by snapping to the
  next leg's heading). The snapshot (`src/game/battleSnapshot.ts`) hands the picture a drawn heading from
  `src/game/drawnHeading.ts`: a road vehicle's hull along the chord from 0.6 drawn lengths behind it on its route to 0.6
  ahead (it starts turning before a bend and ends after it), then every vehicle (both sides, the front's tanks too)
  eased toward that at most 90°/s tracked, 140°/s wheeled, by the battle's clock (paused, nothing turns; a jump of the
  clock past 0.5 s sets it). The rules' place is untouched; the turret's aim is kept against the drawn hull.
  `tests/drawnHeading.test.ts`. Pictures: `node tools/turnShots.mjs <out.png> --file <built game>` (the page's frames
  held and stepped at 60 fps, a crop round a vehicle taking a corner; `window.__strike.bendAhead`, `vehicleNow`).

- **The aim's preview by dead reckoning** (2026-12-15, the owner's mission-1 playtest: 24 fps aiming the B-52 late in
  geisa-hold). The cost was the rules' forecast, not the picture: `forecastPass` ran a copy of the battle to the pass's
  end (some 2,000 steps for a B-52, every step the whole front) and `forecastFriendly` two copies to the hits (up to
  6,000 steps), again for every new drawing, so every frame the pointer moved: 43 ms a frame early, 158 ms late
  (`tools/aimProfile.mjs`, 1920x1080, built game). The page now uses `src/game/aimForecast.ts` (units on straight
  lines at their velocities, `memos.velocities`, the prediction marks' own); the rules' forecast stays for the bots and
  tests. After: 5.1 / 4.3 ms median, p95 8.0 / 7.7, worst 16.1 / 16.6, GPU 2.7 / 2.1 ms. `tools/aimProfile.mjs` is the
  check for a held aim; it runs the battle on at x4 with a battery picked.
- **The opening camera's reach** (the owner, 2026-12-15, mission 1: BORDER opened at 3.3 km, past the wheel's 2 km, and
  the first zoom jumped in). The battle camera's distances are one constant, `BATTLE_REACH` (`src/ui/camera.ts`), read by
  the look's limits (`src/lookMain.ts`) and by `src/game/opening.ts`, which holds every opening (the table's dive target
  too) inside it; a mission's `look.camera.dist` past 2 km is a test failure (`tests/opening.test.ts`), not a silent clamp.
- **The projector's light** (`render/projector-light`; the owner, 2026-12-14: "the battle view with the terrain lit
  just by the projector's light", "At the mission selection screen the whole map fits in the projector's beam. It
  should continue to do so in the battle view", "Yes, build switch"). OPTIONS' LIGHTING, SUN (the default) or
  PROJECTOR (`src/ui/projectorLight.ts`, kept with the settings; `?light=projector` or `?light=sun` holds it for a
  page), switched live. `src/render/look/projectorLamp.ts`: the chooser's beam (`room.ts chooserBeam`, in map widths)
  over the relief's cut the table handed the world (`setOnTable`), the light's picture worked out in the shader. The
  sun and the static sun carry a colour node `mix(day, beam, on)` at all times, so the switch is uniforms only: while
  on, the sun shines from the lens onto the view's middle (its cascades throw the projector's shadows, as sharp as
  the sun's), and the hemisphere, the sky and the depth haze (`depthHaze.ts HAZE_SHARE`) are off; the watch and the
  shelf are toned to the dark room (`stopwatchModel.ts lightWatchBy`, `shelfScene.ts lightShelfBy`). No light and no
  shadow map added. Traps: the colour node is a node, never a `Fn` (as a `Fn` the cascaded sun gave no light in a
  battle built behind the table); its uniforms are in the render's group (in an object's own, materials built behind
  the table kept the values they were built with). Shots: `node tools/projectorLightShots.mjs <out>`.
- **Projected ink on treetops, roofs and decks** (`render/ink-on-canopy`, #686; the owner, 2026-12-14: ink must "fall
  on treetops and roofs at full strength, like a real projector, instead of fading out under them"; the art director's
  review the same day). The ground's marks and the front's zones (`markNode.ts marksOver`, `frontZones.ts`) are read on
  the first surface the projector's light meets, thrown straight down, at full strength:
  - **closed woods:** one canopy `CROWN_M` (14 m) over the land wherever the pixel's ray meets that lid inside the woods'
    footprint (`woodsCover.ts`: the drawn trees' crowns stamped on a 5 m grid, blurred twice about 10 m each way, a
    close and an open in one, woods under 6,000 m² left out, grown a cell to take in its edge's crowns), cut at 0.5: one
    clean curve, never leaf by leaf; the lid's crossing found from where the pixel's ray meets the bare land, one place
    for a leaf and the gap beside it (from each one's own point they landed metres apart and an edge crown came out
    mottled in and out of the canopy);
  - **roofs** of any height (`roofsCover`: the village's roof tops baked on a 3 m grid over the table; a point over a
    top by more than 1.5 m is a crown over it, not the roof) and flat
    surfaces under `DECK_M` (6 m: a deck, a vehicle's top): their own plane, the ink as strong as the light falling on
    it (a wall takes none: the surface's facing from the four corner samples);
  - **leaves** of lone crowns and hedgerows (a point over the land under a drawn crown, `crownsCover` on the roofs'
    grid, off any building): never a plane of their own; the land's ink is drawn through them as if they were not
    there, a vital mark faint and dashed, as before. Tried and dropped: no ink on a leaf (a crown came out mottled,
    its gaps inked and its leaves not) and a crown's shadow left uninked (its round hole read as a torn lane from an
    angle).
  Tries dropped: each leaf's own point (specks), a lid following the crowns' sides (streaks), a lid at every tall
  surface (chevrons torn at a wood's edge, ink on leaf cards). A screen mark held to a point is faint only behind a hill
  (the anchors' test: what the depth sees there is within GROUND_OVER of the land). busyMinute on geisa-hold (5080,
  1080p, two runs each): main median 4.7 and 4.7 ms, p95 7.7 and 8.8; this 5.0 and 5.0, p95 8.1 and 8.1. Shots:
  `docs/shots/ink-on-canopy/` (`tools/inkCanopyShots.mjs`).
- **The Ulster at Geisa and its three bridges** (`world/river-bridges`; the owner, 2026-12-13: the terrain along the river
  "breaks and does strange things", the bridges "need to actually look like bridges over a river"). Found by
  `tools/riverShots.mjs` (survey every 175 m, play zoom and close, a top-down strip; `bridges`; `worst`, the spots in
  `tools/riverSpots.json`): the river was paint on the 4 m mesh along the map's coarse line (straight reaches, sharp
  kinks, the paint sliding up the banks, pale foam rims like canal walls), cut where the old table's 25 m channel was
  kept as water areas (`keep`: seams where line and area met, ghost bank lines beside it in the town and north),
  hidden under riverside crowns in the woods, and every bridge road paint over water.
  - **The bake** (`tools/bake/riverCourse.ts`, from `patch.ts` for a table's patch): each river a course, its corners
    rounded (at most 4 m off the map's line: the rules' river stays the map's), a point every 4 m with its water level
    (1.5 m under the lower bank, smoothed over 60 m, a least-squares fit that never rises downstream), its channel
    carved (bed 0.9 m under, banks never under the water); patch.json `rivers`. The water areas within 30 m of a course
    are land; trees are kept 4.5 m off the water. Everything else is baked exactly as before (byte-identical away from
    the river: fields, plots, weights, edges.bin, the trees' random stream). Rebuilt with the repo's tools:
    `tableRaw.ts` then `patch.ts` (the Overpass cache, `strike-bake-cache/pointalpha`).
  - **The water** (`src/render/ground/riverWater.ts`, world part `riverPart.ts`): a ribbon at the course's level, its
    edges 1.8 m under the banks, drawn with `waterLook.ts`'s water (the shore's foam narrowed to the waterline), streaks drifting
    downstream; the reflections' mask. The ground's painted water stays under it.
  - **The bridges** (`src/render/bridges/`): geometry built once, three materials, no textures. A road the map marks a
    bridge that crosses a course (`riverPart.ts`): the town's (r16103, within 700 m of the old town) red sandstone with
    parapets, the south's (r5594) and the B278's south-west of Borsch (r15558, ULSTER's bridge to take, on the detailed
    patch since it grew north on 2026-12-14) concrete beam bridges with galvanised railings, as a federal road's over a small
    river was built in the 1960s and 70s; the front's crossings made for the game that cross a course
    (`crossingBridges.ts`: none in a Geisa mission since 2026-12-14, the rules' bridge from the battle's start) an engineers'
    panel bridge in place of the pontoons, its approaches painted on. A deck spans bank to bank at the road's level,
    abutments and wing walls at the water's edges, a pier where the opening passes 16 m. Their decks are ridden
    (`look.deckAt`, with the pontoons' in `heightAt`); the road paint under them is cut (`hardEdges.ts paintWorldRoad`,
    a layer kept under the battle's `paintRoad`). Not destructible: no Geisa mission names a bridge in `bridges`; one
    that does needs 3D Models' bakes (`bridgeSpans.ts`).
  - **The art director's round** (2026-12-14, crops in the notes' `art-direction/river-bridges/`): the town bridge is
    red Main sandstone coursed by the world's position (`stoneBridge.ts`: blocks 1.15 by 0.48 m, each its own dull
    brown-red, thin darker joints) with two low segmental arches cut through its elevation (one under 9 m of opening),
    a pier with cutwaters, a coping and a string course, wing walls stepping down into the bank; the water under every
    deck darkened, its sky cut and no reflection there, a quarter within 14 m (`riverWater.ts waterUnder`: up to 8 decks
    in one uniform array); a deck's end where the bank has done rising and the road paint's cut inside it, the
    carriageway in the roads' own paint (`PAINT[4]` in the painted look); no village prop within 2.5 m of the water
    (`villagePart.ts`); the bank trees moved out onto the bank instead of removed; the carved banks painted damp with
    reed tufts (`hardEdges.ts`, `riverBanks`: only where the patch has courses). Trap: `merged` used to mirror the
    parts across (z negated), which turned every face inside out; the bridges' faces now wind the right way.
  - **Frame cost** (`tools/busyMinute.mjs`, geisa-hold, 1920x1080, the 5080, the built look file, main and this
    alternated): the clean runs alike, median 4.7 ms and p95 7.7 ms each, draws 209 against 205; the runs where another
    session was on the card spiked on both (worst 111 and 101 ms, main once 414 ms). Every build's worst frame of a
    clean run falls in its first 7 s (43 to 55 ms, main's too): the start, not the river. After the art director's
    round (main 3f2ad399 against this, the card shared): median 4.9 against 5.0 ms, p95 10.4 against 11.5, draws 214
    against 210; a second pair had another browser on the card (both over 16.6 ms at p95), void. Not measured on a
    970-class card: the river and bridges add some 4 to 9 draws, about 10,000 triangles and a second shading of the
    river's own pixels, estimated well under 0.5 ms there.
  - **The Ulster south of Geisa** (`look/ulster-south`; the owner, 2026-12-15, a battle-view shot drawn on: the river
    "stops short" in the south and the south bridge is missing). Two causes, neither in the data (water.json's Ulster
    line and network.json's r5594, `bridge`, already run through; the bake's course and bridge stood there):
    - **The far ground hid the water** inside the patch's outer 260 m (`farGround.ts`): its 30 m triangles, laid on the
      patch's surface a hair over it, span the 10 m carved channel at the banks' height, so from about 230 m in from
      the south edge the water and the bridge's river were under the far paint. Now a far node on the patch within
      `RIVER_CUT` (45 m) of a course's water is left out, faded in by `RIVER_KEEP` (75 m): `farKeepAt`, the `aKeep`
      attribute on the opacity. The patch's own ground, its carved water and the bridge show there.
    - **The river ended at the patch's edge** (the box stops 64 m past the south bridge, on purpose: the village to the
      south-west stays whole off the table). Now the area's river lines go on past the box on the far ground
      (`farRivers.ts`, built by `farPart.ts` where the patch has courses): every 4 m, from 4 m inside the edge to the
      far ground's reach, a ribbon of the river's own water (`riverWater.ts riverMaterial`), flat across, offset toward
      the eye as the far roads are. Its level (`setFarLevels`): the lowest of the far ground's drawn triangles
      (`farSurface`) under its middle and banks, never rising downstream unless that puts it more than 1.5 m under the
      ground, eased over 90 m onto the patch's own water at the edge. Laid on the 30 m triangles as they are, it climbed
      2 m in 10 m and read as a blue wall. The far ground's nodes within 45 m of it are sunk 0.4 m under it
      (`floorOf`, `farGroundInPieces`' `floorAt`). The area's trees past the patch stay off it (`woodsPart.ts`: the
      rivers as lanes, 4 m past the water). The rules already read the whole line and the bridge (`tests/southBridge.test.ts`
      pins SOUTH BRIDGE's crossing there). Shots: the notes' `m1-review/` folder, `ulster-south-*`.

- **The lens's chromatic aberration on the ink** (the owner, 2026-12-12: he missed the old neon lines' colour fringes).
  Each channel's ink shadow lands a little apart: red out from the lens's axis (the marks' square's middle,
  `LENS_AXIS`), blue in, `projector.ts lensShift`: 0.0025 m a metre from the axis, reckoned from at least 1.2 km, at most
  1.3 px. It is held to the ground and taken across each shape's line as a px parting (`thrownInk(d, parting, ...)`,
  markNode's plain strokes and fills, frontZones, projectedRing). The marks still only darken: one rim of a line holds
  back only red, the other only blue. The slides do the same in the lamp's light (`src/ui/table/projector.ts
  SLIDE_ABERRATION`): two more reads of the slide. profile-1 (main f7a35bc1 and this, one run each): median 7.2 and
  7.1 ms, p95 10.5 and 9.2, GPU mean 2.52 and 2.54 ms.
- **Felt-tip ink** (the owner, 2026-12-11: the zone lines looked like neon; "drawn with a felt tip pen on an acetate
  slide and projected ... they filter light and can only make it darker"). Every projected mark is ink now, never light:
  the ground's marks and the front's zones (`src/render/marks/markNode.ts`, `frontZones.ts`) multiply the picture by
  the ink's colour (`feltTip.ts inkOn`; a colour paler than luminance 0.42 is darkened to it, `inkOf`/`inkRgb`); the
  finding rings blend `dst × (1 − src)` (`projectedRing.ts`: their instance colour is the ink's hold, `inkHold`; a zero
  leaves the normals and the glare's light alone); the shelf's timer inks the foam (`foamBed.ts`); the drop's field
  only darkens. The stroke: one 128² tiling grain (`feltGrain.ts`: R streaks along, G breaks, B swell), read on the GPU
  in the ground's metres in two octaves faded by the pixel's footprint (no crawl, no sparkle; two reads where a stroke
  covers), and on the CPU for the slides (`src/ui/table/feltStroke.ts`: the way a stroke runs from its coverage's
  tensor, density scaled in optical density, hue kept); the lid's hatch has its own sums (the lamp reads two textures
  at most). profile-1 (5080, main 4f2b44b5 and this, one run each): median 6.2 and 6.2 ms, p95 8.7 and 8.4, p99 11.5
  and 11.1, GPU mean 2.53 and 2.50 ms. Painting the slides costs about 1.5 s more behind the olive screen.
- **Geisa's big table** (`patch-geisa-wide`, the owner's choices of 2026-12-10: one big table, a rectangle, with the
  eastern part of Rasdorf). **x -3260 to 1900, y -5456 to -2400**: 5.16 by 3.06 km, 15.8 km², 2,237 buildings, 1,297
  fields, 97,600 trees of its own; 101 MB of files (11.4 MB gzipped), committed as every table's are. Its edges: west
  just behind the stream on Rasdorf's west side (the village's own edge; no line through Rasdorf is free of houses, so
  the stream is the break: the 70-odd houses west of it are the far ground's), north 976 m past the camp at Point Alpha (grown 476 m on 2026-12-14 to take in the B278's bridge over the Ulster
  south-west of Borsch, r15558, ULSTER's bridge to take, with 300 m of its road past it: the far ground's roads
  overlap a patch 260 m in from its edge, `farGround.ts BLEND`, and the bridge stands clear of them; the border kit's course grown
  with it from the Kolonnenweg's next way, OSM 32016599). **The far roads in the painted look** (2026-12-14, the owner:
  the B278 turned from the patch's white to a dark ribbon near Borsch): every far road and track takes the patch's own
  white paint (`PAINTED_ROAD`) and the patch's paint widths by class (`PATCH_ROAD_WIDTH`, as tools/bake/patchFields.ts
  ROAD_WIDTH), so a road runs over a patch edge in one paint and width; `?look=today` keeps the dark far roads. **No tree
  within 35 m of a river bridge's line, nor 70 m along its road** (`patch.ts offTheBridges`), so a bridge reads over
  its river,
  east the first table's, south 64 m past the Ulster bridge (614, -5392) and no further (the village south-west of it
  starts at y -5472 and would be cut). The first table, `patch-geisa`, stays for the old missions; a mission names its
  table (`"patch"` in its file, src/game/places.ts).
  - **How it is baked.** Geisa's first table came from a dump of the old game's tiles that no longer exists.
    `tools/bake/tableRaw.ts` makes a dump of the same shape for any box over a baked area package: roads, water lines
    and buildings from the package itself (so the picture stands where the rules do), the land cover every 2 m from
    OpenStreetMap (Overpass, cached outside the repository, `strike-bake-cache/pointalpha`) over the package's 30 m
    classes, the package's woods always kept (the rules hide a unit in them). Config:
    `tools/bake/areas/pointalpha-1985.tables.json`: `west` (a table the 1985 line crosses is farmed each side's own way,
    `patchSides.ts`: strips west, collective fields east), `open` (the camp's clearing), `keep` (inside the first
    table's box the land cover is that table's own, read back from its `weights.bin` and `edges2.bin`: Geisa's woods,
    meadows and farmland as approved), `notBuilt` (buildings that did not stand in 1985: the memorial's house of 2003
    on the road cut, the area's building 32302; left out of the dump, of the picture, `areaSpecials.ts`, and of the
    table's `structures.json`). Then `node tools/bake/tableRaw.ts <config> <cache> <raw.json>`,
    `node tools/bake/patch.ts <raw.json> areas/pointalpha-1985 areas/pointalpha-1985/patch-geisa-wide patch-geisa-wide`
    (seconds) and `npx vite-node tools/bake/structures.ts pointalpha-1985`.
  - **What a bigger table needed.** The marks' heights (a square layer 9.2 km a side: 1,024 a side there, a height
    every 9 m; `markLayer.ts`), the props' cap by the table's ground (`propPlan.ts`), the once-drawn sun shadow of the
    laptop's rungs fitted to a rectangle as the sun sees it, at a square table's 0.7 m a texel, up to 8,192 texels a
    side (`staticSun.ts`; a square's map is as it was).
  - **Measured** (`tools/reliefShots.mjs pointalpha-1985/patch-geisa-wide <out> [WxH]`, the look's full-area page, no
    battle; headless on the tower's RTX 5080, uncapped, two runs; views `PLACE_VIEWS['pointalpha-1985']`):
    2.0 to 4.8 ms of GPU a frame at 1920 x 1080 and 3.3 to 9.7 ms at 2560 x 1440 over its ten views (the page's thread 1.7
    to 4.1 ms); the first table over Geisa, the same cameras, 2.2 to 2.7 ms at 1080p. Page memory 1,110 MB against 950,
    buffers 463 MB against 388; the one-file page 186 MB against 173; the world built behind the sand table in 37.1 s
    against 35.3 (`tools/worldBehind.mjs`).
    The profiling mission on its own table is unchanged (median 6.4 ms, p95 8.9 at 1080p, as main's 6.4 and 8.7; 6.6
    and 9.3 at 1440p). A trial of the same battle laid on the big table (the mission's file given the table's name for
    the run, not committed): median 6.3 ms, p95 8.6 and 8.7 at 1080p (two runs), 6.6 and 9.4 at 1440p, 5.9 and 8.0 at
    preset 2 (the once-drawn shadows); one earlier 1080p run had frames of up to 1.2 s, not seen again in three runs
    after it (the shared machine, or a first load: watch for it when the first mission is on the table). **Not
    measured:** the laptop.
  - **The page's build needs more memory with it.** `vite build` holds every area's files as data URLs in one chunk:
    with this table's 81 MB the areas are 317 MB and node's default 4 GB heap ran out, so `npm run build` runs vite
    with `--max-old-space-size=8192` (package.json). The plain one-file page is 482 MB against 368; the look's page
    (`tools/lookGame.mjs`, an area a payload) built as before. The next big table will want the areas out of that chunk.
  - **Still open.** `houses.json` (the building places: the enemy's nests) is the area's one list, its places named by their index
    (`h<k>`): adding the new table's houses renames every old mission's places and gives them places off their table,
    so it is not rebuilt here (Gameplay: places by table, as `structures.json`, then `tools/bake/houses.ts`). The camp at
    Point Alpha is drawn as the map's farm buildings in a clearing (a 1985 camp is a Models item); the rules' grid has
    wood there. The fence along `border.json` is not drawn. The far ground's roads beyond any table's edge are darker
    than the table's own. The fields' table is a texture one row wide: at most 8,191 fields.

- **DAM's dam: its wear, breach and flood** (`gameplay/dam-flood-2`, #506 with the rules; the owner's approval of
  2026-12-02). `src/render/flood/` is one battle layer, `flood`. It runs after the explosions, because its particles
  use the time `setFxFrame` sets. The snapshot carries `Snapshot.dam` (`DamPose`): the rules' crest, `damage` (that is
  `damDamage / hp`), `breach`, and the flood's table (the same object every frame). The drawn dam is `areaSpecials.ts`
  `dam`. For patch-eckerdam, its crest is fitted to the steep face of the bank in the survey's heights (they hold the
  wall as a bank), and its footprint is the one the solver cut.
  - `damFace.ts`: a coursed granite ashlar wall laid over the bank, with parapets and copings each side of its road.
    The road stands 3.3 m over the lake, and the valley face folds onto the bank's foot.
    - The wear grows with `damage`, round the heavy hits (the snapshot's marks within 30 m of the crest): cracks from
      the first wear, spalling from 0.4, seeping from 0.7.
    - The gap is discarded from the point nearest the hit, opening at `WIDEN` (9 m/s) along the crest's middle stretch.
    - **A stand-in: 3D Models still owe the modelled crest and its breach.** The closed #371/#372 and
      `models/ecker-breach` were made for the old landmark's crest.
  - `floodGrid.ts` and `floodWater.ts`: the rules' own table, with no solver frames shipped.
    - It is laid as a grid at the cells' corners, each vertex with its four cells.
    - The vertex shader works out the surface from `floodSince`: the highest wet cell's bed plus its depth (`depthAt`'s
      curve). The shore sits under the ground.
    - Each cell's front is a surge for 7 s: 1.2 m plus 0.4 of the water behind it, up to 7 m. That is the wall of water.
    - The water is dark where it is deep, white where it is fast or at the front, and reflects the sky where it is calm.
      The gap gets a white cascade over the bank.
  - `lakeDrain.ts`: the lake is the ground's own water, so its fall is drawn as wet mud bared along the shore, with
    streaks drawn toward the gap.
    - The fall comes from the flood table's water standing in the valley, plus the outflow the solver gives (2.03 M m3
      by 600 s), taken over the solver's estimated bed.
    - Its table is built 4 seconds of flood a frame, from the first frame with a dam.
  - `floodDebris.ts`: 110 logs, trunks and planks. Each path is worked out once along the water's run; each frame
    lays every piece on the water's surface.
  - `src/render/trees/swept.ts`: a swept field read the way the scorch is read. Every tree's material tears its crown
    away in clumps and muddies its trunk, cell by cell, as the front passes in deep water.
  - `floodSpray.ts`: stateless GPU particles: mist round the break, spray along the gap, the crest's masonry, and brown
    spray at the front.
  - **The frames (the owner's ask of 2026-12-08: every frame under 16.6 ms during the sweep).** The 50–300 ms frames
    were pipelines built inside a frame, logged by `PROFILE=1 tools/floodShots.mjs`. They came from the houses the flood
    brings down: the staged bakes' pieces, plain and mirrored, drawn for the first time.
    - Two fixes:
      - `collapseWarm.ts warmStaged` stands every staged bake (plain, mirrored, settled) under the ground in the
        battle's opening;
      - `lookView.ts` draws the battle's frames through `collectingPipelines`, as the table's do. A pipeline still
        unbuilt is built in the background and its object is left out until then.
    - Now (1366x768, the 5080, in play):
      - the flood's worst frame is 28.6 ms, and 8 of 749 frames are over 16.6 ms (before: 127–305 ms);
      - the breach's worst frame is 24.4 ms;
      - with the flood drawn and hidden by turns, the medians are within noise.
    - Paused, with shadows drawn every frame:
      - preset 0: 11.7–13.2 ms median (worst 14.4);
      - preset 5: 4.7–5.7 ms.
    - The frames still over 16.6 ms are several houses' collapses starting together: three's matrix walk over their
      skinned pieces.
  - **Not done:**
    - the lake's own surface stays at its old level (the band shows the fall);
    - houses are hit by the rules (they fall as staged collapses), with no water marks of their own.
- **Buildings beyond the patch that join the battle** (BORDER's farm, area B, 2026-12-14): structures.json's rows
  outside the patch's box are drawn with the patch's houses, not the far villages (villagePart.ts `joinedBeyond`,
  village.ts `footprintsOf`, footprintsAround's `skip`), on `farHeight` (the patch's own heights on the patch), so their
  stages and collapses play as any house's; the marks' roofs are set over the patch's box grown to take them in.

- **C3's measures made to agree** (`look/c3-measure-hold`, 2026-12-07, the lead's report from the laptop: two of its
  three `cpuCut.mjs` runs read the shelf at 0, and `cpuCut` paced preset 5 at 10–11 ms against `presetProfile`'s 16).
  The shelf draws only when something on it changes, so a run's shelf cost hung on the battle's moment: `cpuCut.mjs` now
  holds it drawing every frame (`__strike.holdShelfDrawing`, a busy wave's case; `SHELF=natural` for the battle's own).
  Held, parts 1 and 2 against neither: preset 5 main thread 4.57 → 3.88 ms (−15 %), pace 4.1 → 3.3; preset 0 −12 %. The
  tools' gap was the renderer's timestamps: `presetGpu.mjs` (so `presetProfile.mjs`) asked for `?gputime`, and the
  timestamps cost frame time themselves (the DAM wave at 1080p: preset 5 4.5 ms with them, 3.9 without; the full look 9.4
  against 7.6). They are now off unless `GPUTIME=1`, in both tools: judge a preset's frame without them. `SHADOWS=1` in
  `cpuCut.mjs` marks the shadow maps changed every frame, as `presetGpu.mjs` does (in play the units move them anyway).
- **C3 part 2, the shelf's models merged** (`look/c3-part2`, the lead's start of 2026-12-07). Each unit's desk model on
  the shelf (a B-52 30 meshes, an F-111 23) drawn with its still meshes merged a material under its near detail
  (shelf.ts `mergeModel`, stillMerge.ts `stillMeshesOf`): all but its moving parts (propellers and rotors, a gun's
  turret and barrel) and its stores, leaves only (a smoke point hangs under some meshes). Done once a model, for the
  pool's behind the table before their warm-up. **Trap:** the files' attributes are quantized and some pieces lack a
  `uv`: `mergeGeometries` failed on them and the shelf never loaded, the battle stuck at its start; now each piece is
  turned to plain floats and grouped by material and attributes, and a model that will not merge is drawn as it is.
  **Measured** (tools/cpuCut.mjs, parts 1 and 2 against neither, same page): preset 5 main thread 4.93 → 4.32 ms a
  frame (−12 %), the shelf 1.62 → 1.07; preset 0 6.88 → 5.85 (−15 %), pace 4.9 → 4.3. Look gate (cpuCutShots.mjs): within
  the noise. **Ruled out:** the marks' "send only on a change": their content changes every frame, paused too (301 of
  301 frames in play, 180 of 180 paused), so nothing would be skipped; their cost (~0.3 ms) needs cheaper binning
  instead. The world's 359-child group is its clipping group (C2), every layer's meshes, not tiles to merge. **Left:**
  the shelf's smoke puffs (sprites, ~20 a draw when units are hurt), the battle's ~200 objects a frame by layer.
- **C3 part 1, the CPU cut: the unit shelf** (`look/c3-cpu-cut`, the owner's "C3 CPU cut first" of 2026-12-07; results
  in the lead's notes, `graphics-settings/c3/`). Aim: the DAM wave at preset 5 at about 13 ms on the owner's laptop
  (RTX 3070, 1080p), which waits on its CPU's main thread (presets' retuning, #494). **The census** (sampled profile
  by caller, in play): at preset 5 the matrix walk is only 0.3 ms of a 4.3 ms frame (3,185 objects); the largest single
  cost is **the unit shelf** (`drawShelf`, src/ui/shelf/shelf.ts): about 1.7 ms a frame, as much as the battle's own
  draw. It is drawn on about a third of the frames of a busy wave (a stand moving, a ring's fill stepping), each draw
  ~4.7 ms on the 5080: ~200 meshes in its picture and ~200 in its lamp's 2048 shadow. The cuts, none changing the
  picture: the money's 50 counters one instanced mesh (shelfEnds.ts); the 36 pips two instanced meshes, lit and dark
  (shelfPips.ts: the pips stay the code's data on layer 31, no camera draws it); the bays' rails merged a material
  (stillMerge.ts); the lamp's shadow kept while no caster on the shelf moves (shadowWatch.ts's watch, as G4's sun); the
  empty meshes' walk without its rest list (rendererInternals.ts). Every cut follows one measures' switch,
  `__strike.setCpuCut` (src/render/core/cpuCut.ts; off builds the old clones only then). **Measured** (tools/cpuCut.mjs:
  in play, the switch on and off three times each, medians): preset 5 main thread 4.55 → 4.15 ms a frame (−9 %), pace
  3.9 → 3.5, the shelf 1.54 → 1.13; preset 0 −5 %. Look gate (tools/cpuCutShots.mjs, paused, two money sums, presets 5
  and 0): on against off within the noise of the same setting shot twice. **Left for part 2** (the rest of the 20 %):
  the marks' upload and binning (`markUpload.send`, ~0.3 ms a frame: every shape written and binned each frame, sent
  only on a change), the shelf's desk models (30 meshes a B-52, moving parts among them), the battle's ~75 ground
  pieces and sprites. Trap: a paused game redraws the shelf only when something on it changes, so the switch marks it
  stale.
- **The presets retuned** (`look/presets-retune`, 2026-12-07, the last step of the graphics plan; the owner: "Start
  presets"). `quality.ts RUNGS` from a fresh profile (the lead's notes, `graphics-settings/presets/report.md`), each
  preset's screen in its comment: 0 the owner's 4K at DPR 2 (the full look with BAKED FAR: the full ground everywhere
  paced the DAM wave at 14.7 to 17.2 ms, its worst frames over 16.6), 1 the full look with hiDpi off (a DPR 2 screen's
  first step), 2 1080p at DPR 1 (SHADOWS ONCE, BAKED FAR), 3 1366x768 or a weak GPU (75 %, plain ground, no AO, TRAA
  kept), 4 the old rung 3, 5 the lowest; the old rung 4 is gone, L70 and L100 as they were. `presetCost.ts` sums the
  measured costs (GPU per pixel at 4K, CPU a frame) and `tests/render/presetTable.test.ts` checks the table with it
  (ranges, order by cost, the top one in budget, the order the settings step down in). Tools: `tools/presetGpu.mjs`
  (each setting or preset at one tick, twice, the full look between; `PLAY=1` running) and `tools/presetShots.mjs` (the
  presets side by side, whole and the middle at native pixels). What the profile says: **a DPR 2 frame waits on the
  GPU** (levers: the pixels, then the full ground, then TREES 0, the bare hull; AO, TRAA, fire lights, flat trees,
  grass and the rest under 1 ms each); **a DPR 1 frame waits on the CPU** (the one lever: the sun's four cascades drawn
  again every frame, 3 to 4 ms; SHADOWS ONCE and SHADOWS off save the same). **Traps:** paused, the shadow cache (G4)
  keeps the maps, so a paused reading hides the shadows' cost; `presetGpu.mjs` marks them changed every frame, as in
  play (`HELD=1` for the paused game's own frames). G5's "BAKED FAR saves nothing" came from readings taken in an order
  where the scene was still settling; read in this tool's order it saves 5 to 7 ms at DPR 2. The scene differs run to
  run (the DAM wave's full look read 14.7 in one run and 16.6 in another): compare only within one run. Vite serves the
  worktree live: never edit `src/` while a measuring run is going (a reload, or the wrong presets). **The laptop**
  (`tools/presetProfile.mjs`, the same profile on any machine; `SDG_EXTRA_FLAGS` in lookPage.mjs for its own Chrome
  flags): its RTX 3070 paced every preset at about 4 times the 5080's (DAM wave 1080p: 0 at 28.3 against 6.9, 5 at 16.0
  against 3.9), so it waits on its CPU, and the lowest preset (5, the GTX 970 tier the owner set as the least supported)
  misses the 13 ms aimed at by about 3 ms there. `tools/cpuProfile.mjs` (a sampled profile in play) shows the main thread
  busy the whole frame; at preset 5 about 45 % is three's own per-object work (the scene walk, matrices, render objects,
  uniforms), 15 % the browser's native work, 11 % the marks (`markUpload.ts`, `markBinning.ts`); the rules hardly show.
  Next lever: fewer objects a frame (the units' parts instanced or merged). **A preset press freezes the picture 2 to
  10 s** (the panel holds the game, so never in play): `setWarmed` (lookView.ts) draws off the screen in the node frame
  already drawn, so three skips it and the next frame builds everything at once. A `nextNodeFrame` first makes the
  warm-up run, but the freeze only moves into it: the cost is three's shader building on the main thread (every lit
  material when the shadows change, the full ground's large graph when BAKED FAR goes off). Left for its own PR: build
  the likely presets' materials behind the table, or in slices.

- **C2 PR 2, fewer draws** (`look/c2-fewer-draws`, the lead's start of 2026-12-07; results in
  `graphics-settings/c2/draws/`). The draw census (`src/render/core/drawCensus.ts`, `__strike.drawCensus`,
  `tools/drawCensus.mjs`: every object three's `renderObject` is given, by the containers above it, world and shadow
  passes) found the wrecks, debris and smoke already instanced, and **half the DAM wave's draws (522 of ~1,000 in play)
  instanced meshes with no instances**: the vehicles' parts at each level and their outlines through cover, the tree
  stands, the pools of debris, smoke, blasts and marks, sized for the most and mostly empty. three r186 lists such a
  mesh and does a draw's whole work on it (pipeline, bindings, uniforms) in every pass before the backend finds nothing
  to draw; the renderer's own draw count never showed them. `skipEmptyInstances` (rendererInternals.ts, set by
  lookView.ts) wraps three's scene walk to pass over one with no instances (one with children is walked); the warm-up
  still builds their shaders (it gives an empty pool one instance). `__strike.setSkipEmpty` is the measures' switch
  (`tools/drawCpu.mjs`, `SWITCH=skipEmpty tools/stillShots.mjs`). Same tick, DPR 1: the DAM wave in play 868 objects
  given to the renderer → 247, `render` 10.1–10.2 → 6.6 ms a frame, pace 13.1–14.2 → 6.7–6.8 ms; the battle camera in
  play 1,634 → 1,135, `render` 10.8–11.7 → 8.4–8.6 ms, pace 13.6–14.4 → 11.2–11.8 ms. At DPR 2 the DAM wave paces
  15.9–16.8 ms before and after alike (the GPU's). Look gate: every shot's difference within its own noise. Left for
  later: the unit shelf (~170 small meshes, drawn twice) and the fallen buildings' settled pieces (one draw a piece, each
  its own paint) could be merged.
- **C2 PR 1, still matrices** (`look/c2-still-matrices`, the owner's "Start C2" of 2026-12-06; the plan: the lead's notes,
  `graphics-settings/optimize-plan.md`, results in `graphics-settings/c2/`). three r186 composes every object's matrix and
  multiplies it by its parent's on **every render call's** walk (`scene.updateMatrixWorld` in `Renderer.render`: the world
  pass, and each shadow cascade drawn again), and a parent composed forces every child under it to multiply again. The
  census (`__strike.matrixCensus`) found the scene is not wrecks and houses (those are instanced) but **the collapses'
  pieces**: each piece a bake's clone with ~86 bones, kept in the scene after its fall as the pile (Geisa after a busy
  battle: 19,327 of 21,667 objects), then the aircraft pool (~1,700, hidden, walked anyway) and the landmarks' falls.
  `src/render/core/stillMatrices.ts`: `holdStill` (a tree's matrices composed once, `matrixAutoUpdate` off, minus a
  `moving` part), `holdOne`, `matrixCensus`, `setHeld` (the measures' switch, `__strike.setStillMatrices`). Held: the
  scene and its clipping group (lookView.ts); the collapses' group and each building's (collapse.ts); every piece from
  its standing (collapsePieces.ts `stand`): its holder, root, meshes and bones, **and `pose()` (boneClip.ts) composes each
  held bone it moves**, so a fall or a staged house's stage still moves; a settled root (settle.ts, also the bridges' and
  landmarks') with its new still meshes; each aircraft clone but its rotors, its root composed where `place` puts it
  (lookAircraft.ts). **Measured** (tools/matrixCpu.mjs, same tick, held and let move alternating, sampled profile):
  `updateMatrixWorld` −30 to −55 %; the DAM wave in play 1.5–1.8 → 0.65–0.85 ms a frame, Geisa's big battle in play
  3.1 → 1.9 ms. Frame pace mostly within noise (the CPU's submission, `render`, is the rest). **Traps:** an object you
  hold and later move does not move until composed (`updateMatrix`/`holdOne`); never hold a root that bridgeSpans or
  landmarkBakes still park under the ground before its fall (they move `root.position`); the scene's object count swings
  3k–22k between runs (how many houses fell), so compare at one tick on one page, never across page loads. **Left:**
  the ~600 battle layers' own meshes under the clipping group (their owners may move them); the skeletons' bone matrices
  (`skeleton.update`, once a frame per skinned mesh still falling). **Next:** C2 PR 2, fewer draws.
- **G5, the ground full near and baked far** (`look/g5-ground-near-far`, the owner's "Start G5" of 2026-12-06; the plan:
  the lead's notes, `graphics-settings/optimize-plan.md`, results in `graphics-settings/g5/`). A cap on the G panel,
  BAKED FAR (`Rung.bakedFar`, **off in every preset**): the patch's full ground (patchGround.ts) is worked out only
  within `NEAR_M` 500 m of the camera, blended over `BAND_M` 100 m to the plain ground's bake beyond
  (`src/render/ground/nearFar.ts` the numbers and `groundDrawnOf`; `look/world/nearFarGround.ts` the material, a real
  `If` branch per output; `groundBake.ts` one bake for both the plain and the far ground). The bake is now of the
  ground before the battle's scorch (`groundColourOf`), and the scorch is laid over it live, on the plain rungs too.
  **Measured: no saving on the 5080** (full, near-far and plain ground within 0.1 ms at 1920x1080 DPR 1 and 2, and at an
  8K diagnostic size), so it ships off: an option for the laptop, the owner's call. Tools: `tools/groundGpu.mjs`
  (same-tick variants via the new `__strike.setGraphics`, frame pace, `__strike.waitGpu`) and `tools/groundShots.mjs`
  (the look gate). Traps:
  - **The per-pass timestamps (passTimes.ts) miss the world pass's shading**: the whole frame read 0.8 ms at DPR 1 and
    the world pass 0.03 ms while the ground switch moved nothing. Use same-tick frame pace (or a larger size as a
    diagnostic) for anything drawn in the world pass.
  - **The first reading after the strikes is slow** (the DAM at DPR 2: 14 ms, then 8.3 ms for the same settings): the
    scene settling. Measure every setting twice in alternating order; main's "full 16.2 vs plain 8.6" (separate page
    loads) was this, not the ground.
  - **The ground's fragment stage is at 16 textures**: the bake is a 17th. `src/game/gpu.ts` now asks the device for up
    to 24 a stage where the adapter offers more (the 5080 offers 48); where it does not, BAKED FAR draws the full ground.
  - **TSL shares a node by building it once, where it is first used**: a node first built inside an `If` is unset
    outside it. The first try lit the far ground dark (the geometry's normal first built in the near branch). Each output
    works its far value and share out at its own top, from varyings only.
  - `look/aircraft.html` still imports `gltfLoader` from `core/ktx2.ts` (renamed in Wave 4):
    vite's dependency scan fails on it (harmless to the game).

- **Wave 4 of the code review, the render names lane** (`look/w4-render-names`, 2026-12-06; names and comments only,
  the game the same). `docs/GLOSSARY.md` lists the few short names allowed (`dpr`, `gfx`, `ctx`, `uv`, `id`, `x y z`,
  `i j k n`); `cam`, `geo`, `mat`, `rnd`, `idx`, `col`, `pc` are spelled out in `src/render`, `src/rules`,
  `src/area`, `src/dev`; the layer factories are `create*` (`createSmoke`, `createBooms`, ...; the battle's rig
  `createBattleCameraRig`; `ktx2Loader` stays a noun, the one shared loader); `dt` is `dtS`, `perPx` `metresPerPx`.
  **How:** every rename by the TypeScript language service, declaration by declaration, each checked for a name it
  would shadow or be shadowed by (the script: the lead's notes, `w4-render/rename.mjs`); never a text replacement.
  **Traps:** a `vi.mock` factory's keys and a `window.__*` hook's method names are strings the service does not
  follow (two tests' `gltfLoader` mock, tools/fxBench.mjs's `__fx.cam`); a word mapped blindly can be wrong (`col` was
  a column twice). **Left:** `CameraState`'s `az`, `el`, `dist` (15 shot tools write them through `lookFrom`; one PR
  with those tools); one-letter parameters on the rules' exports (`s`, `b`, `v`); `pos`, `dir`, `len`; history
  comments in the files past the 18 most-commented.

- **Wave 3 of the code review, the look lane** (`look/w3-look-cleanup`, 2026-12-06; the review's R3, R5, R11, R14,
  R16 to R21; pure refactors, the game the same). Where things live now:
  - `src/render/core/`: the look's foundation, read across src/render and by the game: `ktx2`, `paced`, `sun`
    (SUN, sunDirection), `flags` (tuned, textFlag, hasFlag: every URL switch), `battleLook`, `grade`, `quality`,
    `graphicsSettings`, `patchFiles`, `shadowWatch`, `rendererInternals`, `warmUp`, `steadyShadowPass`, `tableWorld`.
    **The lint refuses any import of `look/` from outside it** (eslint.config.js); `src/lookMain.ts` and `src/dev/`
    may. Nine one-line re-export files stay in `look/` (ktx2, warmUp, steadyShadowPass, battleLook, grade,
    graphicsSettings, quality, tableWorld, rendererInternals) only for `src/ui/table` and `src/ui/shelf`, whose 15
    imports are in the lint's baseline (`eslint-suppressions.json`) until the table lane imports `core/`; then delete
    them and the baseline's entries.
  - The day's light: `daylight.ts` (sky, sun, shadows, FILL), `depthHaze.ts`, `postChain.ts` (dayPost, writesNormal,
    with a diagram of the full and plain chains), `postMood.ts`, `waterMirror.ts`. `tests/render/dayPostPinned.test.ts`
    pins every configuration's node graph: a change to the chain's nodes changes its numbers (update them on purpose).
  - The battle view: `lookView.ts` (976 -> about 600 lines) with `look/view/`: `battleLayers.ts` (**a new battle layer
    is its own file plus one `BattleLayer` entry there**, in the update order written at its top; cross-layer data in
    its `FrameBus`), `cameraRig.ts`, `crossFade.ts`, `rendererSettings.ts`, `drawOffScreen.ts`,
    `aircraftWindowHost.ts` (the window trial as a layer).
  - The scene: `lookScene.ts` (653 -> 320 lines) with `look/world/`: `worldPart.ts` (**a new world part is its own
    file plus one entry in `WORLD_PARTS`**), `woodsPart`, `farPart`, `villagePart`, `minorParts` (tanks, tracks, near
    ground), `patchData`, `backdrop` (its half-width now a parameter, not a module variable), `groundBake` (the low
    rungs' plain ground), `fieldProofLight`.
  - `src/render/units/explosions/`: booms.ts, its tables in `boomTuning.ts`, and the blasts (from `units/blast/`).
  - `src/render/areaSpecials.ts`: by patch, the summit, the landmark set, Geisa's town and the landmark bakes.
  - `src/dev/`: the look's trial and dev pages (`dev/look/`: step launchers, preview, patchPage, lookGame,
    portraitPage, report) and the explosion bench (`dev/fxlab/`).
  - **Left:** `lookView.ts` still holds the quality rungs (`applyRung`, `setWarmed`), the table mode and the warm-ups
    (the review's qualityApply.ts, tableMode.ts, shaderWarmUp.ts); `LOADING` (Geisa's loading camera, also the
    warm-up's camera on every map) and `vehicleUrls` (now in battleLayers.ts) are not in the registries yet; the step
    launchers keep their trial names; R3-1 outside look/ (cards/aircraftWindow.ts:237).

- **Wave 2 lane E, one table of the units' models** (`look/w2-vehicles`, 2026-12-06; the review's R13 and UI-D5; a
  pure refactor, every unit drawn as before). `src/render/units/modelIds.ts` `MODEL_ROWS`: a row a unit (its type, its
  model id, aircraft, gun, vehicle or nest), and the views the places read: `MODEL_OF` (aircraft: lookAircraft, the
  roster), `VEHICLE_MODEL_OF` and `NOT_VEHICLES` (lookUnits, blobShadows), `CARD_MODEL_OF` (portraits.ts),
  `STAND_MODEL_OF` and `PIECE_OF` (the shelf's shelfScene.ts, the table's tableScene.ts). A new vehicle or model is one
  row there, plus its packed file. Pinned by `tests/render/modelTable.test.ts` (the five lists as they were on main
  1832f023, checked over every asset id, copy, vehicle type and model id). **Left for Wave 3 (`look/`):**
  `lookView.ts` `vehicleUrls` and `portraitPage.ts` `SIDE` and `FILES` still list the vehicles' files by hand; the
  packed globs (`deskModel.ts`, `portraitPage.ts`) must stay literal for Vite, so a new model's file is still added
  there too.
- **Wave 1 of the code review, lane 4** (2026-12-06; the plan: the lead's notes, `code-review/fix-plan.md`; pure
  refactors, the game the same). Where things live now, outside `look/`:
  - one `src/render/hash.ts` (`sineHash`, `sineHash3`, `gridHash`) for the copied `fract(sin)` hashes (#464); the
    picture's seeded streams draw from the rules' `createRng` (#471); `src/render/types.ts` has `HeightFn` and
    `MetresPerPx`; `units/quadLayer.ts` builds booms' and flightFx's instanced quads.
  - `units/smoke.ts`: its look tables in `smokeTuning.ts` (WIND, DUST, FIRE, ...), the types it is handed in
    `smokeTypes.ts`, a hurt vehicle's stream in `hurtSmoke.ts` (`layHurtStream`).
  - `houses/houseShapes.ts` keeps the walk over the footprints and the box and outline buildings; the rest is in
    `houseTypes.ts`, `houseLooks.ts`, `footprintGeometry.ts`, `houseBuilder.ts`, `houseWalls.ts`, `houseRoofs.ts`.
  - `destruction/collapse.ts` keeps the manager; `collapseShared.ts`, `collapseBakes.ts`, `collapsePieces.ts`,
    `stagedDamage.ts`, `collapseWarm.ts`, `collapsePlay.ts` hold its parts.
  - `props/propPlan.ts` keeps the placing; `propPlacement.ts` and one file a kit (`fieldProps`, `houseProps`,
    `gardenProps`, `villageProps`).
  - `marks/markLayer.ts` keeps the API; `markLayout.ts`, `markTypes.ts`, `markBinning.ts`, `markUpload.ts`,
    `markPick.ts` its parts.
  - **How sameness was proven:** the shot tools are not repeatable run to run (wall-clock-timed calls, the battle
    running under the cameras: 30–85 % of pixels differ between two runs of one build), so every step pins numbers
    instead: `tests/render/hash.test.ts`, `renderRng.test.ts`, `quadLayer.test.ts`, `houseShapesPinned.test.ts` (Geisa's
    whole patch, near and far, checksummed), `collapsePlay.test.ts`, `markLayerPinned.test.ts`, the pinned plan in
    `propPlan.test.ts` and the stream in `tests/hurtSmoke.test.ts`; R4 (types only) gave a byte-identical look build.
  - **Left for Wave 3 (`look/`):** `smoke.ts` and `markLayer.ts` re-export the types `look/` reads from them
    (`LoosePuff`, `Signal`; `Ink`, `Pt`, `MarkGpu` and the layout numbers the tests read); the inline height and
    `perPx` signatures in `ground/` (5), `look/` (5), `cards/` (1) and `standin/` (1); stands.ts and areaForest.ts
    still each have the same `patchNoise`.

- **The aircraft's light** (`look/aircraft-light-main`; the owner: graphics "AT LEAST AS GOOD as
  Wargame AirLand Battle", "fix the light, then roll out the other models"). `src/render/units/aircraftSkin.ts`: every
  battle aircraft's material (lookAircraft.ts) reads a **sky probe**, a 128×64 half-float equirectangular gradient made
  in code (zenith blue, pale haze horizon, warm sun-side glow, the meadows' warm bounce below), set as the material's
  own `envMap` (three prefilters it, PMREM, on its first draw). Not `scene.environment`: the ground, houses and trees
  stay as they were. The skin is painted metal: the ORM's roughness × 0.68 (never under 0.28), metalness at least 0.5:
  the sky shows in the skin with its fresnel, the grey goes blue-grey on top, the undersides get the ground's fill
  instead of near-black, and the baked occlusion (ORM red) shades the recesses. The aircraft also receive the sun's
  shadows (their wings' and stores' on the skin, where a rung draws shadows; at battle range the cascades are coarse,
  so it mostly shows close up). Same material on every rung, so no new pipelines between rungs.
  `look/aircraft.html` now draws the battle's skin, fill (`daylight.ts FILL`) and grade, with its own shadows;
  `?light=old` is the material before. Shots: `node tools/aircraftLightShots.mjs <out> [ids] [views]`.
  Not done: the shelf's desk models (`src/ui/table/deskModel.ts`, UI's) and the cards' portraits (baked webp) still
  use the old material; the aircraft window trial (`aircraftWindow.ts`) too. The paint's own darkness (Wargame's
  F-16 is darker blue-grey) is Models' (`adopt.json`).
- **Water** (`look/water-study`, #315; the owner, 2026-11-30: water "at least as good as Wargame AirLand Battle", and
  his pick of the study's look 3, "open water + reflections"). `src/render/ground/waterLook.ts`, drawn by the ground's
  own materials (hardEdges.ts on the patch, farGround.ts beyond), no draw of its own: a navy body, green shallows, the
  sky by Fresnel on nine summed sines (in groups, faded by pixel size), the sun's glint, shore foam; three's SSRNode
  over a fourth MRT attachment (`water`, the mask, `waterMaskOf`) in daylight.ts, full chain only. Plain rungs
  (`liteGround`): `waterDetail` 0 (a uniform branch, one shader) keeps the four longest waves without groups; the
  plain ground's bake is drawn with it 0 so the baked water has a sky (`BAKED_SKY`). Shots and GPU times:
  `node tools/waterShots.mjs <out> [label] [query]` (`?gputime` turns on timestamps in development; hooks
  `__strike.lookFrom`, `__strike.gpuMs`). Traps: **the patch ground's material already samples 16 textures, the
  per-stage limit** (a 17th failed every pipeline silently: the scene went black); the patch's water areas' distance
  field stops at −12.8 m, so "deep" saturates by then; SSR shows only in low views (it mirrors what lies beyond the
  water on screen); its mixed picture is its own texture (inlined, TRAA's resolve sampled 17 textures). For the map
  data: the dashed blobs across the Trave mouth are a river line crossing a water area (edges bake), out of scope here.

- **Busy-minute spikes** (`look/busy-spikes`; the busy minute: geisa-1, 1920×1080, rung 0, `tools/busyMinute.mjs`). Two
  causes found and fixed. (1) three r186 keeps an instanced mesh of up to 1024 instances in a uniform buffer of the
  object's group and writes all of it again for every draw in every pass, changed or not: some 8 MB a frame, which
  blocked 8 to 10 ms a frame once the blasts kept the GPU busy. `storageInstances.ts` moves those meshes' matrices to
  storage buffers before the warm-up (sent once when they change): 0.55 MB a frame. (2) The shelf's new stand (a bought
  or arriving aircraft) built its desk model's textures and pipelines mid-battle: the 48 and 41 ms frames at 237 and
  240 s. `loadShelf` now readies one of each kind behind the table (`readyModels`) and the tags' canvases are sent
  blank with its warm-up. Built game, two runs each: median 7.9 → 6.9 ms, p95 10.1 → 9.0, worst 48.9 → 25.2, frames
  over 16.6 ms 6–7 → 4–6. Still open: those 4–6 (17 to 25 ms, the carpet's landing at 250 s the worst) are the GPU
  behind (a 16-byte write waits up to 48 ms: back-pressure, not upload volume) and one garbage-collector pause; next,
  each pass's GPU time at those moments. Trap: a new small instanced mesh made after the warm-up is not converted
  (call `storageInstances` on it before its first draw); the shelf's pool is used once a page (a later battle's stand
  builds its node material again, its pipelines and textures already made).

- **Busy-minute spikes, part 2** (`look/busy-gpu`). Each pass's GPU time (a measurement build with `trackTimestamp`):
  median 6.3 ms, worst 7.3, so the card's own work is not what makes a frame slow. Two causes left: the collector's
  pauses (5 to 7 ms; the minute allocated ~21.7 GB, ~1 MB a frame: the streaks' and planes' Vector3/Matrix4 sums 9.4 GB,
  the marks' lists and tiles 2.9 GB, the smoke's compose 1.4 GB) and queue writes waiting 3 to 8 ms on Chrome's GPU
  process. The streaks are now written as plain numbers into the instance array (`flightFx.ts`), the puffs through
  `facing.ts` (the camera's turn once a frame), the marks reuse their lists and send only the rows in use
  (`uploadRows`, `uploadUsed.ts`; three's WebGPU backend ignores `updateRanges` on textures, so the image is cut to the
  rows and given back whole in `onUpdate`). The minute's sampled allocation 21.8 → 7.4 GB (unminified builds); the
  largest left is the burning units' update (~0.8 GB: an object a fire a frame). Still open: ~920 uniform writes a frame (three's per-object groups for the
  moving units' parts, in every pass); next lever, fewer objects per unit (instancing or merged parts). Trap: measuring
  on this shared computer, a median far above 7 ms means another session's browser was on the card: discard the run.

- **The BTR-80's smoke screens** (`look/smoke-screens`, the owner's rule of 2026-11-30, #337's src/rules/smoke.ts):
  the snapshot's `smokes` (app.ts) drawn by smoke.ts as a low, wide white-grey bank over each cloud's radius (`SCREEN`:
  44 puffs on a sunflower spiral, 12 to 30 m, billowing up over 3 s, drifting a little downwind, thinning over its
  last 8 s), unlike a fire's black column. The forecast's broken ghost is the rules' own (catch.ts leaves a vehicle in
  smoke out). `?swap=<type>` (outerLoop.ts) and tools/screenShots.mjs picture it.

- **The Harz baked** (`bake/harz-1985`, chapter 3, the owner's pick of 2026-11-30): `tools/bake/areas/harz-1985.json`
  through `openArea.ts`, `package.ts`, `patch.ts` and `houses.ts` (the downloads cached outside the repository,
  `strike-bake-cache/harz`). The tool now takes from the area's config the 1985 line's two states (here Lower Saxony
  62771 and Saxony-Anhalt 62607), the credits, the named places (each snapped to its nearest OSM feature, or a road's
  crossing of the line) and footpaths routed as tracks (the Goetheweg over the moor, m1's column). 34 x 26 km at 30 m,
  forest 69 %, the summit 1,141 m; the Brocken road keeps every point (bends of about 105 degrees). The engine check:
  the look's patch page takes `?place=<area>/<patch>` with the place's own views (`PLACE_VIEWS`), and
  `tools/reliefShots.mjs` pictures and times them: 1.8 to 5.7 ms of GPU a frame at 1920 x 1080 over the full area's
  4.5 million trees. Trap: the height models' licences are written "to confirm" (download.mapterhorn.com did not
  resolve at the bake).

- **The BMP-2's nests** (`look/nests`, the owner's choice of 2026-11-30: the kit, no figures). A nest (src/rules/
  dismount.ts: a vehicle with a fixed place, its building's spot) is drawn by nestKits.ts in
  the enemy's colour: the occupied kit with a red flag, no recognition panel; the moment it is first seen, a trail of
  dust runs from its carrier to its door (puffs handed to the smoke). lookUnits.ts and the blob shadows skip it
  (`NOT_VEHICLES`); the SAM set (3D Models' nest.glb) stands on its roof. Trap: the rules' roof is the map's top (the
  eaves at most); the drawn houses raise their ridge over storeys' eaves, so a kit there stood 6 m inside the roof and
  was never seen near. Both kits stand on the drawn roof (houseShapes.ts `Built.top`, roofTops.ts). `?bmp2` (the same
  as `?swap=bmp2`, outerLoop.ts) and tools/nestShots.mjs picture it.

- **The Harz's look** (`look/harz-terrain`, the lead's notes of 2026-11-30). The far ground painted pure forest cells
  as meadow (a forest cell weighs 0.4 forest floor, the cut was at 0.5): now a dark canopy mottled by crowns and
  stands (farGround.ts `CANOPY`), Geisa's and Lübeck's far woods too. The roads' cut corridors: a patch's trees keep
  `treesFromRoads` m off a road's edge (the Harz's 6, Geisa's 2.5, patch.ts), and the area forest a road's half width
  and 4 m (roadClear.ts, built in pieces). The relief is the survey's at 1:1: the Brocken is a broad dome, and under
  the forest the slopes read only through the canopy's light. Trap: look/stressArea.html left out the battle's far
  ground, water and houses; an asked `?place=` now draws them (the first Harz shots' brown lakes and bald hills).

- **Blasts on water** (`look/water-blasts`, the owner's rule of 2026-11-30: the only fires on water are a wreck still
  afloat or a rare petrol slick). The look view's `isWater` reads the area's land classes (lake, sea, pond: the rules'
  own grid) for each blast (booms.ts `isWet`) and each landed piece (debris.ts). On water: no ground fires, embers,
  smoke column, chunks or clods (blastLayers.ts `dry`, by the effect's `wet`, gpuFx.ts's fourth per-effect number), no
  scorch (blastGround.ts), no CPU ground fires or embers (booms.ts); the crown's jets and the cloud white spray (the
  owner's "hairy" smoke over water was the crown's dark earth jets, radial streaks on the flat water); the gun's hits
  spray; a piece landing on water sinks at once. A wreck's own fire still burns (afloat). Trap: strikeLead
  refuses until a vehicle is past its first 60 m: the picture tool waits for a lead on the map.

- **The marks in the world's screen effects** (`look/marks-under-post`, the owner's ruling of 2026-11-30: the marks are
  part of the 3D world, "blurred, darkened and vignetted like the rest of it"). `dayPost`'s last pass draws the marks'
  change to the picture (`marksOver` less the bare picture, after AgX) to a target of its own, blurs it with the
  tilt-shift's own taps and radius (`battleLook.ts` `tiltShifted`, shared with `lookGrade`), darkens it by the lamp's
  pool (`lampPool`) and the mood's darkening (the pause's tenth and edges, a flash's dip, the hit's band:
  `moodShade`, to the power 0.6 for AgX's slope), and adds it after AgX: in focus and lit they keep the screen's own
  colours, clear of the grade's wash-out (#302); the pause's drain of colour and the hit's red are left off them.

- **The owner's smoke** (`look/smoke-owner`, 2026-11-30: "too big, dense and lasts too long", and seen turning the
  wrong way as the camera goes round it). The town's wall was the blasts' GPU column (`blastLayers.ts`), a carpet's two
  dozen of them side by side: now fed 5 s, each puff 8 s (9 and 13), two thirds the size, half the cover, and a carpet's
  or a stick's blasts feed fewer puffs (by their sparks' `busy` share); the wrecks' columns (`smoke.ts` FIRE, `booms.ts`
  COLUMN) shorter, smaller and thinner too. The turning: the baked sheets' cards were turned by a fixed angle on the
  screen, so their baked light and rolling stood still while the ground turned; they are now turned by `fxSunTurn`
  (gpuFx.ts: the sun's angle on the screen less the bake's light, (-0.55, 0.75)) and a small jitter, so they are lit from
  the real sun and turn with the world. The stepped edges against woods and roofs: every card fades by the scene's depth
  behind it (`softAgainstScene`, three's `viewportLinearDepth`: one depth copy a pass). Pictures by
  `tools/smokeLookShots.mjs` (two builds, the same strikes, paused, the same cameras and an orbit). Trap: today's geisa-1
  first wave does not reach 8 vehicles for minutes; a tool waiting for 8 sat until its `timeout` killed the browser,
  which Playwright reports as "Target crashed" (it is not a crash). Low cameras (the lead's orbit views): the column's nearest cards hung between the camera and the town, thin
  and wider than the screen's top, a ceiling of round outlines; cards now fade out within about one and a half of their
  widths of the camera (`softAgainstScene`), and the column's own rim falls off wider (`blastLayers.ts` column).

- **The world behind the table, and its hitch** (`look/table-frames`, the lead's start-to-battle and #312's table
  frames, 2026-11-30). Headless runs of the look file read `window.__look.stages` (no profiler: its 0.5 ms
  sampling made every table frame look slow). The world takes 21 to 28 s behind the table: the scene ~12 s (the trees
  alone ~7.5 s), the warm-up 9 to 15 s; the table's frames stay at 16.7 ms but a few. What grew: #318's sky probe, an
  `envMap` on every aircraft skin, prefiltered by three (PMREM) and sampled in each aircraft shader: 1 to 3 s of
  warm-up. The skins now take `SkyNode` (aircraftSkin.ts: the probe's colours worked out in the shader from the
  direction and roughness three's environment context hands it): the same pictures, the world 2.3 to 3 s sooner.
  #315 and #312 added nothing measurable to the build. The table's longest frame (200 to 380 ms here) was the
  warm-up's first slice: 8 meshes' new materials (~20 ms of node building each) and the battle's post chain built in
  one task; `SLICE.first` is 1 now (117 to 133 ms). Still open: that first draw builds the post chain's passes (TRAA,
  SSR, GTAO) in one task; building them a pass a frame (the plain chain first, then TRAA, then the full) is the next
  lever. The room's situation map and the far tables' painted maps (0.2 to 0.4 s each) are painted behind the loading
  screen, not over the table's frames.
  Later (`look/post-in-steps`): the post chain's own builds (TRAA, SSR, GTAO) are small in the first slice's profile; its
  ~120 ms is three's render objects made for the scene (~40 ms), the first lit material's nodes (~27 ms), the bounds
  (~22 ms, now worked out before the warm-up: `boundInSlices`, warmUp.ts, shared with the table) and the first shadow
  render (~18 ms), each one task three does not split.

- **Explosions** (`look/explosions`, phase 2 of the explosion look-dev; phase 1's notes are in the lead's shared
  notes, `explosion-look/`): the look-dev's hybrid D with A's flipbook column ships in `booms.ts` for every blast but
  a gun's, at 1.6× the old fireball width, with the glare (`glare.ts`). Measured on the 5080: the busy minute
  (geisa-1, 1920×1080, rung 0) median 7.9 / p95 9.9 ms against main's 7.5 / 9.2 the same evening; its frames over
  16.6 ms (9 here, 6 on main) fall at the same game times on both (237, 240, 250 s: the B-52's carpets and the
  F-111's sticks), so they're older than this work and still open. The 20-at-once stress: +0.9 ms median at rung 0,
  +0.3 at rung 5, worst 13.7 ms, no first-burst stall. Not done: the laptop itself (estimated from rung 5), burning
  wrecks (still smoke.ts's puffs and booms.ts's glows), a gun's hits (still booms.ts's sprites), the carpet's spark
  balls (thinned to a quarter, still a little "fireworks" from far), and a column that leans and thins over a
  minute (ref 4). Trap: the glow attachment is a third MRT target on the full chain's scene pass; a new transparent
  material that should not hide the glare behind it must write alpha 0.

- **The marks' colours** (`look/mark-colours`): the marks layer (`src/render/marks/markNode.ts`) is laid on the
  finished picture in dayPost's last pass, after the grade, TRAA, the mood (the pause's drain, the hit band), the
  tilt-shift and AgX, in the screen's own colours: `pipeline.outputColorTransform = false` and `renderOutput` called by
  `screen()` in daylight.ts. The overlay (watch, shelf) is tone-mapped with the world as before and stays in front: the
  marks' change weighed by `1 − overlay alpha`. Occlusion still reads the scene's depth (full chain: the TRAA-jittered
  depth; plain rungs: `plainDepth` at `lowScale`). No new material or pass: the same quad's shader, warmed by the
  warm-up's draws through the chain. Traps: the marks' old `paint` path (sat 1.4, display-like space) and the `keep`
  undrain in the shader are gone (and `undrainSat/Gain`, with the 3D wave board, 2026-12-13). The marks are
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
