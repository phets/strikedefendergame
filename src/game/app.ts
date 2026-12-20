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
import { newClock } from '../rules/clock';
import { positionsOf } from '../rules/spec';
import type { AssetSpec } from '../rules/spec';
import { mountBalancePanel } from '../ui/balancePanel';
import { BALANCE, freshBalance, freshTable, SHIPPED } from './pageBalance';
import { laidAhead } from './layAhead';
import { afterNextFrame } from './worldBuild';
import { createColumnMarker } from '../ui/columnMarks';
import { createThreatSign } from '../ui/threatSign';
import { loadFaces, loadPictures, sharedAtlas } from '../render/marks/faces';
import { portraitOf, portraitsReady } from '../render/cards/portraits';
import { loadArea } from './loadArea';
import { beginPlay, resetProgress } from './outerLoop';
import { openingCamera } from './opening';
import type { View } from '../render/view';
import type { CameraState, PositionPose } from '../contract/snapshot';
import { listenCamera, type CameraLimits } from '../ui/camera';
import { comingInAt, limitsForPlace, takingIn } from './cameraBox';
import { createAudio } from '../audio/audio';
import { newRadioWatch, radioEvents } from './radioEvents';
import { hasWebGpu, pageGpu, type Gpu } from './gpu';
import { FADE_S, type BattleRun, type Handover, type PrepareWorld } from './stage';
import type { Play } from './outerLoop';
import { onScreen } from './outerModel';
import { pageFlags } from './pageFlags';
import { createBattleMemos } from './battleMemos';
import { createOrderPanel } from './orderPanel';
import { cardsIn, groundOf, pickedAsset, pickIn, type BattleCtx, type BattleUi } from './battleCtx';
import { createStrikeHook } from './strikeHook';
import { POSITION_ID, snapshotMaker } from './battleSnapshot';
import { marksDrawer } from './battleMarks';
import { HUD_PANELS, hudMount } from './battleHud';
import { mountPanels } from '../ui/panels';
import { startLoop } from './battleLoop';
import { clockStartOf } from '../ui/missionClock';
import { followBattleLoad, whenIntroHeld } from '../ui/intro/introScreen';
import { createProfileDirector } from './profileDirector';
import { battleLayers, landedOf, layBattle, loadBattleModels } from './battleSetup';


/** The page shown where WebGPU is missing. */
function showNoWebGpu(): void {
  document.body.innerHTML = '<div class="nogpu"><h1>This game needs WebGPU</h1><p>Open it in Chrome or Edge, up to date, on a computer whose graphics support WebGPU.</p></div>';
}


/** A picture's maker: over `area`, into `canvas`; `hints` what it can build before play (the positions, known at the
 * start: the look builds its things then, with the shaders, src/render/look/lookView.ts). */
type MakeView = (area: Awaited<ReturnType<typeof loadArea>>, canvas: HTMLCanvasElement, hints?: { positions?: readonly PositionPose[]; place?: { area: string; patch: string }; renderer?: Gpu['renderer']; overlayParts?: readonly Object3D[] }) => Promise<View>;

/** What every battle on the page is made with: the page's gpu, the picture's maker, the camera's limits, whether the
 * view draws the air itself (the look: src/render/units/flightFx.ts), the page's sound. */
interface BattleKit { gpu: Gpu; makeView: MakeView; limits: CameraLimits; viewDrawsAir: boolean; audio: ReturnType<typeof createAudio> }

/** Whether the page draws the look (its own figures laid over the table: src/game/pageBalance.ts). */
let isLookMode = false;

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
  // WebGPU is required (docs/HOUSE-RULES.md 0): no fallback renderer, a plain page where it is missing.
  if (!(await hasWebGpu())) { showNoWebGpu(); return; }
  // Nothing built while the intro's animations play (src/ui/intro/introScreen.ts, the owner, 2026-12-20): the game's
  // load starts once its title is held as the loading screen.
  await whenIntroHeld();
  /** The game's sound, heard from the camera (src/audio): made before the outer loop, so its screens have their music. */
  const audio = createAudio();
  onScreen(s => audio.screen(s.is === 'result' ? { is: 'result', won: s.won, stars: s.stars.filter(Boolean).length } : { is: s.is }));
  // The outer loop (src/game/outerLoop.ts): a mission laid over the table, the endless battle, or the chapter screen.
  // The table's changes in this browser (F2): the page's, over every battle on it.
  mountBalancePanel(BALANCE as unknown as Record<string, unknown>, SHIPPED);
  // (`?gputime` in development: GPU timestamps for the measures, window.__strike.gpuMs.)
  const gpu = await pageGpu({ timestamps: import.meta.env.DEV && pageFlags().gpuTime }), kit: BattleKit = { gpu, makeView, limits, viewDrawsAir, audio };
  // From the sand table, every battle on this page: BALANCE fresh, the mission laid over it, the battle run from the
  // dive's hand-over (src/game/stage.ts).
  const play = beginPlay(BALANCE, { gpu, sound: audio, fresh: () => freshTable(isLookMode), ...(prepareWorld ? { prepareWorld } : {}), run: (lay, from, world) => { freshBalance(isLookMode); return runBattle(kit, lay(), from, world.view); } });
  if (!play) return;
  // (A battle's page: the held title's bar following its load, src/ui/intro/introScreen.ts.)
  followBattleLoad();
  await runBattle(kit, play);
}

