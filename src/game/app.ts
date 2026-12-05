/**
 * The game (a video game, step B): WebGPU required (else a plain page says so); the area loaded and its roads made a
 * graph; the picture made (src/render/view.ts); the battle stepped at the clock's fixed step in real time with pause
 * (P) and speed ([ and ]); columns drive the real roads from the entries to the position, drawn on the ground
 * (src/ui/position.ts); the player orders the asset by press and drag (src/ui/order.ts). No instruction text: the
 * world and the cursor say it (docs/HOUSE-RULES.md 0b).
 *
 * @module
 */
import type { Object3D } from 'three/webgpu';
import { frameSteps, newClock, SPEEDS } from '../rules/clock';
import * as THREE from 'three/webgpu';
import { isFree, placesNear, PLACE_REACH, rowOf, unitPlace } from '../rules/ground';
import { hurtBuildings, stageBookOf, stageOf, structureAt, structuresOf } from '../rules/buildings';
import type { StagePose } from '../render/destruction/houseStages';
import { signParts, waveSign } from '../ui/waveSign';
import type { Kind } from '../ui/waveFace';
import { callEarly } from '../rules/earlyCall';
import { isCovered } from '../rules/cover';
import { approachOf, dropPreview, cloneBattle, positionsOf, guidedTarget, isPickable, picksOf, refusalOf, placeIn, isLost, isReady, newBattle, orderStrike, forecastPass, forecastFlights, forecastFriendly, isDown, modelOf, buy, shopOf, numberOf, routesOf, speedOf, step, typeOf, vehiclePlace, type AssetSpec, type Battle, type PassForecast, type Refusal, type WeaponSpec } from '../rules/battle';
import { battleRoutes, routesOnGround } from '../rules/mission';
import { sharedShelf, unitShelf, type ShelfModel } from '../ui/shelf/shelf';
import { cuesOf, type Cue, type StarView } from './cues';
import { hudModel, readiness, type HudModel } from './hudModel';
import { economySvg } from '../ui/economy';
import { rearmOf } from '../rules/rearm';
import { loadStopwatch, stopwatch } from '../ui/stopwatch';
import { edgeBandMarks } from '../ui/edgeBand';
import { hoverReachMarks } from '../ui/hoverReach';
import { feedback, hudArrive, hudAway } from '../ui/feedback';
import { pausePanel } from '../ui/pausePanel';
import { graphicsPanel } from '../ui/graphicsPanel';
import { statsOverlay } from '../ui/statsOverlay';
import { loadGraphics, saveGraphics } from '../render/look/graphicsSettings';
import { pauseActionsOf } from './pauseMenu';
import { threatSvg, TRAIL_S, type EnemyGroup } from '../ui/threat';
import { marksDefs, marksGroup, marksNow, syncGfx } from '../ui/marks';
import { flightAt, flightEnd, flightHeight } from '../rules/air';
import { balancePanel } from '../ui/balancePanel';
import { BALANCE, freshBalance, SHIPPED } from './pageBalance';
import { graphOf } from './roadGraphs';
import { positionSvg } from '../ui/position';
import { positionMarks } from '../ui/positionMarks';
import { marksSample, wantsMarksSample } from '../ui/marksSample';
import { columnMarker } from '../ui/columnMarks';
import type { RefusedWhy } from '../ui/orderMarks';
import { groupMarks } from '../ui/groupMarks';
import { threatSign } from '../ui/threatSign';
import { hitVignette, loadHitVignette, tierOf } from '../ui/hitVignette';
import { columnsOf } from './columns';
import { paraOf } from './paraView';
import { columnAimOf, dropViewOf, heldOf, signThreatOf, watchBox } from './aimView';
import { dropMarks, heldMarks } from '../ui/dropMarks';
import { loadFaces, loadPictures, sharedAtlas } from '../render/marks/faces';
import { portraitOf, portraitsReady } from '../render/cards/portraits';
import { loadArea } from './loadArea';
import { beginPlay } from './outerLoop';
import { openingCamera } from './opening';
import { airSnapshot } from './airSnapshot';
import { egressTracker, flightPoseOf } from './egress';
import { drawnFlight } from './drawnPass';
import type { CameraState, FallenPose, PositionPose, View } from '../render/view';
import { listenCamera, type CameraLimits } from '../ui/camera';
import { limitsForPlace } from './cameraBox';
import { listenOrders, PATH_STEP, type PassView } from '../ui/order';
import { createAudio } from '../audio/audio';
import { newRadioWatch, radioEvents } from './radioEvents';
import { hasWebGpu, pageGpu, type Gpu } from './gpu';
import { FADE_S, type BattleRun, type Handover, type PrepareWorld } from './stage';
import type { Play } from './outerLoop';
import { onScreen } from './outerModel';

/** The one position's id (the rules have one position a battle for now; the snapshot's list has room for more). */
const POSITION_ID = 'p0';

/** What the smoke check reads and does (window.__strike). */
declare global {
  interface Window {
    __strike?: {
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
      /** The buildings' stages as the picture is given them (Snapshot.staged), copied. */
      staged(): StagePose[];
      /** For the scorch's pictures (tools/scorchShots.mjs): a burst of `radius` m landed at (x, y) now, as the battle's
       * record keeps one (its smoke and marks follow from it; no harm done by it). */
      landBurst(x: number, y: number, radius: number): void;
      /** The buildings brought down so far (Battle.fallen, as the picture is given them). */
      fallen(): readonly FallenPose[];
      stageForecast(loss: number | null): void;
      /** For the HUD's pictures: plays one of the feedback's cues (src/game/cues.ts). */
      playCue(cue: Cue): void;
      /** For the HUD's pictures: shows these stars on the shelf's pennants (none: the model's own again). */
      stageStars(stars: StarView[] | null): void;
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
      /** Puts the camera over the first column's lead, or over the position from `dist` m. */
      lookAtLead(): void;
      /** For the seam's pictures (tools/fadeShots.mjs): the view cross-faded from a frame of one colour over `seconds`, as
       * from the sand table's last frame; false when the view has no cross-fade (the stand-in). */
      fadeFrom(color: number, seconds: number): boolean;
      /** For the frame-time check (tools/busyMinute.mjs): asset type `template`'s weapon struck at once on the first
       * column's lead, along its road (the type joined to the fleet if missing, ready, its rounds topped up); false
       * when no vehicle is on the map. */
      strikeLead(template: string): boolean;
      /** For the smoke (tools/smoke.mjs): a C-130 joined to the fleet if missing, ready, with a drop's money; the camera
       * over the free houses nearest the position; and on the screen a drop line over them that every team can glide
       * from (src/rules/ground.ts dropPlan: tried on a copy of the battle), or null. */
      dropLine(): { a: { x: number; y: number }; b: { x: number; y: number } } | null;
      /** The enemy vehicles on the map and running now. */
      onMap(): number;
      /** The first running vehicle under forest (src/rules/cover.ts): where it is, or null (the cover's pictures). */
      coveredAt(): { x: number; y: number } | null;
      /** The early calls made so far (Battle.called). */
      called(): number;
      lookAtPosition(dist: number): void;
      /** Puts the camera over the point (x, y) of the area, from `dist` m (for the marks' pictures). */
      lookAtPoint(x: number, y: number, dist: number): void;
      /** Puts the camera over the next wave's entry, from `dist` m (the wave sign's pictures); false when there is none. */
      lookAtEntry(dist: number): boolean;
      /** The screen point of the wave board's call (its time strip, gold and pressable while the early call is open), or
       * null while it is closed or not pressable (Gameplay's smoke step presses it, phets/strikedefendergame#270). */
      waveCallAt(): { x: number; y: number } | null;
      /** Where the first column's lead (`aa`: the first anti-aircraft vehicle) will be in `seconds` (the area's m), or
       * null (for the columns' pictures). */
      leadIn(seconds: number, aa?: boolean): { x: number; y: number } | null;
      /** Has asset `id` join the fleet at the next step, unbought (the drop's pictures); false when there is none. */
      buyNow(id: string): boolean;
      /** Ground point (x, y) on the screen, px, or null behind the camera (the marks' pictures). */
      screenOf(x: number, y: number): { x: number; y: number } | null;
      /** The last order released: whether the rules took it, whether the asset was ready and the money then, its asset,
       * line and game time (the pictures' checks). */
      lastOrder(): unknown;
      /** A drop line near the camera's middle that every team of the picked asset can glide from to a free roof (the
       * rules' dropPreview), as its press and release on the screen (px), or null (the drop's pictures). */
      dropSpot(): { a: { x: number; y: number }; b: { x: number; y: number } } | null;
      /** Lays a lost team's chute on the ground at the screen point (px), for a picture of one (a miss is rare). */
      stageChute(px: number, py: number): boolean;
      /** Gives the fleet's assets of type `template` `n` picks a call, as the VIPER's and WEASEL's nodes do (the multi-pick's pictures); false when there is none. */
      givePicks(template: string, n: number): boolean;
      /** Lays a smoke cloud (src/rules/smoke.ts) of `radius` m for `s` s at the area's (x, y), for a picture of it (the refusal's in-smoke glyph). */
      stageSmoke(x: number, y: number, radius: number, s: number): void;
      /** The paratroopers handed to the picture this frame (the drop's checks). */
      paraNow(): unknown;
      /** The world's marks last sent: how many of each kind (the marks' checks). */
      markKinds(): Record<string, number>;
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
    };
  }
}

