/**
 * The test hook's type (a video game): what the smoke check and the shot tools (tools/*.mjs) read and do through
 * `window.__strike`, installed by the battle (src/game/app.ts). Read-only for the game: nothing in play depends on it.
 *
 * @module
 */
import type { StagePose } from '../contract/snapshot';
import type { CameraState, FallenPose } from '../contract/snapshot';
import type { FrontReport } from './frontReport';
import type { HudCue, StarView } from './hudCues';
import type { Rung } from '../render/core/quality';
import type { WalkCensus } from '../render/core/walkCensus';

/** What the smoke check reads and does (window.__strike). */
export interface StrikeHook {
  pick(k: number): void;
  /** Sets the money (for the screenshots' runs) and reads it. */
  setMoney(n: number): void;
  /** For the HUD's pictures: shoots the fleet's `k`-th asset down (an aircraft), and shows on the picked asset the
   * loss a pass being drawn would cost (`null` ends it). */
  shootDown(k: number): void;
  /** For the HUD's pictures: leaves the fleet's `k`-th asset (an aircraft) `share` of its hit points. */
  hurt(k: number, share: number): void;
  /** For the smoke's pictures (tools/hurtSmokeShots.mjs): leaves the first vehicles on the road these shares of
   * their hit points, in column order; their places now. */
  hurtVehicles(shares: readonly number[]): { x: number; y: number }[];
  /** For the collapses' pictures (tools/collapseShots.mjs): the `n` buildings standing nearest (x, y) (each its index
   * in the area's buildings and its middle), and a blow at (x, y) of `radius` m that brings down every building it
   * reaches (the rules' own hurtBuildings); the indices brought down. */
  buildingsNear(x: number, y: number, n: number): { index: number; x: number; y: number; reach: number }[];
  bringDown(x: number, y: number, radius: number): number[];
  /** For the damage stages' pictures (houseStages.ts): a blow at (x, y) that leaves every building within `radius` m
   * at `left` of its hit points (0.5 damaged, 0.15 burning), through the rules' own hurtBuildings; their indices. */
  damageAround(x: number, y: number, radius: number, left: number): number[];
  /** For the sources' pictures (tools/sourceShots.mjs): each of a front's sources (src/rules/frontSources.ts), whether it
   * is flattened, its big buildings (each standing or not), the waves from it sent so far and those of them that
   * rolled out (a column on the map; a flattened source's turns pass with none). */
  sources(): { id: string; isFlattened: boolean; halls: { index: number; x: number; y: number; reach: number; isStanding: boolean }[]; sent: number[]; rolled: number[] }[];
  /** The buildings' stages as the picture is given them (Snapshot.staged), copied. */
  staged(): StagePose[];
  /** For the scorch's pictures (tools/scorchShots.mjs): a burst of `radius` m landed at (x, y) now, as the battle's
   * record keeps one (its smoke and marks follow from it; no harm done by it). */
  landBurst(x: number, y: number, radius: number): void;
  /** The buildings brought down so far (Battle.fallen, as the picture is given them). */
  fallen(): readonly FallenPose[];
  stageForecast(loss: number | null): void;
  /** For the HUD's pictures: plays one of the feedback's cues (src/game/hudCues.ts). */
  playCue(cue: HudCue): void;
  /** For the HUD's pictures: shows these stars on the shelf's pennants (none: the model's own again). */
  stageStars(stars: StarView[] | null): void;
  /** For the objectives' pictures (tools/objectiveShots.mjs): each objective shown done or not over the rules' state
   * (null: the rules' own again; false: none drawn, the frame measured without them; src/ui/objectiveInk.ts). */
  stageObjectives(done: boolean[] | null | false): void;
  /** Each of the mission's objectives now (src/rules/objectives.ts): its name, its tag's point in the mission (m), whether the rules
   * have it done and the stretches threatened; the middle of its outline's points (m: where the light look writes its tag). */
  objectives(): { name: string; tag: [number, number]; mid: [number, number]; done: boolean; threatened: number[] }[];
  /** For the objectives' pictures: our line on stretches `stretches` pushed back `m` metres (the front's own rules move it
   * again as the battle runs; paused, it stays). */
  pushLineBack(stretches: number[], m: number): void;
  money(): number;
  /** Picks the first asset of the fleet of type `template` (its row's id); false when there is none. */
  pickType(template: string): boolean;
  /** The hit points the pass drawn now would cost (the number shown), and an aircraft asset's hit points left. */
  forecastLoss(): number | null;
  airHp(id: string): number;
  time(): number; isPaused(): boolean; backend(): string; frames(): number; kills(): number; isReady(): boolean; hold(): number; inside(): number;
  /** The screen points of a drawing along the road over the first anti-aircraft vehicle still running, where it
   * will be in `seconds` (for the smoke's low pass), or null. */
  overAa(seconds: number): { a: { x: number; y: number }; b: { x: number; y: number } } | null;
  /** The screen point of the first anti-aircraft vehicle still running (of `type` when given), or null. */
  aaAt(type?: string): { x: number; y: number } | null;
  /** Every anti-aircraft vehicle running: its type and its place (m, the area's frame), in the vehicles' order (for
   * tools/reachLineShots.mjs). */
  aaPlaces(): { type: string; x: number; y: number }[];
  /** The anti-aircraft vehicles firing at an aircraft now (battle.gunsOn): their ids (for tools/reachLineClips.mjs). */
  aaFiring(): string[];
  /** Puts the camera over the first column's lead, or over the position from `dist` m. */
  lookAtLead(): void;
  /** For the seam's pictures (tools/fadeShots.mjs): the view cross-faded from a frame of one colour over `seconds`, as
   * from the sand table's last frame; false when the view has no cross-fade (the stand-in). */
  fadeFrom(color: number, seconds: number): boolean;
  /** For the frame-time check (tools/busyMinute.mjs): asset type `template`'s weapon struck at once on the first
   * column's lead, along its road (the type joined to the fleet if missing, ready, its rounds topped up); false
   * when no vehicle is on the map. */
  strikeLead(template: string): boolean;
  /** For the dam's pictures (tools/floodShots.mjs): asset type `template`'s weapon ordered along the line from `from` to
   * `to` (m), as a player lays it (the type joined to the fleet if missing, ready, its rounds topped up); false when the
   * rules refuse the order. */
  strikeLine(template: string, from: { x: number; y: number }, to: { x: number; y: number }): boolean;
  /** The measures' switch: the dam's flood drawn or not (src/render/flood/floodLayer.ts). */
  setFloodShown(on: boolean): void;
  /** The mission's dam as the snapshot hands it the picture (its wear, 0 to 1, and its breach), or null with none. */
  damNow(): { damage: number; breach: { t: number; x: number; y: number } | null } | null;
  /** The enemy vehicles on the map and running now. */
  onMap(): number;
  /** For the profiling scene's measures (tools/profileMission.mjs): the battle's counts now: every vehicle the picture
   * is handed (both sides, wrecks too), those of them knocked out, the enemy's running on their roads, the aircraft
   * in the air, our teams placed, and the bursts so far. */
  census(): { vehicles: number; wrecks: number; onRoads: number; aircraft: number; teams: number; bursts: number };
  /** For the front's pictures (tools/frontShots.mjs): the front mission's report now (src/game/frontReport.ts: the
   * two lines' counts, each stretch, every tank, the columns' cues, the act); null in a battle
   * without a front. */
  front(): FrontReport | null;
  /** For the pen's pictures (tools/aimShots.mjs `LINES`): the rear edge's middle (null without a front) and the point
   * of the border nearest the front's middle (null without either), the first source's letter (its box's middle, or
   * its place) and the first enemy vehicle running, m (null where none). */
  penLines(): { rear: { x: number; y: number } | null; border: { x: number; y: number } | null; source: { x: number; y: number } | null; vehicle: { x: number; y: number } | null };
  /** The first running vehicle under forest (src/rules/cover.ts): where it is, or null (the cover's pictures). */
  coveredAt(): { x: number; y: number } | null;
  /** The early calls made so far (Battle.called). */
  called(): number;
  lookAtPosition(dist: number): void;
  /** Puts the camera over the point (x, y) of the area, from `dist` m (for the marks' pictures). */
  lookAtPoint(x: number, y: number, dist: number): void;
  /** Where the first column's lead (`aa`: the first anti-aircraft vehicle) will be in `seconds` (the area's m), or
   * null (for the columns' pictures). */
  leadIn(seconds: number, aa?: boolean): { x: number; y: number } | null;
  /** Where vehicle `id` is now (the area's m), or null when it is gone (tools/turnShots.mjs). */
  vehicleNow(id: string): { x: number; y: number } | null;
  /** The next corner of `minDeg` or more on the road of the first vehicle driving one, within `within` m ahead of it
   * (the area's m), how far ahead it is and the vehicle's id, or null (the drawn turns' pictures, tools/turnShots.mjs). */
  bendAhead(minDeg: number, within: number): { x: number; y: number; ahead: number; id: string; turn: number } | null;
  /** Where each enemy vehicle still driving on its road is (the area's m; the prediction's pictures). */
  roadVehicles(): { x: number; y: number }[];
  /** For the call-off's pictures (tools/callOffShots.mjs): knocks out the push's vehicles on the map and the enemy's
   * line tanks on a stretch that gives (a player breaking the push); when the attack was called off (game time, s, or
   * null, src/rules/frontCallOff.ts); and where each vehicle turned back still on its road is (the area's m). */
  breakPush(): void;
  calledOffAt(): number | null;
  turnedVehicles(): { x: number; y: number }[];
  /** Has asset `id` join the fleet at the next step, unbought (the drop's pictures); false when there is none. */
  buyNow(id: string): boolean;
  /** Ground point (x, y) on the screen, px, or null behind the camera (the marks' pictures). */
  /** The enemy's vehicles standing in a front's line, on the screen (tools/aimLineShot.mjs). */
  lineOnScreen(): { x: number; y: number }[];
  screenOf(x: number, y: number): { x: number; y: number } | null;
  /** The battle's clock's speed set (1 the player's, 4 fast: tools/projectorShots.mjs). */
  setSpeed(speed: number): void;
  /** The last order released: whether the rules took it, whether the asset was ready and the money then, its asset,
   * line and game time (the pictures' checks). */
  lastOrder(): unknown;
  /** Gives the fleet's assets of type `template` `n` picks a call, as the VIPER's and WEASEL's nodes do (the multi-pick's pictures); false when there is none. */
  givePicks(template: string, n: number): boolean;
  /** For the cooldowns' pictures (tools/cooldownFlapShots.mjs): a unit of each of `templates` (their rows' ids) added
   * to the fleet where it has none, its charges full; the fleet's templates in order. */
  stageFleet(templates: readonly string[]): string[];
  /** For the cooldowns' pictures: the fleet's `k`-th unit left `charges` charges, its charge gap (`gap`) or its
   * cooldown (`cooldown`) `done` (0 to 1) run, or ready now (`ready`), in the rules' own state (src/rules/cooldown.ts
   * reads it); false when there is no such unit. */
  stageCooldown(k: number, charges: number, phase: 'ready' | 'gap' | 'cooldown', done: number): boolean;
  /** Gives the fleet's asset of type `template` (joined if missing) a hover of `seconds` after its call, as the COBRA's
   * tree node will (the hover reach's pictures, src/ui/hoverReach.ts); false when the type flies no pass. */
  giveHover(template: string, seconds: number): boolean;
  /** The picked asset's hover reach now (src/ui/hoverReach.ts hoverReachOf: its middle, the area's m, and radius), or null. */
  hoverReach(): { at: { x: number; y: number }; r: number } | null;
  /** Lays a smoke cloud (src/rules/smoke.ts) of `radius` m for `s` s at the area's (x, y), for a picture of it (the refusal's in-smoke glyph). */
  stageSmoke(x: number, y: number, radius: number, s: number): void;
  /** The world's marks last sent: how many of each kind (the marks' checks). */
  markKinds(): Record<string, number>;
  /** How full the marks' layer was last frame: its shapes' room left, its tiles' lists' entries used, and their room. */
  marksUse(): { left: number; listUsed: number; listRoom: number } | null;
  /** Puts the camera over prepared spot `id` (from `dist` m, when given); its screen point, or null when off the
   * screen; our units placed. */
  lookAtSpot(id: string, dist?: number): void;
  /** The camera wholly as given (the water look study's frames, tools/waterShots.mjs): its point, turn, tilt and
   * distance. */
  lookFrom(c: CameraState): void;
  /** The camera as it is now (its point, turn, tilt and distance: the trees' pictures, tools/treeShots.mjs). */
  cameraNow(): CameraState;
  /** Each tree variant's stand-in against its tree, as drawn and turned over (the check's: upright beats turned). */
  standInsUpright(): Promise<{ upright: number; flipped: number }[]>;
  /** The last frame's GPU time, ms, or null (only with `?gputime` in development: the timestamps cost on some
   * drivers). */
  gpuMs(): number | null;
  /** The last frame's GPU time per pass, ms (src/render/look/passTimes.ts). */
  gpuPasses(): Record<string, number>;
  /** Resolves once the GPU has done every frame sent so far (the measures' frames timed GPU and all). */
  waitGpu(): Promise<void>;
  /** The last frame's draw calls and triangles, GPU and frame times (the graphics panel's figures), or null. */
  frameStats(): { draws: number; triangles: number; gpuMs: number | null; cpuMs: number } | null;
  /** The world scene's objects, and those whose matrix three composes again on every walk (src/render/core/
   * stillMatrices.ts; tools/matrixCpu.mjs). */
  matrixCensus(): { objects: number; autoMatrix: number };
  /** The measures' switch for the empty instanced meshes passed over (src/render/core/rendererInternals.ts
   * skipEmptyInstances): off draws them, as before C2. Never play. */
  setSkipEmpty(on: boolean): void;
  /** The measures' switch for the settled piles drawn together (src/render/destruction/settledBatch.ts): off draws
   * each on its own, as before. Never play. */
  setPileBatch(on: boolean): void;
  /** The measures' switch for the settled piles' far detail (settledBatch.ts, a prototype): off draws every cell in
   * full, as before; `near` the distance it starts at, m. Never play. */
  setPileLod(on: boolean, near?: number): void;
  /** The settled piles' triangles in full and with their far detail, and the cells drawn far last frame. Never play. */
  pileLodStats(): { full: number; far: number; cellsFar: number; cells: number };
  /** The settled piles' copying into their batch (settledBatch.ts): the longest a frame's took, ms, and the frames
   * that copied. Never play. */
  pileBatchMs(): { worst: number; frames: number };
  /** The standing settled piles' middles (three's axes), for the pictures to look at. Never play. */
  pileSpots(): { x: number; y: number; z: number }[];
  /** The batched piles whose slot's paint is not their own now (settledBatch.ts pileProbe). Never play. */
  pileProbe(): { face: string; slot: number; differs: string }[];
  /** The measures' switch for C3's CPU cut (src/render/core/cpuCut.ts; tools/cpuCut.mjs): off does the frame's work as
   * before C3. Never play. */
  setCpuCut(on: boolean): void;
  /** The measures' hold: the unit shelf drawn every frame, whatever moves on it (src/render/core/cpuCut.ts). Never play. */
  holdShelfDrawing(on: boolean): void;
  /** The draws a frame over the next `frames` frames, by the containers above them, world pass and shadow passes
   * (src/render/core/drawCensus.ts; tools/drawCensus.mjs). Never play. */
  drawCensus(frames?: number): Promise<Record<string, { main: number; shadow: number }>>;
  /** The world scene's walks a frame over the next `frames` frames: its render calls, the objects three's matrix and cull
   * walks visit, by container (src/render/core/walkCensus.ts; tools/walkProfile.mjs). Never play. */
  walkCensus(frames?: number): Promise<WalkCensus | null>;
  /** The measures' switch for still matrices (tools/matrixCpu.mjs): off lets every held matrix move again, as before
   * C2; on holds them again. Never play. */
  setStillMatrices(on: boolean): void;
  /** The picture's settings changed live, as the graphics panel does (`change` over the settings held; the measures'
   * same-tick comparisons: tools/groundGpu.mjs). */
  setGraphics(change: Partial<Rung>): Promise<void>;
  spotAt(id: string): { x: number; y: number } | null;
  /** The screen point of the next wave's entry and of position `k` (the main one at 0), or null off screen. */
  entryAt(): { x: number; y: number } | null;
  positionAt(k: number): { x: number; y: number } | null;
  unitsPlaced(): number;
  /** Our units' shots in the picture's window now; the newest one's kind and age, s; the enemy vehicles halted. */
  unitShots(): number;
  lastShot(): { weapon: string; age: number } | null;
  halted(): number;
  /** Puts the camera over the aircraft in the air, or the last one shot down; false when there is none. */
  lookAtPlane(dist: number): boolean;
  /** The screen points of a drawing over the first column's lead where it will be in `seconds` (by default
   * when the picked weapon would land): its press and its release (for the smoke's drag). */
  aheadOfLead(seconds?: number): { a: { x: number; y: number }; b: { x: number; y: number } } | null;
  /** Where each of the stopwatch's parts shows on the screen, CSS px (src/ui/stopwatch.ts partsOnScreen). */
  watchParts(): Record<string, { x: number; y: number }> | null;
  /** Shows or hides the stopwatch's card (the checks' picture of its own pixels). */
  watchShown(on: boolean): void;
}

declare global {
  interface Window {
    /** The battle's test hook, while a battle runs. */
    __strike?: StrikeHook;
  }
}
