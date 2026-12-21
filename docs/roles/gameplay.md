# Gameplay

The rules, the balance and the missions: what happens and why, never how it looks.

## Owns

`src/rules/`, `src/balance.json`, `src/missions/`, the game-side glue in `src/game/` (apart from UI wiring), and
`tools/smoke.mjs`'s rules steps.

## Skills

`merge-game-design` for reviewing an idea before proposing it (this game's rule 7: no mechanic the owner didn't ask
for; an idea goes to him as a question); `merge-code-style` (determinism, no allocations per step).

## How it works, and the traps

- **Pure rules:** `src/rules` steps at a fixed 1/50 s, seeded, and never reads the wall clock or imports three or the
  page (the lint enforces it). A scripted game is the same game every run, and tests rely on that.
- **Balance before realism:** every number a player would feel lives in `src/balance.json`. Fake sizes and speeds
  where it plays better.
- **Picture rules:** the UI and Rendering read the rules' views (`dropPreview`, `catchOf`, `treeViewOf`,
  the `PassForecast.lossBy {gun, missile}`, `rearmOf`, `storesShown`, `cooldownOf` as the snapshot's `cooldowns`).
  Changing a view's shape means telling them.
- **Fixed footprints** (the owner, 2026-11-29): every card lays one footprint, its least length
  (`src/rules/pattern.ts layPattern`); the drag sets only its direction. A hit takes its whole damage anywhere inside
  its area.
- **Upgrade trees** (`src/rules/trees.ts`, data `src/missions/trees.json`): per unit type a standard upgrade, then two
  paths of two nodes each (`PATH_NODES`; three upgrades in all); a path's first node chooses it for the type; a refit gives the old path up and restarts the other at its first
  node, at that node's price. `withTrees` lays the nodes owned over the table before the chapter's upgrades
  (`src/game/outerLoop.ts`). A node sets numbers on its row, or a word where the row has one (`weapon.guided.only`).
- **The nodes' rules** (the owner, 2026-11-30): a guided card may pick several vehicles a call, one press each
  (`weapon.picks`; the page asks `picksOf`, then passes the further presses as `orderStrike`'s `more`); an aircraft may
  take a share of the guns' damage (`pass.gunShare`, the PIG); the WEASEL's missile may take any vehicle
  (`guided.only: any`), at a share of its damage off air defence (`guided.share`, half on path A's first node); at most
  2 of each unit type (`fleet.perType`, counted like the stands).
- **The trees' data** (the owner's card-by-card answers of 2026-11-30, the side notes `upgrade-paths-table.md`): every
  card's standard and both paths, priced with the bots (`tools/treeProbe.ts`). Left out until their rules exist: the
  COBRA's hovering (A2, R4). **In review:** the HEAVY's path B, the barrage
  (a pattern `barrage`: 12 shells over a pillbox 100 m long from the press, the drag turning it, 30 m wide; a node may
  replace a whole part of a row) and then 16 shells.
- **The owner's direction** (2026-11-26):
  - one aircraft = one weapon, with its own lag, damage, spread and exposure;
  - chapters, stars and currency;
  - placeable ground units;
  - 6 stands (`BALANCE.fleet.stands`).
  - The pacing guidelines (last-star upgrade and the like) are guidelines, not rules. Don't chase every bot.

## Current state (2026-12-21): the border's line runs on the fence

The owner: "why is the black dashed line representing the border jagged like this? There are a fence and a road along
the border - surely the dashed line should go along those?" The line was the Hesse / Thuringia state boundary from
OpenStreetMap, which follows the old parcels' edges: a zigzag 30 to 170 m west of the fence. Now
`areas/pointalpha-1985/border.json`'s `lines` (the dashed ink, the rules' `front.fence`, the mirror start, the
objective's border, the fence breaks, the briefing sheets) take the fence's course across the big table
(tools/bake/border.ts `alongFence`, from the border kit's `foot` in assets/props/border/geisa_course.json) and are eased
over 100 m elsewhere (at most 26 m off the map's line); the boundary as the map has it stays as `state` (the kit's
pillars stand on it). BORDER's strip and `ours.at` were drawn along the old line, so our tanks now start 77 to 146 m short
of the drawn line instead of 43 to 92 m (tests/frontBend.test.ts allows 150), and his line stands across the border
(BORDER lost) a little sooner when nobody holds it (tests/frontSources.test.ts: about 500 s with B's halls down, its
loop now stops on the loss): moving our tanks up is the owner's call.

## Current state (2026-12-21): BORDER is won only once the enemy calls his attack off

The owner: "Mission 1 is won unexpectedly. There are still plenty of red units on the map and columns heading towards
the border but the game finishes and I won without knowing why ... there also has to be an evident stop in enemy
reinforcements." The cause: the hold was won `hold.stand` (75 s) after the push's last column (wave 12 of the list)
was spent, while the list's repeated rows (`loopFrom` 13) and his line's refills (`theirs.refill`) went on driving up
the roads. Now (`src/rules/frontCallOff.ts`, a push front's only): the first step the push is spent with every stretch
standing, he calls his attack off (`FrontState.calledOffAt`): no column and no refill more, and every vehicle of his on
a road turns back (`Vehicle.isTurned`: drives back down its road facing the way it came, joins no line, leaves at its
road's start, `isLeft`), and his red chevrons (the briefing's axis of his push, src/ui/objectiveInk.ts) are wiped off. Won once the line has stood `hold.stand` s since the call-off (the turned ones may still be seen driving off: waiting
for the last to leave took up to four minutes more). The controller says `calledOff` ("No more columns on the road.")
and, 16 s before the win, `attackOver` ("It looks like the assault is over. Well done, the border is safe."): the owner's own recordings, placeholders (manifest `placeholder`,
generate.mjs makes them again over his). Tests: tests/frontCallOff.test.ts.

## Current state (2026-12-21): GEISA SOUTH's reinforcements from Rasdorf and the south-west wheel

The owner: "In mission 3 it feels like there are no reinforcements for blue ... The first few groups will be already on
the road from rasdorf and heading the the road leading to NW geisa ... More spawns from rasdorf will reinforce the
frontline in the south and push that frontline east to the objective" (the front in the south: the south-west border
line, his answer). Before: a platoon of 2 every 120 s from 60 s, appearing at the position in Geisa's north.
- Platoons out of Rasdorf (`ours.entry`, `whole`): the opening (`opening: 3`) one column of 6 already on the road short
  of the strip; then one every 90 s. `keepRoad`: beside the strip's side a platoon keeps to its road (the road from
  Rasdorf runs level with our line west of the strip).
- `refill` (src/rules/frontRefillOurs.ts): a held post left without a tank gets one from Rasdorf after `delay` s; it
  leaves the road where the road passes nearest its line's start, or at our line on the strip, then drives along the
  line to the post.
- `front.wheel` (src/rules/frontWheel.ts): the south-west line wheels east about its first post toward `to` (OBJ
  ULSTER), by the two lines' counts (comes on while it outnumbers his, stands and fights within his stand-off, his
  falls back); fed by every 3rd platoon after the opening. Blue chevron trains: south from NW Geisa, east along the
  south.
- Bots: careful/caller 499 s, liner 503, aaFirst 552, greedy 611 (all won; 507-678 before); idle lost 264 s (same);
  the wheel turned 1.04-1.33 of 1.38 rad. Tests: tests/geisaSouthReinforce.test.ts. Shots: docs/shots/m3-reinforce/.

## Current state (2026-12-21): GEISA SOUTH's river front, bridge assault and south-west border

