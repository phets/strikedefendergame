# UI

Everything the player reads and touches, drawn in the three.js world: the map marks, the unit shelf, the
stopwatch, the chapter table and the outer loop's screens.

## Owns

`src/ui/` (the shelf in `src/ui/shelf/`, the marks' logic in `order.ts`, `marks.ts`, `threatSign.ts` and
`columnMarks.ts`, the stopwatch, `src/ui/table/` and `src/ui/outer/`),
the UI wiring in `src/game/app.ts`, and the UI shot tools (`tools/*Shots.mjs`). It shares `src/render/marks/`
(the marks layer) with Rendering: say who is editing it before you start.

## Skills

`threejs-fundamentals`, `-materials`, `-shaders` (TSL), `-animation`, `-interaction`, `-performance`, and
`merge-art-direction` for any generated art.

## How it works, and the traps

- **The marks layer** (`src/render/marks`): text through the MSDF atlas (`faces.ts`), terrain-shader
  marks and clamped geometry. An empty or wrong atlas region draws as solid black.
- **The overlay scene:** the stopwatch and the shelf draw in their own overlay scene, in front of the world.
  Nothing but near-miss debris goes in front of the watch's whole silhouette.
- **Warm-up** (`src/render/core/warmUp.ts`): every material is compiled behind the loading table (`compileAsync`
  for the colour, depth and shadow variants). A new material not warmed there spikes the battle's first frame.
  A nested glTF mesh needs its parent meshes shown while it is warmed (#274's fix). Measure with smoke:owner,
  the first-frame gate is 100 ms.
- **Shelf models:** a model can carry several LODs, each with the same node names. `getObjectByName` finds the
  first one, which may be a hidden LOD: pick the shown LOD's node. On the battery models (m102, m110) the bore
  points −z, so a positive `rotation.x` raises the barrel. Recoil: `barrel.position = recoilBack × recoilM × t`
  (the barrel's glTF extras).
- **The shelf's draws** (`src/ui/shelf/shelfDraw.ts`): the whole shelf is drawn only when a stand's `ringKey` changes,
  something moves, or the picture is stale (the lamp's shadow map only when a caster moved). The rings' own pass
  (`drawRings`, `RING_LAYER`) went with the cut-out timer on 2026-12-12: a cooldown's flap is painted again (and the
  shelf drawn) only when a pip, the wipe's step or the second moves on (`flapKey`, in `ringKey`).
  Measures: `tools/shelfRedraw.mjs`.
- **Rules, not picture:** shelf states come from the rules (`src/rules/rearm.ts`: `rearmOf`, `storesShown`).
  The UI never decides a game outcome.

## Current state (2026-12-20): the briefings painted in workers

The owner (2026-12-20): the load's work off the page's thread. The table's load (tableBrief.ts `preload`) sends the
chapter's briefing slides to two workers of their own (src/ui/board/briefWorker.ts, `?worker&inline`; not the load's
job pool), which paint every mark and map with the same code (boardArt.ts `warmSteps`, briefArt.ts, the felt's
`feltOn` with them) on OffscreenCanvas, in the sheets' faces loaded into the worker's `self.fonts`, and hand them back
as transferred ImageBitmaps; the page keeps them (`keepMarks`, `keepMaps`: never over its own) and the wall lays them
as before. `seeded` and `canvasOf` live in src/ui/table/canvasKit.ts (an OffscreenCanvas in a worker) so the worker
does not pull in slideArt's projector and three.js.

- **Fallback:** no Worker or OffscreenCanvas, faces not in, `?traces=off`, a worker's error or no answer in 30 s: the
  old paced path on the page (briefOffThread.ts `canPaintOffThread`). `?briefWorker=off` forces it (the check, the
  measures' before).
- **Pixel-identical:** `node tools/briefWorkerCheck.mjs` (headless on the GPU): a `?briefWorker=off` page, then a
  worker paints the same slides and `__brief.compareWorker()` compares them: 96 marks and 4 maps, 10.06 M pixels, 0
  apart; then the player's page must say it painted in the workers.
- **Measured** (5080, built file, 2 runs each, `?briefWorker=off` vs on): the briefings' main-thread time (dev,
  `preload` inclusive) 3926 ms to under the profile's floor (boardArt.ts 175 ms left, the other sheets); gameReady
  53.8/54.3 to 49.6/50.6 s; long tasks 115/114 (14.7/14.9 s) to 48/48 (11.3/11.5 s); page busy 21.8/22.0 to
  17.5/18.6 s; the longest task 1288/1296 to 1372/1497 ms (a world warm-up slice, START_SLICE_MS, not the briefings).
- **Not yet:** the mission slide's felt (missionSlide.ts `paintMissionSlide`, synchronous in tableScene.ts) is still
  on the page: a follow-up.

## Current state (2026-12-20): the mission objectives on the battle map (round 2, regular line)

The owner's pick (2026-12-20) of the objective mock-ups: B's red and blue arrows without the hatched ground, the words
HOLD / DESTROY (not "flatten") / REACH / TAKE, B's and C's custom shapes on the ground; round 2 at the regular line.

- **Data:** each mission's `objectives` (src/rules/mission.ts, checked by src/rules/dataFiles.ts `checkObjectives`):
  `marks` (name in stencil words, verb, how it is done, outline points, tag and tick points, size, ink, the stretches
  watched for a threat) and `arrows` (side, path, half width, head, the mark whose being done takes it away). All four
  Geisa missions have them; M1's and M2's are the mock painter's own (round2.py), M3's and M4's inferred from their
  briefings (M3: OBJ ULSTER / REACH along the south bank, OBJ BORDER / HOLD on the held west stretches, the enemy's push
  over the south bridge in red, our attack in blue; M4: EAST QUARTER / TAKE along the far edge, the counter-attack in
  red, two blue arrows).
- **States from the rules** (src/rules/objectives.ts): done by `won` (isFrontWon), `reached` (isAdvanceReached, now
  exported from front.ts), `taken` (isTaken), `flattened` (the source's isFlattened); threatened, a holding stretch in
  the watch whose line stands more than `hold.slack` back of its hold line (the hold win's own test). Done: the verb's
  past, a tick, the tied red arrow and the over-scoring gone.
- **The picture** (src/ui/objectiveInk.ts, drawn in battleMarks.ts after the rear edge and the sources): outlines are
  centripetal Catmull-Rom through the points, filled by earcut (src/render/houses/footprintGeometry.ts) with a 0.13
  tint (the fill's felt is heavier at its rim: the uneven felt tip); strokes are thrown ink held in metres (`PEN`:
  18 m outlines, 15/13 m arrows, 14 m zigzag, 30 m tick: the mock's regular weights), not the one pen; tags are
  stencil glyphs on the ground, upright to the opening camera. All shapes are made once a battle.
- **Replaced:** the dashed blue ring round M2's bridge (src/ui/bridgeInk.ts, deleted) and, for a source an objective
  marks (`done: flattened`), the source's thin hull and letter (sourceInk.ts `marked`): depot A. Depot B keeps its
  letter (not an objective).
- **Hook and shots:** `__strike.objectives()`, `stageObjectives(done[] | null | false)` (false: none drawn, for the
  frame measure), `pushLineBack(stretches, m)`; `node tools/objectiveShots.mjs <out> <mission>` (live, threat, done,
  close-k; the pace with and without in its report).
- **Round 3, the light look (the default; the owner, 2026-12-20, of round 2: "absolutely tooooooo heavy ... start with
  a stroke width 2x that of the tanks' lines ... a series of cutout arrows that slide across the battlefield"):** every
  stroke 2 x PEN_M held to the map (the tanks' zone outlines and cues are the one pen), the tint 0.06, tags a quarter
  of the mission's size in the outline's middle (tick beside them), a thin zigzag; the arrows are trains of filled
  chevrons sliding along the arrow's rounded path at 24 m/s by the page's clock (they slide on while paused), faded
  over 180 m at each end (`CHEVRON`, `chevronAt`). No new pass: each chevron is four ground triangles a frame, its
  corners written in place. `?objInk=heavy` brings round 2 back to compare (`HEAVY` look).
- **Round 3b, acetate cutouts (the owner, 2026-12-20: "they should be acetate cutouts like the aiming aids. I can also
  see thin polygon edge lines inside the arrow"):** the chevrons, the shapes' tint and the tags are on film as the
  black aim is, in their own colours: a new Ink flag `film` (markTypes.ts; markUpload.ts and markBinning.ts read it as
  they read FILM_INKS). A fill on film is flat, so the felt's heavier rim round each of a chevron's four triangles (the
  seams he saw in the blue V) is gone. Each chevron is its centre line offset square to either side (CHEVRON_CORNERS:
  even arms, a mitred tip; the first cut tapered, its inner edges not parallel to its outer ones). Over houses a cutout
  follows the roofs and walls and breaks up (as the aim's does). Strokes stay thrown ink at 2 x PEN_M (a stroke on film is forced to the one
  pen). The letters on film at 0.55 (`FILM_LETTERS`: a fill on film keeps its own alpha and read heavy at 1).
- **Roofs (the owner, 2026-12-20: "all symbology on the map is projected via the overhead projector, so it must follow
  roofs and forest canopy"; a fade near buildings was tried and taken back):** the break-up over houses was the marks'
  projection (src/render/marks/markNode.ts, Rendering's file, changed here): a roof's plane height was voted over the
  pixel and four round it (the highest, eased in), so a sloped roof's ink was read at its ridge's height, metres
  toward the camera along the ray, and a ground pixel beside a roof at the roof's height. Now a pixel on a roof or deck
  takes its own point (`seen`) straight down; off one, the land (`onBare`); the canopy unchanged. One `settle` fewer a
  pixel. Every ground mark gets it (the aim, the zones), not the objectives only.
- **Hand-drawn on film (the owner, 2026-12-20: "give the chevrons the hand drawn stroke like the rest of the
  symbology. All symbology must have the hand drawn effect like the tanks"):** a film fill is flat (machine-perfect),
  so each cutout is an inkless carrier on film (alpha 0, `film`, as the aim's lanes) with felt-tip strokes on it: a
  chevron outlined round its cut in the objectives' pen (thrown, 2 x PEN_M), as the aim's chevrons are; a shape its
  outline only (the film's shade is its tint); the tags thrown glyphs over glyph carriers. Tried and dropped: one broad
  9 m felt stroke along a chevron's centre line, and a 14 m felt rim inside a shape (both pooled into tubes and beads:
  a thrown stroke is a pen's, not a brush's).
- **`steady` strokes (the coordinator's look at the close-up, 2026-12-20: an S-wave on an edge, round blobs at the
  corners, a glossy tube with pink and cyan fringes):** a new Ink flag (markTypes.ts, bit 4096 in markUpload.ts, read in
  markNode.ts): measured with the sheet's fine bend taken back as a film mark is (no wave), its felt solid (SOLID_FELT:
  no light core), no pool at its polyline's ends (the closed trace had a blob where it started and ended), its colours
  parted at most STEADY_PARTING (0.12) of its half width. Every stroke of the light look is steady.
- **The felt's irregularities back (the owner, 2026-12-20: "They all need the hand-drawn irregularities like the tanks'
  stroke"):** a steady stroke's felt is no longer held solid; only its rims are not heavier than its middle (feltOf's
  `edge` 1), so its streaks, breaks and swells run along it as the tanks' line's. A stroke on film (the aim's starburst,
  lanes, chevrons) takes the felt's whole grain now, not a quarter of it (`FILM.grain` gone).
- **Not done:** M2's held south stretch has no HOLD mark (the mock had none); a tag is written once upright to the
  opening view, so a turned camera reads it turned.

## Current state (2026-12-18): the ops room's map table turned a quarter clockwise

The owner (2026-12-18): in the ops room (the main screen since 2026-12-20; then `?room=ops` only) the map table turns 90° clockwise seen from above, and its map
turns with it, so the map's long side runs north-south in the room and the map's own north points to the room's east
(`src/ui/table/mapTurn.ts` `OPS_MAP_TURN`). The relief, the map table and its light's pool turn about the map's middle
(room.ts). The mission slide is still painted unturned, and the table's light reads it in the turned frame (projector.ts
`Frame.turn`, `frameUv`), so the ink, the borders, the stars, the hover and the pick (`areaAt`) all follow the map. The
dive needs no change: its camera lands through the relief's own frame (tableWorld.ts `tableCamera`) on the battle's
north-up camera, its heading turning about 55° one way. Pinned in tests/render/tableTurn.test.ts; shots come from
`tools/opsTableTurnShots.mjs`. The case room and the battle are unchanged.

## Current state (2026-12-17): the olive screen, the only loading screen

The owner (2026-12-17): the old green LED loading screen (look/game.html `#loading`: brushed metal, 24 lit cells, a
seven-segment number, a VFD plate POINT ALPHA 1985) gone everywhere, the olive screen the only one. It showed on a
battle's page (`?mission`: the try-out link, a mission's AGAIN, which reloads it) for some 33 s, and on `?table`; on a
cold page it sat under the olive. Its CSS, fonts, markup and script are deleted.

- **One implementation:** `src/ui/oliveScreen.ts` (`runOliveBar`, `fadeOlive`, `followBattleLoad`, `stageShare`). The
  `#splash` block in index.html and look/game.html is the same in both (tests/oliveScreen.test.ts, which also fails on
  any `#loading`/meter left in a page). Only `?splash=off` or no WebGPU take it away now (not `?mission`, `?table`).
- **The table's page:** the line follows `openingShare` (tableScreen.ts); faded at the opening's first frame, which
  hands on to the loading sheet as before.
- **A battle's page:** the line follows the old meter's source, the build's payload and the look's stages
  (`stageShare`, its STAGE_AT table); faded at the battle's first frame (battleLoop.ts, and the look's `firstFrame`);
  `prepaint` waits for `#splash` gone. smoke:owner's "loading screen seen after ready" watches `#splash` (fading ignored).
- **Shots:** `node tools/bootScreenShots.mjs <out> [query]` (a frame every 1.5 s while a boot screen is up; `boot.json`
  says which screen and the line's share; it fails if `#loading` is ever seen).

## Current state (2026-12-16): the loading sheet (the owner's "H, ticked down sheet")

The title slide no longer types its line out with the load: it shows whole. After its first beat (`TRACE_S`, 1.6 s) the
hand pulls it off and pushes on the loading sheet (`src/ui/table/loadingSheet.ts`, pure): BRIEFING PACKAGE, COPY 1 OF
3, six staff cells, each ticked in felt once the load's share passes its band (`BAND_ENDS` 0.14 … 1), at the pace
of an unseen hand moving down the cells (no pen's shadow on the glass since the owner's word of 2026-12-18). A load done within the title's first beat skips the sheet (`hasSheet`).

- **Where things are:** the layout and the ticks' strokes (mm on the A4, from the mock-up's tbl.py), the pen's and
  ink's motion on the opening's clock (`sheetMotionAt`, written into one record a frame) in `loadingSheet.ts`; the
  timeline in `openingTimeline.ts` (`sheet*`, `ticks`, `isSheet`); the band crossings timed in `tableOpening.ts`
  (`crossedAt`). The ticks are the board's old 1985 ink layer (`whiteboard.ts year`): painted once with the room
  (`wallSlides.ts tickCodes`), each pixel coded by its order along its tick, shown by `fill` (`orderOfInk`). Two new
  slide items: a printed `rule` (thin grey, no felt) and a free felt `stroke`.
- **The share is honest now** (`startup.ts loadShareOf`, LOAD_WEIGHTS world 0.4, lay-in 0.45, briefings 0.15): the
  world's `startShare`, the lay-in's shaders built (`worldLayer.ts layShare`: a batch counts once its pipelines are in,
  out of order; counted as sent, the share was whole ~4.6 s early on the 5080) and the briefings' preload
  (`tableBrief.ts preloadShare`). 1 only once all are done; the time-based START_LAID guess is gone.
- **Traps:** the shadow is laid `gain` 5 times deeper than the mock-up's figures (the board's tone map flattens it).
  The ~3 s between the world's build and the table world being asked for (show) has no measure: the pen waits there.
  `tools/loadingSheetShots.mjs` shoots it from a cold look build and writes the load's timing (`load.json`).

## Current state (2026-12-16): the briefings painted with the table's load

The owner (2026-12-15): the first briefing of a session came up after a 3-4 s pause. **Cause:** the briefing's map is
some 1100 paint steps (about 1 s of the main thread, `briefMapJob`: the felt laid a tile at a time), and the wall paints
ahead at most 2.5 ms a frame (whiteboard.ts AHEAD_MS); the painting ahead only began once the case was open and idle
(tableBrief.ts `step`), so a press at once waited 9.4-9.8 s on the 5080 headless for the slide (`tools/briefWait.mjs`).
No shader, texture fetch or face load was in it: the slide's own roll and push are 1.45 s. After a battle the maps had
been freed at the dive, so the second briefing waited 4.8-5.2 s for its repaint.

- **Now:** the table's load (`tableScreen.ts load`, the battle's load on the title frame) also paints every briefed
  mission of the chapter in the case (`briefedOf`, tests/briefPreload.test.ts) whole, 50 ms slices with a yield
  between (`tableBrief.ts preload`); the case opens once they are in. The maps are kept through the battles (about
  6.7 MB a map, 1223x1372 canvas: 27 MB for Geisa's four) and freed when another chapter's map is put in the case
  (`reload`). `step`'s painting ahead stays (it now finds the maps painted and only lays the words).
- **Cost:** the case opens about 3 s later (35.6-36.7 s to 39.3-40.0 s from the page's start, headless 5080; the table's first frame unchanged, 6.4-6.6 s).
- **Measure:** `node tools/briefWait.mjs <out>` (builds the look file; `BRIEF_WAIT_PREBUILT=1` uses dist's): the first
  briefing at the case's opening, then START, the battle lost, MAP, the second; through the heavy queue.
- **Trap:** after a battle `body` carries `data-mission`: select the table's areas as `.table-screen [data-mission=…]`.
  The wall's hook is `window.__board` (`kind()`, `sheetAt()`): its push still reads the title's sheet until the glass is bare.

## Current state (2026-12-14): the HOG's upgrade sheet on the wall (UPGRADES on the table's ESC list)

The owner, 2026-12-14 (his answer to "switch the HOG sheet on and draw the other 7?"): "HOG only first": the HOG's sheet
tried in the game before the other units' drawings are made. Built by the art director (shots: the notes,
art-direction/hog-sheet/).

- **The way in:** the table's ESC list (on the map only) has UPGRADES after RESUME (`escListIds`'s `hasUpgrades`,
  given where the table passes `upgrades`: tableFrames.ts, `createTableUpgrades`). It opens the HOG's sheet at once (one
  unit has a sheet: no unit list yet). Escape goes back one sheet, as on every sheet under the list; Escape on the list
  rolls the screen up. The briefing's column had no room for a third lettered word (START, BACK).
- **The sheet** (`src/ui/board/upgradeLayout.ts`, pure; round 9's look, its readouts' boxes left out for the two sizes):
  HOG lettered, what it does typed; the drawing of the node in view (assets/ui/upgrades, a new `drawing` item laid
  multiplied, one of its pixels a slide texel; `upgradeArt.ts` decodes it, warmSteps waits for it), its labels typed
  from upgrades.json; under it what the node changes, from the rules' own table (`effectsOf`: `withTrees` before and
  after the node: RUNS, REARM, LANE, FIELDING, or KEEPS). Past a ruled line: FUNDS; the tree typed (each node a typed
  word: the one in view underlined, owned ticked, else its price; a path not chosen CLOSED); BUY or REFIT lettered for
  the node in view (struck through, no press, while the funds do not pay); BACK.
- **Buying** (`src/ui/table/tableUpgrades.ts`): the table's `buyTree` (the progress saved), the case shown with the new
  model, the hatched mission's battle laid ahead again. The battle reads the trees as before (missionTable.ts withTrees).
- **Other units:** no sheet (`hasUpgradeSheet`); nothing of theirs shows.
- **Shots:** `node tools/upgradeSheetShots.mjs <out> [WxH]` (the case room, a save with 1 490 funds; room.json: the
  progress saved, Escape back).

## Current state (2026-12-13): the mission briefings on the wall (Geisa's four)

The owner approved the briefing slide (round6/brief-final6.png, "Approve, build it"; the art director's spec, the lead's
notes art-direction/briefing-upgrades/SPEC.md) and narrowed it to Geisa ("concentrate on polishing geisa").

- **The way in:** a press on a mission's area (or its digit) hatches it and pulls the wall's screen down with its
  briefing (`src/ui/table/tableBrief.ts`); with one up already, the slide changes (whiteboard.ts `change`). START (Enter,
  the keys' default) rolls the screen up and, once it is up (`step`: `wall.lift` 0), runs tableInput.ts `start` (the
  dive). BACK (Escape, Backspace) rolls it up; the area stays hatched. A second press on the hatched area no longer
  starts a briefed mission. The result's NEXT brings the next mission's briefing down (tableTrips.ts `riseOut`); AGAIN
  replays at once. The keys: KEYMAP's `brief` row (before `pause`, so Escape is BACK, not the ESC menu).
- **The fallback (one place):** tableBrief.ts `startsOnSecondPress`: a mission with no briefs.json entry (every one but
  Geisa's four; DAM on purpose) keeps the second press as its start and its area's `data-start`. Remove it, and its two
  callers (tableInput.ts `pressOf`, tableTrips.ts), once every mission has a briefing.
- **The slide** (`src/ui/board/briefLayout.ts`, pure): the framed map left; the column at x 189 mm (the mock-up's
  baselines): the DTG (`dtgOf`: look.hour − 4, Zulu; the day in briefs.json), MISSION n, the name lettered, the three
  paragraphs typed as briefs.json writes them (≤ 20 characters a line: the test), a rule, the stars (`starWordsOf`),
  the record line (`recordOf`: NOT YET FOUGHT / LOST / WON, n STARS, BEST mm:ss), START and BACK lettered.
- **The best time:** src/rules/progress.ts keeps each mission's fastest win (`bestS`, the battle clock the stopwatch
  shows; absent in an old save: no BEST) — gameplay's file, a minimal change; outerModel.ts's tile carries `played`.
- **The map** (`briefMap.ts`, pure: every stroke in sheet mm, `briefMarks` a generator that yields every few ms): from
  the mission's data, its baked ground (`briefMaps.json`, made by `npx vite-node tools/bake/briefMaps.ts [ids]` from the
  area: woods and towns traced from the land classes (a distance transform's buffers, marching squares), the river's
  lines unjoined, the border, the roads briefs.json names, each wave's route and our arrival road via src/rules), and
  briefs.json's choices (extent, push path, courses, units, depots, labels). The one pen everywhere (boardLayout.ts
  `PEN_MM` 1.47 mm; the mock-up's symbol sizes × `S` = 1.47: the art director's decision); bridges where a drawn road
  crosses the drawn river, confirmed by a network bridge on that road within 300 m (60 m missed: the river thinned to
  140 m moves the crossing), plus the mission's own `front.crossings`. Labels: the first place round their anchor whose
  ink box crosses no stroke's line (`labelBox(…, true)`); their ground hole is the larger box. **Never `front.reserve`**
  (the test proves the map is the same with any reserve or none).
- **BORDER is the mock-up's:** its extent, push path, roads (the mock-up's own network routes, as `pts`/`along`), courses
  and units are in briefs.json; the main arrow hollow as the approved picture has it (the spec's 4e asked a -35° hatch:
  that was concept 1's); its three bridges land within 0.1 mm of brief6_final.py's (the test). The river's lines
  are kept unjoined because the mock-up's were (joined, the 140 m thinning moved the south bridge 2 mm).
- **ULSTER** (the owner, 2026-12-13): no red arrow, hour or courses; our push a blue arrow to the north bridge, the bridge
  labelled BRIDGEHEAD in blue; his text. SOUTH BRIDGE and EAST QUARTER: hand-shaped push paths along their routes.
- **Painting** (`briefArt.ts`): one job a map (`briefMapJob`), a slice a call (whiteboard.ts's ahead queue now calls a
  step again while it returns true): the marks worked out, then the felt laid a 96 px tile and an ink at a time
  (`feltOn` got `grainY` so tiles join), then the typed labels; kept by mission id, laid with one drawImage (boardArt.ts
  drawItem's `map`); freed at the dive (`freeBriefMaps`). Pushed with `warmSoon` once the case is open, idle and its
  world laid in (the hatched first; a press before that pushes its own); never in a battle. **Traps:** feltOn made two
  dozen fresh fields a call; hundreds of tiles made collections of 40-280 ms inside the steps: its fields are pooled now
  (`scratch`). Painting while the world was still being laid in put its work on the steps too. Measures (5080
  headless): a map 600-720 steps, median 1.2-1.3 ms, p99 2.3-2.6, worst 3-4 ms; about 0.8 s of steps a map.
- **The slide is sRGB** (whiteboard.ts `tex.colorSpace`): its canvas texture had none, so the painted inks were read as
  linear and their mid-tones lifted on the wall (the briefing's red read pink, its green and blue pastel). Black type and
  rules look the same; felt-thinned fills (the result's earned stars) now read black, as painted (the notes'
  build-shots/srgb-result-before-after.png).
- **The wall's inks** (boardArt.ts `WALL_DENSITY`): the briefing map's colour inks laid denser for the wall (red 1.9,
  green 1.5, blue 1.8, brown 2.1, cyan 1.7, as powers of the light let through); the sheet picture keeps PEN (the
  approved palette, `paintSheetSlide`). **Left:** at 1366x768 a 1.47 mm stroke is about 3.7 px and the board's
  mip-mapped, colour-split sampling mixes it with the white round it, so a thin red reads pink there whatever its
  density (its core measured R 156-164 from density 1 to 1.9); sharper sampling would change every sheet.
- **A slide waits for its own marks only** (whiteboard.ts `urgent`: show and change put the slide's own steps first;
  warmSoon's `isBackground`, the briefings' painting ahead, is never waited for): with the four briefings queued, the
  ESC menu took up to 30 s to come on. Each step runs only when the last one's time says it fits the frame's 2.5 ms.
- **Our line off the border** (briefMap.ts `offBorder`): two pens, and its ticks' tips a pen clear of the dashes; the
  OP's triangle clear of both. ULSTER's win line comes from its front's `take` (TAKE THE BRIDGE: the data names no
  bridge).
- **Hooks:** the START word's hit carries `data-smoke="start"` and `data-start=<mission>` once live (whiteboard.ts
  placeHits); `window.__brief` (`picture(id)`: the sheet on the board's light, 1600×1130; `shown`, `isLive`, `warming`).
  The tools that pressed `[data-smoke="start"]` once now press the area first (walk, collapse, hudArrival, roundTrip).
- **Shots:** `node tools/briefingShots.mjs <out> [mock-up png]` (sheets, frames, border-vs-mockup.png, measures.json).
- **Left:** the DOM chapter screen's START (`.cap.start`, renamed from `go`) is unchanged otherwise. Lübeck, Harz and
  the dev chapters have no briefings.

## Current state (2026-12-13): the upgrade sheets' drawings, the HOG first (tools/art/upgradeArt)

The owner, 2026-12-13, on the art director's HOG round 9: "Build if it's good", "Yes, all units". The lead's notes:
art-direction/briefing-upgrades/round9/ (the approved look, notes.md) and build-shots-upgrades/ (this build's shots).

- **The tool** (`tools/art/upgradeArt/`, README there): offline Python (numpy, Pillow) and headless Blender 5.2, never at
  run time. `python tools/art/upgradeArt/build.py hog` renders a unit's passes from its own glb (`blend.py`: tone and
  Freestyle edges), draws each node by hand (`draw.py`, `pen.py`), copies it onto film (`film_copy.py`, the 1985
  transfer, its grain held at the mock-up's size) and writes `assets/ui/upgrades/<node>.webp` (base: `<unit>-base.webp`),
  1200 x 700, lossless, one toner colour with the darkness in alpha (multiply it on the film), plus `upgrades.json`
  (each typed label's place: the sheet types 150 M / 250 M itself, never in the picture). Set `HEAVY_LOCK` to MERGE's
  heavyLock.mjs so Blender queues. A unit is a recipe, `units/<unit>.py` (GLB, PASSES, NODES, compose).
- **The HOG** (six drawings, 272 KB together): the base; +1 RUN (a ghost second HOG); path B's +1 RUN (the second in
  plain pen, a ghost third); QUICK REARM (path B's state, three HOGs, nothing ghosted: the readouts carry it; a ghosted cart was unreadable); LONG RUN (the lane
  dark to 150 m, then three hollow pointed chevrons in a heavy long-dashed pen, ticks with 150 M and 250 M under the
  lane's near side, clear of every stroke); ROCKETS (its real effect, trees.json `weapon.pattern.width` 12 > 24: the
  250 m lane dark, the wider lane's two outer edges as long dashed lines, two ghosted rocket streaks from the wing
  pylons toward them; arms carried outward and enclosing twice-wide chevrons both crowded into a fishbone).
- **Traps:** a far chevron's outline reads as a ladder (its arms stand nearly upright on the picture): the LONG RUN
  ghosts take the near chevrons' slanted shape at the last dark one's height. Erase label boxes before drawing ghosts,
  or the erase cuts them. The Write tool's hook keeps a session in its own worktree: this branch was checked out in the
  session's worktree, not a new one.
- **Not done:** the HOG's sheet is on the wall since 2026-12-14 (above); the other units (LIGHT, HEAVY, VIPER, PIG,
  BUFF, WEASEL, COBRA) wait for the owner's call after he has tried it.

## Current state (2026-12-13): the result sheet painted at the battle's end; smoke:owner's early gate measures

The lead's follow-up to the ESC menu: after it, most battles dropped one frame of 20-30 ms about 6.5-10 s into play.

- **The cause** (its `board-warm` measures against the frames, geisa-south, the menu closed): the result sheet's marks,
  painted ahead in idle callbacks from 6 s after the board was made; each of play's worst frames sat on one of them
  (a 9.2 ms frame at 7416 ms on "rule piece 0" at 7407 ms, 6.6 ms; others on "star" and the head's text).
- **Now** (`boardPanels.ts showResultBoard`): nothing of the result's is painted during play (the idle-time `warm` is
  gone from `whiteboard.ts`). At the battle's end its real slide's marks, the whole reveal's (`rows`, full pay), are
  queued with `warmSoon(slides, isOnRise = true)`: from a quarter of the board's rise (`AHEAD_FROM_SHOWN`, 0.2 s) one
  mark a frame while it rises (the rise's own frames are 11-15 ms; two marks in one, or one in its first frames, made
  27-37 ms). The slide waits for them as the ESC sheets wait at the first ESC; they are in by about 0.62 s of the 0.8 s
  rise, so the slide lies live at 1.085 s as before (main 1.09 s): no pause. The ESC menu's pacing is unchanged.
- **The felt's grain** (`src/render/marks/feltGrain.ts`, made lazily at the first `grainAt`) is made in `mountBoard`
  (the battle's set-up, or the table room's at the page's start): made at a sheet's first mark it took 6-8 ms (the
  "rule piece 0" step) and held a frame of the rise about 30 ms. Trap: a lazy table on the CPU paints' path shows up as
  one long first step; vite-node runs `feltOn` on a stand-in canvas to time it (11 ms first, 0.5-0.7 after).
- **Measures** (3 pairs interleaved, main 82b01d74 against the branch, load under 30 %): play's worst after the start
  (3.5-12 s) 4.5-4.7 ms on the branch, 9.2-10.6 on main (its result's steps at 7.4 s); median 2.9, p95 3.4 both. The
  rise to the result: worst 15.8-17.2 ms on the branch, 16.3-17.4 on main (the rise's own frames: none of the steps').
  The lead's notes, art-direction/esc-menu/result-at-end/ (measure/: the probe, the logs).
- **smoke:owner's early gate** (`tools/smokeOwner.mjs`): it read `window.__look.slow`, which logs only frames over
  50 ms, so a start whose worst was under 50 ms printed "worst early frame 0 ms" (the earlier 73 ms was a real frame
  over 50; the smoke's own screenshots of the watch make 76-82 ms frames at 2.7-3.5 s of battle, just past the
  window). Now it sets `window.__frameLog` (lookView.ts frameLog) before the start and takes every frame drawn in the
  first 2 s of battle time, failing too if none was logged. The true value: 18-21 ms on main and the branch.

## Current state (2026-12-13): every projected text in the sheets' two faces

The owner, 2026-12-13: "Keep all text on proctor slides in one of the two accepted fonts" (Leroy Lettering, lettered;
Special Elite, typed: the wall sheets' two, boardLayout.ts HANDS). The lead's notes:
art-direction/briefing-upgrades/fonts/ (before/after shots).

- **The mission slide** (`missionSlide.ts`): the names and the circled numbers lettered in Leroy Lettering (was the
  marker face `HAND`, Ink Free), each character at the template's spacing (`LETTERED`: track and word space of a capital,
  as on the A4 sheet), gone round so its stems are the borders' one pen (`line` = tip × 1.2); the circle, the stars and
  a locked mission's cross are that pen too. **One size for every name** (`onePen`: the largest pen, 4 % steps down to
  half, at which every area's writing fits, one line before two; the grown chapters: the smallest of their pens). The
  name starts `NAME_AT` 1.0 pen right of the number's middle (at 0.82 the circle touched the B). tableScene.ts awaits
  `slideFaceIn` before the paint (else a fallback face is kept in the slide, which is kept for the page).
- **The battle's figures** (`inkWriting.ts writeOn`: a warning's and a pass's loss, a ghost's count, an edge arrow's
  count): typed in Special Elite lying on the ground (was hand-drawn felt strokes). The marks' atlas's third face is
  now `typed` (Special Elite; was Kit Mono `mono`, used only by `plateMark` and the dev sample); `ground.text`
  (markLayer.ts `groundText`) lays glyph cells on the ground, each box held square to the screen's right at the spot
  and turned there: the turn rides in the shape's glow texel (t2.w, a fill has no glow) and markNode.ts turns the pixel
  back; binning takes the box's circle. Figures typed `BOLD_PX` 0.75 px bolder (the face's stems read pale as thrown light).
  A black (film) figure cuts its film as one rounded strip round its cells (the glyph's distance field reaches only 8
  atlas px, so the cut follows the cells, not the letters): a typed strip of acetate.
- **The loss's plate** past the marks' ground (`plateMark`, on the screen): typed (the atlas's `typed`).
- **Left, and why:** the stencil face in the atlas (the dev sample's "HOG 2" and "!" only, `?marksSample`); threat.ts
  `labelMark` (the SVG overlay's group count, drawn only where the view has no world marks: not in play); the attack
  aircraft's window's round counter (aircraftWindow.ts, a picture-in-picture pane, a trial); the shelf's DYMO, the
  money and stars strips, the stopwatch's dial (physical lettering); the DOM look pages (outerScreens.ts).
- **Shots:** `node tools/missionBordersShots.mjs <out>`; the figures: `SAMPLE=figures node tools/plateShots.mjs <out>
  rung=4 geisa-south sample` (`?marksSample=figures`, marksSample.ts: the figures as play lays them in a row; the sample
  is now drawn on a front mission too, whose position is unmarked).

## Current state (2026-12-13): the ESC menu on the wall, slide changes, projector dust, stroke traces

The owner, 2026-12-13: "We need an options menu always reachable via ESC which pulls down the wall projector screen",
"the menu is a list", RESET PROGRESS "Requires confirmation", "quit will work in the desktop version", "the old slide
slides out, the new one slides in"; projector dust "Yes, build it"; stroke traces "Yes, both". The plan settled with him:
the lead's notes, art-direction/esc-menu/PLAN.md (mock-ups in mockups/, the dust's in ../projector-dust/).

- **The menu** (`src/ui/board/escMenu.ts mountEscMenu`, one controller for the battle and the case room; the board's
  panel kind stays `pause`, so the smoke's `.pause.open` still finds it): a stack of sheets. Battle list RESUME, RESTART
  MISSION, EXIT MISSION, OPTIONS, CONTROLS, QUIT GAME; map list RESUME, CHAPTERS, OPTIONS, CONTROLS, QUIT GAME
  (`boardLayout.ts escListSlide`). OPTIONS (`optionsSlide`): VOLUME scale, MUTE OFF/ON, AIM PREDICTION ON/OFF typed, one
  value column, the set one underlined; GRAPHICS, RESET PROGRESS, BACK lettered. GRAPHICS is the old G panel's sheet
  (`graphicsSlide`, head OPTIONS / live numbers, BACK). CONTROLS (`controlsSlide`, `CONTROLS` the code's real bindings).
  Confirmations (`confirmSlide`): RESET/KEEP, RESTART/STAY, EXIT/STAY, QUIT/STAY (battle only), the safe one the keys'
  focus. CHAPTERS is the old map menu (`mapsSlide`, now with BACK; `tableOpening.ts chapters`). The pause panel
  (`mountBoardPause`), the G panel (`mountBoardGraphics`, `graphicsKeys`) and the table's own Escape menu are gone.
- **Keys** (`boardKeys.ts pauseKeys`, KEYMAP's `pause` row now in the table and the battle; the `graphics` row and G are
  gone): ESC opens; open, ESC goes back one sheet (on the list rolls the screen up), Space/P roll it up, arrows focus,
  Enter presses, - = the volume on its scale. A press or Enter only once the sheet has landed (`board.isLive`).
- **The slide change** (`boardLayout.ts slideChangeAt`, `SLIDE_CHANGE`; `whiteboard.ts change()`): out 0.12 s eased in
  (cubic), 0.04 s bare, in by a hand (`handPush.ts`, below). Deeper:
  out left, in right; back reverses. The new picture is painted when the light is bare. The shader's `acrossU` moves
  only the sheet and its ink; the light stays put.
- **Hover:** `HOVER_PEN.density` 0.84 (was 0.6): about twice the ink, clearly lighter than the chosen line at 1:1.
- **Projector dust:** on the glass, `boardArt.ts glassDust()` (9 specks and a hair, 0.955–0.985) on a pane of its own
  over the face (`dustMesh`, multiply-blended, alpha kept), deepened by `DUST_GAIN` 3 because the multiply is before
  AgX, whose shoulder flattened 4 % to nothing. **Trap:** sampled in the face's own shader, it made the face's
  pipeline (built in the battle's start-up frames by the board's warm-up) slower to compile, and the start-up's worst
  frame about 25 ms later; keep the face's shader lean. In the beam, `beamMotes.ts`: 26 instanced quads in the cone from a lens below the view to the pool, CPU-placed
  each frame the screen is out, ×0.15 over the lit pool, none seen below the wall's foot (they read as dots on the
  shelf's DYMO). **Trap:** the battle's overlay pass is laid over the world by its alpha; AdditiveBlending's alpha over 1
  cut the world out under each quad (dark squares). The motes use CustomBlending: colour One+One, alpha Zero+One.
- **Nothing moves on the wall at rest** (the owner, 2026-12-14: "a subtle breathing animation ... I don't want that"):
  the beam's motes and the table's (`tableMotes.ts`, seen through the dark room under the screen) hold their places
  and lights; they drifted and twinkled on 3-6 s sines.
- **A hand lays every slide on** (`src/ui/board/handPush.ts`; the owner, 2026-12-14, with a reference of a lecturer at
  an overhead projector: "the slide reaches the projector one side first, while the other side is still in the hand and
  lifted ... it is not in its correct final position. The professor asses the position and then refines it with a
  nudge"; no hand or hand shadow): pushed in at full speed to a firm stop (the last 28 % of the push decelerating
  evenly), its trailing side lifted (`lift` 1 to 0.8); the lifted side let fall in `FALL.s` 0.09 s; flat, off its place
  by a fresh error (along ±0.4-1.8 % of the width, short or past; across up to 1 %; turned 0.15-0.8°); a pause of
  80-150 ms; one smoothstep nudge of 150-250 ms. The slide change's push 0.18 s, the board's (`MOTION.handS`) 0.22 s,
  the opening's to end by its beat's end (`HAND_TAIL_S`). **The lift on the face** (whiteboard.ts `LIFT`, `liftU`,
  `liftSideU`): graded from the edge on the glass, the lifted side's picture magnified about the light's middle (up to
  12 %, undone in one step in the face's shader) and out of focus by a mip bias (up to 3.2 levels), its cut edge
  softened: no extra pass or taps. The error is the UI's own random (`newHandError`); `seedHands(n)` (and
  `window.__board.seedHands`) makes it repeat; `__board.sheetAt()` reads the sheet's push, across, down, turn and lift;
  `__board.stepBy(s)` with `slow(0)` steps the board on a fixed virtual clock (the pictures' frame-by-frame proof).
  Pulled off as before (`pushed`, reversed: a quick slide-off).
- **Stroke traces** (`boardArt.ts TRACES`, `?traces=off` for before/after pictures): `ribbonOn` varies each typed
  letter's optical density (0.8–1) and thins soft patches within it; `feltEdgesOn` lifts a felt stroke's core slightly
  (screen-blended white, 0.075, 0.45 of the tip), so its edges read darker. No specks, no end blots.
- **AIM PREDICTION** (`src/ui/aimPrediction.ts`, localStorage `strikedefender.aimPrediction.v1`): off, battleMarks.ts
  hands the columns' marks no aim (no time strips, no ghosts); the units' bullseyes where they are now stay.
- **RESET PROGRESS** (`outerLoop.ts resetProgress`): a new game's progress saved (stars, money, unlocks), the settings
  kept, the page loaded again on the case at once (`tableOpening.ts skipOpeningOnce`, sessionStorage, read once).
- **QUIT GAME** (`src/game/desktop.ts desktopQuit`): shown only when the desktop wrapper has set `window.__strikeQuit`
  (called) or `window.__strikeDesktop = true` (then `window.close()`). No wrapper exists yet; the browser build has
  none, so no QUIT GAME.
- **The table room's sound:** the page's audio now reaches the table (`InPage.sound` → `TableControls.sound`).
- **Nothing of the menu's is built or painted during play** (a battle's frame came 27-34 ms while its sheets were
  painted ahead in idle moments): at the first ESC the list's marks are painted in slices of the frames
  (`whiteboard.ts warmSoon`, `AHEAD_MS` 2.5, one mark at least; the slide waits for them), then the other sheets', OPTIONS
  first (a slide change holds on its bare light until its sheet's marks are in). The dust pane, its texture and the
  motes are hidden in the board's start-up warm-up and built at the first ESC too (its opening: 15-16 ms at worst). The
  result's marks are painted at the battle's end, not in play (next section). A level rule's felt is told its way
  (`feltOn(..., 0)`: no direction finding, the rim's blur down the columns only), and a long rule is painted in 320 px
  pieces (`ruledSteps`, grain carried on with `grainX`), each its own step. Every mark painted ahead is a `board-warm` performance measure, every slide painted a `board-paint`;
  escMenuShots' measure lists them per window. **Measuring start-up:** main's own start runs a 250-380 ms main-thread
  task (layBattle → frontOnGround → openStreets) that may land in the first 2 s of frames: judge start-up on the
  median and p95 frame, not its worst.
- **Shots:** `node tools/escMenuShots.mjs <out> battle|room|traces|measure` (`__board.changeS()` and `slow(0)` freeze
  a slide change for the strips). whiteboardShots, wallIntroShots and againCheck reach GRAPHICS and CHAPTERS through
  the menu now.
- **Not done:** motes are drawn over the overlay (in front of the shelf's area too, faded out there); the wall's real
  projector in the world is Rendering's. F2 and F4 (dev keys) are left off CONTROLS.

## Current state (2026-12-13): two sizes on every wall sheet, lettered and typed; underlines, not rings

The owner, 2026-12-13: "Throughout all the menus, briefing, debriefings, upgrade screens that happen on the projection
on the wall, I want Only two font sizes"; his picks "Leroy plus typed" (Routed Gothic for the lettering) and "The
handdrawn circles as selections clash with the neatness of the slide. Try underlining the selection instead." The art
director's research and mock-ups: the lead's notes, art-direction/two-sizes/ (findings.md, mockups/).

- **Two hands, no third** (boardLayout.ts `HANDS`; an item has a `hand`, no `size` any more): **lettered**, Leroy
  Lettering (Routed Gothic subset and renamed, OFL: src/ui/fonts/leroy-lettering.woff, its licence beside it, NOTICES.md),
  capitals 8.9 mm on the A4 sheet, letters 1.22 mm apart and 4 mm more between words; **typed**, Special Elite at 4.2 mm
  capitals on a 4.4 mm pitch, each character in the middle of its cell, the slashed zero. Lettered: one title a sheet
  (PAUSE, GRAPHICS, the mission's name), the result's WON/LOST, the choices pressed (MAP, AGAIN, GO ON, NEXT, the
  map menu's chapters). Typed: everything else. Nothing shrinks to fit: lay it out again.
- **Laid out in the sheet's millimetres** like the mock-ups (`uOfMm`, `vOfMm`, `mmV`; the A4 constants moved to
  boardLayout.ts `A4`, boardArt.ts `SHEET` reads them): margins 24 and 273 mm, the head line typed at 22 mm ("POINT
  ALPHA", "SHEET P/G/M" or the time), the title lettered at 44 mm, typed lines 9 mm apart. The lettered widths come from
  the face's own advances (`LETTERED_ADVANCE`, `lettersAt`), so the layout's widths, the painter's and the hit boxes agree.
- **One black pen** (the lead, 2026-12-13): every mark on the sheets is the black felt tip at one width (`Ink` is
  `'black'` only): WON and LOST are told by the word, the ticks, the cross and the scale's tick are black.
- **Selection:** a chosen word is underlined (one ruled felt-tip line, square-ended, `paintRuled`); the hovered one gets
  the same black line as a light pass (`HOVER_PEN.density` 0.6: it reads about 45 % as dark as the chosen line once lit) from the board's shader (`hoverLine`, laid left to
  right in 0.14 s), a scale's under its figure. The blue hatching and the rings are gone. Rules and graduations are ruled straight, square-ended. The pause's
  mute is now OFF and ON (`mute-off`, `mute-on`), the set one underlined.
- **The opening's sheets** (the owner's picks of 2026-12-13, the lead's notes art-direction/intro-redraw/):
  FEZ GAMES "A, outlined fez" (`logoSlide`: the fez B outlined in felt tip, boardArt.ts `fezOutline`, a hat over FEZ,
  GAMES under it, lettered); POINT ALPHA 1985 "A, briefing head" (`titleSlide`: EXERCISE ONLY / DTG 140430Z JUN 85
  typed, the title and 1985 lettered, OBSERVATION POST ALPHA - RASDORF - GEISA typed under them). The loading "Yes,
  typed out": that line is the board's year layer, coded character by character (openingTimeline.ts `typedOrderOf`,
  wallSlides.ts); 1985 is whole from the start. The red stencil logo, the stencil year, fezLogo.ts and the stencil face
  (its file and licence) are gone; the olive splash (index.html, look/game.html) letters POINT ALPHA 1985 in Leroy
  Lettering too. Grep index.html and look/*.html when a font goes: smoke:owner loads them.
- **The result's blur in the shots** was the shot tool's: whiteboardShots dragged the resolution lever down and left it
  there, so the result (shot later) drew at a lower resolution. It now drags it back to 1.00 first. The board is drawn
  in the picture, so a player's lowered resolution softens it too.
- **Faces:** `slideFaceIn({ typed, lettered })` waits for both; the room awaits them before painting the title.
- **Traps:** the typed size is small on the laptop's screen (about 8 px capitals at 1366x768 on the battle's board): the
  ink must stay crisp (no felt pass on type). Shot tools' drag points are in sheet mm now (whiteboardShots.mjs `uOf`).

## Current state (2026-12-13): FEZ GAMES on the wall again; clear slides, one even light

The owner, 2026-12-13: "The FEZ logo never shows during the intro"; on the title slide "The bottom right corner border
effect of the slide is showing outside the projected light", "The black dots are horrendous", "The darkest part should
be the outline of the number"; the blank screen's whiter bluish rim and yellower middle wrong; slides "visible by a thin
edge and a VERY VERY VERY SLIGHT darkening".

- **Why FEZ GAMES never showed:** tableScreen.ts draws the opening's later beats once behind the olive screen
  (`frames.draw([[4.7..], [6..], [12..]])`) before its clock starts at 0. tableOpening.ts `showWall` stepped the wall's
  slide one way (logo, then title once t passed the logo's pull out), so those primes left the title up; from t 0 it
  was driven by the title's push (0 until 5.5 s): a bare screen where FEZ GAMES belonged. The slide is now the one the
  time calls for (openingTimeline.ts `wallSlideOf`, tested). Also, whiteboard.ts no longer holds a picture painted
  already (the opening's slides) until the panels' typed face is in (`isFaceReady`): only a slide it types waits.
  #659's strip missed it: it held the beats after the opening was over. `wallIntroShots.mjs` now shoots the live
  opening of the cold page first (`live-*`, the strip's first row).
- **One even light** (whiteboard.ts `LIGHT`): the table lamp's colour (0xfff6ea) everywhere, a gentle falloff (0.12),
  no blue rim, no warm middle, no stage-glass dust (the battle sheet's picture is no longer read there; its
  `sheetPicture` export went with it).
- **The A4 sheet** (the owner, 2026-12-13: "acetate sheets are A4 rectangles"): drawn by the board's shader, not painted
  (boardArt.ts `SHEET`): square corners, 1.414 to 1, as large as keeps the corners inside the light's cut ones
  (|2u-1| + |2v-1| = 1.76 at its corners; the pool's soft edge starts at 1.84); its body 0.985 of the light, neutral;
  its cut edge about 3 texels, at least a screen pixel and as much fainter (fwidth). The slide's picture (every
  panel's marks, the wall's title pictures) is drawn at `SHEET.content` (0.92) about the middle inside it: the
  boxes, scales and `at`/`pageOf` all stay in the picture's own u v (whiteboard.ts maps the pointer and the page).
  No fingerprint on the board's sheet any more. The case's slides' body (slideArt.ts `PASS.body`) is 216 of the clear
  222 (was 209); projector.ts `SHEET_BODY` and wallSlides.ts `BODY` follow it by hand. The logo's case sheet edge is
  taken off on the wall (wallSlides.ts `edgeOff`).
- **No blots:** slideArt.ts `tracedOutline` lays no rest spots or hiccups (the logo, the year, the names). The year's
  outline is its darkest ink, laid mostly inside the digits' edge (`YEAR_INK`: inside 0.85), its fill lighter (0.85).
- **Shots:** `node tools/wallIntroShots.mjs <out>` (live row first), `node tools/whiteboardShots.mjs <out>` (pause).

## Current state (2026-12-13): the owner's mission borders on the chooser

The owner, 2026-12-13: "correct the mission selection projection with these borders" (his drawing on the whole-table
map, the notes' gameplay/geisa-campaign/owner-mission-select-borders.webp: 2000 px over 7000 m, x = -3300 + 3.5 px,
y = -1750 - 3.5 py, its edge numbers agree; the relief's cut is about that same box).

- **His lines** (`missionBorders.ts DRAWN_BORDERS`, by chapter id; Geisa only): the border, the L1026 on up the Ulster,
  and Geisa south, in the area's metres, meeting exactly at J1 (on the border at the L1026) and J2 (Geisa), run 400 m
  on past the map's edges; and a point inside each mission's area (his circled numbers), by mission id. Traced by
  `tools/traceBorders.py` (not shipped; Python, numpy and PIL): near-black pixels (the woods are dark green), closed by
  a 7 px disc (the map's white glyphs cut his strokes), the biggest piece (the circled numbers stand apart),
  Zhang-Suen thinned, the three strokes as shortest ways over the skeleton between their ends (the thinning's spurs
  and staircase triangles ignored), the through stroke laid straight over a junction's width (a skeleton bends toward
  a branch), a Gaussian of 5 px (17 m: the tremor gone, the wiggles kept), Douglas-Peucker at 2 m.
- **The areas** (`missionSlide.ts grow`): with drawn borders the lines are walls (2 cells wide, cost 1e6) in the same
  grid and `areasOf` grows each area from its point up to them; the sites are his points, not the missions' places.
  **The missions' places do not lie in his areas**: BORDER's and ULSTER's places are both west of the border (his area
  1), SOUTH BRIDGE's north of Geisa (his 2), EAST QUARTER's south-west of Geisa (his 3). Left for the owner to
  decide (the places are gameplay's, not moved here).
- **The strokes** (`drawnBorders`): each line itself, through its points' midpoints (quadratic curves), one path with
  the map's edge, as wide as the grown borders' line (tip × 1.2, the same pen) at full ink (where two overlap, the felt
  holds the densest ink: no darker spot), the lines clipped to the edge stroke's outer side, then `feltOn` as before;
  the hover's ink on the second layer the same path tip × 3.2 wide. `feltKept`'s key takes the lines too.
- **The hover's bolder line** (the coordinator, 2026-12-13: it was a staircase with a pale fringe at 1:1, as before
  this change): the projector chose the second layer's ink by the pixel's area or one 18 texels off it, from the
  grid's cells, so the cut fell inside the ink along a stepped edge. With drawn borders `bandCodes` codes every pixel
  within the hover's ink (and 1 px plus the lens's colour split, `BAND_PAST`) 128 + the areas whose edge runs by it
  (a bit each, areas 0-3) × 8 + its own area + 1: each line's pieces between junctions bound the areas either side of
  their middle, the map's edge the area inside it. The projector inks a band pixel for those areas' hover alone
  (`isBand`, `bandBit`), so each area's bold line is its own edge's curves, never cut. The grown chapters keep the
  18-texel test. Costs about 100 ms of the paint (the masks' two canvases read back).
- **The writing** (`fitted`, missionAreas.ts `boxIn`): with drawn borders the whole writing (circled number to the
  name's end, the stars) is laid wholly inside its area, clear of its lines by a pen and a little, as near the area's
  middle as it goes, the largest pen that fits (one line or two). The grown chapters keep the old placement.
- **Shots:** `node tools/missionBordersShots.mjs <out> [WxH]` (opening off, twice the pixels: the overview, each
  area hovered; measures.json: the slide's paint, `mission-slide-paint`, a performance measure in tableScene.ts).
  Before/after, the junctions and the hovers: the notes' art-direction/mission-borders/.
- **Paint:** the slide's first paint 566 ms before, about 420 ms after (5080 headless): the cells' thousands of discs
  gone, the band codes added. The chooser's frames unchanged: six samples of 300 each way, CPU 3.2-3.3 ms, worst
  5.2-7.7 ms before and 5.3-6.1 ms after (the first sample after the case opens is the highest; a single 14-17 ms
  reading earlier was that).
- **The focus and the dive** (the owner, 2026-12-13: "Move each into its area"): the slide's focus per mission (its
  site: the writing's pull, the area's seed) is already the point inside his area (`inside`). `position` is the
  rules' defended position: not touched. The JSON's `pin` feeds only the old DOM chapter screen (outerScreens.ts, the
  look gallery), not the case. The sites' `roads` are built but drawn nowhere. The dive's target is the battle's own
  opening camera (`look.camera`), and each one's `at` already lies in its own drawn area (BORDER (-1150, -4100) in
  1, ULSTER (-150, -3650) in 2, SOUTH BRIDGE (380, -4780) in 3, EAST QUARTER (1100, -4460) in 4): nothing to move.
  Dive shots: `missionBordersShots.mjs` `dive-<k>-start|end`.

## Current state (2026-12-12): the black aim, round 5 (the default; one pen, the HOG's chevrons)

The owner, 2026-12-12 (his pictures 1 to 3, the HOG's strafe far, mid and close; 4, the chevrons): "make black aim the
default ... All strokes on the map have the same width (the stabilo felt tip pens). Make the aiming pattern a series of
chevrons indicating direction instead of a pill. The proportions issue are also present with the cooldown cursor".

- **Black is the default** (projector.ts `AIM_BLACK`): `?aim=green` switches back to the green. With no `location`
  (the tests) it is black too.
- **One pen** (projector.ts `PEN_M`, 1.6 m on the table: about 3 px at play distance, 1.4 far, 9 close): markNode.ts
  draws every stroke on film that wide whatever width it asked for (`isPen`). Thinner than a px far off, it is drawn a
  px wide and as much fainter (`pen`: the same ink across it), never widened; its lens fringe is held to half its
  width (`PEN_PARTING`: a thin line far off was all fringe, a rainbow hatch at a low angle). Held to the ground, a
  spike's two sides at a grazing view lie as far apart on the screen as the pen is wide: no streaks (#656's
  `leastPx`/`leastSquash` are gone). A film stroke's strength is its alpha from `FILM.fullAt` (0.85) up full black: the
  preview's lighter hand is a grey (`FILM_PREVIEW.ink`), no thinner stroke. `FILM.inkWidth` is gone.
- **Held to the map** (`MAP_MPP` 0.55, the metres a px covers at the mid camera; thrownKit.ts `mppFor`, `spotFor`):
  every px size of a mark on film (rings, dots, ticks, the band, the cursor's rings, the time ring, the target's ring and
  ticks, the slots, the launch diamond) is laid at that many metres a px, so it looks as before at play distance and
  scales with the map at every zoom. Green keeps its screen sizes.
- **The HOG's chevrons** (callMarks.ts `chevrons`, `CHEVRON`, `isChevrons`): a strafe on film is a row of hollow
  chevrons (each a six-point outline: a band bent to a point) pointing the attack's way, nested as in the owner's
  picture 4 (each one's point just inside the notch of the one ahead, an even gap between bands: point 0.8, band 0.55,
  pitch about 0.95 of the half width, stretched to fit), the first's wings on the lane's start, the last's point on
  its end; the lane's half width `max(radius, BAND_PX × MAP_MPP)`. (Over a wood's edge the ground seen under the
  crowns pulls them a little together on the screen; on the ground they are even.)
  No pill, dots, rings or ticks. One inkless band of film round the lane (5 m margin), the chevrons `filmUncut`.
- **The cooldown cursor** (orderMarks.ts `cursorRing`): its rearmed share inked black over the pale ring on the ring's
  own circle, from its top as the screen sees it, clockwise (the art director: an arc outside the ring read as a second
  ring); both on one inkless disc of film, `filmUncut` (their own cutouts left a hole in the middle at close range).
- **The front's lines in the same pen** (the owner, restated 2026-12-12: the border and the front lines too): the
  dashed border (sourceInk.ts `BORDER`) and the rear edge (rearEdge.ts) are drawn `pen` (Ink.pen, flag 512 in the
  shape's texel: the shader's `isPen`), the zones' blue and red outlines (frontZones.ts) PEN_M wide in their own shader,
  their inset held to the map (`INSET_M`), a px wide and fainter under a px, their fringe capped the same. Far off they
  are thin, as a pen line on the table is.
- **Every thrown stroke in the pen, every ground mark held to the map** (the owner, via the coordinator: the sources'
  outlines and letters, the vehicles' rings and the enemy's arrows too): thrownKit.ts `thrown` carries `pen` (its
  `width` only the reach past the ground; `dotInk`'s solid dots are not pen), and `spotOf` lays every px-sized mark at
  MAP_MPP (no squash any more: a ring is the ground's circle at any tilt). The ghosts' and the picks' bullseyes, their
  ring as they pop in (pen), a column's end bar and a pass's chevrons are held to the map too. Off-screen arrows at the
  view's edge (edgeInk.ts) and the writing (inkWriting.ts) scale with the map with them. Not pen: fills (bullseye
  discs, a column's strip band, the zones' wash) and the marks laid on the screen past the ground.
- **Film ink unbent:** a mark on film is measured with the sheet's fine bend taken back (markNode.ts `seenAt`), its ink
  and its cut alike: the pen line bent by a strong flaw looped round a crown (the woods' close HOG shot).
- **Shots:** `node tools/aimShots.mjs <out> [query]` adds `-cool` (the LIGHT battery's cursor 40 % through its
  cooldown, `stageCooldown`) at every camera and `field-<cam>-pending` at every camera; `LINES=1` the front's lines
  (`__strike.penLines()`: the rear edge's middle, the border's nearest point; the front's middle) at every camera,
  `SPOTS=none UNITS=none` for those alone, `MISSION=geisa-hold` for the border. The r5 sheets in the notes,
  `aim-black/r5/shots/sheets/`.

## Current state (2026-12-12): the black aim, round 4 (the owner's six notes, `?aim=black`)

The owner's notes on the black aim (his pictures, 2026-12-12) and what answers each; green stays the default.

- **Subtler film:** `FILM.pass` 0.88 (was 0.68) of the light under it (projector.ts).
- **No ring on a gun's zone's edge:** it was B, the drag's end drawn as a ring, and implied a way the salvo has not.
- **A gun's aim is one spiky black outline** (his picture 5; callMarks.ts `burst`): 20 spikes by hand (the art
  director's review of #656): uneven gaps, lengths from a stub to twice the average (short ones the most), the long
  ones leaning; seeded by the weapon's name (the preview, the held call and the ordered one match). Its stroke
  `BURST.strokeM` m wide on the ground, at least `leastPx` px seen square on and fewer at a slant (to `leastSquash`:
  at a low angle a spike's sides lie a few px apart and a full-width stroke ran them into streaks). No tint, dots or
  rings; the cursor's ring is not drawn over a preview on film; an ordered gun call's time ring sits at its middle,
  inside the spikes. `&burst=fill` fills it grey (0.45) with no stroke, to compare: one fan, a fill on film drawn whole to
  its edges with its soft edge laid outside them (markNode.ts: the fan's triangles met at half cover on their rays, a
  seam on each and a speckle at the middle), and no felt grain in it (each triangle's heavier rim streaked it): one
  flat grey. At a low angle over the woods' spot the zone's far half cannot be seen: the ground beyond the aim falls
  away at about 22 %, steeper than the 20 % sight line, so its far side is cut at the brow as a straight line (as
  every ground mark there, green or black, before this round too). The LIGHT and HEAVY batteries share it (only their radius differs).
- **No line round the film, one flat tint:** `filmOver` dims the light under the cut by `FILM.pass`, only its red's
  step a little out and its blue's in (`fringePx`); no dark edge. A lane on film has no tint of its own (the film is its
  tint).
- **The film's margin is held to the ground:** `FILM.marginM` (5 m: about 9 px at play distance), the same piece of
  film at every zoom and tilt. Each film mark is cut by one inkless carrier (a gun's: a disc reaching its spikes' ink,
  centred; a lane's: a band round its line reaching its edge, rings, ticks and dots, `filmCarrier`); its inked shapes
  are `filmUncut` (Ink flag 256, the shader's `t0.y mod 512`) and cut none.
- **The low angle's lobes (his picture 4), found in renders** (`?dbg` switches on a throw-away copy: no end ring, no
  dots, plain joins, no sheet bend; the sheet in the notes, `aim-black/r4/shots/sheets/lowclose.png`): the margin was
  9 px measured along the shape's way across in the world. At a grazing view that way is sheared on the screen, so the
  margin was a full 9 px at each corner of the zone's 24-gon and less between: a scallop at every corner, worst at the
  ellipse's ends. The smooth join and the dots were not it (the scallops stayed without them); the end ring, laid larger
  than the zone's edge at a tilt, added the one pointed lobe at the zone's end. A margin in metres is the shape's own
  offset on the ground, round at any tilt.
- **Shots:** `node tools/aimShots.mjs <out> [query]`: the time stopped; the open field (a meadow ringed by woods south
  west of the lead's town) and the woods' spot A; cameras far 1400 m, mid 650, close 220, low (el 0.2 at 420 m; `CAMS`
  adds `lowclose`, el 0.25 at 260 m); the LIGHT's and HEAVY's preview and held aim, the HOG's strafe held, an ordered
  LIGHT call's time ring; 1:1 and 3x crops; the film's margin measured from the aimed and bare shots along four screen
  ways; the frame gaps (`UNCAPPED=1` past the vsync). `SPOTS`, `UNITS` and `NOPENDING` narrow it.

## Current state (2026-12-12): cooldowns on an acetate flap

The owner's pick of 2026-12-12 (take C of three mock-ups, art-direction/cooldowns): a unit's charges and its one
cooldown (#648, `src/rules/cooldown.ts` `CooldownView`) drawn in grease pencil on a clear acetate flap over its
cut-out. It replaces the projector's timer round the cut-out's edge and the rounds' dots of light: one cooldown look.

- **Data:** `battleHud.ts` passes `cooldowns` (the rules' `cooldownOf` for each card, as the Snapshot's `cooldowns` are
  made; none for a unit still arriving) to `shelf.update`; `slotShow.ts` `show` reads them. Pure mapping in `cutOut.ts`:
  `flapOf` (ready: a filled pip a charge left, rings for those spent; `gap`: the last charge left filling by
  `gapDone`; `cooldown`: all rings, hatched share `1 - cooldownDone`, seconds `ceil(leftS)`, never 0; `down` or none:
  no flap, the lost look as it was), `flapSteps`/`flapKey` (pips in 8 steps, the wipe in 64, whole seconds: the flap is
  painted again and the shelf drawn only when one moves on), `FLAP_END`/`endStep` (the end's moment, 1 s in 10 steps).
  A unit arriving shows its time to come as a cooldown (`arrivalOf`), its pips filling together as it lands.
- **The flap** (`flap.ts`): one canvas for all six bays (a column a bay with an 8 px gutter, so their mips never
  bleed), one `MeshStandardNodeMaterial`, one mesh (sheet plus tab) a bay: one draw a bay, as the timer's strip was; the
  pip board's two instanced draws are gone with the dots (`shelfPips.ts` deleted). The sheet lies within the rim
  (no wash at all: 3.5 % of white film under the shelf's strong lamp hazed the whole cut-out, 56 to 90 of 255), a
  faint cut edge and the hinge tape's edge along the front. Its depth is drawn as if it lay 70 mm higher
  (`vertexNode`: the clip position's own xy, the lifted point's depth): a model lying in the cut-out (a COBRA's rotor
  65 mm) is under the film, one picked (held 80 mm up) or flying in is in front.
- **The pips** sit on the flap's **tab**, which runs on from the cut-out's front edge over the foam and the rail's top
  lip to just short of the DYMO label (world z 0.104 to 0.157; the label's top edge projects at about 0.1575). No
  model ever projects there: whatever of a model shows above the foam projects behind the cut-out's front edge (its
  base is hidden by the foam's front wall). White wax, round as seen (drawn 1.75 times as deep as wide), about 14 x
  7 px at 1366 x 768, every pip the same whatever the count, laid from the tab's left; COBRA's four span 0.24 m. The gap's filling pip fills from the left; a gun's shells stand at the front right, clear of the row.
- **The hatching:** black grease-pencil strokes (`HATCH`: 7 px apart at 1366 x 768, about half as wide, about 48
  degrees as seen), with clear gaps so the foam and the model's silhouette show through (the coordinator's note on the
  first #652 sheets: a solid black block covered the model). The strokes are laid out once a bay (seeded) and drawn at
  each painting from the wipe on, each one ending at its own ragged point about the wipe's line (never a ruled edge),
  a little smear left behind it; the seconds in white wax at the flap's right end (where the
  wipe ends), about 19 px tall at 1366 x 768. **The end:** the last hatching's area smeared and fading, every pip
  filling from its middle out at once, then at rest (the model's own ready lift still plays for a rearm).
- **Gone:** the timer (`timerOf`, `lightTimer`, `TIMER_LOOKS`, `BEAM`, `edgePath`, `timerLight`, `writeTimer`), the
  ready flash, the rings' pass (`drawRings`, `RING_LAYER`, `fillStep`; `shelfDrawOf` is now whole or none),
  `tools/shelfRingShots.mjs`. The store keeps its items' rounds as dots (`cutOutOf(x, shells, true)`).
- **Shots:** `node tools/cooldownFlapShots.mjs <out>` (geisa-south, 1366 x 768, the four states through
  `__strike.stageFleet`/`stageCooldown`, the end as a strip, every unit type, the frame time).
- **Traps:** the hook's `stageFleet` makes the cards again and `battleHud` resets the pick to 0: pick again after it
  (`pick(9)`: none). A unit in its charge gap with no flight shows away (hudModel's `returning`): its cut-out empty.
  Python writing files on Windows turns LF to CRLF unless `newline=''`.
- **Not done:** the store's dots of light are still emissive (not grease pencil).

## Current state (2026-12-12): the aim in black on its cutout of film (`?aim=black`)

The owner, 2026-12-12: "I want to try the aiming symbology to be black, it isn't visible enough as it stands. I would
also like the symbology to be drawn on a little acetate cutout, so that it filters out a little more projector light and
has a visible edge like the slides in the intro." Behind a switch to compare: `?aim=black`; green stays the default.

- **Black ink** (src/render/marks/projector.ts `AIM_BLACK`, `AIM_BLACK_INK`, `AIM_BLACK_IDLE`; the console style's
  `AIM`): every aiming mark (the call's lane, its rings and dots, the cursor's ring, a guided weapon's target and launch,
  a hovering aircraft's reach) in a black felt tip, subtractive as all ground ink is. The HUD chip's arc stays green
  (on dark glass). The hovering reach reads `call.rgb` now (it read the chip's arc: the same colour in green).
- **Dense and broad:** a film shape's stroke is drawn `FILM.inkWidth` (1.75) times its width, at full strength
  wherever it lies (its alpha and the haze not thinning it; a fill keeps its own alpha: the lane's tint), the felt's
  grain only `FILM.grain` of it: near-black as the case's slides' black.
- **The cutout** (markNode.ts in drawShape and drawTile, projector.ts `FILM`, `filmOver`): a ground shape in a film ink
  (`FILM_INKS`, flag 128 in its texel) lies on a piece of film cut `FILM.marginPx` round its ink, one clean line (a cut
  that wandered along the stroke read beaded); the cutouts of a mark's shapes joined by a smooth minimum (a lane's edge
  of dots and dashes cut a scalloped edge otherwise). Under it the light is dimmed to `FILM.pass` (0.68: 0.8 did not
  show at play distance); its cut is a thin dark line, its red a little out and its blue a little in (the intro's
  slides' fringes). No texture: the samplers are unchanged. The binning reaches `FILM.reachPx` further for a film
  shape. A large film shape (the hovering reach's disc) is a large piece of film.
- **The cut over the woods (the art director's check, 2026-12-12: it stepped and notched at the crowns' outlines):**
  four causes, all fixed in markNode.ts. (1) A film shape faint under a crown (a thrown stroke, the lane's edge) gave
  no cutout there, so the cut fell back to the fill's: film shapes are drawn whole now (`shown` 1: the film and its ink
  lie over the table, trees or none). (2) The ground's point under a pixel took two plain steps down its ray from the
  depth's point: from a crown over a slope it stayed metres off, differently at each crown's outline; it now takes a
  step then GROUND_STEPS secant steps, centimetres wherever it set out from. (3) A fill's cut was measured in px across
  the screen's x only (a triangle's `normal` is east), so its margin was a third as wide up and down the screen at a
  grazing view (the ring 3 to 4 px inside the cut): `shapeDistance` returns the triangle's true way across
  (`cutNormal`). The cuts of one run (a polyline's segments, a fill's triangles) take their plain minimum (`run.piece`),
  the runs joined smoothly (`joinFilm`): a smooth minimum between segments bulged the cut at every corner. (4) The
  projector sheet's flaws bend the light up to `LAY.bendM` (8 m): the cut bent with them waved and looped round a strong
  flaw (the HOG band's nick at the wood's edge). The cut takes back the sheet's fine bend (its bend less the bend read
  `FILM.bendBlur` times coarser), to first order along the shape's way across: it moves with its marks, unwaved. (A
  debug grid of the ground point, drawn before and after the bend, found this: the trap is that the bend, not the
  canopy, made most of the nicks.)
- **The preview before a press, on film** (src/ui/callMarks.ts `FILM_PREVIEW`; the console's `previewRgb` the black ink
  under `?aim=black`): the graphite sketch could not be found over dark woods. Under the black aim it is the aim's own
  black on its own cutout, a lighter hand (strokes 0.55, dots 0.7, tint half of the drawn call's), no pale under-stroke;
  the press inks it in at full weight. Green's preview is unchanged.
- **Shots:** `node tools/aimShots.mjs <out> [query]` at 1366x768 (geisa-south from the case, the LIGHT battery's preview
  and the HOG's strafe held over the lead column, 2x crops; the frame gaps with the strafe held; then the art director's
  three spots over the dark woods, A deep in them, B a block, C their edge: the preview, the gun held and the HOG held,
  each whole with 1:1 and 3x crops).

## Current state (2026-12-12): the opening and the map's choice on the wall

The owner (end of the lead's `art-direction/panels-whiteboard.md`): "Open on the wall" and "Map choice will be
controlled from a menu on the wall"; the case's lid carries no projected name any more.

- **One screen for the case room** (`tableFrames.ts wallOf`, `TableParts.wall`): the wall and its screen (src/ui/board,
  as the panels') fixed to the table's camera, filling the view (`fill`), made with the room's first frame and taken
  away with the table (`panelOff`); the opening, the map's menu and the G panel share it, one at a time. The camera
  tilts up to it as far as it has risen (`TABLE_RISE`).
- **The opening on the wall** (`tableOpening.ts showWall`, `openingTimeline.ts` `wall`): its clock drives the screen
  (`Whiteboard.drive`: up from the first frame, the slide's push and turn from the timeline's): FEZ GAMES, then POINT
  ALPHA over 1985 (`wallSlides.ts`: the case's slide art laid onto the screen's 4 by 3 slide; 1985's outline and fill a
  layer of their own, `Whiteboard.year`, traced and filled by the shader as the loading goes, no repaint). The case drops
  onto the table under it, out of view. Once full: the slide off, the camera down from the wall to the case (0.8 s), the
  latches, the lid, the camera's ease to the chooser (the closing about 3.3 s).
- **No name on the lid:** the room's projector carries only the mission slide (room.ts `stand`); the lid's year, title
  and chapter-name slides are gone (`paintNameSlide`, `nameSlide`, `showName`).
- **The map's menu** (`tableOpening.ts menu`, `boardLayout.ts mapsSlide`): Escape in the case room puts it up (again,
  or a press on the chapter in the case, takes it away). Each chapter a typed word, its year beside it; the one in the
  case ringed; one not yet open typed and struck through, taking no press. A chapter chosen (`switchAt`): the mission
  slide off the map, the new map loaded into the open case with the camera up at the wall (`reload`), then the camera
  down and the new map's slide on. The checks' `__table.switchMap(id)` makes the same choice.
- **Shots:** `node tools/wallIntroShots.mjs <out>` (the opening held at its beats as a strip, the menu, a hover, a switch
  as a strip; the live opening's worst frame gaps).
- **Not done:** the opening's sounds are as they were (the case's drop is heard while the camera is up at the wall).

## Current state (2026-12-12): the panels on the screen on the wall behind the table (landed as the default)

The owner's design (the lead's notes, `art-direction/panels-whiteboard.md`), landed as the default ("Land as default"):
the result, the Escape pause panel and the G graphics panel are acetate slides thrown by a second overhead projector
onto a pull-down screen on the wall behind the table, the camera rising to it ("We can have two projectors. One shines
onto the table, painting symbology on the map. The other shines onto the wall that would be behind the table"). The old
glowing console panels are gone (`pausePanel.ts`, `graphicsPanel.ts`, their sheets and glyphs, the result screen of
`outerScreens.ts` and its rules in `outer.css`, `console.outer.css`, `glass.css`); the plain chapter screen stays the
fallback where the table cannot be drawn. `src/ui/board/`:

- **The room and the screen** (`whiteboard.ts`): a near-black wall (the opening's room), the faintest plaster tone where
  the projector's spill reaches round the screen; a matte white pull-down screen square on to the viewer, a thin dark
  grey roller housing and batten; under the wall's foot the darkness the table's far edge falls into (the map dims toward
  its far edge, no seam; the shelf and the near map stay seen under it). One rig, drawn over the picture with no depth:
  in the battle in the view's overlay (draw order 9.4-9.6: over the shelf's card, under the stopwatch's), in the case
  room fixed to the table's camera (`attach`). Not a wall built into the battle's world or the room: a real one would be
  Rendering's.
- **The camera's rise** (0.8 s, eased in and out; `lift`): the rig comes down from above as the page's camera tilts up
  toward the horizon (the battle's world camera by `CAMERA_RISE` 0.45 rad, given its own tilt back exactly as it comes
  down: battleHud.ts; the table's camera by `TABLE_RISE` 0.5 rad after its rig's placement: tableFrames.ts), reading as
  the camera lifting off the table to the wall. The slide is pushed on once it has arrived (0.3 s). The battle is held as
  before; the stopwatch stays in front (its card draws after the rig; its presses stay its own: the screen's press layer
  sits under its host, `before`).
- **The second projector's light, on the screen** (the case's lid as the model, audit/current/02, 03): in the rig's own
  materials (no lamp in the battle; the table's lamp is the table's): its picture a touch wider at the top
  (`boardPose.ts KEYSTONE` 0.035; presses mapped through it, `slideOfBoard`), a pool the screen's size (`LIGHT`: brightest
  in the middle, falling off to its edges, the cut corners on the screen's corners, the faint blue rim), the stage glass's
  dust (the battle's marks' own sheet, `projector.ts sheetPicture`: painting one in idle time took a 17 ms frame), the
  slide's ink with the case's own colour fringe (`SLIDE_ABERRATION`, exported; 1.7× doubled every word), its cut edge.
  The overlay goes through the picture's tone map: `EXPOSURE` 1.6.
- **The face** (the owner: a worn typewriter face, capitals, a slashed zero, ↑ and →; his pick: Special Elite,
  Astigmatic, Apache 2.0, `src/ui/fonts/special-elite.woff`, 51 KB: subset with fontTools' pyftsubset to Basic Latin, the
  Latin-1 capitals and × – — ’ (WOFF, zlib: no brotli for WOFF2 on the tower; the whole TTF was 166 KB); its licence beside it, credited in NOTICES.md): one setting, `boardLayout.ts SLIDE_FACE`, the layout sized for
  its monospaced advance (`widthOf`; a test fails where two writings on a line come within half a character). Loaded
  before any slide or mark is painted (`boardArt.ts slideFaceIn`). Its zero is plain and it has no ↑ → ≤ ≥: the painter
  slashes zeros and draws those four (`drawSign`). Everything typed in capitals.
- **The slide** (`boardLayout.ts`, pure and tested; `boardArt.ts`): one canvas (2048 x 1536); every felt stroke (rings,
  rules, scales, graduations, ticks, stars, crosses) one pen's width, `PEN_TIP` (the owner: "All strokes on the map have
  the same width (the stabilo felt tip pens)"); each mark painted once and kept, figures laid from kept characters. The
  inks: black, red (44,2,1) for a loss, ours a dense GEL.ours. A setting that is on is ringed.
- **Choices and values:** a word hovered is hatched in the friendly blue (`projector.ts hatchFelt`); a press acts at once
  (no hold); a scale's tick is dragged.
- **The panels** (`boardPanels.ts`, `boardKeys.ts`): the pause and graphics keep their keys (moved from the old panels:
  `pauseKeys`, `graphicsKeys`; the keys' focus is the hatched word), their actions and HUD_PANELS' order; G modal, in the
  case room too (tableGraphics.ts). The result (outerLoop.ts `showResultBoard`): its stars' rows drawn in one by one and
  its pay counted up (`revealAt`, 1.5 s), its keys Enter again, M map, N next (`resultKeys`, KEYMAP's `result` row, ahead
  of the audio's M); a loss crosses the win only.
- **The checks' hooks** (the old DOM's, kept): the screen's press layer is `.pause.open` while the pause is on and
  `[data-smoke="result"]` while the result is, with a hit area over each word (`[data-do="again"]`, its id a class too:
  `.pause .again`); `window.__board` for the pictures (a result staged, slow motion).
- **Shots:** `node tools/whiteboardShots.mjs <out>` (geisa-south: the rise as a strip, the pause, a word hovered, a tick
  mid-drag, the graphics, the result won and lost; the case room before and after G, its rise); `... <out> measure`.
- **Not done:** the opening on the wall (the lead's next, a second PR); the wall built into the battle's world and the
  room (Rendering's).

## Current state (2026-12-12): the hit on the shelf

The owner, on the hit vignette: "Move to the shelf". The small picture of the aircraft being hit beside the "!" is gone
(`hitVignette.ts`, its look page and `tools/hitShots.mjs`; 3D Models' `packed/props/hitvignette.glb` is left unused).
While a pass is drawn under fire, the picked aircraft shakes in its foam cut-out (`src/ui/shelf/hitShake.ts`: `tierOf`,
the forecast set by battleMarks.ts `setHitForecast`, read by slotShow.ts; `SHAKE` a tier's throw and rock, eased in and
out over 0.12 s), harder for each worse tier, beside the ink "!". Shots: `node tools/hitShelfShots.mjs <out>` (strips of
frames 50 ms apart round the HOG's bay, under fire and lost).

## Current state (2026-12-11): the opening and the case chooser (the chapter screen replaced)

The owner's opening sequence and Zarges case (his brief, his answers and his comments on two rounds of mock-ups: the
lead's notes, `art-direction/opening-sequence.md`). Point Alpha (Geisa) only: the game opens straight on its case; the
other chapters are not reachable in this build (`outerLoop.ts` shows `CHAPTERS[0]`). Upgrades are off.

- **The room** (`room.ts`): a blue-grey Formica top (`roomMaterials.ts formica`, #515a61 with a fine fleck), dark round
  it, a faint cool bounce (a hemisphere light), and one lamp: the overhead projector out of frame, throwing straight
  down (`projector.ts`). Its light is a picture in the lamp's `colorNode` (a FUNCTION three calls; calling it breaks
  every lit material), read where each point's ray from the lens meets the table's top: the static light picture
  (falloff, cut corners, blue rim, the stage glass's dust) and the current slide. Two textures only (every texture the
  colorNode reads is added to every lit material: 16 a stage at most). What moves is uniforms: the frame (a zoom
  scales the dust with it), the slide's push and turn, the year's fill, the hovered, hatched and wiped areas, the
  stars. The slides are one `DataArrayTexture`, a layer each (logo, year, missions; premultiplied canvas alpha would
  wreck the codes), its A channel read with `textureLoad` (unfiltered): the year's fill order, or on the mission slide
  (area + 1) × 16 + star slot. Every layer is sent behind the olive screen or while the case stands shut
  (`slideShown` sends a kind's bytes only when they are new): a switch is only the layer read. A 16 MB upload as the
  logo went off cost the case's drop a 100-167 ms frame. Motes in the beam: `tableMotes.ts` (one instanced draw).
- **The loading** (the owner, 2026-12-11: "Avoid the 13s freezes. The world must be built when the scene is static and
  only the 1985 is being filled in. During this part, freezes up to 3s are acceptable."): the olive screen (`#splash`
  in index.html and look/game.html, plain HTML/CSS, POINT ALPHA 1985 small in the stencil face; a thin bar past 5 s)
  covers the opening's own load and the chapter's case (`openingShare`, steps done over steps known, for its bar). The
  battle's load (`tableScreen.ts load`: the world, its lay-in) starts only once the opening stands still on its title
  frame; the 1985 fill reads `startup.ts startProgress` (the lead's chunked start, #610). Trap: every `TableControls` question (`isReady`, `progress`, `whenReady`) BUILDS the world
  it asks about: never ask before the mission is told (`tableFrames.ts isTold`). The room's warm-ups hold the frames
  (`frames.holdDuring`): a warm-up hides all but a batch of the room's meshes.
- **The opening** (`openingTimeline.ts`, pure and tested; `tableOpening.ts` shows it): the logo slide pushed in from
  the right and out, the case dropped (thud, rock), the year slide on, 1985 outlined; the still title frame, the digits
  filling at the true share; then the slide off, latches, lid, camera (~3 s), the mission slide pushed on. A click
  during the first part skips to the title frame. `?opening=off` (or `?table`, `?splash=off`): the case open at once.
- **A map's switch** (`tableOpening.ts switchMap`, `openingTimeline.ts switchAt`; the owner: "to switch maps the case
  will close, load, and reopen with the new map"): the slide off, the lid shut, `reload` (the old map freed, the new
  chapter's built and its world laid in, the same `load`), the lid open, the slide on. Hook: `__table.switchMap(id)`.
- **The ink** (`slideArt.ts`): stencil-traced outlines straight (a band straddling the mask's edge), the hand in the
  pressure (a noise field on its alpha), rest spots at the stencil's corners, hiccups, hair smears; fills of straight
  overlapping strokes; a full fill is a dense coat with faint strokes over it (felt tip on acetate is nearly opaque).
  The inks are linear light let through (black 3, red 124): an sRGB-looking value is far too pale once lit. The
  mission writing is bold at 0.06 of the slide, the number circled, a two-word name on two lines where one would
  leave the map; the borders a 2.4-cell tip, the hover's ink 1.6 tips wide, read 18 texels round the hovered area. (1985 and POINT ALPHA are the wall's title sheet now, lettered in Leroy
  Lettering, 2026-12-13; load the sheets' faces before painting, boardArt.ts `slideFaceIn`, or a fallback face is drawn.)
- **The case** (`zarges.ts`: 3D Models' `packed/props/zarges.glb`, scaled evenly ×3.575 to the map (`ZARGES.scale`),
  its lid open flat at rotation.x −PI, its latches +1.9; the stand-in built in code where the file is missing, behind
  the same `ZargesCase` interface; `zargesLayout.ts`, pure; the map's cut made the lid's shape, `cutRound`'s
  `aspect`): the lid's contents (the map) stand in the room's frame at the open place whether shut or open, hidden while shut,
  following the lid only while it swings: the world laid into the map reads its frame and must never see it upside
  down. The world fades in from the lid's first move (it was held back until the lid lay open, and the map swung up
  as the bake's coarse picture); shut, its fade is 0.
- **The chooser** (`tableScene.ts`, `missionSlide.ts`, `missionAreas.ts`): the areas grown from each mission's position
  by a Dijkstra over a cost grid (border 160, river 120, main road 90...; float64 distances), cached a page. Hover: the
  pointer's ray met with the map's plane, thrown to the slide, `areaAt`. A press hatches (friendly blue: the
  battle's `GEL.ours`, src/render/marks/projector.ts), a second press on the hatched area starts the dive.
  `st.picked` (the world built) is the chapter's next from the start; `st.hatched` only what the player hatched.
  Hit areas: each mission's writing carries `data-mission` (and `data-start` once hatched), each label `data-offer`.
  `data-smoke="start"` (the lead's walk, `walk.mjs`, waits for it) only once the case is open: on the hatched
  mission's hit, before any hatch on the first mission's (`chapterTable.ts marks`, called as the case opens).
- **Buying:** a press on a unit's DYMO label (`dymo.ts`); too dear, nothing. A won star fills in live once the camera
  is back (`starsFrom`, `STARS_SHOWN` a page; the pictures' `__table.forgetStar`).
- **Gone:** the walnut case, the dossiers and the chooser, the title's shadow, the signs, the chapter card, the brass
  tree, the yarn and enemy preview, the splash and its baked pictures, and their tests and tools.
- **Shots:** `node tools/caseChooserShots.mjs <out> [WxH]` (live opening, held beats via `__table.holdOpening` timed
  to openingTimeline's beats (the closing starts after the tracing, TITLE_AT + TRACE_S + 0.5), the chooser, a hover,
  a hatch and a hover over it, a purchase, the return with a burst over the star's fill; the gap recorder counts
  frames as olive until the table is shown).
- **Traps:** a model clone (`deskModel`) is shown whole first (a file's scene cloned while a warm-up had its meshes
  hidden kept them hidden). The foam's body stops under the cut-outs' floors (up to the top, it hid the models). The
  light's picture lands smaller on raised things (the lens's height over the table over its height over the thing):
  the frames are sized for the lid's and the map's heights (`room.ts framesOf`). **The lamp's uniforms are in
  `renderGroup`** (projector.ts): in the object's own group (TSL's default), the modelled case's parts (the GLB's
  converted materials) kept the values the uniforms had when their lighting was built: the year never showed on the
  lid (fill and outline 0 then) or stood at the share it had at a rebuild. That was the year's missing ink; the
  second decal that carried it is gone, 1985 is only the projected light.
- **Black ink black** (the case follow-ups): the table's chain lays none of the look's shade lift in its
  room (`lookGrade`'s `liftShare`, 1 − LAMP_SHARE: the battle's lift comes back as the dive lands), and the Formica
  keeps only a little of the bounce under the slide's black ink (`projector.inkShade`: coloured ink keeps it all).
  The room round the light is near black now.
- **The swing primed:** while the opening stands still with the world laid in (`hook.opening.still`), the table is
  drawn off the screen through its own chain once each at four places of the lid's swing, from the chooser's camera
  (`tableFrames.ts SWING_PRIMES`): the first frames of the swing with the world in the map took 33-44 ms.
- **Primer frames** (`tableFrames.draw(primes)`): before the olive screen fades, the opening is drawn once each at
  the case dropped, the year's slide on and the case open (held clock, `opening.hold`): the case's first frame on the
  screen in its drop cost 117 ms though its pipelines were warmed off the screen (`warmRoom` also stands it open).
- **Models** in the cut-outs: three quarters of the cut-out's length, inside its width.
- **The title's light up** (the owner, 2026-12-11: "In the intro the light is too far down the screen, it should be
  further up"): over the case's middle, the pool's spill on the table fell past the case's foot to the screen's foot
  and none showed above the lid. The title frame's middle is now back of the case's (`room.ts TITLE_LIGHT`: −0.22 of
  its depth, 1.4 × the lid's depth) and the lens forward over its front (`Frame.lz`, +0.6): the lid's top still
  lands in the light's middle, the pool shows evenly round the case, the logo sits higher in the light. A lens off
  the frame's middle is honoured by the projector (`frame`, `uvOf`), the chooser's hit areas and `frameBetween`; the
  chooser's frame is unchanged. Before/after of every beat: the notes' art-direction/opening-light-up/.
- **The case's name is projected** (the owner, 2026-12-12: "I want the black POINT ALPHA text on the case to be
  projected like the 1985, rather than printed on the case"; "the lid reads point alpha when the game starts. then it
  opens on geisa. when it closes for a transition it reads geisa and then changes to lubeck, harz or whatever"): no
  spray on the lid (the GLB's stencil area is plain olive, unchanged). The year's slide writes the game's title, POINT
  ALPHA (`room.ts GAME_TITLE`), over the lid's stencil area (`ZargesCase.nameArea`) in 1985's stencil face and black
  felt tip, fully inked from the start (no codes: `slideArt.ts paintName`). A chapter's name (`chapterNameOf`: its
  `name`) is a slide of its own, a fourth layer of the slides' array (`'name'`; one sampler still), painted on the
  opening's still title frame for the chapter in the case. **A map's switch** (`openingTimeline.ts switchAt`): the
  mission slide off, the lid shut as the camera and the light go back to the title's, the chapter's name pushed on;
  shut, it is pulled off, the next chapter's painted (a still moment) and pushed on, the map loaded under it, the slide
  off, the lid opened as the camera comes back, the mission slide on. `__table.switchMap(id, name)`: the checks' staged
  next name (the pictures stage LÜBECK). Leroy Lettering's subset has the umlauts (ÄÖÜ).
  **The case's slides' letters land only on the lid's top** (`projector.lettersAbove`, the stencil area's height):
  a slide crossing the lid's edge threw the rest of a word on down to the table, 1.4 m lower, out and down from the
  lid's part (LÜBE|CK). The name is on the slide's third ink alone (the sheet's body on the first), the year's outline
  and fill held off the lid; where the outline is not traced yet the sheet's body goes on (no pale ghost of 1985).
- **Measures** (5080 headless, 1366×768, `caseChooserShots.mjs`, the case follow-ups): every moving frame 17 ms
  at worst (the opening's moving parts and the closing, the world in the swinging map; `movingOver17` empty); the
  still title frame's longest freeze 1.1 s (the lead's chunked start); the chooser 17 ms; a frame drawn with the GPU
  waited about 3 ms (worst 5 ms); the case open 35 s after the page starts. The shot tool's vite has no hot reload
  (a source saved during a run reloaded the page).
- **Not done:** the battle shelf's end modules (`shelf_end_money`, `shelf_end_stars` in packed/props/shelf.glb)
  keep their walnut-era slanted ends: a GLB change for 3D Models (square ends in the rail's ribbed olive profile,
  the stars' end topped with the foam slab).

## Current state (2026-12-11): the battle's shelf in olive, foam and DYMO

The owner's decision of 2026-12-11 ("olive rail, foam, DYMO"; notes: art-direction/opening-sequence.md, its last two
sections) carried to the battle's shelf and its store (`src/ui/shelf/`). 3D Models' shelf and stands files are
unchanged; everything new is materials and geometry in code.

- **The rail** (`foamBed.ts` `railMaterial`): the file's `wood` swapped for olive paint (`BED.olive`, #3c4326) on
  ribbed aluminium (a bump of ribs along the upright faces, one each 9 mm of height), chipped bare in sparse specks of
  the grain. Swapped before `mergeStill`, so the rails stay one draw a material.
- **The foam:** the file's `felt` is the cut-outs' floor (`bayFloor`: darker grey, darker still toward each bay's
  walls, a signed distance to the rounded box in the shader); a slab of foam (`foamSlab`, an `ExtrudeGeometry` with a
  hole a bay and one for the money's counters, the cut edges a 1.2 mm bevel) lies on it, its top at `BED.top` (15 mm).
  The foam's grain is one canvas read in the world's frame (`positionWorld.xz`), so the slab, the plugs and the
  timer's strip share it. Materials are made once a page and shared with the store (`MADE`: a node material made
  again is a new shader).
- **A bay** (`shelfScene.ts` `cutOutOf`, replacing the walnut stands): the cut-out (`cutOut.ts` `CUT`: 276 × 224 mm,
  corners 26 mm), the projector's timer round its edge (below), the rounds as dots of light on the foam in front
  (`PIP_SHAPE`, still drawn by `pipBoard` as two instanced meshes), a gun's four shells upright in the foam at the
  front right, olive cloth tape corner to corner when its unit is lost (`tapeOf`, the old `band`; its label's letters
  dimmed, `Stand.lost`), a foam plug for a bay
  not open (`plugFor`, `Stand.plug`, was `socket`). An empty open bay is just its empty cut-out.
- **The units lie in their cut-outs:** `shelfMotion.ts` `REST` is flat with the nose along the shelf to the right
  (yaw −π/2, no pitch or roll; the walnut rest was −0.45, 0.08, 0.12); `foamBed.ts` `layInCutOut` scales each desk
  model to fit its cut-out by its shown meshes (`cutOut.ts` `fitScale`). The lift when picked, the flights and the
  gun's aim are as they were. A unit reloading sinks 3 mm (`slotShow.ts` `SINK`, not `RELOAD.low`: 20 mm went through
  the floor).
- **The timer** (the owner: "start experimenting by coloring the perimeter of the cut-out as a timer"): a strip of foam
  round the cut-out's edge (`timerOf`, on `RING_LAYER`, so the rings' own pass still draws it alone), its light from a
  512 × 1 texture written on the CPU by `cutOut.ts` `writeTimer` (pure, tested) from the back edge's middle clockwise.
  The strip is opaque foam plus emissive light (light added to an opaque base, so a rings' pass drawing it again over
  the kept picture gives the same pixels; a blended strip would add up). Our colour while away (`projector.ts`
  `GEL.ours`, washed a quarter to white: it follows the token when it turns blue), amber while reloading, a warm white
  flash at ready. Three looks are kept in `TIMER_LOOKS` (line, band, dial); `VITE_SHELF_TIMER` picks one for a
  try-out's pictures (shelfRingShots.mjs). The one in play: **band** (the lit part bright, the rest of the edge a faint
  track, so the whole time and the part gone both read; docs/shots/foam-shelf/timer-variants.webp: before, line, band,
  dial). Its light is GEL.ours times 3.4 × 0.16 emissive on the foam, the track 7 %.
- **DYMO labels** (`dymo.ts`): the file's card under each bay, the money's and the stars' takes black embossing tape
  (white raised letters drawn letter by letter at the embosser's even step, a bump from the same canvas, a sheen), the
  strip cut to its text (`tapeShare`, tested: the tag's x scale). A star's tape is our colour when met, red when
  failed. The labels print at once (system face: no wait for the kit's stencil font); `LABEL_PRINTS` counts them into
  the shelf's key (was `CARD_PRINTS`, gone with `createCardCanvas`, `kitFace`, `standOf`, `SEAT`).
- **Edge chips stand on the shelf:** an off-screen chip (the position's, an aircraft's, a threat's) that would sit over the
  shelf is lifted onto its top (`edgeChip.ts` `setFloor`, the shelf's box set in `mountUnitShelf`; the lead: "a label
  must never be covered").
- **The store** (`shelfStore.ts`) is dressed the same: olive rail, foam with a cut-out an item, the model lying in it,
  its rounds as dots, its name and price on one DYMO strip, red tape when the money is short; an item it cannot buy
  sinks 9 mm (6 for a gun) into its foam.
- **Shots:** the shelf tools now play geisa-south by default (`SHELF_MISSION`; never geisa-hold, geisa-town or
  front-hold). Its shop sells the HOG and the LIGHT only: `shelfShots.mjs` buys those (`SHELF_BUY`) and stages away,
  picked, hurt and lost by env; `shelfMotionShots.mjs` uses the HOG and the LIGHT (`SHELF_AIR`, `SHELF_GUN`);
  `shelfNamesShots.mjs` has no rotary aircraft to buy there (`SHELF_BUY=cobra` on another mission).
- **Cost** (tools/shelfRedraw.mjs, geisa-south, preset 5, 1920 × 1080, RTX 5080): a whole shelf draw 0.27 ms CPU (walnut:
  0.38), the rings' pass 0.10 ms (0.115), the shelf's share of a frame 0.23 ms (0.29), the frame's pace 2.0 ms either way.
  The rings' pass against a whole draw differs only off the shelf (457 px, at most 6 of 255; main: 475, 13).
- **Traps:** a TSL `smoothstep` with its edges reversed draws nothing on WebGPU (`1 - smoothstep(a, b, x)` instead); a
  strip built by hand must be wound to face up (the timer's first strip was culled, its light never seen);
  the grain canvas is made at its first use (the tests run without a page); a desk model's box must skip hidden levels
  and parts, or it lies far too small.
- **Not done:** cut-outs shaped to each model (rounded boxes, as the mock-ups had); the money and the stars' modules'
  end walls are the file's walnut shape in olive (no Zarges corner pieces, 3D Models' if wanted); labels in a true
  DYMO face (Arial bold, narrowed).

## Current state (2026-12-11): ours is blue

The owner, 2026-12-11: "If it's not too much of a hassle, change all friendly coloring to blue" (a 1985 map's
convention: friendly blue, hostile red).

- **One token:** `GEL.ours` in `src/render/marks/projector.ts` (`[0.05, 0.3, 1]`, ink `13,77,255`, #0d4dff). The front's
  zones and their outlines, the position's ring on the ground read it directly; the console style's marks take it
  lifted 30 % toward white as `OURS` (`86,130,255`; `src/ui/styles/console.ts`: the position's reticle and flag tag, the
  call's lane, rings and slots, the pass's chevrons, our aircraft's trail and head, the edge chip: the gel itself was
  lost as phosphor on its dark under-stroke), with `OURS_CORE` (75 % toward white) and dark plates (`OURS_PLATE`,
  `OURS_CHIP`, the flag tag's `0,12,30`). `--kit-ours-rgb` in console.css holds `OURS` (tests/marks.test.ts checks it).
- **Trap: a blue gel washes out.** The projector's light multiplies the ground (`colour × lit × LIGHT.lift`), so any red
  or green in the gel lifts a pale yellow field toward white: `[0.3, 0.62, 1]` and `[0.4, 0.75, 1]` read as white lines
  with a blue fringe. Only a gel with almost no red and little green (`[0.05, 0.3, 1]`) keeps its hue on the fields;
  on the palest fields it still reads pale blue. Candidates' shots in the PR (docs/shots/friendly-blue/).
- **Kept green on purpose:** the HUD's own phosphor (`PHOSPHOR.green`, `--con-g`: the watch's time, the pause sign, the
  screens between missions), the side hit's bullseye green (`enemy.sideHit`: "good", now a clearer hue from ours), the
  shelf's star pennants and stamps (met), the money and score figures (+50), the terrain.
- **Not touched:** `src/ui/table/**`, `opening.ts`, `lookTakes.ts` (another session's), the kit and glass styles
  (already blue or white for ours).

## Current state (2026-12-10): the remaining ground marks are the projector's light

The owner's decision of 2026-12-10 (every mark on the terrain is light thrown through an acetate sheet) carried to the
marks that were still inked. What they share is `src/ui/thrownKit.ts`: `thrown(rgb, alpha, width)` a stroke's ink as a
line of light (`Ink.thrown`), `spotOf` a ground point for a mark sized in px (the metres a px covers there, larger
where the camera's tilt squashes the ground; the ground's ways for the screen's right and down), `put` a px offset
from it. Past the marks' ground (`isOnGround`) each falls back to its old inked shape on the screen.

- **Strokes on the ground:** the hover's reach ring (`hoverReach.ts`: 72 dashes that are arcs of the ring itself), the
  pincer's and the counter's arrows (`columnCues.ts`, the enemy's gel `GEL_THEIRS_INK`), and a stopped column's end bar.
- **Marks at a ground point, now on the ground:** a missile's target ring with four ticks out from it, our own unit's
  warning ring (one bold amber ring, tinted inside, whole), a call's slots (a dot of light taken, a ring open), the
  refusal's broken reticle and cross (whole and brighter than a line: it must read on the forest that refuses), a
  lane's rings at A and B (the cross at B and the dark dot at A are gone), a team's aim ring and its larger dashed
  "no house" ring, a stopped column's square. Letters, numbers, pips and plates stay on the screen.
- **Traps:** a dash counted in px along a long ground line comes out ragged (its phase is worked out a pixel): dash
  long lines in metres, as the hover's ring and the arrows do. Light adds: a ring beside a ring, a disc under a ring
  or a light ring on a lit roof run together into a blob; on a pale field light shows less than ink did, so what must
  be loud is given a lamp strength over 1.
- **Gone:** the column's count in a diamond over the head's ghost while a call is drawn (the owner, 2026-12-10).
- **Left as they are:** the cursor's ring, the lane's edge, line and ticks and the impact marks' dots (not in the
  audit; the dots lie on the screen over the rings).
- **Shots:** `tools/projectorShots.mjs <out> sample` (`?marksSample=projector`, `src/ui/projectorSample.ts`: each mark
  by its own function), `rest`, `refused`, `drop`, `call`.

## Current state (2026-12-10): the front is drawn by the units' own zones

The owner, with two sketches ("I want to see the frontline be defined by the actual units. Assume the circles'
diameter is the firing range of a tank"): the stretch line, the held-ground tint and the line's run beyond the battle
are gone (`frontRuns.ts` and the line's drawing in `frontMarks.ts`; the file's white cloths went with giving up, 2026-12-12).

- **A zone a side** (`src/ui/frontZones.ts` `zoneUnitsOf`, `zoneKeeper`; drawn by `src/render/marks/frontZones.ts`
  `zonesOver`, in the marks' last pass under every mark): the ground within R of any of the side's live units, on its
  line or still on its road; R is half `frontRules.fire.range` (140 m). Circles that overlap are one zone with one
  outline; ours green, theirs red, a very light fill.
- **The shared border:** where both sides reach, the ground is the nearer unit's side's; the two outlines run side by
  side along the line of equal distance, each just inside its own zone.
- **Live:** the field is worked out per pixel from the units' row (a texel a unit, 96 at most), so it follows them as
  they drive; a unit that arrives has its circle grow, one knocked out or giving up has it shrink away, over 1.2 s.
- **Ground sense:** nothing over sea, lake or pond or off the map (a 512 mask of the land's classes over the marks'
  box, made once a battle); on a closed wood's canopy, a roof or a deck at full strength, fainter through a
  lone crown or a hedgerow, as before (src/render/marks/markNode.ts, 2026-12-14).
- **Cost:** a loop over the units for the pixels inside the box round their circles only; the frame with it and
  without it measured the same on the RTX 5080 (under 0.05 ms).
- **Shots:** `tools/frontZoneShots.mjs <out>` (each front mission: opening, fight, pulled back, close on the border;
  front-4's columns before the line forms and after).
- **Next:** how the shared border shows which way it is moving (mock-ups for the owner's pick, branch
  `ui/front-line-look`).

## Current state (2026-12-09): the steel plate on the bullseye (the moving front's U1)

The side-hit rule's cue (the owner's "steel plate", "1, green and grey"), shown in play with a direct weapon in hand
(the HOG's gun, the VIPER's, the WEASEL's and the COBRA's missiles: `WeaponSpec.direct`, `src/rules/armour.ts`); a
bomb's or a shell's call draws today's bullseye.

- **The drawing** (`src/ui/bullseyePlate.ts` `steelPlate`, called by `columnMarks.ts` `bullseye`): a riveted steel
  plate over the bullseye's front quarter (45 degrees each side of the vehicle's facing: where a hit is a front hit),
  its point ahead of the white dot; a side hit lights a green ring with a halo, a front hit a flat grey ring, no call
  over it the plate alone. The inks are `MarkStyle.enemy.sideHit` and `frontHit`; the green is a grass green kept at
  least 35 degrees of hue from our own green (tests/bullseyePlate.test.ts).
- **Its input is the rules' map,** vehicle id to `'side' | 'front'`, made in `src/game/aimView.ts`: `strafeSidesOf`
  (a gun's call: each vehicle under it at the impact, facing as its road runs there, the hit travelling as the call is
  laid) into `ColumnAim.sides`; `guidedSidesOf` (a missile: the vehicle the call would take, the hit travelling from
  the pass's launch point to it; the rules' `plannedSidesOf`) into `mountPickMarks(..., sides)` and
  `OrderContext.hitOn` (the taken target's ring wears the hit's light, not the call's green). Both turn with the pass
  as it is drawn. No map (a weapon with no side): today's bullseye, unchanged.
- **The frame's 2048 shapes:** on the marks' ground a plated bullseye costs about 20. Past it (`isOnGround`) it is
  laid on the screen: about 80; with fewer than `SPARE.below` shapes left (`MarkLayer.left()`) plainer, about 35 (three
  rings, no rivets); with fewer than `SPARE.least` not at all, so the marks drawn after it keep their room.
- **Shots:** `tools/plateShots.mjs <out>` (the HOG's call over GATE's first column: `play-*.png`) and `... sample`
  (`?marksSample=plate`, `src/ui/marksSample.ts`: each kind, in hand, front, side, a pass along a line).

## Current state (2026-12-08): the game's title on the chooser

The owner's pick of the title mock-ups ("T4 layout and font but larger, lighter, and softer, like T3"), and its motion:

- **The title is a shadow** (`titleShadow.ts`): "POINT ALPHA" large over a small, spaced "1985" with a rule each side
  (the stencil face; the figures in the mono face, as the stencil has none), cast by the room's one lamp through a
  cut-out hung level under it, out of the frame (`PLACE`: its shadow's footprint in the wood above the row). Done in
  the lamp's `colorNode`: each lit point's ray to the lamp is met with the cut-out's plane and the picture read there,
  so the wood, a dossier or a rising map all take it. Light (`SHADE.dark` 0.5) and soft-edged.
- **The cut-out moves** (`titleFocus.ts`, pure and tested; the owner, 2026-12-09: "very big ... and very out of focus",
  then smaller and into focus, and bigger again until "the object creating it has moved behind the light"). It travels
  on the line from the lamp through its rest; its place `f` is its share of the rest distance, its shadow 1/f its rest
  size. **Arrival** (`TITLE_ARRIVE`, 2.2 s after 0.2 s, eased) each time the chooser is bare, the page's first and back
  from a table: from `CUT_OUT.fromF` 0.04 (the shadow 25 times its rest, all penumbra) down to rest, the line through
  `ANCHOR` (in "POINT") so a giant letter, not a gap, lies over the row. **Leaving** over the trip's first half
  (`room.away(t)`, the trip's progress; `TITLE_LEAVE.share`, before the rising map, lit by its own lights, covers it):
  straight up from wherever it was to `pastF` -0.1, behind the light, the shadow gone; it stays there while the map
  sinks back. `?titleFocus=off`: at rest at once (it still leaves). The penumbra is the picture's three blurs in its
  red, green and blue (`BLUR_PX` 9, 12, 16 px of 2400: the projection adds the rest; the giant shadow up to 1.5 times
  its rest darkness, so its letters read), read on the moved plane so the blur grows with the projection; one texture
  read a lit pixel, one vector uniform set a frame. Cast from the lamp's rest point, never its sway: the title never
  swings (the owner, 2026-12-09); the arrival's ease (smoother step, in the size's logarithm) never overshoots.
- **The camera stands still** (the owner, 2026-12-09, "constantly bobbing ... stop that"): `cameraRig` has no drift;
  it moves only on a move (a trip, the overview, a sign's zoom, a dive).
- **The row is lower:** `chooserShot` moves the camera on by `CHOOSER_DROP_M` (0.25 m).
- **Hook and shots:** `__table.titleFrom()` (the last arrival's start on the screen's clock); `tools/titleShots.mjs
  <out>` (the arrival and the leaving on a held clock, the frame times half way through the arrival and at rest, the
  arrival off). Measure a second after a screenshot: right after one a 48 ms frame shows, the read-back's. The page's
  first seconds have hitches of up to 0.5 s with the title off as on (the open chapters built behind the first
  frames); the title's numbers are from after them.

## Current state (2026-12-08): the infinite table, PR C of 3 (the way back)

The owner's pick C1, with a more explicit icon: a manila index tab stands up from the chapter card's top edge
(`chapterCard.ts` `CARD_TAB`, `drawCardTab`: a bold arrow up over six small folders, each with its stepped tab), built
with the card in `tableScene.ts` (`TableScene.cardTab`, its hit `data-back="chooser"`, `HIT_M.tab`). A press on it,
Escape, or a right-click over the whole table (no sign zoomed, no tree up) sinks the map back to the chooser
(`pressOf` `{ kind: 'chooser' }`, `toChooser`); a right-click with a sign zoomed backs out of the sign first, as
before. The overview keeps the tab in its frame (`framePoints`). Shots: `tools/endlessShots.mjs <out> wayback`.

## Current state (2026-12-08): the infinite table, PR B of 3 (the chooser)

The owner's picks A1 (dossiers) and B1 (recon print). The first screen is the chooser; the sand table rises out of the
endless table.

- **The chooser** (`chooser.ts`, pure and tested; `dossier.ts`, `dossierArt.ts`): six manila dossiers in one row
  (`ROW`, `dossierPlaces`), each one's index tab stepped one cut further right. An open chapter's cover carries a black
  and white recon print of its area's bake (`reliefBake.ts` `bakedLook`, its middle cut to the print's shape, a TSL
  material) paper-clipped on, over a typed label: the name, every star in one row and the gate after the stars that
  open the next chapter (the chapter card's own `cardLayout`). A locked one: the print greyed, the label dimmed, red
  string both ways under a wax seal, the need tag (padlock, star, stars still needed) on the string. To come (up to six
  seats, `seatsOf`): a bare cover with its number, tied and sealed, no tag. No money and no shelf on the chooser.
- **One press** on an open dossier (or its number key): `tableInput.ts` `choose` builds the table if needed
  (`seats.ensure`; every open chapter's is made behind the first frames, `ensureOpen`), then `trip`: the dossiers slide
  off the frame's sides, the middle ones first, and the sand table (sunk `TRIP.sinkM` under the top in the table's
  middle, `Room.place`) rises up through a dark seam in the wood, in `TRIP.s` = 1.5 s (`liftOf`, the camera moving with
  it from `chooserShot` to the table's overview). Escape over the whole table plays it backwards (`toChooser`). A locked
  or coming dossier is refused: it shakes (`Dossier.refuse`, the signs' shake) and the hit area's `data-sound` is
  `refused` (a number key sends `strike:refused`).
- **Sounds:** `strike:table` (`{ move: 'rise' | 'sink' }`, src/contract/events.ts) plays `table-rise` / `table-sink`
  (recorded, the owner's picks; commit 4f46aa09 brought in) on the panel bus at 0.7 (src/audio/tableMove.ts); their rows in
  `src/audio/levels.ts` (rise -27..-21, sink -29..-23, peak at most -6) and `tools/audioRender.mjs --levels`.
- **The unlock** is on the dossier now (`Dossier.unlock`, room.ts `UNLOCK`'s beat, still `strike:unlock` for Sound):
  the seal pops off onto the table, the print's grey lifts, the string is pulled away, the label is inked. After a
  result that opens a chapter the map sinks back to the chooser and it plays there (`input.unlockAt`); with Retry or
  Next it waits (`st.pendingUnlock`) for the next return to the chooser.
- **Gone:** the seats along the table, their far tables and dust sheets, the boards, the padlock, the per-seat lamps and
  the shadow lamp's hand-over (`roomSeat.ts`, `farTable.ts`, `shadowLamp.ts`, `padlock.ts`). One lamp over the
  table's middle (`roomLights.ts`). Views: `'table' | 'chooser'`.
- **Checks and tools:** the page opens on the chooser. `?table` opens on the chapter's table (the shot tools that press
  a sign at once pass it); `smokeOwner.mjs` presses the first dossier for real; `unlockCheck.mjs` waits for the chooser.
  The hook's `room()` sinks back to the chooser and `seat(k)` presses dossier `k`. Shots: `tools/endlessShots.mjs <out>
  chooser` (the chooser, a refusal, the rise and the sink as held-clock frame sequences, an unlocking, a new game, the
  frame times).

## Current state (2026-12-08): the infinite table, PR A of 3 (the endless table)

The owner's "infinite table" (his brief, answers and round-1 picks: the lead's notes, `table-redesign/infinite-table-brief-2026-12-08.md`).
PR A takes the room away; the sand map and the shelf are as they were.

- **No room:** the bunker's walls, ceiling, beams, desk, radio, printer, cabinets, chair, clock, status board,
  situation map, door, crates and red lamp are gone (`roomShell.ts`, `roomFurniture.ts`, `roomKit.ts` deleted; the
  padlock is in `padlock.ts`). So are the hung lamps' cords, shades and bulbs, and the haze cones and their pass in the
  chain (`Room.haze`, `Room.status`, `statusLines` gone).
- **The endless table** (`room.ts`): one wooden top at `TABLE.top`, 160 by 90 m, past every edge of any view. Its wood
  (`roomMaterials.ts` `tableWood`) is planks laid by the world's place: each plank reads the grain picture from its own
  offset and has its own tone, with dark seams and butt joints, so no tile is seen to repeat. The seats' tables have
  no frames or legs; their relief plinths stand on the top.
- **One warm lamp pool:** each seat's lamp (`roomLights.ts` `seatLamp`) is a spot out of sight above the table
  (penumbra 0.75, so its pool falls off softly). The fill is faint (0.12), so the table falls off into the dark round
  the pool. A locked or coming seat's lamp is turned low (`lampPower`, 15 %), not off, so its sheet reads; its unlock
  brings it up. The shadow lamp is unchanged.
- **Interim, until PR B's chooser:** the view down the row (`roomShot`) and a seat's view (`seatShot`) look down onto
  the table. Each seat's board lies on the table in front of it (`roomSeat.ts` `BOARD`, out of the overview's frame), and
  a locked seat's padlock lies flat between relief and board (its unlock pushes it aside).
- **Frames** (`tools/endlessShots.mjs <out> table [WxH] [rung]`: over the table, a mission, the row, a locked seat, a new
  game, the frame times): at rung 0, 1366x768 on the 5080, over the table 4.2 ms mean (main 4.7), down the row 4.2 ms.
- **Not done:** `assets/room` and the concrete's packing (`tools/bake/pack.ts`) are no longer read by the game.

## Current state (2026-12-06): names and comments, Wave 4 ui names lane (UI-D1 to D3, UI-A5)

Names and comments only, nothing on screen changed (the owner's "Start Wave 4"). The rules the names now follow:

- **Functions that act are verbs.** Panels and marks are `mount*` (`mountPausePanel`, `mountStopwatch`,
  `mountUnitShelf`, ...); style sheets are `install*`; stateful factories are `create*` (`createTableScreen`,
  `createBuildSweep`, `createHitVignette`, ...); others are `build*` or `dress*`. Lookups stay nouns (`threatSvg`).
  The key listeners keep their `*Keys` names, because the registry and its tests read them.
- **Units in names:** `_M`, `_S`, `Ms`, `Rad` (`nowS`, `heldS`, `startMs`, `PATH_STEP_M`, `HAND_STEP_RAD`). A share per
  frame says so (`LAND_PER_FRAME`). Objects of metres say "All m" in their doc.
- **One meaning per name:** `ROOM_LAMP`, `LAMP_SHARE`, `START_LAMP_*`; `TYPEFACE`, `WAVE_FACE`; `WATCH_PLACE`,
  `SHELF_PLACE`; `NEAR_PLANE`; `FAR_TABLE`; `TABLE_HTML`. marks.ts's helpers say what they return (`mixRgb`, `inkRgba`,
  `labelMark`, ...).
- **No short names:** `camera`, `geometry`, `material`, `index`, `colour` or `column`. `dpr`, `gfx`, `px` and `py` stay
  (docs/GLOSSARY.md).
- **The map bake script** is `tools/bakeMap.mjs`.
- **Comments state the rule, not its history:** no dates, names or PR numbers. A measured number stays where it
  justifies a limit.
- **Traps:**
  - Never rename what a page or tool reads by its text: the hooks' members (`paces()`, `camera().ex`), `data-*`,
    CSS names, events and storage keys.
  - Lübeck's committed map is older than its area data: baking it again gives other files. Re-bake it on purpose,
    never as part of a rename.

## Current state (2026-12-06): the table and shelf files split, Wave 3 table lane (TS-7 to TS-10, C11 to C17)

Pure refactors (the owner's "Start Wave 3", 2026-12-06), run on the laptop. Nothing on screen changed. `tableScreen.ts`
went from 911 lines to 189 lines of wiring, with no function over 30 lines. Where things now live in `src/ui/table/`:

- **The screen's parts:** `tableState.ts` holds `TableState`, the one object of the screen's state (every chapter's
  model, the seats, the chapter at its table, the view, the missions picked, focused, kept and played, the clock, the
  room and the table in focus). It also holds `TableParts`, the parts wired by `tableScreen.ts`. Each part reads the
  others through `TableParts` when it acts, never when it is made, so the order they are made in doesn't matter.
- **The parts:**
  - `tableTree.ts`: the upgrade tree's presses, sounds and focus. The tree's state belongs to the table alone, read
    through `TableScene.treeState()`. The screen keeps no copy.
  - `worldLayer.ts`: the world laid into the table. It covers asking for the world, the warm-up, the lay-in and fade,
    the woods' choices and the hand-back, plus `isLaidIn` and `readiness`.
  - `tableSeats.ts`: `seatsOf`, `takeOnSeats` (pure) and `createSeats`. These cover the seats' tables, each built when
    its chapter is turned to, the hit areas (`rebuildHits`), `show` and the unlocking.
  - `tableRenderer.ts`: the rung, the table's settings round each draw (`asTable`), the post chain, the warm-up draws
    and the last frame.
  - `tableInput.ts`: `pressOf` (pure: what a press does), plus pick, back, `toSeat`, start and the keys.
  - `tableFrames.ts`: each frame's work in its order, the loop, the graphics panel and the checks' measures.
  - `tableTrips.ts`: the builds, the dive, `prepare`, `open` and `dispose`.
- **Moved constants:** `ROOM_S` is now in `tableShots.ts`, and `HIT_M` in `hitLayer.ts`.
- **The models' files:**
  - `tableScene.ts` keeps `buildTable`. The chapter card, signs, start lamp, shelf stands, yarn and places are in
    `chapterCard`, `tableFlags`, `startKey`, `tableShelf`, `tableYarn` and `chapterPlaces`.
  - `room.ts` keeps `buildRoom` and the unlocking, with its parts in `roomShell`, `roomLights`, `roomFurniture`,
    `roomSeat`, `shadowLamp` (its hand-over state is its own now), `farTable` and `roomMaterials`.
  - `relief.ts` keeps the relief's build, with its paint in `reliefPaint.ts` and its baked look in `reliefBake.ts`.
  - `shelf.ts` keeps the battle shelf, with its parts in `shelfFx.ts`, `unitParts.ts` (shared with the table) and
    `slotShow.ts`.
- **Tests:** `tableTree`, `worldLayer`, `tableSeats`, `tableInput`, `shadowLamp`.
- **Not done:**
  - The plates' and the start key's building blocks are still inside `buildTable`. They read `TABLE`, and moving them
    out would make two files import each other.
  - There is no `frames.ts`: `relief.ts` has no frame code. The plinths are in `buildTable` and `farTable.ts`.
- **Traps:**
  - On the laptop, the headless warm-up of the battle's rungs behind the table is very slow at the player's rung
    (worldBehind: `warmRung-1` 490 s). `tools/diveShots.mjs` then times out waiting for the lamp. Run it with `rung=6`.
  - smoke:owner fails its 100 ms first-frame gate on the laptop, on main as on the branch. It is reported, not gating.

## Current state (2026-12-07): the chapter table redesign, PR 2 of 3 (the mission signs)

The owner's pick "T1 wave plate" (the spec: the lead's notes, `table-redesign/mockups/round4/T1-signpost-spec.md`):

- **The flags are signs** (`tableFlags.ts`, still `Flag`/`plantFlags` by name): a plate in the old next-wave sign's paint
  on a post under its middle, fanned as the flags were (`flagFan.ts`).
  Rim: red for the next mission, grey once played, dull while locked.
- **A click zooms at once** (`tableInput.ts` `pick`, locked missions too): `scene.focus(id)` opens that sign's panel
  (`standSign`: the body rises, the panel grows down, the whole sign grows by `SIGN.grow`, the post ends under the
  panel) and sinks the others; `focusOf` frames the sign and its roads' ends, close enough that the shelf leaves the
  frame. The panel: the goal rows (pictogram, star; the words, `wordsOf`, only while a row's hit is under the pointer:
  `scene.hover`) and the start strip (gold, dim while the world builds, blinking while a press is kept; dark with a
  padlock and the mission before's number while locked, a press there shakes the sign: `scene.refuse`).
- **Only the strip starts a mission** (`data-start` hit, also `data-smoke="start"` for the checks); no key does (digits
  zoom); a second press on the sign does nothing. **Back out:** Escape, a right-click, the wheel pulled back, a press
  beside the sign (a shelf stand too: units are bought only over the whole table).
- **Gone:** the mission plate and the start key (`START_KEY`, `drawMission`; with PR 1's status plate gone too,
  `tablePlates.ts` is deleted). The panel's rim is as thin as the plate's and the board's corners are rounded (the
  owner's pick A, 2026-12-08). The yarn and tanks show only in focus
  (PR 3 replaces them with the preview A arrows).
- **Shots:** `tools/signShots.mjs <out> [WxH]` (overview, zoomed, a goal hovered, back out by the wheel, locked).

## Current state (2026-12-07): the chapter table redesign, PR 1 of 3 (the chapter card)

The owner's redesign of the chapter screen (mock-ups and his picks: the lead's notes, `table-redesign/`). PR 1:

- **The chapter card** (`src/ui/table/chapterCard.ts`, his pick "E1 gate"): a card at the shelf's left end (`SHELF.cardX`)
  with the chapter's name (no year), every star in one row (no count: the owner's ruling), a gate post after the
  `nextChapterStars`th with a padlock tag naming the next chapter (`ChapterModel.next.name`, new), a tick and a gold
  post once passed, and the money in the price tags' face and ink. `cardLayout` is the pure layout (tested).
- **Prices too dear dim** (`PRICE_DIM` in `tableShelf.ts`) instead of red.
- **The left status plate is gone** (`drawStatus` deleted); the relief is wider (`TABLE.relief` 2.7, was 2.1) and a
  little further back; the shelf moved right to make room for the card.
- **Still to come:** PR 2, the T1 signposts replacing the flags, the zoom and the gold start strip, and the removal of
  the right plate and the start key (kept here so main stays playable); PR 3, the enemy preview A when zoomed.
- **Traps:** `TABLE.relief` is shared by the far tables (`farTable.ts`, `roomSeat.ts`): they grew too. `tableShots.mjs`
  takes a save through `TABLE_SEED` (used for the money-low shot).

## Current state (2026-12-09): the sunken display case (the owner's pick "v5", look only)

The depot on the chapter table is a dark-walnut case let into the table under the map (`src/ui/table/displayCase.ts`;
its measures, pure, in `caseLayout.ts`; its materials and small parts in `caseMaterials.ts`). The felt mat, the walnut
stands and the loose chapter card are gone; the battle's own shelf (`src/ui/shelf`) is untouched.

- **The cut:** `room.ts place(k, g, reliefD, hole)` keeps a cut copy of the table top for each table; `lift` shows it
  only while that table is fully up, the whole top on the chooser and while a table rises or sinks through the wood.
- **The light:** each compartment's bulb is a shadow-casting spot light hidden from the room's own lights
  (`visible = false`: the renderer never lists it), and the case's materials name their lights themselves
  (`lightsNode`: the room's lamp and fill and the nine bulbs inside; a lining its own bulb only). Every bulb is there
  from the start at power 0, so a purchase changes no shader. Their shadows draw only when `shade()` asks (a purchase,
  a held unit, the table moving), not every frame.
- **The lamp** is the chooser's as before; over a table it is 18 % dimmer and aimed toward the map (`aimLamp`, eased
  by `away`).
- **Locked** compartments (dim smoke, a padlock label) are built and warmed, but the rules lock no unit yet: only
  `window.__table.lock(ids)` shows them (the pictures').
- **Shots:** `node tools/caseShots.mjs <out>` (through the heavy queue, from the worktree).
- **Traps:** a model in the case gets copies of its materials lit by the case's lights (`relight`), kept in
  `userData.dark` for `freeScene`. Nothing in the case turns: a turning model would need its bulb's shadow drawn
  every frame.

## Current state (2026-12-14): the 12-hour watch

The owner's watch (2026-12-14: "The watch should have 12 hours and show the time ... There has to be no countdown to
enemy waves neither on the watch, nor in the audio cue"; "make the clock hands black"). Still in the top-right corner:
the follow-up lays it flat left of the folding ruler.

- **The clock** (`missionClock.ts`, pure): the watch shows Zulu, as the briefings do. The briefed hour is `look.hour`
  less 2, on the hour; the briefed wave is the mission's first `counter` wave, else its first `push` wave, else wave 0
  (only the mission's own list: an act's waves wait on the player's ground). Start = briefed hour − that wave's due
  time (`first`, then each `before`, `every` when absent, 0 for `with`). Geisa: hold 07:58:00, nw 07:59:40,
  south 07:54:20, town 06:59:00 (its 07:00 counter-attack is act 2's, so its first wave is pinned instead).
  `briefLayout.ts briefHourZ` reads the same hour.
- **The face** (`stopwatchDial.ts`): white enamel, minute track, hours in Leroy Lettering. The model's file is
  untouched: its sub-dial is raised flush at load and painted with the face's own disc there; its hands are hidden and
  three black ones made in `stopwatchModel.ts` (`makeHands`). The hands step a whole game second (with the escapement's
  tick), so the picture is drawn once a game second.
- **The speed:** no printing; at ×4 the pusher at two stays latched in (`sinkPressed`), and the second hand steps four
  times as often.
- **No dead control** (the owner's mission-1 review, 2026-12-15): the model's pusher at four had no button (only [
  sank it), so it is hidden at load (`HIDDEN_PUSHER`; the file untouched) and its outline goes with it; [ and ] both
  sink the pusher at two. `src/audio/watch.ts` still lists a `slower` part that is no longer sent.
- **Gone:** the sub-dial's countdown, the time and wave windows, the red speed figure, the watch's and the HUD's
  countdown ticks (`strike:watch` `countdown`, `soundCues` `countdown`, `hudCues` `waveTick`), and the TEMPO star's
  at-risk call ("fifteen seconds to the next column"). `data-time` now reads HH:MM:SS.

## Current state (2026-12-06): one key registry, Wave 2 lane B (UI-B7, C20)

Every key the game listens for goes through `src/ui/keymap.ts` (a pure refactor: no key changed). `KEYMAP` is the one
list: each listener's row (its id, the screens it lives in, its codes, the rows it shares a code with on purpose), in
the order a key is offered. The `first` rows hear a key before anything else on the page and may take it (`down`
returns true: nothing later hears it); the `last` rows hear it after the page's elements. A screen binds its keys with
`bindKeys(id, listener, signal)`; the set-up order no longer matters (a drag's Escape beats the panels' because its row
comes first, not because `app.ts` set it up first).

- **The listeners**, each a named handler next to its screen: `audioKeys` (src/audio/audioKeys.ts), `dragKeys`
  (orderInput), `storeKeys` and `shelfKeys` (shelf/shelfKeys.ts), `graphicsKeys`, `pauseKeys`, `balanceKeys`,
  `styleKeys`, `tableKeys` (table/tableKeys.ts), `panKeys` (camera), `watchKeys` (stopwatchInput), `chapterKeys`
  (outer/chapterKeys.ts); the trial page's P inline in `lookGame.ts`.
- **A new key:** add its code to its row (or a new row where its order puts it), and name in `shares` every row of the
  same screen acting on the same code on purpose. `tests/keymap.test.ts` fails on an undeclared clash, an Alt key, or a
  `keydown`/`keyup` listener anywhere but the registry (the balance table's element guard excepted).
- **The key table:** `tests/keyTable.test.ts`, a row per key, screen and state (what each listener does, in order, and
  whether the default is prevented), run in the old set-up order and through the registry bound in reverse. Change a
  key's behaviour there first.
- **Traps:** every key starts the sound, even one a panel takes (the sound's row is first). A key typed in the balance
  table reaches the `first` rows (M still mutes, Escape still opens the pause panel) but never the `last` ones. Enter's
  release always reaches the pause panel (a no-op with nothing held). The table screen's keys are never unbound (one
  table a page; they do nothing while it is not drawn). The registry is one per window (`WeakMap`): a test's stand-in
  window gets its own.

## Current state (2026-12-06): styles and the panel list, Wave 2 lane D

Pure refactors (the code review's UI-D4 and UI-D6), nothing on screen changed (computed CSS diffed against main in
every style on the chapter screen, the HUD with the shelf, the pause panel and the result screen):

- **A style is one file:** `src/ui/styles/<name>.ts` exports `style: StyleDef` (`src/ui/style.ts`): its sheet, its sheet
  for the screens between missions (`outerSheet`, put in by `outerScreens.ts`), its marks' values (the tables moved
  out of `marks.ts`, which gathers them as `MARKS`; `PHOSPHOR` is in `styles/console.ts`), its plates (each the token
  `--<id>-plate-<name>`, loaded by `kit.ts`) and `withPlates` (the kit's `--kit-solid-bg: none;`). `style.ts` finds
  them by a glob, the kit first, the rest by name. A new style is one `.ts` file (and its `.css`). The CSS files stay
  as they were; portraits (`styles/<name>/portraits`) are still found by `kit.ts`'s glob.
- **The unused-export check reads `import.meta.glob`** (`tools/unusedExports.mjs`): the export named by `import:` counts
  as used in every file the glob matches.
- **The HUD is a panel list:** `HUD_PANELS` in `src/game/battleHud.ts` (board, shelf, stats, graphics, pause, watch,
  vignette, motions), mounted by `mountPanels` (`src/ui/panels.ts`), which `app.ts` calls. An entry: `id`, its
  `overlay` place (the view's overlay back to front: watch 0, vignette 1, shelf 2), `mount(ctx, before)` returning
  `{ value, update?, attach?, dispose? }`. The list's order is the keys' order: graphics before pause (Escape),
  pause before the watch (its menu cap opens it). `tests/panels.test.ts` holds the order.
- **Traps:** the element id of the kit's plates is now `kit-plates-kit` (`tools/stopwatchShots.mjs` follows). The
  console's outer sheet used to be in the page twice (in `kit-style-console` and `outer-console-sheet`); it is now only
  the latter, which always won (its rules are all under `.loop`, which only the outer screens make).

## Current state (2026-12-06): the table screen split, Wave 1 lane 3

- **UI-D5 (Wave 2 lane E):** the shelf's and the sand table's models now come from the units' one table
  (`src/render/units/modelIds.ts` `STAND_MODEL_OF`, `PIECE_OF`); their own `PIECE_OF` copies are gone. See
  rendering.md.

The code review's plan (`review-ui.md` section 2, TS-1 to TS-6) moved the first half of the 955-line `tableScreen`
function into files of their own in `src/ui/table/`, as pure refactors (shots matched main each step, tests for each):

- `tableShots.ts`: the camera's views (`overview`, `focusOf`, `onTable`, `roomShot`, `seatShot`), `NEAR_PLANE`, `ease`.
- `tableSeats.ts`: `seatsOf` (the pure half; the stateful seats come in TS-9).
- `sceneMemory.ts`: `fixShadowKeys`, `freeScene`. (`src/render/look/freeScene.ts` is the battle's own; merging
  them is Rendering's, Wave 3.)
- `rendererInternals.ts` (now `src/render/look/`, shared with the battle's `lookView.ts`, Wave 2): every reach into three's private renderer parts (`collectingPipelines`, `nextNodeFrame`,
  `gpuIdle`). A three.js upgrade that moves `_pipelines`, `_nodes` or the backend's device changes this file only.
- `tableUniforms.ts` (TILT, LAMP_SHARE, TABLE_BLUR, REACH, WORLD_FADE: module-level, one chain at a time) and
  `tableChain.ts` (`buildChain`: the room's pass, the haze, the world laid in, GTAO, the tree's focus, grade, FXAA).
- `tableHook.ts`: `window.__table`'s type (every member the tools read, typed: no casts left), the `Window`
  declarations of `__table`, `__tableLaidAt` and `__tableShownAt`, and the rehearsed trips (`tripsOf`).
- `cameraRig.ts` (the eased moves, near plane, along/then callbacks) and `hitLayer.ts` (the buttons over the
  picture, placed each frame).
- `tableDive.ts`: the dive's and the way back's curves (`diveStep`, `riseStep`, written into one object a frame).

**What's left:** done in Wave 3 (TS-7 to TS-10, above).

**Traps:**
- `tools/tableShots.mjs` stills follow the wall clock: the turning shelf models (and, until 2026-12-09, the camera's drift) differ between
  any two runs (main against main: mean 1–5 of 255 on the table stills). Compare against a second run of main, not
  zero; the room shots hold the clock and match to 0.02.
- The trips' geometry counts vary by 3–4 between runs of the same build.
- Run shots from the worktree's own folder (`node <merge>/tools/heavyLock.mjs run ...` with the worktree as the
  current directory): `npm run heavy` runs in the MERGE checkout, and vite would serve the wrong folder.
- Don't edit a worktree while a shot run serves it: vite serves the files live.
- A push used to drop after the 6-minute pre-push check (GitHub closed the idle connection). Run the stamped check
  first (`npm --prefix <worktree> run check:light`, or the full `check` through the heavy queue), then `git push`.

## Current state (2026-12-06): Wave 1 of the code review, lane 5 (Ui outside the table and the shelf)

Pure refactors, nothing on screen changed (the owner's "Go with wave 1", 2026-12-05; the plan in the lead's notes,
`code-review/fix-plan.md`). Where things now live:

- **Shared helpers:** `easing.ts` (named curves: `easeOutCubic`, `smoothstep`; add a curve here by its own name, never
  a generic `ease`), `timeText.ts` (m:ss as `mmssFloor`, `mmssCeil`, `mmssRound`: the callers round differently on
  purpose; the stopwatch's mm:ss is `stopwatchLook.ts`'s own), `glyphs.ts` (`glyphFile`, `glyphBody`: every
  pictogram in `glyphs/` by file name; a missing name throws at module load). The copies left in `table/` and `shelf/`
  (`shelfMotion`, `tableScreen`, `treeStand` easings; `shelfEnds` m:ss and glyph glob; `tableArt` glyph glob) can import
  these.
- **The stopwatch** (#472): `stopwatch.ts` places it and runs its frames (`redrawFaces`, `moveHands`, `sinkPressed`,
  `placeIfMoved`); `stopwatchDial.ts` paints the dials; `stopwatchModel.ts` loads the model and draws its picture
  (`loadStopwatch` is re-exported from `stopwatch.ts`); `stopwatchInput.ts` the buttons and keys (`watchKeyOf`, `actOn`);
  `stopwatchPlace.ts` the placing as pure numbers (`watchBox`, `cardPose`, `leavingNext`, `liftOf`, `swingOf`);
  `outlineMask.ts` the outline read back and the layers' mask, reusable for the shelf or the sign.
- **The order:** `order.ts` holds the page's contract (`OrderContext`, `Aim`, `PassView`, `PATH_STEP_M`) and wires
  `orderInput.ts` (pointer and Escape; its state read through getters: `cursor`, `start`, `picked`, `refusedFlash`,
  `endNow()`) to `orderView.ts` (the marks each frame). The shapes: `orderMarks.ts` (rings, target, slots,
  launch; re-exports `RefusedWhy`), `passMarks.ts`,
  `refusedMarks.ts`, and what they share in `orderMarkKit.ts`.
- **Panels:** `pausePanel` (`panelHtml`, `createHoldCaps`,
  `focusAfter`), `graphicsPanel` (`showControls`, `showLive`, `leverValue`) split into named parts.
- **Tests:** `easing`, `timeText`, `glyphs`, `stopwatchParts`, `orderInput`, `panelParts`.
- **Traps:** `tools/marksShots.mjs` waits for the request tray (`.request`), deleted in Wave 0: it times out until it
  is fixed (tools are lane 7's); the order marks are covered by the mark-recording tests (`tests/support/markRecorder.ts`).
  The shot tools serve or open the worktree they run in: run them from the worktree (`bash -c "cd <worktree> && ..."`
  through the heavy queue), not from MERGE. They aren't repeatable run to run (wall-clock time on the dial): compare
  by eye, prove sameness with tests.
- **Left for later waves:** the shared hit button and overlay card (UI-B4, UI-B5), and the
  owner's morning question on the result sheet's time (59.6 s reads 0:00, `mmssRound`).

## Earlier state (2026-11-30)

- **The upgrade tree on the chapter table** (`ui/upgrade-tree`, concept 4 "SHELF TREE", round 2 after the owner's
  change of 2026-11-30: no board, no tiles; the tree grows out of the unit's model). A press on an owned unit's shelf
  stand grows its tree (`src/ui/table/treeStand.ts`: brass tube stems like the pedestals' rods, glass lenses, paper
  tags); the same stand again, any other press or Escape drops it. A stand not bought yet still buys on a press
  (`treeLook.ts pressStand`). Pure logic and layout in `treeLook.ts` (`treeSpots`, `leanOf`: the crown leans in near
  the shelf's ends, CROWN_X), paintings in `treeArt.ts`, tests in `tests/treeLook.test.ts`. While a tree is up the rest
  is blurred and darkened in the table's chain before the grade (`treeFocus.ts`: sharp inside the crown's and the unit's
  screen frames and no deeper than the tree), and the look's tilt-shift is eased off (`TABLE_BLUR`), since the tree
  rises into the frame's top. It reads `ChapterModel.trees` (`treeViewOf`); lens presses land on
  `data-lens="std:0|a:k|b:k|refit:0"`; the first press picks, the second buys (`TableControls.buyTree`,
  `outerLoop.ts`). The rows come from the data (`stepsOf`). Refit price and restart are the rules' (#311). Shots:
  `node tools/tableShots.mjs <out> trees 0 WxH` (the game's trees from #313; their states through the seeded save).
  Paths may be short or empty (the HEAVY's b): the stand hides the stems and lenses a path lacks.
  Round 3 (the lead's review): the stems are the pedestals' rods' thickness (TREE.stem, 8.2 mm) and colour, the trunk
  rising straight out of the model then bending into a run sideways (`trunkCourse`), the fork a brass knuckle; the
  columns run behind their lenses (through them, they showed across the faces); tags sized to their content
  (`drawLensTag` returns its width and lines; the card and its texture's repeat follow); the tag's paper 2.5 mm clear of its
  backing (nearer, they fought in the depth); the blur's taps skip the tree's pixels (else a halo doubled the tags'
  edges); a warm ring of light round the stand whose tree is up (tableScene.ts).
  Round 4–5 (the owner, 2026-11-30: "Upgrades ONLY UPGRADE VEHICLES"; one tree at a time; the shop data of #316): the
  shelf's stands are the game's roster, its `start` then its offers (outer.json `roster`, `outerModel.ts
  chapterModel`, kind `start` for the first), one per unit type, nine on every chapter's table, owned once `progress.unlocked` has the id; no upgrade cards anywhere (outerModel,
  outerScreens and missions/index.ts no longer read the old upgrade offers' signs). The tree is smaller (TREE in
  treeLook.ts) and straight above its unit; a press on another stand drops the tree up before the next grows
  (treeStand.ts `pending`). A tree with no paths ends its trunk at the standard lens. The unit at the
  tree's foot is picked as on the battle shelf: shelfMotion.ts `holdPose` for an aircraft, shelf.ts `aimParts` and
  `spinParts` (exported from the battle shelf, shared, not copied) for a gun's aim and the propellers.
  Round 6 (the owner, 2026-11-30): no uncoupled joint; both paths hang from the fork on the same curved brass support,
  the chosen one's lit in its colour, the other's (and both on an open fork) plain brass, a refit swapping which.
  Round 7 (the owner, 2026-11-30: "Pressing a unit you haven't bought should show its tree first"): an unowned stand's
  first press shows its tree all locked (`lockedView`), its price on a tag at the stem's foot; the second press buys it
  (`pressStand`'s pick-then-confirm), the tag tearing off; any other press drops it unbought. Traps: the kit's stencil face lacks some digits ("3RD" drew as "RD"); the hit areas'
  visibility now checks every parent (`isShown`).
- **Frames with a tree up** (`tableShots.mjs trees`, 300 frames, the 5080 headless, GPU waited): about 7 ms a
  frame with none, 7.5–8 ms with one (round 1's board measured the same). Worst frames over 16.6 ms show without the board too (17–24 ms); a ~80 ms frame
  some 5–10 s after the page opens showed in most round-1 runs with the board, and once with it hidden: the CPU profile puts the
  long frames in the world built behind the table (a garbage collection, `areaTreesInPieces`), the 80 ms one not on the
  CPU at all (a GPU wait). Not settled: for Rendering.
- **Next on the tree:** shorter node labels from Gameplay where a name crowds its tag; the paint mark on the shelf models; the fielding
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
    Tests read the marks through `tests/support/markRecorder.ts` (a recording layer) and `settled()` (mocks the clock so
    `appearedShare` has finished). Trap: a window that has not begun to appear draws nothing, so a test must settle first.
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