/** The page shown where WebGPU is missing. */
function showNoWebGpu(): void {
  document.body.innerHTML = '<div class="nogpu"><h1>This game needs WebGPU</h1><p>Open it in Chrome or Edge, up to date, on a computer whose graphics support WebGPU.</p></div>';
}

/** An asset's callsign as a mark writes it (as its slab does, src/ui/assets.ts): an aircraft's whole name, a battery's
 * first word. */
const callsignOf = (a: AssetSpec): string => (a.pass ? a.name : a.name.split(' ')[0]!);

/** A group's route ahead of its lead, for its chevrons (src/ui/threat.ts): from how far, every how many m, how many
 * points; and its own road, for its band: how far past its last and first vehicles, and a point every how many m. */
const GROUP_AHEAD = { from: 25, step: 12, points: 14 } as const, GROUP_ROAD = { over: 10, step: 12 } as const;

/** How long an aircraft shot down is seen falling, s. */
const FALL_S = 4;
/** The armoured infantry carriers among the vehicle types (drawn on the wave's board with the infantry's cross). */
const MECH: readonly string[] = ['btr60', 'btr70', 'btr80', 'bmp1', 'bmp2'];
/** The refusals the order's refusal mark shows at the pointer (or at the covered or smoked vehicle): the rest have their
 * own cue (the cursor ring's rearm arc; the drop's roofless teams; the result). */
const SHOWN_REFUSALS: readonly Refusal[] = ['covered', 'inSmoke', 'noTarget', 'noMoney', 'noRounds'];
/** The longest the game waits for the HUD's first paint before its first battle step, ms (prepaint). */
const PREPAINT_MS = 3000;
/** The frames painted after it before the first step (two left a raster of about 100 ms in the first frames). */
const PREPAINT_FRAMES = 6;
/** How long after the dive's fade should have ended the HUD waits for the view's `strike:landed` before arriving
 * anyway, ms. */
const LANDED_LATE_MS = 600;

/** A picture's maker: over `area`, into `canvas`; `hints` what it can build before play (the positions, known at the
 * start: the look builds its things then, with the shaders, src/render/look/lookView.ts). */
type MakeView = (area: Awaited<ReturnType<typeof loadArea>>, canvas: HTMLCanvasElement, hints?: { positions?: readonly PositionPose[]; place?: { area: string; patch: string }; renderer?: Gpu['renderer']; overlayParts?: readonly Object3D[] }) => Promise<View>;

/** What every battle on the page is made with: the page's gpu, the picture's maker, the camera's limits, whether the
 * view draws the air itself (the look: src/render/units/flightFx.ts), the page's sound. */
export interface BattleKit { gpu: Gpu; makeView: MakeView; limits: CameraLimits; viewDrawsAir: boolean; audio: ReturnType<typeof createAudio> }

/** Whether the page draws the look (its own figures laid over the table: src/game/pageBalance.ts). */
let isLookMode = false;

/** A pass's forecast as the order draws it (src/ui/order.ts PassView), for weapon `w`. */
function passView(f: PassForecast, w: WeaponSpec): PassView {
  const fl = f.flight, n = Math.ceil((fl.speed * (fl.endAt - fl.t0)) / PATH_STEP);
  const path = Array.from({ length: n + 1 }, (_, k) => flightAt(fl, fl.t0 + Math.min(k * PATH_STEP, fl.speed * (fl.endAt - fl.t0)) / fl.speed));
  return { from: fl.from, to: flightEnd(fl), heading: fl.heading, path, hot: f.hot, loss: f.loss, lossBy: f.lossBy, isDown: f.isDown, impactIn: f.impactAt - f.flight.t0, ...(w.guided ? { launch: flightAt(f.flight, f.flight.releaseAt) } : {}) };
}

/** Starts the game drawn by `makeView` (the stand-in, src/render/view.ts, or the look, src/render/look/lookView.ts),
 * its camera held to `limits`. A plain page says so where WebGPU is missing, or where the game cannot start. */
export function startGame(makeView: MakeView, limits: CameraLimits, mode: 'map' | 'look' = 'map', prepareWorld?: PrepareWorld): void {
  isLookMode = mode === 'look';
  freshBalance(isLookMode);
  start(makeView, limits, mode === 'look', prepareWorld).catch(e => { document.body.textContent = `The game could not start: ${String(e)}`; console.error(e); });
}

async function start(makeView: MakeView, limits: CameraLimits, viewDrawsAir: boolean, prepareWorld?: PrepareWorld): Promise<void> {
  // viewDrawsAir: the look draws the air in the world itself (src/render/units/flightFx.ts, from the snapshot's missiles,
  // aaGuns and aaMissiles), so the overlay leaves those out there and keeps only the chip for an aircraft out of view.
  // WebGPU is required (the owner's choice of 2026-11-25): no fallback renderer, a plain page where it is missing.
  if (!(await hasWebGpu())) { showNoWebGpu(); return; }
  /** The game's sound, heard from the camera (src/audio): made before the outer loop, so its screens have their music. */
  const audio = createAudio();
  onScreen(s => audio.screen(s.is === 'result' ? { is: 'result', won: s.won, stars: s.stars.filter(Boolean).length } : { is: s.is }));
  // The outer loop (src/game/outerLoop.ts): a mission laid over the table, the endless battle, or the chapter screen.
  // The table's changes in this browser (F2): the page's, over every battle on it.
  balancePanel(BALANCE as unknown as Record<string, unknown>, SHIPPED);
  // (`?gputime` in development: GPU timestamps for the measures, window.__strike.gpuMs.)
  const gpu = await pageGpu({ timestamps: import.meta.env.DEV && new URLSearchParams(location.search).has('gputime') }), kit: BattleKit = { gpu, makeView, limits, viewDrawsAir, audio };
  // From the sand table, every battle on this page: BALANCE fresh, the mission laid over it, the battle run from the
  // dive's hand-over (src/game/stage.ts).
  const play = beginPlay(BALANCE, { gpu, ...(prepareWorld ? { prepareWorld } : {}), run: (lay, from, world) => { freshBalance(isLookMode); return runBattle(kit, lay(), from, world.view); } });
  if (!play) return;
  await runBattle(kit, play);
}

/** The unit shelf's model on `renderer`, made once a page, its kinds the game's assets (src/ui/shelf/shelf.ts sharedShelf:
 * the world's warm-up behind the table loads it first). */
const shelfOf = (renderer: Parameters<typeof sharedShelf>[0]): Promise<ShelfModel> => sharedShelf(renderer, BALANCE.assets);

/** Runs one battle of `play` on the page, laid over BALANCE as it is now: from the dive's hand-over `from` when the
 * sand table hands one (its camera the opening's), else from the play's opening camera. Its every panel goes into one
 * host, its every listener on one signal, so `end()` leaves the page as it found it but for the world. Drawn on
 * `built`, the view its place's world made behind the table, where one is given (kept: the world frees it). */