/** Runs one battle of `play` on the page, laid over BALANCE as it is now: from the dive's hand-over `from` when the
 * sand table hands one (its camera the opening's), else from the play's opening camera. Its every panel goes into one
 * host, its every listener on one signal, so `end()` leaves the page as it found it but for the world. Drawn on
 * `built`, the view its place's world made behind the table, where one is given (kept: the world frees it). */
async function runBattle(kit: BattleKit, play: Play, from?: Handover, built?: Promise<View>): Promise<BattleRun> {
  const { gpu, makeView, viewDrawsAir, audio } = kit;
  // The battle's layer over the whole view, the HUD off its edges until the dive has landed (src/game/battleSetup.ts).
  const { root, overlay } = battleLayers();
  const scope = new AbortController(), signal = scope.signal;
  // The mission's area (its chapter's), fetched alone: another chapter's costs nothing here.
  const area = await loadArea(play.place?.area);
  // The camera held over this mission's own patch (src/game/cameraBox.ts), not the page's first patch: a Lübeck
  // mission's camera held to Geisa's box left the map at the first pan.
  // and grown to take in where the mission's enemies come in, so the player can follow a column from its entry.
  const onPatch = play.place && kit.limits.box ? await limitsForPlace(kit.limits, play.place) : kit.limits;
  const limits = play.mission ? takingIn(onPatch, comingInAt(play.mission)) : onPatch;
  // The battle laid over the mission's area (src/game/battleSetup.ts): its routes, spots and buildings.
  // (Its laying done ahead in a worker since the mission was picked, where it was: src/game/layAhead.ts.)
  const battle = layBattle(BALANCE, area, play, laidAhead(BALANCE, area, play.place));
  /** What the page works out from the battle for the picture, the orders and the hook (src/game/battleMemos.ts). */
  const memos = createBattleMemos(battle, BALANCE, area);
  // The radio's watch over the mission's battle (src/game/radioEvents.ts): its calls heard as clips (src/audio/radioVoice.ts).
  const radioWatch = play.mission ? newRadioWatch(battle) : null;
  const ending = play.watch?.(battle);
  // (A frame let through between the battle made and its view's parts made, so the start is two short tasks, not one
  // long one: the frame it held on the RTX 3070 laptop, 2026-12-13.)
  await afterNextFrame();
  /** The look draws the position in the world (src/render/units/commandPost.ts): the overlay keeps only the chip at the
   * screen's edge for it out of view; `?ring=1` brings the old disc and ring back (to compare). */
  const positionInWorld = viewDrawsAir && !pageFlags().ring;
  /** The page values the battle's parts change (src/game/battleCtx.ts): the asset picked, the first at the start. */
  const ui: BattleUi = { picked: 0, stagedLoss: null, stagedStars: null, frames: 0 };
  const cardsOf = (): AssetSpec[] => cardsIn(battle), asset = (): AssetSpec => pickedAsset(ctx);
  const pickAsset = (k: number) => { pickIn(ctx, k); };
  audio.setGround((x, y) => area.heightAt(x, y));
  const canvas = gpu.canvas;
  // The stopwatch's and the unit shelf's models (src/game/battleSetup.ts); the watch handed to the
  // view for its overlay (?nowatch: a test switch for the measures, the watch left out of the picture).
  const { watchModel, shelfModel } = await loadBattleModels(gpu.renderer, BALANCE), hasWatch = !pageFlags().noWatch;
  // The view its place's world built behind the table (kept by the world: never freed here), else its own.
  const isOwnView = !built;
  const view = built ? await built : await makeView(area, canvas, { positions: positionsOf(BALANCE).map((p, k) => ({ id: k ? p.id ?? `p${k}` : POSITION_ID, x: p.x, y: p.y, radius: p.radius, hold: 1, inside: 0, isUnmarked: !!BALANCE.front })), ...(play.place ? { place: play.place } : {}), renderer: gpu.renderer, overlayParts: [...(hasWatch ? [watchModel.group] : [])] });
  // The opening camera: where the table's dive ended, else the mission's (src/game/opening.ts), else on the first
  // wave's entry toward the position.
  const camera: CameraState = from ? { ...from.camera, at: { ...from.camera.at } } : openingCamera(BALANCE, battle.routes, play.camera);
  // From the table's last frame to the battle's first, the only seam (FADE_S; the table frees its frame after it).
  if (from?.lastFrame) view.crossFade?.(from.lastFrame, FADE_S);
  // The dive landed (src/game/battleSetup.ts): the HUD arrives then.
  const landed = landedOf(view, !!from?.lastFrame, signal);
  const input = listenCamera(canvas, camera, limits, signal);
  const clock = newClock();
  /** The battle as its parts see it (src/game/battleCtx.ts). */
  const ctx: BattleCtx = { battle, table: BALANCE, area, view, clock, camera, gpu, ui };
  // (The stopwatch's host outside the battle's layers: they are masked by its outline, src/ui/stopwatch.ts, and its
  // presses must not be.)
  const status = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'hud' }));
  const ground = groundOf(view, area);
  // The columns' marks and the pass's "!" drawn in the world (src/ui/columnMarks.ts, threatSign.ts), the enemy's
  // silhouettes for the ghosts put in the marks' atlas once the faces are in.
  const columns = createColumnMarker(), sign = createThreatSign();
  void loadFaces().then(() => portraitsReady).then(() => loadPictures(sharedAtlas(), Object.fromEntries(Object.keys(BALANCE.types).flatMap(t => { const u = portraitOf(t); return u ? [[t, u]] : []; }))));
  // The orders: the player's press and drag on the map, wired to the battle (src/game/orderPanel.ts).
  const { orders, lastOrder } = createOrderPanel({ canvas, ground, view, battle, table: BALANCE, memos, clock, asset, frame: () => ui.frames, columns, signAt: () => sign.at(), signal });
  // The HUD, one list of panels (src/game/battleHud.ts HUD_PANELS): the unit shelf and its store, the
  // graphics and pause panels, the stopwatch and the feedback's motions. (A drag's Escape cancels the drag
  // before any panel hears it: the keys' order is src/ui/keymap.ts's, not the set-up order.)
  const hud0 = await mountPanels(HUD_PANELS, hudMount(ctx, { root, status, shelfModel, watchModel, hasWatch, clockStartS: clockStartOf(play.mission), audio, leave: play.leave, missionName: play.mission?.name ?? '', reset: resetProgress, cardsOf, pickAsset, signal }), signal);
  const { watch, stats, motions } = hud0.panels;
  window.addEventListener('resize', () => view.resize(innerWidth, innerHeight), { signal });
  // (The window as it is now: the view may have been built behind the sand table at another size, the window resized
  // since, and its cameras' aspects stale: the world stretched and the watch's card off its hit areas.)
  view.resize(innerWidth, innerHeight);
  /** This frame's marks (src/game/battleMarks.ts). */
  const drawMarks = marksDrawer(ctx, { ground, overlay, orders, columns, sign, watch, memos, frames: () => ui.frames, viewDrawsAir, positionInWorld, ...(play.mission?.objectives ? { objectives: play.mission.objectives } : {}), stagedObjectives: () => ui.stagedObjectives ?? null });
  /** This frame's snapshot for the picture and the audio (src/game/battleSnapshot.ts). */
  const snapshotOf = snapshotMaker(ctx, memos);
  // The test hook (window.__strike, src/game/strikeHook.ts): the checks' and the shot tools' reads and stagings.
  const hook = createStrikeHook(ctx, { memos, motions, watch, lastOrder, frames: () => ui.frames, objectives: play.mission?.objectives });
  window.__strike = hook;
  // The frame loop (src/game/battleLoop.ts): the rules stepped, the picture drawn and heard, the marks and the HUD; and
  // the battle's end, which leaves the page as it found it but for the world.
  return startLoop(ctx, {
    ending, orders, memos, keyPan: dt => input.keyPan(dt), stats, snapshotOf, drawMarks, hud: hud0, audio, landed, hook,
    radio: radioWatch && play.mission ? (mission => () => audio.radio(radioEvents(radioWatch, battle, BALANCE, mission), mission.id))(play.mission) : null,
    // (The profiling scene's stand-in player and camera path, src/game/profileDirector.ts: only `profile-1`.)
    director: play.mission?.profiling ? createProfileDirector(play.mission.profiling) : null,
    teardown: () => { scope.abort(); root.remove(); status.remove(); if (isOwnView) view.dispose(); },
  });
}