The owner: "also red should be along the ulster going north, on the eastern bank. Red should send reinforcements to
try to retake the northern bridge. the frontline with red and blue should also continue along the border going south
west." (src/rules/frontStand.ts)
- `front.theirs.held`: his held lines, a vehicle (`r<n>`, `stand: 'post'`, no stretch) on each post: the Ulster's east
  bank 45 m off the water (mirroring our west-bank posts), ending out of reach of our bridgehead; and the fence
  south-west to the table's edge, 141 m off it. Our `front.held` gets the twin on our side (141 m: the two lines'
  zones meet on the fence, just out of each other's reach). Uses the border as #753 put it on the fence.
- Wave `assault` (two rows, sent with the town's flank columns): drives its whole road (to position `north-bridge`,
  up the B278 on the east bank) and stands and fights at its end (`stand: 'assault'`). Standing vehicles fire at our
  nearest tank in reach; our posts fire at them.
- `front.keep` (the bridge's far end, 90 m): none of ours there and one of his = the mission lost at once (step.ts
  wearHolds, like BORDER's crossing). Cues: OBJ BRIDGE / HOLD and a red chevron train up the east bank.
- Bots: careful 557 s, greedy 678, liner 507, caller 557, aaFirst 573 (all won; 503-507 before); idle lost 264 s
  (318 before). None lost the bridge. Tests: tests/geisaSouthRiver.test.ts. Shots: docs/shots/m3-river/.

## Current state (2026-12-21): GEISA SOUTH starts on the line ULSTER left

The owner: "At the start of mission 3, there should be a continuous frontline line from the border, along the road to
NW geisa, north along the ulster up to and including the north bridge." `front.held` (m3.json; frontPush.ts
heldPostsOf): lines held from the start beyond the strip, cut like the push's road into posts under a tank's reach
apart, a tank of ours (`h<n>`, a post's tank: stands, fights on the nearest stretch, fires at the road) on each. M3's
two: the road from the border crossing to the strip's west end (3 posts), and from the strip's east end up the
Ulster's west bank (45 m off the river) over the north bridge to a bridgehead on its far bank (8 posts, 241 m). The
strip's own line now follows the road through NW Geisa (`ours.at` [300, 340, 233, 260, 357]); OBJ BORDER's outline
moved onto it. Bots (careful, greedy, liner, caller) still win (503-507 s, was 524-600); idle still loses (318 s, was
223). Tests: tests/geisaSouthStart.test.ts. Shots: docs/shots/m3-start/.

## Current state (2026-12-20): ULSTER's enemy line starts back from the border

The owner, of ULSTER's start: "look at how several red units start across the border. They shouldn't. In mission 1 we
held the border. They should be as far away from the border as the blue units are." `front.theirs.back: "mirror"`
(src/rules/frontMirror.ts, only ULSTER asks for it): at the start each enemy vehicle takes a place at least as far
beyond the border (`front.fence`) as our tanks on its stretch stand short of it on average, and no nearer any border
point within its zone's radius (fire.range / 2) than our nearest tank, so the zones meet on the border. His line's
`apart` is set to hold those places (beyond his stand-off on stretches 1 to 3: [186, 266, 411, 206, 186]); a line kept
beyond his stand-off holds there until ours come on and never opens further (front.ts standOff). Tests:
tests/frontMirror.test.ts. Shot: docs/shots/m2-red-start/geisa-nw-start.png (his camera at the start).

## Current state (2026-12-20): ULSTER's push to NW Geisa and its limit of advance

The owner drew on an ULSTER (geisa-nw, m2.json) battle: a circle round Geisa's north-west quarter, blue chevrons
along the road through the south woods into it ("which blue units should use"), and a red line ("Blue units must not
advance beyond"; "the red line is for your corrections to the logic, not for symbology"). Then: "a unit should stop
every X meters along the road to control the road and create a new border"; "X is based on the distance between
tanks that creates a continuous border. If more blue reinforcements are needed, put them there."

- **The limit** (`src/rules/frontLimit.ts`, `front.limit`: the outline of the ground beyond, his line's route fitted
  from his screenshot to his camera and checked against the road, then closed round the east and along the border):
  a rule only, never drawn. Our tanks' ways and places keep out of its cells (`FrontGround.limit`, wayOn, weighSpots
  with `Ask.isOurs`); each stretch's line stops where its middle meets it (`front.limits`, folded into topOf, so a
  limited stretch counts as at its far edge); a platoon on our road leaves it before the road enters it. ULSTER's
  limits [2145, 1945, 2015, 2345, 335] leave the bridge and every river bank reachable.
- **The push** (`src/rules/frontPush.ts`, `front.push`): six posts on our road from the border crossing to NW Geisa,
  spaced road length / (floor(length / fire.range) + 1), 270 m, always under the zones' diameter (fire.range), so the
  posts' zones are one band. Its own platoons (`push.arrive`, ids `q<n>-<j>`, 2 tanks every 20 s from 15 s, only while
  free posts outnumber its tanks on the road: three platoons at the start, then one per loss) drive the road; each
  tank stops at the first free post on its way. A post's tank counts on its post's stretch for fire, never moves the
  line or bounds, and also fires at the enemy's vehicles driving the road in its reach.
- **OBJ NW GEISA / TAKE** (`done: held`, objectives.ts isAreaHeld: a tank of ours in the ring, off its road, and no
  enemy vehicle in it) and a third blue chevron train along the road (`until` it), drawn from data as the others.
- **Tests:** tests/frontPush.test.ts. **Shots:** `node tools/pushShots.mjs <out>` (docs/shots/m2-nw-geisa).
- **Not done:** the enemy's columns still drive the road through the posts (the posts fire at them; the road is not
  closed to them).

## Current state (2026-12-06)

- **The HERK is out** (the owner, 2026-12-13: "a mechanic that is too different from the rest of the simple
  gameplay"): the C-130, its drop of paratroopers (`weapon.drop`, the drop's plan and preview, the `noRoof` and
  `noMoney` refusals, the teams' landing and lost chutes), its tree, its roster and mission entries, its marks (the
  drop's marks, the ground field, the edge band), sounds, radio lines and bots (`defender`, `unitsOnly`) are deleted.
  The rules for our units on building places (`src/rules/ground.ts`: `placeUnit`, the halt and fight) stay, with no
  row shipped. Two stars leaned on it and moved: luebeck-1's thrift 1900 -> 2500 (the bots had saved for a C-130
  they never bought; the careful bots now spend 2500) and harz-1's multiKill 4 strikes of 3 -> 10 strikes of 2 (only
  the bot dropping paratroopers, whose teams jammed the columns, made it). The C-130's files stay in assets/,
  unreferenced.
- **Done:** #301, fixed footprints; #304, the upgrade trees' rules; #311, the nodes' rules (R1 one press a vehicle, R2
  the guns' share, R3 any vehicle, the refit restart, at most 2 of each type).