export async function runBattle(kit: BattleKit, play: Play, from?: Handover, built?: Promise<View>): Promise<BattleRun> {
  const { gpu, makeView, viewDrawsAir, audio } = kit;
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'battle' }));
  // (Over the whole view, letting presses through to the map: the stopwatch's outline masks it, src/ui/stopwatch.ts,
  // and a mask reaches its fixed layers only when it covers the view, Chrome's way; each layer keeps its own presses.)
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none';
  // (Each layer under it takes its presses as before: the property is inherited, so the layers are given it back, at no
  // weight, so any rule of their own still decides.)
  if (!document.getElementById('battle-presses')) document.head.append(Object.assign(document.createElement('style'), { id: 'battle-presses', textContent: ':where(.battle > *) { pointer-events: auto; }' }));
  // The HUD off its edges until the dive has landed (feedback.ts): it arrives then, not over the half-dived picture.
  hudAway();
  const scope = new AbortController(), signal = scope.signal;
  // The mission's area (its chapter's), fetched alone: another chapter's costs nothing here.
  const area = await loadArea(play.place?.area);
  // The camera held over this mission's own patch (src/game/cameraBox.ts), not the page's first patch: a Lübeck
  // mission's camera held to Geisa's box left the map at the first pan.
  const limits = play.place && kit.limits.box ? await limitsForPlace(kit.limits, play.place) : kit.limits;
  // The battle's building places for paratroopers: the area's houses near its own routes (src/rules/ground.ts).
  // (Each route with its climbs and its stretches under trees: src/rules/mission.ts routesOnGround.)
  // (Its waves' routes, then the detours round its destructible bridges: src/rules/bridges.ts.)
  const graph = graphOf(area.roads), routes = routesOnGround(battleRoutes(graph, routesOf(graph, BALANCE), BALANCE), BALANCE, area);
  BALANCE.spots = placesNear(routes.slice(0, BALANCE.waveRoutes), area.places, PLACE_REACH);
  // The battle's buildings, which its strikes can destroy: every building of the mission's patch (src/rules/buildings.ts).
  BALANCE.structures = BALANCE.buildings ? structuresOf(area.structures[play.place?.patch ?? Object.keys(area.structures)[0] ?? ''] ?? [], BALANCE.buildings) : [];
  const battle = newBattle(routes, BALANCE, play.seed);
  // The radio's watch over the mission's battle (src/game/radioEvents.ts): its calls heard as clips (src/audio/radioVoice.ts).
  const radioWatch = play.mission ? newRadioWatch(battle) : null;
  // A try-out's start money, never the game's: `?cash=5000` on the page, or a preview copy that sets
  // window.__startCash (tools/previewCash.mjs), so every type can be bought in the first minutes.
  const cash = Number(new URLSearchParams(location.search).get('cash') ?? (window as { __startCash?: number }).__startCash ?? 0);
  if (cash > 0) battle.money = cash;
  const ending = play.watch?.(battle);
  const pos = BALANCE.position;
  /** The look draws the position in the world (src/render/units/commandPost.ts): the overlay keeps only the chip at the
   * screen's edge for it out of view; `?ring=1` brings the old disc and ring back (to compare). */
  const positionInWorld = viewDrawsAir && new URLSearchParams(location.search).get('ring') !== '1';
  /** The asset picked (its card glows; the cursor ring is its): the first at the start. */
  let picked = 0;
  /** The cards: the fleet, then the assets on their way (not to be picked until they arrive). */
  const cardsOf = (): AssetSpec[] => [...battle.fleet, ...battle.arriving.map(r => r.asset)];
  const asset = (): AssetSpec => battle.fleet[picked] ?? battle.fleet[0] ?? BALANCE.assets[0]!;
  /** The picked asset's one weapon. */
  const weapon = () => asset().weapon;
  /** Picks asset `k` (not one shot down). */
  const pickAsset = (k: number) => {
    const a = battle.fleet[k];
    if (!a || isDown(battle, a)) return;
    picked = k;
  };
  audio.setGround((x, y) => area.heightAt(x, y));
  const canvas = gpu.canvas;
  // The stopwatch's model first, handed to the view for its overlay: the view's warm-up draws it before play
  // (src/ui/stopwatch.ts). (?nowatch: a test switch for the measures, the watch left out of the picture.)
  const watchModel = await loadStopwatch(gpu.renderer), hasWatch = !new URLSearchParams(location.search).has('nowatch');
  // (The hit vignette's file, beside the "!": src/ui/hitVignette.ts.)
  const vignetteFile = await loadHitVignette(gpu.renderer);
  // The unit shelf (src/ui/shelf/shelf.ts): its scene and picture made once a page, as the watch's.
  const shelfModel = await shelfOf(gpu.renderer);
  // The view its place's world built behind the table (kept by the world: never freed here), else its own.
  const isOwnView = !built;
  const view = built ? await built : await makeView(area, canvas, { positions: positionsOf(BALANCE).map((p, k) => ({ id: k ? p.id ?? `p${k}` : POSITION_ID, x: p.x, y: p.y, radius: p.radius, hold: 1, inside: 0 })), ...(play.place ? { place: play.place } : {}), renderer: gpu.renderer, overlayParts: [...(hasWatch ? [watchModel.group] : []), vignetteFile.group] });
  // The opening camera: where the table's dive ended, else the mission's (src/game/opening.ts), else on the first
  // wave's entry toward the position.
  const camera: CameraState = from ? { ...from.camera, at: { ...from.camera.at } } : openingCamera(BALANCE, battle.routes, play.camera);
  // From the table's last frame to the battle's first, the only seam (FADE_S; the table frees its frame after it).
  if (from?.lastFrame) view.crossFade?.(from.lastFrame, FADE_S);
  /** The dive landed: the view's `strike:landed` (Rendering's: the cross-fade over, or a battle without a dive drawn
   * once). (Its time over, LANDED_LATE_MS after the fade's end, it is taken as landed: a view that never tells it
   * must not keep the HUD away.) */
  const landed = new Promise<void>(r => {
    addEventListener('strike:landed', () => r(), { once: true, signal });
    setTimeout(r, (from?.lastFrame && view.crossFade ? FADE_S * 1000 : 0) + LANDED_LATE_MS);
  });
  const input = listenCamera(canvas, camera, limits, signal);
  const clock = newClock();
  const overlay = root.appendChild(Object.assign(document.createElement('div'), { className: 'overlay' }));
  // (The stopwatch's host outside the battle's layers: they are masked by its outline, src/ui/stopwatch.ts, and its
  // presses must not be.)
  const status = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hud' }));
  const ground = { project: (p: { x: number; y: number; z: number }) => view.project(p), heightAt: (x: number, y: number) => area.heightAt(x, y), view: () => ({ w: innerWidth, h: innerHeight }) };
  // The columns' marks and the pass's "!" drawn in the world (src/ui/columnMarks.ts, threatSign.ts), the enemy's
  // silhouettes for the ghosts put in the marks' atlas once the faces are in.
  const columns = columnMarker(), sign = threatSign(), vignette = hitVignette(vignetteFile);
  /** The last order released (window.__strike.lastOrder). */
  let lastOrder: unknown = null;
  /** The drop's ground field: how far it is shown (0 to 1) and when that was last moved, ms; its fade, ms. */
  let fieldOn = 0, fieldAt = 0;
  const FIELD_FADE_MS = 200;
  void loadFaces().then(() => portraitsReady).then(() => loadPictures(sharedAtlas(), Object.fromEntries(Object.keys(BALANCE.types).flatMap(t => { const u = portraitOf(t); return u ? [[t, u]] : []; }))));
  const orders = listenOrders(canvas, {
    ...ground, groundAt: (x, y) => view.groundAt(x, y), metresPerPx: p => view.metresPerPx(p),
    readiness: () => readiness(battle, asset()),
    readyIn: () => Math.max(0, (battle.readyAt[asset().id] ?? 0) - battle.time),
    rounds: () => battle.rounds[asset().id]?.[weapon().id] ?? 0,
    callsign: () => callsignOf(asset()),
    others: () => [...positionsOf(BALANCE).map(p => ({ x: p.x, y: p.y })), ...(BALANCE.spots ?? []).filter(sp => sp.kind === 'field').map(sp => ({ x: sp.x, y: sp.y })), ...(marksNow().enemy.group ? groupsOf().map(g => g.at) : [])],
    approach: () => approachOf(asset()), order: (a, z, more) => {
      const ready = isReady(battle, asset(), weapon()), money = battle.money;
      const ok = orderStrike(battle, asset(), weapon(), a, z, more ?? []);
      lastOrder = { ok, ready, money, asset: asset().id, start: a, end: z, time: battle.time };
      // (Every refused press sounds the refusal, the owner's "silent refusals are bugs": src/rules/battle.ts refusalOf.)
      if (!ok && ready && refusalOf(battle, asset(), weapon(), a)) window.dispatchEvent(new Event('strike:refused'));
      columns.release();
    },
    // (A call that picks several vehicles, the VIPER's and the WEASEL's nodes: the page collects that many presses.)
    picks: () => picksOf(battle, asset(), weapon()),
    crowdPx: () => { const p = sign.at(); return p ? [p] : []; },
    // (The vehicle under forest that refuses a call pressed at the pointer, one that picks a vehicle: src/rules/cover.ts.)
    hidden: at => {
      const r = refusalOf(battle, asset(), weapon(), at), w = weapon();
      if (!r || !SHOWN_REFUSALS.includes(r.why)) return null;
      // (None of its class: the missing class's picture, the SA-9 for a weapon that takes only anti-aircraft.)
      return { at: r.at ?? at, why: r.why as RefusedWhy, ...(r.why === 'noTarget' ? { of: w.guided?.only === 'aa' ? 'sa9' : 't72' } : {}) };
    },
    target: at => { if (!weapon().guided) return null; const v = guidedTarget(battle, at, weapon()); if (!v) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    forecast: (a, z) => {
      // The rules' own forecast (about a millisecond), for the exact drawing at the exact moment: a few metres can decide
      // whether a bomb silences a gun, so nothing is rounded. Worked out again only when either changes.
      const key = `${asset().id} ${weapon().id} ${a.x} ${a.y} ${z.x} ${z.y} ${battle.time}`;
      if (forecastCache.key !== key) {
        const f = forecastPass(battle, BALANCE, asset(), weapon(), a, z);
        forecastCache = { key, value: f ? passView(f, weapon()) : null };
      }
      return forecastCache.value;
    },
    pending: () => battle.strikes.map(k => { const a = battle.fleet.find(q => q.id === k.asset); return { laid: k.laid, aims: k.aims, inS: k.at - battle.time, name: a ? callsignOf(a) : '', weapon: a?.weapon }; }),
    friendly: (a, z) => {
      const key = `${asset().id} ${a.x} ${a.y} ${z.x} ${z.y} ${battle.time}`;
      if (friendlyCache.key !== key) friendlyCache = { key, value: forecastFriendly(battle, BALANCE, asset(), weapon(), a, z).map(h => ({ at: h.at, loss: h.loss, isDown: h.isDown })) };
      return friendlyCache.value;
    },
    inFlight: () => {
      // While paused only: the time stands still, so the forecast is worked out once for the orders given so far.
      if (!clock.isPaused) return [];
      const key = `${battle.time} ${battle.flights.map(f => f.id).join(' ')}`;
      if (flightsCache.key !== key) flightsCache = { key, value: forecastFlights(battle, BALANCE).flatMap(f => { const a = battle.fleet.find(q => q.id === f.flight.asset); return a ? [passView(f, a.weapon)] : []; }) };
      return flightsCache.value;
    },
  }, weapon, signal);
  let forecastCache: { key: string; value: ReturnType<Parameters<typeof listenOrders>[1]['forecast']> } = { key: '', value: null };
  /** Our units the drawing would hurt, as last forecast, by the drawing and the time. */
  let friendlyCache: { key: string; value: { at: { x: number; y: number }; loss: number; isDown: boolean }[] } = { key: '', value: [] };
  /** The passes in the air as last forecast, by the time and the flights then. */
  let flightsCache: { key: string; value: PassView[] } = { key: '', value: [] };
  // The shelf's host outside the battle's layers, as the watch's: they are masked by the watch's outline, and its presses
  // must not be.
  const shelfHost = document.body.appendChild(document.createElement('div'));
  // The next wave's sign standing in the world where the view takes props (src/ui/waveSign.ts): its gold strip calls
  // the wave early (paused too); the page's drawn board otherwise.
  // (Each type's kind on the board: its air defence's, or an armoured infantry carrier's, MECH; the rest armour.)
  const kinds = Object.fromEntries(Object.entries(BALANCE.types).flatMap(([id, t]): [string, Kind][] => (t.aa ? [[id, t.aa.kind]] : MECH.includes(id) ? [[id, 'mech']] : []))) as Record<string, Kind>;
  const boardParts = view.props ? await signParts() : null;
  const waveBoard = boardParts && view.props ? waveSign(boardParts, view.props, view.overlay, kinds, shelfHost, () => { callEarly(battle, BALANCE); }, signal) : null;
  signal.addEventListener('abort', () => waveBoard?.dispose());
  // The store, opened from an empty stand: an item bought is on its way (the rules take the purchase).
  const storeItems = shopOf(BALANCE).flatMap(i => { const a = BALANCE.assets.find(q => q.id === i.asset); return a ? [{ id: i.id, asset: a, price: i.price }] : []; });
  // (Time stands still while the store is open, the safer default: a choice for the owner. Closed, as it was.)
  let wasPaused = false;
  const onStore = (isOpen: boolean) => { if (isOpen) { wasPaused = clock.isPaused; clock.isPaused = true; } else if (!wasPaused && !isLost(battle)) clock.isPaused = false; };
  const list = unitShelf(shelfModel, shelfHost, cardsOf(), pickAsset, { items: storeItems, buy: id => { buy(battle, id); }, onOpen: onStore }, signal);
  // The picture's own controls (the look view's aircraft window) pick as the cards do.
  view.listen?.({ pickAsset });
  /** The fleet's ids as the cards were last made: made again when it changes. */
  let cardsKey = '';
  // (The money and the mission's stars are the shelf's ends, src/ui/shelf/shelfEnds.ts: the shelf is the whole HUD
  // apart from the watch, the owner's brief of 2026-11-28. The kit's counter and objectives card are no longer shown.)
  // The pause panel (sound, picture, leave or go on): opened by the clock's menu cap or Escape, never by a plain pause.
  // Set up after the orders: both take Escape in the capture phase, and a drag's Escape must cancel the drag first.
  // The graphics panel (G, src/ui/graphicsPanel.ts) and the stats overlay it turns on (src/ui/statsOverlay.ts): the
  // player's settings put into the picture at once and kept in this browser; set up before the pause panel, so its
  // Escape closes the graphics panel only.
  const kept = loadGraphics(), stats = statsOverlay(root);
  stats.show(kept.stats);
  let pausedBefore = false;
  const keep = () => saveGraphics({ rung: view.graphics?.get() ?? kept.rung, stats: stats.isShown });
  graphicsPanel({
    get: () => view.graphics?.get() ?? kept.rung,
    // (What is asked for kept at once: the view holds its old settings until the new ones' pipelines are built.)
    set: r => { const done = view.graphics?.set(r); saveGraphics({ rung: r, stats: stats.isShown }); return done; },
    stats: () => stats.isShown,
    setStats: on => { stats.show(on); keep(); },
    live: () => { const f = view.graphics?.frameStats(); return { gpuMs: f?.gpuMs ?? null, cpuMs: f?.cpuMs ?? 0, w: canvas.width, h: canvas.height }; },
    hold: () => { pausedBefore = clock.isPaused; clock.isPaused = true; },
    release: () => { clock.isPaused = pausedBefore; },
  }, root, signal);
  const panel = pausePanel(pauseActionsOf(audio, clock, play.leave), root, signal);
  // The time-keeping: the stopwatch in the view's top-right corner (src/ui/stopwatch.ts), for the clock plate and the
  // wave's strip; in the view's overlay where it has one.
  const watch = stopwatch(watchModel, status, clock, () => panel.toggle(), signal, [root]);
  if (view.overlay && hasWatch) watch.attach(view.overlay);
  if (view.overlay) vignette.attach(view.overlay);
  if (view.overlay) list.attach(view.overlay);
  signal.addEventListener('abort', () => { list.dispose(); shelfHost.remove(); });
  signal.addEventListener('abort', () => watch.dispose());
  /** Our units' recent shots as the picture is handed them (from the unit's spot to its target, on the ground). */
  // The buildings brought down, as the picture draws them: made again only when one more has fallen (or a new battle).
  let fallenFor: Battle['fallen'] | null = null, fallenSeen = -1, fallen: FallenPose[] = [];
  const fallenOf = (): readonly FallenPose[] => {
    const n = Object.keys(battle.fallen).length;
    if (battle.fallen !== fallenFor || n !== fallenSeen) { fallenFor = battle.fallen; fallenSeen = n; fallen = Object.entries(battle.fallen).map(([k, f]) => ({ index: Number(k), t: f.t, x: f.x, y: f.y })); }
    return fallen;
  };
  const unitShotsOf = () => battle.unitShots.flatMap(q => {
    const u = battle.units.find(w => w.id === q.unit), v = battle.vehicles.find(w => w.id === q.target);
    if (!u || !v) return [];
    const a = unitPlace(BALANCE, u), p = vehiclePlace(battle, v);
    return [{ unit: u.id, from: { x: a.x, y: a.y, z: area.heightAt(a.x, a.y) }, to: { x: p.x, y: p.y, z: area.heightAt(p.x, p.y) }, t: q.t, weapon: rowOf(BALANCE, u).shot }];
  });
  window.addEventListener('resize', () => view.resize(innerWidth, innerHeight), { signal });
  // (The window as it is now: the view may have been built behind the sand table at another size, the window resized
  // since, and its cameras' aspects stale: the world stretched and the watch's card off its hit areas.)
  view.resize(innerWidth, innerHeight);

  /** Each missile's track as it flew (for its lingering smoke), and when it hit (for its flash), by its id. */
  const trails = new Map<string, { pts: { x: number; y: number; z: number; t: number }[]; ended: number | null }>();
  /** The missiles' tracks kept up: a point a frame while it flies, its end marked when it hits, gone 3 s after. */
  const keepTrails = () => {
    for (const m of battle.missiles) {
      if (!m.at) continue;
      let t = trails.get(m.id);
      if (!t) trails.set(m.id, t = { pts: [], ended: null });
      t.pts.push({ x: m.at.x, y: m.at.y, z: area.heightAt(m.at.x, m.at.y) + m.at.z, t: battle.time });
    }
    for (const [id, t] of trails) {
      if (t.ended === null && !battle.missiles.some(m => m.id === id)) t.ended = battle.time;
      t.pts = t.pts.filter(p => battle.time - p.t < TRAIL_S + 1);
      if (t.ended !== null && battle.time - t.ended > TRAIL_S) trails.delete(id);
    }
  };
  /** The enemy's groups as last worked out, and the frame it was for. */
  let groupsCache: { frame: number; value: EnemyGroup[] } = { frame: -1, value: [] };
  /** The enemy's groups on the roads (src/ui/threat.ts EnemyGroup): the vehicles of one wave on one route still running,
   * its road from its tail to its lead, with its route's points ahead of the lead (once a frame). */
  const groupsOf = (): EnemyGroup[] => {
    if (groupsCache.frame !== frames) groupsCache = { frame: frames, value: groupsNow() };
    return groupsCache.value;
  };
  const groupsNow = (): EnemyGroup[] => {
    const by = new Map<string, typeof battle.vehicles>();
    for (const v of battle.vehicles) if (v.hp > 0 && v.along >= 0 && !v.at) by.set(`${v.wave} ${v.route}`, [...(by.get(`${v.wave} ${v.route}`) ?? []), v]);
    return [...by].map(([id, vs]) => {
      const lead = vs.reduce((a, b) => (b.along > a.along ? b : a)), tail = vs.reduce((a, b) => (b.along < a.along ? b : a));
      const mid = vehiclePlace(battle, { ...lead, along: (lead.along + tail.along) / 2 });
      const ahead = Array.from({ length: GROUP_AHEAD.points }, (_, k) => { const p = vehiclePlace(battle, { ...lead, along: lead.along + GROUP_AHEAD.from + GROUP_AHEAD.step * k }); return { x: p.x, y: p.y }; });
      const from = tail.along - GROUP_ROAD.over, to = lead.along + GROUP_ROAD.over, n = Math.max(2, Math.ceil((to - from) / GROUP_ROAD.step) + 1);
      const alongs = Array.from({ length: n }, (_, k) => from + ((to - from) * k) / (n - 1));
      const path = alongs.map(along => { const p = vehiclePlace(battle, { ...lead, along }); return { x: p.x, y: p.y }; });
      // (Which of its points lie under forest, where a call that picks a vehicle is refused: src/rules/cover.ts.)
      const covered = BALANCE.column.cover ? alongs.map(along => isCovered(battle.routes[lead.route]!, along)) : undefined;
      return { id, at: { x: mid.x, y: mid.y }, along: { x: Math.sin(mid.heading), y: Math.cos(mid.heading) }, path, count: vs.length, ahead, ...(covered ? { covered } : {}) };
    });
  };
  /** The threat to the aircraft for this frame, from the rules' own state (src/ui/threat.ts). */
  const threatOf = () => {
    const flightOf = (id: string) => battle.flights.find(f => f.id === id);
    const placed = (id: string) => { const f = flightOf(id); if (!f) return null; const p = flightAt(f, battle.time); return { to: p, toZ: area.heightAt(p.x, p.y) + flightHeight(f, battle.time) }; };
    return {
      aa: battle.vehicles.flatMap(v => { const aa = typeOf(BALANCE, v).aa; if (!aa || v.hp <= 0 || v.along < 0) return []; const p = vehiclePlace(battle, v); return [{ at: { x: p.x, y: p.y }, aa }]; }),
      tracers: viewDrawsAir ? [] : Object.entries(battle.gunsOn).flatMap(([vid, fid]) => { const v = battle.vehicles.find(w => w.id === vid), t = placed(fid); if (!v || !t) return []; const p = vehiclePlace(battle, v); return [{ from: { x: p.x, y: p.y }, ...t }]; }),
      missiles: viewDrawsAir ? [] : battle.shots.filter(m => battle.time - m.t < TRAIL_S).flatMap(m => { const f = flightOf(m.flight); const p = f ? flightAt(f, m.t) : null; return p && f ? [{ from: m.from, to: p, toZ: area.heightAt(p.x, p.y) + flightHeight(f, m.t), age: battle.time - m.t }] : []; }),
      smoke: viewDrawsAir ? [] : battle.flights.filter(f => (battle.airHp[f.asset] ?? 0) / (battle.fleet.find(a => a.id === f.asset)?.pass?.hp ?? 1) < 0.5).map(f => ({ track: Array.from({ length: 9 }, (_, k) => { const t = Math.max(f.t0, battle.time - k * 0.5), p = flightAt(f, t); return { x: p.x, y: p.y, z: area.heightAt(p.x, p.y) + flightHeight(f, t) - 5 }; }) })),
      drawingHeight: orders.isDrawing() ? asset().pass?.height ?? null : null,
      ringsWhileDrawing: viewDrawsAir && new URLSearchParams(location.search).get('ring') !== '1',
      time: battle.time,
      groups: marksNow().enemy.group ? groupsOf() : undefined,
      inWorld: view.marks ? { isDrawing: !!orders.aim() } : undefined,
      picks: !!weapon().guided || weapon().pattern.shape === 'point',
      planes: battle.flights.map(f => { const p = drawnFlight(battle, f, battle.time, area.heightAt); return { x: p.x, y: p.y, z: p.z }; }),
      view: { w: innerWidth, h: innerHeight },
      outgoing: viewDrawsAir ? [] : [...trails.values()].map(t => ({ track: t.pts.map(p => ({ x: p.x, y: p.y, z: p.z, age: battle.time - p.t })), head: t.ended === null ? t.pts[t.pts.length - 1]! : null, flash: t.ended !== null ? { ...t.pts[t.pts.length - 1]!, age: battle.time - t.ended } : null })),
    };
  };

  /** The snapshot's air fields (the missiles, the guns' fire, the anti-aircraft missiles). */
  const air = airSnapshot(area.heightAt);
  /** The aircraft leaving after their passes (drawn only; src/game/egress.ts). */
  const egress = egressTracker(area.heightAt);
  /** Every hit landed, with its ground height (kept, not made again each frame). */
  const marks: { x: number; y: number; z: number; t: number; radius: number }[] = [];
  // (The mission's destructible bridges as the picture draws them, the same array while its bridges are the same.)
  let bridgesFrom: unknown = null, bridgesDrawn: readonly { id: string; from: readonly [number, number]; to: readonly [number, number] }[] = [];
  const bridgesOf = () => {
    const bridges = (BALANCE as { bridges?: readonly { id: string; from: readonly [number, number]; to: readonly [number, number] }[] }).bridges;
    if (bridges !== bridgesFrom) { bridgesFrom = bridges; bridgesDrawn = (bridges ?? []).map(b => ({ id: b.id, from: b.from, to: b.to })); }
    return bridgesDrawn;
  };
  // (The battle's crossings made for the game, its bridges' `link` lines (src/rules/bridges.ts), drawn as pontoons: the
  // same array while the mission's bridges are the same.)
  let crossingsFrom: unknown = null, crossings: readonly { line: readonly (readonly [number, number])[]; upstream?: readonly [number, number] }[] = [];
  const crossingsOf = () => {
    const bridges = (BALANCE as { bridges?: readonly { from?: readonly [number, number]; to?: readonly [number, number]; link?: readonly (readonly [number, number])[] }[] }).bridges;
    if (bridges !== crossingsFrom) {
      crossingsFrom = bridges;
      // (Upstream: the bridge's middle, the pontoons laid downstream of it.)
      crossings = (bridges ?? []).flatMap(b => (b.link && b.link.length > 1 ? [{ line: b.link, ...(b.from && b.to ? { upstream: [(b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2] as const } : {}) }] : []));
    }
    return crossings;
  };
  /** The feedback's motions: the last frame's model, the assets seen ready in this mission, whether the mission has
   * ended; a sum's chit starts where the newest money was made, if that is in view. */
  let lastHud: HudModel | null = null, isEnded = false;
  /** The buildings damaged or burning and not down, as the picture draws them (houseStages.ts, collapse.ts): each stage
   * reached, damaged before burning, from the rules' record of when and where (Battle.staged; an older black box without
   * it: as the damage done stands, drawn whole at once). The list is reused frame to frame. */
  const staged: StagePose[] = [];
  /** The stages in the order they are reached. */
  const STAGE_ORDER = ['damaged', 'burning'] as const;
  const stagedOf = (): readonly StagePose[] => {
    const spec = BALANCE.buildings, rec = battle.staged;
    let n = 0;
    if (spec) for (const k in battle.wrecks) {
      const index = Number(k), st = structureAt(BALANCE.structures, index);
      if (!st || battle.fallen[index]) continue;
      const stage = stageOf(st, battle.wrecks, spec);
      if (stage !== 'damaged' && stage !== 'burning') continue;
      // (Each stage reached its own entry, damaged first: the staged fall plays one clip after the other.)
      for (const at of stage === 'burning' ? STAGE_ORDER : STAGE_ORDER.slice(0, 1)) {
        const when = rec?.[index]?.[at], p = (staged[n] ??= { index, stage: at, t: 0, x: null, y: null });
        p.index = index; p.stage = at; p.t = when?.t ?? -1e9; p.x = when?.x ?? null; p.y = when?.y ?? null;
        n++;
      }
    }
    staged.length = n;
    return staged;
  };
  /** Stars shown in the objectives in the model's place (the HUD's pictures, window.__strike.stageStars). */
  let stagedStars: StarView[] | null = null;
  const met = new Set<string>();
  const motions = feedback(() => {
    const e = battle.earned[battle.earned.length - 1], q = e ? view.project({ x: e.x, y: e.y, z: area.heightAt(e.x, e.y) }) : null;
    return q?.isVisible ? { x: q.x, y: q.y } : null;
  }, root);
  /** A loss shown on the picked asset as if a pass were being drawn (the HUD's pictures, window.__strike.stageForecast). */
  let stagedLoss: number | null = null;
  let last = performance.now(), frames = 0;
  const hook: NonNullable<Window['__strike']> = {
    time: () => clock.time, isPaused: () => clock.isPaused, backend: () => view.backend, frames: () => frames, kills: () => battle.kills, isReady: () => isReady(battle, asset(), weapon()),
    pick: (k: number) => { picked = k; },
    setMoney: n => { battle.money = n; },
    shootDown: k => { const a = battle.fleet[k]; if (a?.pass) battle.airHp[a.id] = 0; },
    buildingsNear: (x, y, n) => (BALANCE.structures ?? []).filter(st => !battle.fallen[st.index]).map(st => ({ index: st.index, x: st.x, y: st.y, reach: st.reach, d: Math.hypot(st.x - x, st.y - y) })).sort((p, q) => p.d - q.d).slice(0, n).map(({ index, x: sx, y: sy, reach }) => ({ index, x: sx, y: sy, reach })),
    bringDown: (x, y, radius) => hurtBuildings(BALANCE.structures, battle.wrecks, battle.fallen, battle.time, { x, y }, radius, Number.MAX_SAFE_INTEGER, 1),
    damageAround: (x, y, radius, left) => (BALANCE.structures ?? []).filter(st => !battle.fallen[st.index] && Math.hypot(st.x - x, st.y - y) < radius + st.reach).map(st => {
      hurtBuildings([st], battle.wrecks, battle.fallen, battle.time, { x, y }, radius, Math.max(0, st.hp * (1 - left) - (battle.wrecks[st.index] ?? 0)), 1, stageBookOf(battle));
      return st.index;
    }),
    staged: () => stagedOf().map(p => ({ ...p })),
    fallen: () => fallenOf(),
    landBurst: (x, y, radius) => { battle.bursts.push({ x, y, t: battle.time, radius }); },
    hurtVehicles: shares => battle.vehicles.filter(v => v.hp > 0 && v.along > 0).slice(0, shares.length).map((v, k) => { v.hp = Math.round(typeOf(BALANCE, v).hp * shares[k]!); const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; }),
    hurt: (k, share) => { const a = battle.fleet[k]; if (a?.pass) battle.airHp[a.id] = Math.max(1, Math.round(a.pass.hp * share)); },
    stageForecast: loss => { stagedLoss = loss; },
    playCue: cue => motions.play([cue]),
    stageStars: stars => { stagedStars = stars; },
    money: () => battle.money,
    pickType: (template: string) => { const k = battle.fleet.findIndex(a => (a.template ?? a.id) === template && !isDown(battle, a)); if (k >= 0) picked = k; return k >= 0; },
    forecastLoss: () => forecastCache.value?.loss ?? null,
    airHp: id => battle.airHp[id] ?? 0,
    hold: () => battle.hold, inside: () => battle.inside,
    aheadOfLead(seconds = weapon().toImpact) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (!lead) return null;
      // Drawn along the road over the column's place at the impact: 150 m either side of it.
      const d = lead.along + BALANCE.column.speed * seconds - 3 * BALANCE.column.gap;
      const p = vehiclePlace(battle, { ...lead, along: d - 150 }), q = vehiclePlace(battle, { ...lead, along: d + 150 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    aaAt(type) {
      const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && typeOf(BALANCE, w).aa && (!type || w.type === type));
      if (!v) return null;
      const p = vehiclePlace(battle, v);
      return view.project({ ...p, z: area.heightAt(p.x, p.y) });
    },
    overAa(seconds) {
      const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && typeOf(BALANCE, w).aa);
      if (!v) return null;
      camera.at = (({ x, y }) => ({ x, y }))(vehiclePlace(battle, v));
      const d = v.along + BALANCE.column.speed * seconds;
      const p = vehiclePlace(battle, { ...v, along: d + 200 }), q = vehiclePlace(battle, { ...v, along: d + 290 });
      return { a: view.project({ ...p, z: area.heightAt(p.x, p.y) }), b: view.project({ ...q, z: area.heightAt(q.x, q.y) }) };
    },
    lookAtPlane(dist) {
      const f = battle.flights[0], fall = battle.falls[battle.falls.length - 1], p = f ? drawnFlight(battle, f, battle.time, area.heightAt) : fall ? { x: fall.x + Math.sin(fall.heading) * fall.speed * 0.6 * Math.min(FALL_S, battle.time - fall.t), y: fall.y + Math.cos(fall.heading) * fall.speed * 0.6 * Math.min(FALL_S, battle.time - fall.t) } : null;
      if (!p) return false;
      camera.at = { x: p.x, y: p.y }; camera.dist = dist;
      return true;
    },
    lookAtPosition(dist) { camera.at = { x: pos.x, y: pos.y }; camera.dist = dist; },
    lookAtPoint(x, y, dist) { camera.at = { x, y }; camera.dist = dist; },
    waveCallAt: () => waveBoard?.callAt() ?? null,
    lookAtEntry(dist) { const e = battle.routes[battle.sent % battle.routes.length]?.pts[0]; if (!e) return false; camera.at = { x: e[0], y: e[1] }; camera.dist = dist; return true; },
    screenOf(x, y) { const q = view.project({ x, y, z: area.heightAt(x, y) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    lastOrder: () => lastOrder,
    paraNow: () => { const p = paraOf(battle, BALANCE, k => view.footprint?.(k) ?? null, area.heightAt); return { time: battle.time, drops: p.drops.map(d => ({ t0: +d.t0.toFixed(1), t1: +d.t1.toFixed(1), fromZ: Math.round(d.from.z), toZ: Math.round(d.to.z), dist: Math.round(Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y)) })), cloths: p.cloths.length, held: p.held.length, strikes: battle.strikes.map(k => ({ at: +k.at.toFixed(1), flight: k.flight ?? null, houses: k.houses ?? null })), flights: battle.flights.map(f => ({ id: f.id, releaseAt: +f.releaseAt.toFixed(1), t0: +f.t0.toFixed(1) })) }; },
    givePicks(template, n) { const fleet = battle.fleet.filter(q => (q.template ?? q.id) === template); for (const q of fleet) q.weapon = { ...q.weapon, picks: n }; return fleet.length > 0; },
    stageSmoke(x, y, radius, s) { (battle.smokes ??= []).push({ x, y, radius, t: battle.time, until: battle.time + s }); },
    stageChute(px, py) { const g = view.groundAt(px, py); if (!g) return false; (battle.chutes ??= []).push({ x: g.x, y: g.y, t: battle.time }); return true; },
    dropSpot() {
      const w = weapon(), mid = view.groundAt(innerWidth / 2, innerHeight / 2);
      if (!w.drop || !mid) return null;
      const near = (BALANCE.spots ?? []).filter(sp => sp.kind === 'building' && isFree(battle, sp.id)).sort((p, q) => Math.hypot(p.x - mid.x, p.y - mid.y) - Math.hypot(q.x - mid.x, q.y - mid.y)).slice(0, 40);
      for (const sp of near) for (let k = 0; k < 8; k++) {
        const h = (k * Math.PI) / 4, a = { x: sp.x - Math.sin(h) * 60, y: sp.y - Math.cos(h) * 60 }, b = { x: sp.x + Math.sin(h) * 60, y: sp.y + Math.cos(h) * 60 };
        if (dropPreview(battle, w, a).every(t => !!t)) { const pa = view.project({ ...a, z: area.heightAt(a.x, a.y) }), pb = view.project({ ...b, z: area.heightAt(b.x, b.y) }); if (pa.isVisible && pb.isVisible) return { a: { x: pa.x, y: pa.y }, b: { x: pb.x, y: pb.y } }; }
      }
      return null;
    },
    markKinds() {
      const d = view.marks?.gpu.shapes.image.data as Float32Array | undefined, n: Record<string, number> = {};
      if (d) for (let k = 0; k < d.length; k += 20) { if (!d[k] && !d[k + 2] && !d[k + 3]) continue; n[d[k]!] = (n[d[k]!] ?? 0) + 1; }
      return n;
    },
    buyNow(id) { const a = BALANCE.assets.find(q => q.id === id); if (!a) return false; battle.arriving.push({ asset: a, at: battle.time }); return true; },
    leadIn(seconds, aa) { const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && (!aa || !!typeOf(BALANCE, w).aa)); if (!v) return null; const p = placeIn(battle, BALANCE, v, seconds); return { x: p.x, y: p.y }; },
    lookFrom(c) { Object.assign(camera, { at: { ...c.at }, az: c.az, el: c.el, dist: c.dist }); },
    cameraNow: () => ({ ...camera, at: { ...camera.at } }),
    standInsUpright: () => (view as { standInsUpright?: () => Promise<{ upright: number; flipped: number }[]> }).standInsUpright?.() ?? Promise.resolve([]),
    gpuMs: () => (view as { gpuMs?: () => number | null }).gpuMs?.() ?? null,
    lookAtSpot(id, dist) { const sp = BALANCE.spots?.find(q => q.id === id); if (sp) camera.at = { x: sp.x, y: sp.y }; if (dist) camera.dist = dist; },
    entryAt() { const e = battle.routes[battle.sent % battle.routes.length]?.pts[0]; if (!e) return null; const q = view.project({ x: e[0], y: e[1], z: area.heightAt(e[0], e[1]) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    positionAt(k) { const p = positionsOf(BALANCE)[k]; if (!p) return null; const q = view.project({ x: p.x, y: p.y, z: area.heightAt(p.x, p.y) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    spotAt(id) { const sp = BALANCE.spots?.find(q => q.id === id); if (!sp) return null; const q = view.project({ x: sp.x, y: sp.y, z: area.heightAt(sp.x, sp.y) }); return q.isVisible ? { x: q.x, y: q.y } : null; },
    unitsPlaced: () => battle.units.length,
    unitShots: () => battle.unitShots.length,
    lastShot: () => { const q = battle.unitShots[battle.unitShots.length - 1], u = q && battle.units.find(w => w.id === q.unit); return q && u ? { weapon: rowOf(BALANCE, u).shot, age: battle.time - q.t } : null; },
    halted: () => battle.vehicles.filter(v => v.hp > 0 && v.isHalted).length,
    onMap: () => battle.vehicles.filter(v => v.hp > 0 && v.along > 0).length,
    coveredAt: () => { const v = battle.vehicles.find(w => w.hp > 0 && w.along > 0 && !isPickable(battle, w)); if (!v) return null; const p = vehiclePlace(battle, v); return { x: p.x, y: p.y }; },
    strikeLead(template) {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 60), t = BALANCE.assets.find(q => q.id === template);
      if (!lead || !t) return false;
      let a = battle.fleet.find(q => (q.template ?? q.id) === template);
      if (!a) { a = { ...structuredClone(t), id: `${t.id}-busy`, template: t.id }; battle.fleet.push(a); }
      if (a.pass) battle.airHp[a.id] = a.pass.hp;
      battle.readyAt[a.id] = 0;
      battle.rounds[a.id] = { [a.weapon.id]: 99 };
      const p = vehiclePlace(battle, lead), q = vehiclePlace(battle, { ...lead, along: lead.along + 160 });
      return orderStrike(battle, a, a.weapon, { x: p.x, y: p.y }, { x: q.x, y: q.y });
    },
    dropLine() {
      const t = BALANCE.assets.find(q => q.weapon.drop);
      if (!t) return null;
      let a = battle.fleet.find(q => (q.template ?? q.id) === t.id);
      if (!a) { a = { ...structuredClone(t), id: `${t.id}-smoke`, template: t.id }; battle.fleet.push(a); }
      if (a.pass) battle.airHp[a.id] = a.pass.hp;
      battle.readyAt[a.id] = 0;
      battle.rounds[a.id] = { [a.weapon.id]: 1 };
      battle.money = Math.max(battle.money, t.weapon.drop!.cost);
      const near = (BALANCE.spots ?? []).filter(sp => sp.kind === 'building' && isFree(battle, sp.id)).sort((p, q) => Math.hypot(p.x - pos.x, p.y - pos.y) - Math.hypot(q.x - pos.x, q.y - pos.y)).slice(0, 12);
      for (const sp of near) for (const h of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
        const from = { x: sp.x - Math.sin(h) * 60, y: sp.y - Math.cos(h) * 60 }, to = { x: sp.x + Math.sin(h) * 60, y: sp.y + Math.cos(h) * 60 };
        if (!orderStrike(cloneBattle(battle), a, a.weapon, from, to)) continue;
        camera.at = { x: sp.x, y: sp.y };
        const p = view.project({ ...from, z: area.heightAt(from.x, from.y) }), q = view.project({ ...to, z: area.heightAt(to.x, to.y) });
        return { a: { x: p.x, y: p.y }, b: { x: q.x, y: q.y } };
      }
      return null;
    },
    fadeFrom(color, seconds) {
      if (!view.crossFade) return false;
      const rt = new THREE.RenderTarget(Math.max(1, canvas.width), Math.max(1, canvas.height)), r = gpu.renderer, was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      // (Filled with the colour as the screen shows it, as the table's last frame is: its components unconverted.)
      r.setRenderTarget(rt); r.setClearColor(new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace), 1); r.clear(); r.setRenderTarget(was); r.setClearColor(clear, alpha);
      view.crossFade(rt, seconds);
      return true;
    },
    called: () => battle.called.length,
    watchParts: () => watch.partsOnScreen(),
    watchShown: on => watch.setShown(on),
    lookAtLead() {
      const lead = battle.vehicles.find(v => v.hp > 0 && v.along > 0);
      if (lead) { const p = vehiclePlace(battle, lead); camera.at = { x: p.x, y: p.y }; }
    },
  };
  window.__strike = hook;
  /** The frame asked for, whether the battle has ended (its frames and its prepaint then do nothing), and what settles
   * `begun`. */
  let frameId = 0, isOver = false, onBegun = () => {};
  /** The last picture the audio heard: heard once more with nothing in it as the battle ends, so its engines stop. */
  let heard: Parameters<typeof audio.hear>[0] | null = null;
  const begun = new Promise<void>(r => { onBegun = r; });
  /** The first frame: the scene drawn at the battle's start, its clock not run until the HUD has been painted once
   * (prepaint). */
  let isFirst = true;
  /** The checks' fast clock (?testSpeed=N): fast play runs at N instead of the player's ×4, so a check's battles left
   * to be lost end sooner. Never on the watch nor the keys: the clock's speed stays ×4, only its frames are stretched. */
  const testFast = Number(new URLSearchParams(location.search).get('testSpeed')) || 0;
  const frame = (now: number) => {
    if (isOver) return;
    // (The stats overlay round the whole frame: the rules' steps, the picture, the HUD.)
    stats.begin();
    const dt = Math.min(0.25, (now - last) / 1000);
    last = now;
    // The battle stops where it is lost: the position fallen, the clock held.
    if (isLost(battle)) clock.isPaused = true;
    const n = isFirst ? 0 : frameSteps(clock, testFast && clock.speed === SPEEDS[1] ? (dt * testFast) / SPEEDS[1] : dt);
    for (let k = 0; k < n; k++) {
      step(battle, BALANCE);
      // A mission ends on its outcome: the clock held, the result screen up.
      if (ending?.afterStep(BALANCE)) { clock.isPaused = true; isEnded = true; break; }
    }
    input.keyPan(dt);
    const theirs = battle.vehicles.filter(v => v.along >= 0).map(v => { const p = vehiclePlace(battle, v); return { id: v.id, type: v.type, side: 'theirs' as const, isCovered: !isPickable(battle, v), x: p.x, y: p.y, z: area.heightAt(p.x, p.y), heading: p.heading, turret: 0, gun: 0, speed: speedOf(battle, BALANCE, v), number: numberOf(v), health: v.hp / typeOf(BALANCE, v).hp, body: BALANCE.column.body }; });
    // Our ground units in place (by their row's model), facing out of their spot's entrance.
    // (A row without a model, the paratroopers in their house, draws no unit: nothing of ours stands in the open.)
    const ours = battle.units.filter(u => battle.time >= u.readyAt && rowOf(BALANCE, u).model).map(u => { const r = rowOf(BALANCE, u), sp = BALANCE.spots!.find(q => q.id === u.spot)!; return { id: u.id, type: r.model, side: 'ours' as const, x: sp.x, y: sp.y, z: area.heightAt(sp.x, sp.y), heading: sp.heading, turret: 0, gun: 0, speed: 0, number: 0, health: u.hp / r.hp, body: BALANCE.column.body }; });
    const units = [...theirs, ...ours];
    const prepared = (BALANCE.spots ?? []).filter(sp => sp.kind === 'field').map(sp => ({ id: sp.id, x: sp.x, y: sp.y, heading: sp.heading, isEmpty: isFree(battle, sp.id) }));
    const bursts = battle.bursts.filter(b => battle.time - b.t < 3).map(b => ({ ...b, z: area.heightAt(b.x, b.y) }));
    if (battle.bursts.length !== marks.length) for (const b of battle.bursts.slice(marks.length)) marks.push({ ...b, z: area.heightAt(b.x, b.y) });
    // An aircraft shot down falls for FALL_S, on along its heading, nose down to the ground (a plain shape for now).
    // (From where the picture drew it when it was hit: src/game/drawnPass.ts.)
    const leaving = egress.of(battle);
    const falling = battle.falls.filter(f => battle.time - f.t < FALL_S).map((f, k) => {
      const from = egress.fallFrom(f), age = battle.time - f.t, d = f.speed * 0.6 * age, x = from.x + Math.sin(from.heading) * d, y = from.y + Math.cos(from.heading) * d, g = area.heightAt(x, y);
      return { id: `fall${k}`, asset: f.asset, model: modelOf(battle, f.asset), x, y, z: g + from.height * Math.max(0, 1 - (age / FALL_S) ** 2), ground: g, heading: from.heading, health: 0 };
    });
    const aircraft = [...falling, ...leaving, ...battle.flights.map(f => flightPoseOf(battle, f, area.heightAt))];
    const hud = hudModel(battle, BALANCE, { picked, isDrawing: orders.isDrawing() || stagedLoss !== null, forecastLoss: stagedLoss ?? forecastCache.value?.loss ?? null, isEnded }, clock);
    // The mission's stars, live from its tally (src/game/starView.ts).
    hud.stars = ending?.stars() ?? [];
    // Every position held (a mission may hold several, src/rules/mission.ts): the main one first.
    const positions = positionsOf(BALANCE).map((p, k) => ({ id: k ? p.id ?? `p${k}` : POSITION_ID, x: p.x, y: p.y, radius: p.radius, hold: Math.max(0, (battle.holds[k] ?? 0) / p.hold), inside: battle.insides[k] ?? 0 }));
    const para = paraOf(battle, BALANCE, k => view.footprint?.(k) ?? null, area.heightAt);
    const snapshot = { clock: { time: battle.time, speed: clock.speed, isPaused: clock.isPaused }, camera, smokes: battle.smokes ?? [], units, bursts, marks, aircraft, ...air.of(battle), positions, prepared, unitShots: unitShotsOf(), fallen: fallenOf(), staged: stagedOf(), bridges: bridgesOf(), bridgesDown: battle.bridgesDown, crossings: crossingsOf(), hud, para };
    view.draw(snapshot);
    // The marks in the world begun again: the overlay's builders below add theirs, the view's next draw sends them.
    view.marks?.begin();
    // The audio hears what the picture is handed (src/audio/audio.ts): it decides nothing.
    if (radioWatch && play.mission && n > 0) audio.radio(radioEvents(radioWatch, battle, BALANCE, play.mission), play.mission.id);
    audio.hear(snapshot);
    heard = snapshot;
    // The next wave marked where it comes in (src/ui/waveSign.ts), not by the economy's chip: its road's way in.
    const road = battle.routes[battle.sent % battle.routes.length]?.pts, inward = road && road.length > 1 ? { x: road[1]![0] - road[0]![0], y: road[1]![1] - road[0]![1] } : { x: 0, y: 1 };
    const wave = hud.next ? { ...hud.next, along: { x: inward.x / (Math.hypot(inward.x, inward.y) || 1), y: inward.y / (Math.hypot(inward.x, inward.y) || 1) } } : null;
    // The overlay: the economy's marks, then the marks
    // over the scene in the look of the style in use (src/ui/marks.ts), in one group: one glow, where the machine is
    // known to be strong (the look's rung, read as it moves).
    syncGfx();
    const scene = { ...ground, az: () => camera.az };
    waveBoard?.update({ ...scene, metresPerPx: p => view.metresPerPx(p) }, wave, performance.now() / 1000, view.marks, view.undrain ? { sat: view.undrain.sat.value, gain: view.undrain.gain.value } : undefined);
    const boards = `${economySvg(ground, { time: battle.time, earned: battle.earned, next: null, inPlay: hud.inPlay })}`;
    // (The position drawn in the world where the view has marks (src/render/marks): only its chip's catch box stays here.)
    const positionsSvg = positions.map(position => { const s = { ...position, time: battle.time, isInWorld: positionInWorld }; return view.marks ? positionMarks(view.marks, ground, s) : positionSvg(ground, s); }).join('');
    if (view.marks && positions[0] && wantsMarksSample()) marksSample(view.marks, ground, positions[0]);
    // (The call aimed, worked out every frame on every view: its forecast is the HUD's loss to come.)
    const aim = orders.aim();
    if (view.marks) {
      const now = performance.now(), e = marksNow().enemy, inks = { enemy: e.rgb, gun: e.gun, missile: e.missile };
      const context = { ...ground, metresPerPx: (q: { x: number; y: number; z: number }) => view.metresPerPx(q), watch: () => watchBox(watch.partsOnScreen()) };
      // (A drop hits no vehicle: its call lights houses, not the columns' strips.)
      const drop = weapon().drop;
      // (Calling a drop: the roads' first stretch our teams will not fight on, src/ui/edgeBand.ts.)
      if (drop) edgeBandMarks(view.marks, battle, BALANCE);
      // The enemy's groups' bands under the rest (src/ui/groupMarks.ts), then the calls' patterns: the columns' ghosts
      // added after them lie over them, both whole.
      groupMarks(view.marks, context, groupsOf(), marksNow(), !!weapon().guided || weapon().pattern.shape === 'point', !!aim, now);
      orders.world(view.marks);
      columns.draw(view.marks, context, columnsOf(battle, BALANCE, aim?.inS ?? columns.inS()), aim && !drop ? columnAimOf(aim) : null, inks, now);
      if (aim && drop) dropMarks(view.marks, context, dropViewOf(aim, weapon(), battle, BALANCE, (k: number) => view.footprint?.(k) ?? null, area.heightAt));
      // The drop's ground while the C-130 is picked: warm near a free roof (its teams' glide less the scatter), fading in.
      fieldOn = Math.max(0, Math.min(1, fieldOn + (drop ? 1 : -1) * (now - (fieldAt || now)) / FIELD_FADE_MS));
      fieldAt = now;
      view.showField?.(fieldOn);
      if (drop && fieldOn > 0) view.marks.setField((BALANCE.spots ?? []).filter(sp => sp.kind === 'building' && isFree(battle, sp.id)), Math.max(0, drop.glide - weapon().scatter));
      heldMarks(view.marks, context, heldOf(battle, BALANCE, (k: number) => view.footprint?.(k) ?? null, area.heightAt));
      // A hovering aircraft's reach for its next call without a new pass (src/ui/hoverReach.ts).
      hoverReachMarks(view.marks, battle, asset(), weapon(), marksNow().chip.arc);
      const threat = aim ? signThreatOf(aim, battle, BALANCE) : null;
      sign.draw(view.marks, context, threat, inks, now);
      // The aircraft being hit beside the "!" (its tier from the loss over what it has left), a pale halo under it.
      const left = battle.airHp[asset().id] ?? asset().pass?.hp ?? 1;
      vignette.update(threat && aim?.pass ? modelOf(battle, asset().id) ?? null : null, threat && aim?.pass ? tierOf(aim.pass.loss, left) : null, sign.at(), now);
      const v = vignette.box;
      if (v) view.marks.screen.disc({ x: v.x + v.w / 2, y: v.y + v.h / 2 }, v.w * 0.62, { rgb: '240,236,226', alpha: 0.7, metres: v.w * 1.24, keep: true });
      // The call's countdowns, the cursor's ring and chip last, over the rest.
      orders.over(view.marks);
    }
    overlay.innerHTML = `<svg>${marksDefs()}${boards}${marksGroup(`${positionsSvg}${threatSvg(ground, threatOf())}`)}</svg>`;
    const cards = cardsOf(), key = cards.map(a => a.id).join(' ') + ` ${battle.arriving.length}`;
    if (key !== cardsKey) { cardsKey = key; list.rebuild(cards); if (picked >= battle.fleet.length) picked = 0; }
    if (stagedStars) Object.assign(hud, { stars: stagedStars });
    list.update(hud.assets, { money: hud.money, stars: hud.stars, shop: hud.shop, turnarounds: cardsOf().map(a => (battle.fleet.includes(a) ? rearmOf(battle, a) : undefined)), stands: BALANCE.fleet?.stands });
    keepTrails();
    // No words: the time, a pause sign, the speed.
    watch.update(battle.time, isLost(battle), hud);
    panel.update(clock.isPaused);
    // The moments the HUD answers with a motion (src/game/cues.ts), played once each.
    motions.play(cuesOf(lastHud, hud, met));
    lastHud = hud;
    frames++;
    if (isFirst) {
      // The battle's first step only once the HUD is painted: its first raster held the first frames of play by about
      // 300 ms (the look's file, 2026-11-26), now spent before the clock runs, the view's frame timing started after it.
      isFirst = false;
      onBegun();
      void prepaint().then(() => {
        if (isOver) return;
        view.restartTiming?.(); last = performance.now(); frameId = requestAnimationFrame(frame);
        // The HUD painted once: it arrives once the dive has landed.
        void landed.then(() => { if (!isOver) hudArrive(); });
      });
      stats.end();
      return;
    }
    const counts = view.graphics?.frameStats();
    if (counts) stats.sample(counts);
    stats.end();
    frameId = requestAnimationFrame(frame);
  };
  // (The view's timing and its quality choice started afresh before the first frame: on the one-page game's "again" the
  // view last drew the battle before, behind its result, and the first frame read as some 4 s long stepped the rung
  // down; the next rung's shaders, never warmed, stepped it down again, to rung 4, the first "again" taking 30 s.)
  view.restartTiming?.();
  frameId = requestAnimationFrame(frame);
  return {
    begun,
    camera: () => ({ ...camera, at: { ...camera.at } }),
    end() {
      if (!isOver) {
        isOver = true;
        cancelAnimationFrame(frameId);
        scope.abort();
        root.remove();
        status.remove();
        if (isOwnView) view.dispose();
        if (heard) audio.hear(Object.fromEntries(Object.entries(heard).map(([k, v]) => [k, Array.isArray(v) ? [] : v])) as typeof heard);
        if (window.__strike === hook) delete window.__strike;
      }
      return { camera: { ...camera, at: { ...camera.at } } };
    },
  };
}

/** The HUD painted once (the first-frame freeze, 2026-11-26: the browser's first raster of the HUD's page cost about
 * 300 ms on the GPU's own thread, holding the picture): the loading screen gone (look/game.html takes it away after the
 * picture's first frame, and what it covers is not painted), every picture of the HUD decoded (the cards' portraits,
 * the tray's, the plates), its faces loaded, then PREPAINT_FRAMES frames painted. At most PREPAINT_MS in all. */
async function prepaint(): Promise<void> {
  const until = performance.now() + PREPAINT_MS, nextFrame = () => new Promise(r => requestAnimationFrame(r));
  while (document.getElementById('loading') && performance.now() < until) await nextFrame();
  await Promise.race([
    Promise.all([...document.querySelectorAll('img')].map(i => i.decode().catch(() => undefined))).then(() => document.fonts.ready),
    new Promise(r => setTimeout(r, Math.max(0, until - performance.now()))),
  ]);
  for (let k = 0; k < PREPAINT_FRAMES; k++) await nextFrame();
}