- **Done (#316):** the chapter shop sells unit types only (the owner, 2026-11-30: "Upgrades ONLY UPGRADE VEHICLES"): the
  stand, upgrade and second-card offers are gone; the table has 9 stands, one a type, to buy and upgrade it; the battle
  keeps 6 stands, a second unit bought in battle (at most 2 a type). Third stars name a tree node (`thirdStarNeeds`,
  `withNode`); the thrift stars need none (the owner: "Keep thrift, no upgrade"), their `x` at the careful bots' spend.
  The offer machinery is deleted (#319): an `Offer` is a type and a price. **In review:** one roster of the
  types for the whole game (outer.json `roster`: the start types, then those for sale), so every chapter's table
  has all its stands (eight since the HERK left; the owner, 2026-11-30: "available on all tables"); chapters carry no `start` or `offers`.
- **The early-call stars are dropped** (the owner, 2026-12-10: "Just drop them", with the wave sign gone from the
  battle; stars are redesigned later with the whole no-waves change): geisa-1, geisa-2, harz-2, harz-3 and luebeck-2
  have one condition beside the win, so two stars each; harz-3 and luebeck-2 name no `thirdStarNeeds` any more (their
  last star is reached without the upgrade). The rule stays (`src/rules/earlyCall.ts`, the `early` condition, the
  bots). A mission may have one or two conditions; the screens draw as many as it has.
- **Done (2026-12-06, the code review's Wave 1, Rules lane):**
  - #454 (C4) moved the table's types into `src/rules/spec.ts`, and the battle's state, `newBattle` and
    `cloneBattle` into `src/rules/state.ts`.
  - #457 (C6) split the rest of `battle.ts` by subject: `vehicles.ts`, `refusal.ts`, `shop.ts`, `order.ts`, `step.ts`
    and `forecast.ts`. Imports run one way: spec -> state -> vehicles -> refusal -> shop -> order -> step -> forecast.
  - **New rules go in their subject's file.** `dropHouses` lives in `refusal.ts`, because `refusalOf` needs it and
    `order.ts` imports `refusal.ts`.
- **Done (2026-12-06, Wave 2, lane A: contracts and imports):**
  - `battle.ts` is gone (C5, C7): every importer names the file that declares what it takes (`spec`, `state`,
    `vehicles`, `refusal`, `shop`, `order`, `step`, `forecast`). Renamed: `step` -> `stepBattle`, `join` ->
    `addToFleet`, and inside `step.ts` `burst` -> `applyBurst`, `pay` -> `payReward`.
  - The snapshot the game hands the picture, and its poses, are types in `src/contract/snapshot.ts` (C14); the game,
    the sound and the UI import them from there, never from `src/render`. `src/render/view.ts` keeps the `View`
    (R15 split out `render/snapshot.ts`, a re-export, and the stand-in's `render/standin/view.ts`).
  - The `strike:*` window events are typed in `src/contract/events.ts`: send with `emitStrike`, listen with
    `onStrike`. A new event gets its row in `StrikeEvents` first.
  - Renamed in Wave 4 (2026-12-06): `holdTo` → `holdFlightUntil`, `lookBalance` → `balanceForLook`, `numberOf` →
    `tacticalNumberOf`, `placeIn` → `placeAfter`, `seenIn` → `seenPlaceAfter`, `aheadIn` → `alongAfter`; `dt` → `dtS`.
  - Not done: the near-miss event still in `src/render/nearMiss.ts`, and `src/balance.json`'s `about_units` still naming
    `src/rules/battle.ts dropHouses` (now `refusal.ts`).
  - C19 (this PR) checks the data as it is read:
    - `loadBalance` (`spec.ts`) and `loadMission`/`loadChapter`/`loadOuter`/`loadTrees` (`src/rules/dataFiles.ts`), on
      the helpers in `src/rules/check.ts`.
    - `src/game/pageBalance.ts` and `src/missions/index.ts` read through them, with no `as unknown as` cast left.
    - A typo fails at load, with every problem listed by file and field.
    - Names that point into another file (a wave's vehicle type, a fleet's asset, a chapter's missions, a third star's
      node) are checked by `tests/dataFiles.test.ts`.
  - **A new field in a data file** gets its type and its check in the same file (`spec.ts` for the balance table,
    `dataFiles.ts` for the outer loop), and a test case if it names another file's rows.
  - Left for its owner: `src/audio/blast.ts` still casts `balance.json` (the Sound lane's file). It can call
    `loadBalance`.
- **Done (2026-12-06, the code review's Wave 1, Game lane):** `src/game/app.ts` taken apart. #456 (C8), #461 (C9) and
  #467 (C10) landed one at a time; C11–C13, C17 and C18 came as one PR (the owner's rule for Wave 1's rest).
  - **`runBattle` is a 77-line composition.** Each part of a battle has its own file in `src/game/`:
    - `battleCtx.ts`: `BattleCtx`, what every part may read (battle, table, area, view, clock, camera, gpu), and
      `BattleUi`, the few page values the parts change (`picked`, `stagedLoss`, `stagedStars`, `frames`). It also
      holds `groundOf`, `pickedAsset`, `cardsIn` and `pickIn`.
    - `battleSetup.ts`: the battle's layers, `layBattle` (routes, spots, buildings, `?cash`), the models it loads,
      and `landedOf`.
    - `battleMemos.ts`: what is worked out from the battle and kept until it changes (forecasts, groups, trails,
      bridges, fallen and staged buildings, unit shots). It uses `createMemo`: ask `holds(key)` and `keep` a new value
      only when it doesn't hold, so no closure is made per frame.
    - `orderPanel.ts`: the `listenOrders` wiring.
    - `battleHud.ts`: the shelf, store, panels, stopwatch and motions, plus `update(hud)` each frame.
    - `battleSnapshot.ts`: the view's snapshot (`snapshotMaker`, `POSITION_ID`).
    - `battleMarks.ts`: the marks and the threat overlay.
    - `battleLoop.ts`: the frame, prepaint and `end()`.
    - `strikeHook.ts` and `strikeHookTypes.ts`: `window.__strike`.
    - `pageFlags.ts`: every address switch, read once.
  - **A new HUD part, mark, snapshot field or hook member goes in its part's file,** plus at most one line in
    `runBattle`. A part takes the narrow `Pick<BattleCtx, ...>` it needs and its own `parts` object. Page state goes
    in `BattleUi`, never in a closure `let` in `runBattle`.
  - **The radio** is split under `src/game/radio/` (events, grouping, flight, controller). `radioEvents.ts` keeps the
    watcher and re-exports what its importers read.
  - **The sand table's controls** live in `tableControls.ts` (their shared state is one object), and the place
    helpers in `places.ts`. `outerLoop.showChapter` is 21 lines.
  - **Traps:**
    - `FALL_S` lives in `egress.ts`, next to the falls.
    - `strikeHook.ts` imports `three/webgpu` (for `fadeFrom`), so keep it out of pure tests.
    - The frame's allocations are the same as before the split, which still means some per frame: making the
      snapshot and the overlay allocation-free is separate work.
- **The moving front** (the owner's new core, 2026-12-09; `src/rules/front.ts`, the try-out mission `front-1`,
  `?mission=front-1`): #545 the two lines, their fight and move; #546 the side hit; #549 the arrivals and the pace;
  then G6 and G7 of the build plan (the side notes' `gameplay/BUILD-PLAN.md`):
  - **The line reacts to its shape** (`frontRules.shape`): a line 60 m past its neighbour's is fired into from beside
    (the nearest tank only); a gap is flowed through at `move.free` as far as beside the neighbours' enemy; an enemy
    group with ours on two sides falls back; a stretch of ours 100 m ahead of all its neighbours waits, one 50 m
    behind hurries. **Nobody gives up** (the owner, 2026-12-12: "Remove; encircled fight on"): a group cut off, ours
    or the enemy's, keeps its place and fights until it is knocked out (`tests/front.test.ts` pins it).
  - **No tank fires into another stretch at a distance:** a stretch lost costs its neighbours only once the enemy
    has driven through it.
  - **Its stars** are `within` (speed) and `cleanHands`; its win view counts stretches at the far edge; its HUD
    model counts no wave (`hudModel` `wave`, `beaten` and `inPlay` are empty on a front).
  - **For the marks:** `frontViewOf`, `turnOf(s, wave)`.
  - **Four files** (#562): `front.ts` (the state, the step, the stretches' moves, the view), `frontFrame.ts` (the
    mission's figures, the strip's frame: the rules reach the ground only through it), `frontArrive.ts` (platoons,
    the stretch a column chooses, its place), `frontFire.ts` (the aim, the shots, our own calls' hurt).
  - **The lines' start is the mission's** (the build plan 2's A1; `FrontPlan`): `ours.at` and each side's `each` a
    number or one a stretch (0: an empty side); `theirs.with`, the vehicles that stand with the enemy's line or
    `behind` it (its anti-aircraft guns; they follow the line and are not counted as tanks); `ours.entry`, a road
    point our platoons come by (their road is made at the start, `FrontSpec.road`; the enemy's first route
    backwards without it); a stretch whose ground is sea or lake where a line would stand is closed there (no tank
    placed, no arrival, the strip's edge to its neighbours; the view's `closed`). A line that moves into water is
    not stopped yet (A7).
  - **`front-2`** (`?mission=front-2`): SPIT as an advance, on the dunes and beach north of the Priwall's houses (the
    only open ground of the patch), 420 m long, three stretches of 70 m, two tanks a side on each, our line a
    quarter in; it ends short of the row of houses along the beach road. A trial chapter an area: its file is
    `src/missions/front-luebeck/` (a chapter has one area).
  - **Pincers** (the build plan 2's A2): a wave `with: true` is sent together with the wave before it, each on its
    own road (`WavesSpec.together`, `isTogether`; the list repeats past its end). The columns of one move never
    choose the same stretch while another is open; a column that chooses counts the tanks of the columns still on
    their roads; of equal stretches a pincer's column takes the nearest (a column alone the lower, as before, so
    front-1 and front-2 step the same: `tests/frontPincers.test.ts` pins both by a hash).
  - **The counter-attack column** (A4; a wave `counter: true`, `isCounter`): it chooses the shoulder of our bulge
    (the stretch beside our furthest-forward stretch where our line is furthest behind, `shape.flank` m or more;
    `findShoulder`) and joins the enemy's line there: the shoulder pushed back leaves the bulge further out and so
    more exposed to fire from the side (since 2026-12-12 it cuts nothing off). **Heavier** (the owner, 2026-12-12:
    "Make it heavier"): where one of its tanks stands in the line, the group never falls back for ours on two sides
    (`front.ts COUNTERED`), so the counts decide; the columns are 7 to 9 vehicles (EAST QUARTER 8 T-72s and a ZSU,
    reserve 32). Unanswered it pushes the shoulder back; two or three knocked out on its road and it fails. With no
    bulge it joins as any column. `FrontState.counters` holds the bulge each such column drives at. Its cue is
    `counter` (`to` the bulge's corner at the shoulder) while it is on its road, else a join.
  - **Acts** (A3; a mission's `acts`, `mission.ts Act`): the first act is the mission's own `front` and `waves`;
    each later one has its waves (`first` s after it begins) and may set the front's rules' numbers and our
    platoons' schedule. An act ends at its `until.t` (game time); `front.ts changeAct` begins the next at once
    (`FrontState.act`; `FrontSpec.acts[k].spec` is the front as that act reads it). All the waves are one list in
    the table; the last act's rows repeat (`WavesSpec.loopFrom`, `waveRow`); an earlier act's waves end with it.
    Only the last act's goal (the advance) wins. The picture reads `FrontView.act`: `{ n, of, goal, next? }`.
    **An act may end on ground** (the Geisa plan's G6): `until: { across: n }`, so many stretches of ours on the
    river's far bank, or `until: { line: d, of?: n }`, so many stretches (all when absent) at least `d` m along the
    strip (`FrontAct.ground`, `isGroundReached`); one of `t`, `across` or `line` (`checkActEnd`). No `next` in the
    view then: the cue is the next act's columns on their roads, nothing else.
    Platoons sent several at a time (`arrive.platoons`) join different stretches (`FrontTank.move`).
  - **The counter-attack column, since A3's PR:** the bulge is the stretch of ours furthest past a neighbour (not
    only our furthest-forward one); with none yet, the column keeps looking until it must leave its road; its cue
    stays `counter` until it reaches the shoulder.
  - **`front-3`** (`?mission=front-3`, `src/missions/front/m3.json`): FARM as "hold, then advance" on front-1's
    strip: even lines, pincers by the east road and the north track; at 2:00 our reserve (two platoons of four)
    drives in and act 2 begins, with a counter-attack column among its waves. Its own `fire.damage` (4) and
    `join` (`choose` 800 so a column's arrow shows as it comes in, `leave` 60).
  - **The meeting (A5, `src/rules/frontMeet.ts`; a mission's front `meeting: true`):** no line at the start
    (`FrontState.isForming`; both sides' `each` 0). Both sides drive in by road; when one of ours and one of theirs,
    both on their roads, are within `fire.range`, the line forms across every stretch, the pair's middle halfway
    between the two lines, and the two columns fan out (each tank to the stretch with the fewest of its side, the
    nearest of equals). After that the front is as any other. Before it: no stretch moves, nobody fires, nothing is
    won, the front wears no hold, and
    `frontViewOf` is empty (`held: []`, `stretches: []`) with `meeting: { ours, theirs }`, the two heads.
  - **`front-4`** (`?mission=front-4`, `src/missions/front/m4.json`): CROSSROADS as a meeting, on the fields south-east
    of Geisa along the main road (the original's post-to-south road is town and forest): four stretches of 190 m, from the
    main road east to the wood (stretch 0 is the east one: the advance goes south). The enemy comes
    by the south road only (the crossroads south of the patch is not joined in the road graph, so no second road).
    A mission may set its own `waves.pace` (front-4: the first column at its whole speed).
  - **The meeting reads from its first second** (front-4): both columns start along their roads (`waves.ahead`, the
    first wave's lead so far along its road when it comes; `ours.arrive.ahead`), so both are on the opening picture,
    which frames the two heads and the ground between; `closingCuesOf(s, side)` (`frontMeet.ts`) is each closing
    column's cue, a `join` from its head to where its line would stand if the line formed between the heads now
    (the battle's marks draw the enemy's; ours waits for the arrows' green). Once the line forms the tanks fan out
    at `move.fan.speed` for `move.fan.for` s (`FrontState.formedAt`; front-4: 28 m/s for 30 s; both head starts 600 m, the line forms near 0:39), so every stretch
    has one of each side in its place within 30 s.
  - **No position on a front** (the owner, 2026-12-11: the ring and flag "should no longer make any sense"): only the
    enemy's line tanks on a stretch pushed back onto our edge wear the hold (`step.ts wearHolds`, `frontInside`); a
    vehicle at the position counts for nothing (before, a column kept to its road by houses could drive through our
    line to its road's end, our entry, and wear it there: geisa-hold). The hold is only the loss counter: its post,
    ring, flag and edge chip are not drawn (`PositionPose.isUnmarked`); the sound still hears it.
  - **Our rear edge is drawn** (the owner, 2026-12-12: "If the 'rear edge' is what determines the loss condition, then
    that needs to be drawn on the map using the projector"): `src/ui/rearEdge.ts`, a dashed line of our blue
    felt-tip ink along every front's back edge; under a stretch broken through (`front.ts isBrokenThrough`: on our
    edge with the enemy on it, the hold draining) its dashes are the enemy's red-orange.
  - **BORDER holds closer** (the owner, 2026-12-12: "the blue/red frontline lies more or less on the border"):
    `frontRules.border` (40 m) is how far on our side of the border a line holding it stands, so where our zones
    meet red's lies on the fence (within about 10 m at the start); geisa-hold's `ours.at` is that hold line.
  - **BORDER's B is the farm** (the owner, 2026-12-14: "the enemies should be rolling out of buildings in areas A
    and B"): the walled farm with its long halls and two silos at the east road's end, on the far ground east of the
    table. Its 27 buildings join the battle (tools/bake/structures.ts adds a building beyond the patch that a mission on
    it names in a source's box); B's zone is its 11 halls of reach 29 m or more, flattened like A's. Its columns start
    in the farm's yard and drive out to the east road by the mission's `ways` (the map leaves the yard's tracks
    unjoined to the road; joining them in network.json would have changed front-flank's, front-3's and profile-1's
    routes), about 240 m further than from the old edge entry. The picture draws those buildings with the patch's
    houses (src/render/look/world/villagePart.ts). Test: `tests/frontSources.test.ts`; proof: `tools/sourceShots.mjs`.
  - **BORDER along the whole border** (the owner's drawing, 2026-12-12): twelve stretches of 253 m from the table's
    north edge to its south edge. A strip can bend (`front.bend`, `frontFrame.ts bendAt`): one figure a stretch bound,
    how far along the axis our edge and every line across stand there; depths count from that bent edge, so
    `pointOf`/`depthOf` (and `gapToPoint` where the step may not make an object) are the only ways onto the ground.
    A wave may name its sector (`stretches: [first, last]`, `state.ts sectorOf`): the stretches its column may join.
    An enemy vehicle at its road's end chooses and leaves there (a road cut at the border stops short of the line).
  - **Every arriving column's cue** is `columnCuesOf` (`frontArrive.ts`), in the marks' `ColumnCue` shape
    (`src/ui/columnCues.ts`): `battleMarks.ts` hands it over whole.
  - **A joining tank keeps to its road past a house:** it leaves `join.leave` m short of its line, or, while one
    of the battle's buildings stands in its straight way to its stretch's middle, where none does (`join.leave` m
    past its line at the latest). It still drives straight from there: no way is found round a house.
  - **Its pace** (tuned for the owner's first play, 2026-12-09): a shot does 8 every 5 s and a standing tank takes
    0.2 of it, so nobody is lost in the first minute; our platoons start 1,000 m along their road
    (`ours.arrive.ahead`) and the first is in the line near 107 s; the columns are 3, 3, 4 and 4, then two tanks
    more each from 6:15. `tests/frontPace.test.ts` pins the ends loosely with a stand-in player. The outcome is
    touchy: a small change in what the stand-in knocks out can turn a win into a loss.
  - **Not done:** a bot for the front (the plan's `fronter`) and its table; the numbers are from a rules-only
    stand-in, not from play.
- **The moving front's tanks stand and move like tanks** (the owner, 2026-12-10: "not a parade"; the try-out missions
  `front-1` to `front-4`):
  - A stretch's line (`FrontState.line`) is still the rules' own: the count rule moves it, and the win, the loss and
    the line's reactions read it. The tanks keep near it by themselves.
  - `src/rules/frontGround.ts`: the strip in cells, each one's worth to stand on and cost to drive over, from the
    area's land classes and the battle's buildings; `wayOn`, a tank's way over them (never water or a house).
  - `src/rules/frontSpots.ts`: a crew's own place (ground, own taste, room from its neighbours, its lane).
  - `src/rules/frontBound.ts`: the bounds (at most `bound.movers` of a stretch at once while the enemy faces it),
    each tank's own delay, speed and way; backing when it falls back; a knocked-out tank's gap partly closed.
  - Numbers: `frontRules.spots`, `bound`, `stagger` (src/balance.json). No dice: `noise(key, a, b)` of the tank's id
    and the battle's seed.
  - **Traps:** the land classes are 30 m cells (no hedges in the data); a table without the patch's buildings plays a
    different battle (the pace test passes them, as the page does); `Vehicle.across`/`depth` are where a tank
    stands, or where it is bound for while it has a `path`.
- **The hold** (the owner, 2026-12-10; the Geisa campaign plan's G1 and G2; `src/rules/frontReserve.ts`): a front
  mission that names the enemy's reserve (`front.reserve`: where its first rank parks, the way it faces, its vehicles,
  how many abreast) is won by holding.
  - **The park:** the reserve stands from the first second behind the enemy's line, real vehicles of the battle's list
    (`Vehicle.isParked`, ids `r0-<n>`): the normal renderer draws them, the zones light their ground, every strike
    hurts them by the rules that exist, their anti-aircraft guns fire from the park. No rule draws a count of them.
  - **The feed:** every column is taken from the park (the wave's mix by type, any type when that one is gone); its
    vehicles set off `hold.out` s apart, drive straight to their road (`Vehicle.joinAt`, at `move.join`) and are a
    column from there. Nobody parked: no column is sent any more (`nextColumn` Infinity).
  - **Won** (`isHoldWon`, through `isFrontWon`): the reserve is spent (nobody parked, driving out or on a road) and
    every stretch has stood for `hold.stand` s on end since. **A stretch stands** while its line is no more than
    `hold.slack` m behind where it started and is not going back (`FrontState.stoodAt`). Taking all the ground does
    not win a hold. **Lost** as every front mission (the enemy on our edge until the position's hold runs out).
  - Numbers: `frontRules.hold` (slack 30 m, stand 20 s, apart 30 m, out 2 s). Not with acts nor a meeting yet.
  - **`front-hold`** (`?mission=front-hold`, `src/missions/front/hold.json`): on the fields east of Geisa, the strip
    of front-1 cut to 400 m and four stretches, the track through its middle; 18 vehicles parked in three ranks of six from 75 m
    behind the strip's far edge (the strip's own `won` 110, so our line stops 110 m short of that edge), six columns of three from 0:40, one every 75 s. Left alone it is lost near 5:30;
    held, it is won between about 7:30 and 9:30 (a rules-only stand-in, not play). Since the objective rule it holds
    its start (`objective` `{ hold: "start" }`), with red's line 3/4/3/3 and our platoons every 90 s: left alone lost
    at 3:05 to 5:16, one kill every 20 s won at 8:14 to 8:44. Its win star shows THE LINE and
    no figure. **Trap:** the park is a target worth a call (a heavy battery along a rank takes about four of it at
    30 m apart; at 14 m it took ten and won the mission by 3:50): how far apart it parks is the hold's main number.
- **The objective** (the owner, 2026-12-11: "friendly units should move according to the objective";
  `src/rules/frontObjective.ts`): a front's `objective`, one for the whole front or one a stretch, is `push` (the
  default) or `{ hold: <m> | "start" | "border" }`.
  - A holding stretch's line never goes past its hold line (`holds`, worked out at the start in `frontOnGround`); it
    falls back when pushed and comes back up to it. `border` reads the area's `border.json` (the line the fence
    follows, now `Area.border`): the furthest line with every point half `fire.range` or more from it.
  - Its tanks dig in: their band ends at the line (`frontBound.ts digOf`), and our ways never enter cells past a hold
    line (`FrontGround.held`); our platoons keep to their road past a house no further than the hold line.
  - An advance is won when every pushing stretch stands at its far edge (`pushingOf`); a hold's stand is measured from
    `startOf` (the start, no further on than the hold line). Platoons treat a hold line as a far edge; red's columns
    feed pushing stretches while one is open; the straightening never waits for a holding neighbour; a holding
    stretch is never a counter column's shoulder.
  - Missions: BORDER `{ hold: "border" }` (its strip 100 m further back and 120 m across, so Point Alpha's stretch
    has room), ULSTER push 0-3 and hold the border on 4 (below), SOUTH BRIDGE push 0-2 and hold 3-4, EAST QUARTER `push`, front-hold
    `{ hold: "start" }`. Test: `tests/frontObjective.test.ts`.
- **ULSTER, one whole push** (the owner's drawing and answers, 2026-12-12; `src/missions/geisa/m2.json`; it replaces
  the three acts of 2026-12-11): take everything north of the L1026 from the border to the Ulster, Geisa's west edge
  (the first streets of the west quarter) and a bridgehead over the Ulster on the northern road; south of the L1026
  our line holds the border all mission. No acts and no `counter`: everything at once, the crossing whenever the line
  reaches it.
  - **The strip:** five stretches of 250 m, its axis 8.35 degrees north of east and 2477 m long (2026-12-14: turned
    2.3 degrees about its west end and shortened 250 m, so the B278's bridge lies inside stretch 0 and stretch 0's far
    edge stays on the detailed patch), bent (`front.bend`, refitted so our edge stands where it stood) so our edge follows the
    border about 300 m behind it; every line starts on the border hold (`at` 246, 210, 193, 250, 245: 40 m back,
    where mission 1 leaves it). Stretch 0 the north (Point Alpha's push) over the B278's bridge to a bridgehead on the
    east bank (its far edge about x 1800, short of Borsch's houses east of the B278); stretches 1-2 to the Ulster's
    bank; stretch 3 the L1026's north side and Geisa's north-west edge to the bank; stretch 4 south of the road holds
    the border.
  - **A far edge one a stretch** (`front.edge: ["strip", "river", "river", "river", "river"]`,
    `frontRiver.ts isRiverEdge`): the river stretches stop on their banks and are never widened by the bridgehead
    beside them; the `strip` stretch crosses by its bridge. Won with all four pushing stretches at their edges.
  - **A push flows past its flank guard's enemy:** a pushing stretch with no enemy on it is no longer held level with
    the enemy of a holding neighbour (`front.ts besideOf`, as `ahead` already ignored a holding neighbour), or the
    L1026's push stalled beside the border's red line. Test: `tests/frontObjective.test.ts`.
  - **Red, one column every 30 s** (no reserve), each named to its sector (`stretches`): out of Geisa toward the L1026
    (east road, town bridge, Geisa's entry: stretches 2-3); from the north on the west bank (entry (1234.5, -2335.4), the
    track r15432's end, 65 m past the detailed patch's edge since it grew north; it was (1096, -2666) on the same way), down the tracks r15413 and r15406 to the
    positions `ne-fields` and `ne-town`: stretches 0-1 and 1-2); west along the track south of the L1026 (position
    `sw`, (-294, -4186): stretch 4, the border). Two ZSUs among the first 20 columns. Our platoons two every 45 s.
  - **The B278's bridge, not a made one** (the owner, 2026-12-14: "The bridge circled in red is missing from our map
    and is the key to mission 2"): the real bridge where the B278 crosses the Ulster south-west of Borsch (the area's
    road r15558, (1486.5, -2731.5)-(1471, -2705.5)) lay 165 m north of the detailed patch (patch-geisa-wide, where the river is carved and
    its bridges built; the area's ground runs on far past it); the patch grew north to take it in,
    and the crossing made for the game at Geisa's north-east corner ((834, -3790)-(900, -3834)) left ULSTER.
    EAST QUARTER followed (the owner, 2026-12-14: "Yes, from B278"): no Geisa mission lays an invented crossing.
  - **Take the north bridge** (the owner, 2026-12-13: "Yes, take the bridge"; `front.take`, `src/rules/frontTake.ts`):
    the mission names the bridge to take by its line (`front.take`, the B278's r15558). Won only once every pushing stretch is at its edge
    with our line on the crossing's stretch on the far bank (`isTaken`), both held `hold.stand` (20) s on end
    (`FrontState.takenAt`; lose either and the count starts again). The cue: the bridge ringed in our blue felt tip,
    dashed until ours, whole once our line stands across (`src/ui/bridgeInk.ts`). Its `within` star 840 -> 860 for the
    hold. Stand-in (seeds 41-45, with the border and the patch's houses): two kills every 20 s won 10:12-11:52 (9:52-11:29
    before); one every 20 s won 14:01-15:46 on three seeds, two undecided in 22 minutes (as before); left alone lost
    4:04-7:09 (unchanged). Test: `tests/frontTake.test.ts`. With the B278's bridge (2026-12-14; a stand-in of its
    own, the strike's kills the enemy vehicles nearest our line, seeds 41-45, main against this): two kills every 20 s
    won 7:37-8:53 (main 8:44-9:18); one every 20 s won 18:32-21:12 on two seeds, three undecided in 22 minutes (main:
    three won 15:17-21:55, one lost, one undecided); left alone lost 4:51-7:28 (main 4:16-6:58).
  - Rules stand-in (seeds 41-45): two kills every 20 s won 8:48-12:17; one every 20 s won 11:18-15:02 on four seeds,
    lost once at 10:26; left alone lost 3:51-13:24.
  - SOUTH BRIDGE starts where it leaves us: its strip from y -3580, our line on stretch 3's south edge, the L1026 and
    the first streets of the west quarter (`at` 283-384), its flag (678, -3669).
- **The chapter's missions chain on the ground** (2026-12-11): each starts where the one before leaves our line.
  - SOUTH BRIDGE's win leaves an L: stretches 0-2 (x 50-770) on the Ulster at the south bridge and Geisa's southern
    end (y about -5300 to -5380), 3-4 still on the L1026 west of the town. With ULSTER's win, all the west bank is ours.
  - EAST QUARTER starts there (the owner, 2026-12-14: "Yes, from B278"): ten stretches of 281 m, its axis due east
    (`from` (400, -4000), `to` (1760, -4000)), from y -2595 (stretch 0's north side) to -5405 as before. **Stretch 0
    starts on ULSTER's win line** over the B278's bridge south-west of Borsch, slanted along it from (1693, -2876) to
    (1791, -2595) (`front.bend` [98, 0, ...], `at` 1293; `tests/geisaTown.test.ts` pins both ends within 10 m); it
    stands at its far edge from the start, so it holds the bridgehead. Stretches 1-9 start on the Ulster's west bank
    (`at` the near bank less 10 m, as before). **No crossing made for the game:** stretch 0 is bridged by the B278's
    bridge, stretch 5 by the town bridge (r16103), stretch 9 by the south bridge (r5594); the others cross the Ulster
    only once a neighbour stands across (`frontRiver.ts isWidened`), so the bridgehead widens south stretch by stretch
    and the town and south bridges widen theirs. Red's lines: the old stretches' counts on the bands that took their
    place (3-9), three each on the new 0-2 (north of Geisa and at Borsch); the ZSUs on 5 and 9. Entries, waves,
    timing, the reserve and our platoons (from the west, `ours.entry`) as before. The counter-attack's act still begins
    at `across: 2`. Stand-in (seeds 41-45, the strike's kills the enemy nearest our line; main for comparison): two
    every 20 s won 9:04-12:14 (main 11:10-12:47); one every 20 s won 2, lost 2, one undecided in 22 minutes (main
    lost all five, 5:07-11:14); one every 25 s won 1, lost 3, one undecided (main lost all five); left alone lost
    5:55-14:45 (main 5:07-7:54).
  - Its numbers: move max 2.6, free 3.5; reserve 36; the act's later columns 50 and 55 s apart. Rules stand-in, seeds
    41-45, answering the counter column first: one kill every 20 s won 9:45-15:22, every 25 s 13:20-19:08 (one not won
    in 22); left alone lost 5:26-9:49. Touchy: one more red tank on a stretch turns several seeds into losses.
- **The river** (the Geisa campaign plan's G7 and G10; `src/rules/frontRiver.ts`): the area's rivers (`Area.rivers`,
  water.json's lines of kind `river`: the Ulster, not its streams) stop the front's tanks and lines.
  - **The ground:** the river's cells are water (no place, no way); a bridge's cells (a road of the network flagged
    `bridge` that crosses the river) are driven over, never stood on; and **a street stays open**: a house's cell that
    lies on one of the area's roads is a built-up place again (`frontGround.ts openStreets`), or a town would be one
    block to a tank (the west quarter was). The ground knows its rivers and bridges (`FrontGround.rivers`, `bridges`).
    **No place inside a house** (G8): a street's cell inside a house's walls (within 0.71 of its reach of its middle:
    the road drawn through it) is driven over but never stood on, and a place in a street is its cell's middle
    (`FrontGround.streets`, `frontSpots.ts`). The ground is read once, so a house a battery brings down closes or
    opens nothing: no tank is ever walled in by rubble.
    All of it only where the battle's start is given the area's roads and rivers (the page always; a test that makes
    its area without them plays as before).
  - **The tanks:** a place is always on its own line's bank (`Ask.bank`); a way to the other bank goes over a bridge
    (`frontBound.ts wayOver`: the cheapest way, or by the nearest bridge when the search finds none); a tank on its
    road leaves it at a bridge's end rather than cross ahead of its line (`isBridgeAhead`).
  - **The lines:** where the river crosses a stretch along its middle is its `Bank` (`FrontSpec.banks`, read at the
    start: `near`, `far`, each 15 m clear of the water, `isBridged`). Our line goes no further than `near`, and the
    enemy's, once on the far bank, never back, unless a bridge crosses within the stretch (`atRiver`). The enemy's
    columns skip a stretch whose line already stands on its bank with no way on (`isOnBank`).
  - **A far edge on the river** (`front.edge: "river"`): every stretch's far edge is its near bank (`topOf`), bridge
    or not; the win counts stretches at their own top (`stretchesWon`).
  - **A foothold widens** (mission 4's crossing): a stretch without a bridge may cross once a stretch beside it
    stands across (its line on its own far bank: `isWidened`, read from the lines before the step's moves; `topOf`,
    `atRiver` and `isOnBank` take the lines). Its tanks drive over their neighbour's bridge (`wayOver`); widening goes
    on stretch by stretch. Our own crossing is played in `front-crossing` (only the enemy's was tried before).
  - **Not done:** a destructible bridge and the ground (the ground is read once: a fallen bridge re-routes columns, but the line's
    tanks would still cross there; no front mission names one). The zones stop at their own bank (src/ui/zoneBanks.ts).
  - **`front-river`** (`?mission=front-river`, `src/missions/front/river.json`): from Geisa's west quarter east to the
    Ulster, three stretches of 200 m, the town bridge on the middle one; the enemy's columns come over the bridge
    by the road. A stand-in that knocks out a line tank every 20 to 45 s wins between 8 and 12.5 minutes; left alone
    it is neither won nor lost in 16 (our platoons keep the enemy off our edge; rules-only stand-ins, not play).
- **`front-crossing`** (`?mission=front-crossing`, `src/missions/front/crossing.json`, the mission's own patch
  `patch-geisa-wide`): mission 4 in small: our line on the Ulster's west bank through Geisa (three stretches of 200 m,
  the town bridge on the middle one), red's garrison on the east bank; act 1 ends when one stretch stands across, and
  act 2 is the counter-attack by the east road and the south-east track (a `counter` column among it); won with every
  stretch 1040 m along (x 1560, the east quarter). A stand-in knocking out a line tank every 25 s wins near 14:30 (every 30 s, 13:38 to
  16:21 since giving up was removed); left alone the line stalls on the bank and is not won in 16 minutes
  (rules-only stand-ins).
- **The open flank** (the Geisa campaign plan's G5; `src/rules/frontFlank.ts`): a front mission may say that one side
  of its strip is open to the enemy's ground (`front.flank`: `side` left or right of the advance, `off` m beyond the
  strip's edge, 105 at the most: the ground's cells reach no further).
  - **A flank column** (a wave `flank: true`; refused at load without `front.flank`) makes no choice: from the moment
    it is on the map it is bound for the end of our line on the open side (its cue a `join` to that corner,
    `turnOf`), leaves its road where that passes nearest (within `join.choose` m: **its road must pass that near the
    open side**, or it drives on to the position as a column of a mission without a front) and its tanks stand beyond
    the strip's side round our line's end (`Vehicle.flank`, a `behind` under 0: half a gap past our line to half a gap
    behind it), facing into the strip. They are of the edge stretch: counted on it, firing into it (into our tanks'
    sides, the table's side share), fired at from it, and they keep to our line's end as it moves.
  - **Turned:** the edge stretch outnumbered goes back; `shape.flank` m behind its neighbour, the neighbour is
    exposed by the rules that exist, so the line rolls up from that side. It ends when the flankers are knocked out.
  - **The cue** is the units: the column's zone coming along its road at that side, then the enemy's zone bending
    round the end of ours. No new mark (a joining column's arrow is not drawn any more).
  - **`front-flank`** (`?mission=front-flank`, `src/missions/front/flank.json`): front-hold's fields east of Geisa,
    an advance east over 540 m, four stretches, even lines, the north side open; flank columns by the north track
    (the first already on its way, `waves.ahead`: on the table near 1:00, round our corner near 1:50), line columns
    by the east road. Left alone the flank is turned near 2:30 and the mission lost near 3:40; a stand-in that knocks
    out a flank vehicle and a line tank in turn wins between 5 and 11 minutes (one every 15 to 30 s); one that helps
    only the line, or only the flank, loses (rules-only stand-ins, not play).
- **The profiling scene** (`profile-1`, `src/missions/profile/`; the owner, 2026-12-10): a tool mission for the
  frame-time measures, not a player's (how to use it: [rendering.md](rendering.md), "The profiling scene").
  - A mission file's `profiling` (`src/rules/mission.ts ProfilePlan`, checked in `dataFiles.ts`) makes it one: its
    calls' timetable and its camera's path. `outcomeOf` gives such a mission no outcome; its position's hold is set
    out of reach so the clock never stops.
  - `src/game/profileDirector.ts` is its stand-in player, called by the frame loop before each step of the rules. The
    rules themselves are untouched: it orders through `orderStrike`, after making its asset ready again (as the hook's
    `strikeLead` does).
  - Kept off the player's lists by being a trial chapter (`profile`, not in `outer.json`), as the front try-outs are.
  - **Trap:** an enemy column leaves its road where its depth along the strip passes its line, wherever it is across
    it: an entry behind our line would join from there. All four of its entries lie beyond the enemy's line.
- **The Geisa chapter is the front's four missions** (the Geisa campaign plan's step 11, 2026-12-11): `src/missions/geisa/`
  plays BORDER (`geisa-hold`), ULSTER (`geisa-nw`), SOUTH BRIDGE (`geisa-south`) and EAST QUARTER (`geisa-town`) on
  the big table (`patch-geisa-wide`); the trial chapter `geisa-wide` and the old GATE, CROSSROADS, FARM and NIGHTFALL
  (geisa-1 to 4, the 2 x 2 km table's wave missions) are gone. `patch-geisa` stays (the front's try-outs and the
  profiling scene play on it).
  - **Stars** (two conditions beside the win, none on waves or early calls): BORDER speed 10:00 and no aircraft lost;
    ULSTER speed 14:00 and ours safe; SOUTH BRIDGE speed 12:00 and at most one aircraft lost; EAST QUARTER spare the
    town and ours safe. **Pay** (win / star): 120/40, 140/50, 140/50, 180/60. The gate of 8 stars is the four wins and
    four of the eight conditions. The speed star's time is a target, not a limit (the card shows it; nothing happens
    at it). The thrift star needs a bot that plays a front to be priced; none does yet (`tests/support/bot.ts`).
  - **The chapter map** (the fallback chapter screen, `node tools/bakeMap.mjs geisa`): cut round the big table by
    the chapter's `map` (5.2 km round (400, -4450)); each mission's `pin` at its front's middle.
  - **An old save** keeps its currency, units and trees; its geisa-1 to 4 records are ignored (no screen reads a
    mission the chapter does not list), so Geisa opens at BORDER with no stars, and Lübeck Bay and the Harz close
    again until Geisa's eight stars (their own records kept).
  - **The tests that used GATE, CROSSROADS, FARM and NIGHTFALL as a wave mission** now use SPIT, SILVER, DAM, BRIDGE
    and the Harz's FRONT; GATE's golden hash is gone (the endless battle's stays). The voices' `waves.json` no longer
    lists them; their 22 recorded clips and manifest rows stay until the next `node tools/voices/lines.mjs`.
- **One cooldown, with charges** (the owner, 2026-12-12; `src/rules/cooldown.ts`): an asset has `cooldown`, `charges`
  (1 when absent) and `chargeGap` (1 s when absent); the old `turn`, `rearm` and `weapon.rounds` are gone. A charge
  spent with others left: the next is ready after the gap. The last spent: the cooldown runs from that order (not the
  impact or the landing) and refills them all. A set partly spent never refills. Every asset and tree node was ported
  so a full load's cycle (all charges at once, then the cooldown) is what it was to the second; a node that changes
  charges or the time to impact sets the cooldown too. The radio's "ready" is said only at a cooldown's end, its
  "returning" after an asset's last pass in the air. The bots (`tests/support/bot.ts`) wait for a call's hits before
  the next charge. `tests/cooldown.test.ts` pins the rule.
- **No charges on the base HOG and LIGHT** (the owner, 2026-12-13: "a single basic cooldown that activates every time
  they're used ... multiple charges/runs to be introduced by a new unit or an upgrade"): both have one charge, their
  cooldown from each use. The HOG's 40 s keeps its passes a minute (old: 2 charges, 79 s, 2 passes in 80 s); the LIGHT
  already had one (18.5 s, unchanged). The HOG's charge nodes are now +1 RUN: the standard `hog-second-run` (2 runs,
  62 s) and path B's `hog-third-run` (3 runs, 80 s, QUICK REARM 69 s), each at its old passes a minute (ids renamed:
  the save keeps tree positions, not ids). The LIGHT has no +1 SALVO node (no fitting slot: its path B's SIX SHELLS
  is shells a salvo, not salvos); a unit with more charges is the owner's call. The shelf draws no pips, tab or store
  dots for a one-charge unit (`cutOut.ts flapOf`: `pips: []`), only the cooldown's hatching and seconds.
- **Our platoons come out of Rasdorf** (the owner, 2026-12-15, after playing BORDER: they appeared in the open fields,
  "they should come from Rasdorf"): #699 had moved our road's start (`ours.entry`) to Rasdorf's east edge, but its
  `arrive.ahead` of 900 m (ULSTER 700 m) still put each platoon that far down the road, in the fields. BORDER and
  ULSTER now start the road inside Rasdorf on the B84 (-2819, -4228), and a schedule's `arrive.whole`
  (`frontFrame.ts PlatoonPlan`, `frontArrive.ts aheadOf`) has each platoon drive the whole road: it sets off from the
  start `ahead` m of driving before its time, so it stands `ahead` m along at it (`ahead` 1470 and 1270). The opening
  (the owner, 2026-12-16): only the battle's first platoon is already on the road at 0 s; every other platoon whose
  setting off falls before the start leaves Rasdorf at 0 s, each right behind the one before, never on the road
  (`aheadOf`'s `isFirst` and `behind`). Simulated: BORDER's p1 joins 62 s and p2 31 s later than before, ULSTER's p1
  1 s later; every other platoon within 0.1 s of its old join. SOUTH BRIDGE and EAST QUARTER start at a hamlet/town of
  their own, east of the border, with no Rasdorf road; left as they are. `tests/frontOursFromRasdorf.test.ts` pins it;
  `tools/blueEntryShots.mjs`
  pictures it. In a later act (none uses `whole` yet) no platoon starts on the road: `isFirst` is the battle's
  first platoon only.
- **ULSTER's river and Geisa** (the owner, 2026-12-20, after playing mission 2: "blue units reach the center of geisa
  and cross the river"; a tank of ours stood in the Ulster south of Geisa's houses). Three causes, three rules:
  - **The way search's box:** `frontGround.ts wayOn` looks for a way within ROUND (12) cells of the two ends' box. A
    tank on Geisa's west edge bound for stretch 0 (the B278's bridge, 1270 m across the strip) must go far back round
    the Ulster's bend, outside that box, so no way was found, not even to the bridge; `frontBound.ts takeSpot`'s
    fallback then sent it on the straight way, over the water. Now, where the near search finds nothing, a tank on
    open ground searches the whole ground, never stepping into a cell no tank may enter. The near search runs first,
    so every way it found before is the same.
  - **The fallback** never drives over the river (`frontRiver.ts isOverWater`): with the water between, the tank stands
    until a later bound finds a way. A found way's first leg (straight from where the tank is; off the cells, that can
    be over the river) is checked the same way.
  - **Our road never past our own line** (`frontArrive.ts lineHere`): a platoon leaves its road at the latest where
    the road passes our line on the stretches there (ROAD_SIDE_M 30 m wider each side; off the strip, the end
    stretch's). Before, it drove the L1026 deep into Geisa (and toward the town bridge) as long as it was short of
    the far line of the stretch it was bound for. On ULSTER our platoons now leave the L1026 at Geisa's west edge,
    about (250, -3865), where the road leaves stretch 3 for the border's held stretch 4.
  - **No tank leaves its road on a bridge** (`frontRiver.ts isByWater`, within BRIDGE_M of the water): a red column
    left the road on the town bridge, off the front's cells, and drove up the river bed.
  - `tests/ulsterRiver.test.ts` pins it (fails on the old rules: no way found, 13912 tank-steps in the water).
    `tools/ulsterRiverShots.mjs` pictures it.
- **ULSTER harder** (the owner, 2026-12-20: "Mission 2 is too easy"; data only, `src/missions/geisa/m2.json`):
  - red's columns every 25 s (was 30);
  - a third ZSU with red's line, on stretch 0 behind the B278's bridge, the objective;
  - ZSUs in five east columns (waves 4, 6, 12, 20, 28; were 6 and 19);
  - BMP-2s lead the columns to Geisa's north edge (`ne-town`: squads into the houses), and BTR-80s lead the east road's
    others (smoke when hit near);
  - our platoons every 60 s (was 45);
  - the speed star 11:00 (was 14:20).
  - Rules stand-in (one of red's line tanks knocked out every N s, seed 42, no AA modelled): before, 5 s won 7:08,
    8 s 8:16, 12 s 10:01, all inside the old star; after, 5 s won 7:12, 8 s 7:38, 10 s 8:01, 12 s undecided at
    20 min (the lines stall short of the banks). The stand-in does not feel the extra air defence; the speed star
    sits just above its good runs.
- **Next:** R5 the teams' figures (S), then R4 the COBRA hovering (L). `Laid.isAtMax`
  and `densityOf` are constant now; they go once the UI's order marks drop them. The roadblock proposal waits for the owner.
