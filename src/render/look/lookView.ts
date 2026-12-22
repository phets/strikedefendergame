/**
 * The game drawn on the look (a video game): `createLookView(area, canvas)` gives the game's View (src/render/view.ts)
 * over the look's scene (lookScene.ts: the patch and the area round it, its woods, village and near ground, under the
 * day's light), and the game's page (src/lookMain.ts) draws every frame through it.
 *
 * - **The battle's layers** (view/battleLayers.ts): the units, their marks, fire and smoke, the explosions, the
 *   aircraft and what flies, the posts, the bridges and the houses' damage, updated in one list's order each frame.
 * - **The camera** (view/cameraRig.ts): placed by the game's camera state over the drawn ground; picking, projecting
 *   and metres a pixel by the frame on the screen.
 * - **The picture**: the day's post chain (postChain.ts) into a target of its own, laid onto the canvas with the cross-
 *   fade from the sand table over it (view/crossFade.ts); the picture settings' rungs (core/quality.ts) put in live.
 * - **Built behind the sand table** (the one-page plan): the renderer's settings swapped round the view's own work
 *   (view/rendererSettings.ts), the scene built a slice a frame, its shaders warmed off the screen
 *   (view/drawOffScreen.ts, core/warmUp.ts).
 *
 * Rendering decides nothing: the rules' x and y are drawn as they are; only heights come from the drawn ground.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { TableWorld } from '../core/tableWorld';
import { tableWarmOf } from '../core/tableWarm';
import type { Area } from '../../area/area';
import type { PickHandlers, PositionPose, Snapshot, View } from '../view';
import { ktx2Loader } from '../core/ktx2';
import type { Place } from '../core/patchFiles';
import { createLookScene } from './lookScene';
import { createQualityHolder, RUNGS, type Rung } from '../core/quality';
import { groundDrawnOf } from '../ground/nearFar';
import { loadGraphics, postKey } from '../core/graphicsSettings';
import { likelyRungs, shaderKey } from '../core/presetWarm';
import { createPassTimer, type PassTimes } from './passTimes';
import { createShadowWatch } from '../core/shadowWatch';
import { setSunShadows } from './daylight';
import { ROOMS_ON } from '../houses/windowRooms';
import { storageInstances } from './storageInstances';
import { steadyShadowKeys } from '../core/steadyCasters';
import { attributesInSlices, boundInSlices, nextFrame, uploadInSlices, warmInSlices, warmShown, type Sent } from '../core/warmUp';
import { untilDrawable, type ReadyProbe } from '../core/drawReady';
import { disposeScene } from '../disposeScene';
import { createFrameSlicer } from '../../game/worldBuild';
import { keepBuilt } from '../core/keepBuilt';
import { collectingPipelines, gpuIdle, keepPipelines, nextNodeFrame, notingUnready, skipEmptyInstances } from '../core/rendererInternals';
import { rendererSettings } from './view/rendererSettings';
import { createCrossFade } from './view/crossFade';
import { createBattleCameraRig } from './view/cameraRig';
import { drawOffScreen, offScreenTarget } from './view/drawOffScreen';
import { createBattleLayers } from './view/battleLayers';
import { textFlag } from '../core/flags';
import { holdOne } from '../core/stillMatrices';
import { createProjectorLamp } from './projectorLamp';
import { isProjectorLit } from '../../ui/projectorLight';
import { isStarting, START_SLICE_MS } from '../../game/startup';

/** The picture's mood: how long the pause takes to settle in or lift, s; how long a hit's red takes to fade to a
 * third, s; how long the hold must have stood still for its next drop to be a new hit, s. */
const MOOD = { easeS: 0.25, hitFadeS: 0.45, beatS: 1.2 } as const;

/** A frame slower than this, ms, after the first, is logged (window.__look.slow). */
const SLOW_FRAME_MS = 50;

/** The drawn frames' log, when a measure asks for it (tools/busyMinute.mjs sets `window.__frameLog` to an array): each
 * drawn frame's time since the last one, ms, the game time it showed, s, and when it was done (performance.now), in
 * threes. */
const frameLog = () => (globalThis as { __frameLog?: number[] }).__frameLog;

/** A small extra view (a picture-in-picture: a second camera on a subject, drawn into a texture the page frames):
 * draws the scene from `camera` into `target` and returns its GPU time, ms (null where timestamps are missing). */
type Inset = (camera: THREE.Camera, target: THREE.RenderTarget) => Promise<number | null>;

/** Where the pictures drawn while the look loads are seen from: over the patch's middle (Geisa), m and rad, near the
 * game's own opening view. */
const LOADING = { x: 900, y: -4376, z: 300, az: (20 * Math.PI) / 180, el: 0.75, dist: 1500 } as const;

/** How a look view is made: timed (the trial page), its positions, its place, the page's renderer (src/game/gpu.ts);
 * `behind`, built behind another screen (the sand table): nothing drawn on the canvas
 * while it builds, its shaders built off the screen a slice a frame (warmUp.ts warmInSlices); `signal` stops it. */
interface LookViewOptions { timestamps?: boolean; positions?: readonly PositionPose[]; place?: Place; renderer?: THREE.WebGPURenderer; behind?: boolean; signal?: AbortSignal; onProgress?: (share: number) => void; overlayParts?: readonly THREE.Object3D[]; warmDraws?: readonly (() => void)[]; later?: Promise<LaterParts> }

/** Overlay parts and warm draws still loading when the view's build starts (the unit shelf, its pipelines compiled
 * on the GPU's side meanwhile): waited for once the scene is built, before the warm-up, which draws them as the rest. */
interface LaterParts { overlayParts: readonly THREE.Object3D[]; warmDraws: readonly (() => void)[] }

/** The share of the warm-up's progress its slices reach; the rest is the readiness check's (core/drawReady.ts), so the
 * world's last tick lands only when the battle's frame is whole. */
const READY_SHORT = 0.98;
/** The share of a world's preparation the building takes (the rest is the warm-up's), for its progress. */
const BUILT_SHARE = 0.5;
/** Where the build stands as each of lookScene's stages is reached, a share of the build's time (the 5080 at rungs 0
 * and 5: ground 1 s, trees 4.5 to 5.4, far 4.9 to 5.6, houses 7.2 to 7.5 of 7.3 to 7.8 s), for the table's progress. */
const BUILD_MARKS: readonly { name: string; at: number }[] = [{ name: 'ground', at: 0.12 }, { name: 'trees', at: 0.6 }, { name: 'far', at: 0.66 }, { name: 'houses', at: 0.95 }];
/** The share a slice of the build adds between two marks (a few hundred slices a build). */
const BUILD_CREEP = 0.003;

/** The game's View with what the look adds: the picture-in-picture, the GPU's times, the world as the sand table's
 * model, the woods' stand-in check. */
type LookView = View & { inset: Inset; gpuMs(): number | null; gpuPasses(): PassTimes; waitGpu(): Promise<void>; table: TableWorld; standInsUpright(): Promise<{ upright: number; flipped: number }[]> };

/** The look's view of the game over `area`, drawing into `canvas` (src/lookMain.ts, the game's page): the look's scene
 * (lookScene.ts) with the battle's layers over it (view/battleLayers.ts), its shaders built before it is handed back
 * (behind another screen, a slice a frame: `options.behind`). */
export async function createLookView(area: Area, canvas: HTMLCanvasElement, options: LookViewOptions = {}): Promise<LookView> {
  const isBehind = !!options.behind, signal = options.signal;
  // No MSAA: the day's post chain antialiases (TRAA) and its ambient occlusion reads the depth.
  // (GPU timestamps only where they are measured, the trial page: on some integrated chips' drivers they cost.)
  // (The page's renderer when it hands one, src/game/gpu.ts: kept when the view is freed.)
  const isOwn = !options.renderer;
  const renderer = options.renderer ?? new THREE.WebGPURenderer({ canvas, antialias: false, trackTimestamp: !!options.timestamps, powerPreference: 'high-performance' });
  // (Behind another screen the canvas's size is that screen's: a resize clears the canvas. The view sizes it on its
  // first frame, `isSizing`.)
  let isSizing = !isBehind;
  // (Behind another screen, the renderer's settings are that screen's too, the view's own put on only round its own
  // work: rendererSettings.ts.)
  const swap = rendererSettings(renderer, isBehind);
  if (isSizing) {
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, false);
  }
  renderer.toneMapping = THREE.AgXToneMapping;
  if (isOwn) await renderer.init();
  if (!(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) throw new Error('WebGPU is required');
  ktx2Loader(renderer);
  // The whole play area's trees (the patch's own, and stand-ins beyond it): the woods round the patch hide its edge.
  // While it loads, a picture of what is built so far at each stage, from over the patch (the game's camera is not yet
  // made); the stages' times kept for the measure (tools/look/firstFrame.mjs).
  const t0 = performance.now(), report = ((window as unknown as { __look?: Record<string, unknown> }).__look ??= {}), stages: Record<string, number> = {};
  report.stages = stages;
  const stage = async (name: string, _built: THREE.Scene, camera: THREE.PerspectiveCamera, draw: () => Promise<void>) => {
    stages[name] = Math.round(performance.now() - t0);
    const k = BUILD_MARKS.findIndex(m => m.name === name);
    if (k >= 0) { built = Math.max(built, BUILD_MARKS[k]!.at); nextMark = BUILD_MARKS[k + 1]?.at ?? 1; progress(BUILT_SHARE * 0.8 * built); }
    camera.aspect = (canvas.clientWidth || innerWidth) / Math.max(1, canvas.clientHeight || innerHeight);
    camera.updateProjectionMatrix();
    camera.position.set(LOADING.x - Math.sin(LOADING.az) * LOADING.dist * Math.cos(LOADING.el), LOADING.z + Math.sin(LOADING.el) * LOADING.dist, -(LOADING.y - Math.cos(LOADING.az) * LOADING.dist * Math.cos(LOADING.el)));
    camera.lookAt(LOADING.x, LOADING.z, -LOADING.y);
    camera.updateMatrixWorld();
    signal?.throwIfAborted();
    // (Behind another screen nothing is drawn: the canvas is that screen's.)
    if (!isBehind) await draw();
    report.firstPicture ??= Math.round(performance.now() - t0);
  };
  // The settings the player chose (graphicsSettings.ts: kept in this browser, the full look on a fresh install), or the
  // preset ?rung=N holds for the checks; `rungOf(-1)` is them, `rungOf(k)` preset k.
  const heldRung = textFlag('rung'), startSettings: Rung = heldRung !== null ? RUNGS[Math.max(0, Math.min(RUNGS.length - 1, Number(heldRung) || 0))]! : loadGraphics().rung;
  const rungOf = (k: number): Rung => (k < 0 ? startSettings : RUNGS[k]!);
  // Behind another screen the scene is built a slice a frame (src/game/worldBuild.ts createFrameSlicer); whole while the
  // page is starting, behind the splash (src/game/startup.ts).
  const slicer = isBehind ? createFrameSlicer(signal ?? new AbortController().signal, isStarting() ? START_SLICE_MS : undefined) : null;
  const progress = options.onProgress ?? (() => {});
  // (The build's share done: each stage's mark, and between marks a creep a slice of the build, short of the next.)
  let built = 0, nextMark = BUILD_MARKS[0]!.at;
  const creep = () => { const was = built; built = Math.min(nextMark - 0.01, built + BUILD_CREEP); if (built > was) progress(BUILT_SHARE * 0.8 * built); };
  // (Behind: the host's settings back while the build waits for the next frame, the view's own while it works.)
  const step = slicer ? async () => { try { await swap.asHost(() => slicer.step()); } finally { creep(); } } : null;
  const look = await createLookScene(renderer, { fields: true, edges: true, day: true, area: true, near: true, houses: true, far: true, stage, bakeEarly: groundDrawnOf(startSettings) !== 'full', ...(options.place ? { place: options.place } : {}), ...(step ? { step } : {}) });
  // (Built: the view's settings kept for its own work, the host's back on the renderer.)
  swap.built();
  progress(BUILT_SHARE * 0.8);
  // What the game stands over the world (the stopwatch), in the overlay before the warm-up: drawn by it in the real
  // chain, its pipelines and textures made before play.
  // (And those still loading when the build started (options.later): their wait was the world's build's, 13 s behind
  // the table on the 3070, the shelf's compile 25 s with the main thread idle.)
  // (Its wait shown moving, for the loading screen's fill: towards BUILT_SHARE by time, some 10 s of it on the 3070.)
  const waitFrom = performance.now(), waitTick = setInterval(() => progress(BUILT_SHARE * (0.8 + 0.15 * (1 - Math.exp(-(performance.now() - waitFrom) / 6000)))), 250);
  const later = options.later ? await options.later.finally(() => clearInterval(waitTick)) : (clearInterval(waitTick), null);
  for (const o of [...(options.overlayParts ?? []), ...(later?.overlayParts ?? [])]) look.overlay.scene.add(o);
  stages.scene = Math.round(performance.now() - t0);
  signal?.throwIfAborted();
  const { scene, camera: camera, patch } = look;
  // What the page stands in the world (View.props): the projector's dust.
  const props = new THREE.Group(); props.name = 'page props'; scene.add(props);
  const inPatch = (x: number, y: number) => x >= patch.box.x0 && y >= patch.box.y0 && x <= patch.box.x0 + patch.box.w && y <= patch.box.y0 + patch.box.h;
  /** The drawn ground's height: the patch's surface on it, the area's grid round it. */
  // (The drawn ground, and over a pontoon bridge its deck: what crosses rides on it, pontoons.ts.)
  const drawnGroundAt = (x: number, y: number) => (inPatch(x, y) ? look.surfaceAt(x, y) : area.heightAt(x, y));
  let deckAt: (x: number, y: number) => number | null = () => null;
  const heightAt = (x: number, y: number) => deckAt(x, y) ?? drawnGroundAt(x, y);
  // The marks' ground (their faint test under trees and roofs), a slice a frame behind another screen.
  if (look.marks) await look.marks.layer.setGround(heightAt, step ?? undefined);
  // The battle's layers over the world, in the order a frame updates them (battleLayers.ts).
  let picks: PickHandlers | null = null;
  const layers = await createBattleLayers({
    renderer, canvas, area, look, camera, heightAt, groundAt: drawnGroundAt, positions: options.positions ?? [], report,
    setDeckAt: d => { deckAt = d; },
    mark: name => { stages[name] = Math.round(performance.now() - t0); },
    checkAborted: () => signal?.throwIfAborted(),
    gpuMs: () => lastGpu,
    picks: () => picks,
    // (The shake by the view's height, 720 p its measure; the punch a zoom of up to 2 %.)
    shake: (shakePx, punch, s) => { rig.shake(shakePx * rig.viewH / 720, s.camera); camera.zoom = 1 + 0.02 * punch; camera.updateProjectionMatrix(); },
  });
  const { boom, blobs, still, bench } = layers;
  // The projector's light (the OPTIONS' LIGHTING: src/ui/projectorLight.ts), over the patch until the table hands its map's cut.
  const projector = createProjectorLamp(scene, look.sun, still, { x0: patch.box.x0, y0: patch.box.y0, x1: patch.box.x0 + patch.box.w, y1: patch.box.y0 + patch.box.h });
  /** The battle's layers that keep what they saw by id and time, started again (a new battle on this world: its clock
   * back at 0, the same ids again; a restart after a strike drew the last battle's contrail as a white tube). */
  const restartLayers = () => { for (const l of layers.list) l.restart?.(); };
  /** The picture's mood (postChain.ts dayPost): paused, easing in and out over MOOD.easeS s; hit, one beat fading over
   * MOOD.hitFadeS s when the held position is hit: an enemy more inside it, or its hold dropping again after MOOD.beatS s
   * without a drop (not a beat on every frame of its draining). */
  const mood = { paused: 0, hit: 0, hold: NaN, inside: 0, at: 0, droppedAt: -1e9 };
  const setMood = (s: Snapshot, now: number) => {
    const dtS = mood.at ? Math.min(0.25, (now - mood.at) / 1000) : 0, hold = s.positions?.[0]?.hold ?? NaN, inside = s.positions?.[0]?.inside ?? 0;
    mood.at = now;
    mood.paused += Math.sign((s.clock.isPaused ? 1 : 0) - mood.paused) * Math.min(Math.abs((s.clock.isPaused ? 1 : 0) - mood.paused), dtS / MOOD.easeS);
    const isDropping = hold < mood.hold - 1e-6, isHit = inside > mood.inside || (isDropping && now - mood.droppedAt > MOOD.beatS * 1000);
    mood.hit = isHit ? 1 : mood.hit * Math.exp(-dtS / MOOD.hitFadeS);
    if (isDropping) mood.droppedAt = now;
    mood.hold = hold;
    mood.inside = inside;
    look.post?.setMood(mood.paused, mood.hit, document.documentElement.dataset.style === 'console' ? 1 : 0, boom.dip());
  };
  // (A hit for the pictures: window.__look.hit() as if the position had just taken damage.)
  report.hit = () => { mood.hit = 1; };
  // (Whether a place is in the woods, for the scorch's pictures: window.__look.isWoods(x, y).)
  report.isWoods = (x: number, y: number) => look.scorch?.isWoods(x, y) ?? false;
  // The camera, its shake and the picture's measures (cameraRig.ts).
  const rig = createBattleCameraRig(canvas, camera, heightAt), metresPerPx = rig.metresPerPx;
  /** The frame the layers are handed (one object, its snapshot set each frame). */
  const frame: { s: Snapshot; readonly camera: THREE.PerspectiveCamera; readonly metresPerPx: typeof metresPerPx; readonly bus: typeof layers.bus } = { s: null as unknown as Snapshot, camera, metresPerPx, bus: layers.bus };
  let drawn = 0;
  const keyed = new WeakSet<THREE.Material>();
  /** Whether the shadow maps stand this frame (nothing moved): G4. */
  const stillShadows = createShadowWatch(scene, camera, look.sun);
  let isInFlight = false, lastGpu: number | null = null, lastPasses: PassTimes = {};
  /** Whether the picture is held until a frame draws everything (draw): from the start, and again at each change of its
   * settings (applyRung: the graphics panel, its pause), until a whole frame is drawn; never otherwise in live play (a
   * draw passed over then is drawn when its pipeline is made, the picture never frozen for it). */
  let isHeld = true;
  /** The GPU's time per pass (passTimes.ts), named only while timestamps are tracked. */
  const passes = createPassTimer(renderer);
  if ((renderer.backend as unknown as { trackTimestamp?: boolean }).trackTimestamp) passes.install();
  /** The GPU's time for the frames drawn, read back without holding the next frame: the read-back waits for the GPU to
   * finish and for its result to map, after the next display refresh, so a frame that waited for it would skip one.
   * One read-back at a time (three's pool hands a second caller the pending one); the queries of the frames
   * drawn meanwhile wait for the next, which gives the latest frame's time. */
  const readGpu = () => { void renderer.resolveTimestampsAsync('render').then(ms => { if (typeof ms === 'number') { lastGpu = ms; lastPasses = passes.times() ?? lastPasses; } }); };
  // The battle's picture onto the canvas, and the cross-fade from the sand table over it (crossFade.ts).
  const fader = createCrossFade(renderer, report);

  // The adapter, reported (the start is the full look on every machine).
  const info = (renderer.backend as unknown as { device?: { adapterInfo?: { vendor?: string; architecture?: string; description?: string; isFallbackAdapter?: boolean } } }).device?.adapterInfo;
  report.adapter = info ? `${info.vendor ?? ''} ${info.architecture ?? ''} ${info.description ?? ''}`.trim() : null;
  // The picture's settings (quality.ts): the rung held put into the picture; ?rung=N holds rung N.
  let lastConfig = '';
  /** The post chain set for rung `r` (made again only when it changes). */
  const setPost = (r: Rung) => {
    const config = `${r.ao} ${r.traa} ${r.sharpen} ${r.fxaa}`;
    if (config !== lastConfig) { lastConfig = config; look.post?.configure({ ao: r.ao, traa: r.traa, sharpen: r.sharpen, fxaa: r.fxaa }); }
  };
  /** The rung last put into the picture (warmMore puts it back after each of its slices). */
  let applied: { r: Rung; scale: number; index: number } | null = null;
  // (`isWarm`: a rung put on for a warm-up slice and taken off again in the same task (warmMore): the canvas's size,
  // the post chain (set once a rung) and the woods' bands (chosen for the table's camera) left as they are.)
  const FULL_SIZE_MARKS = textFlag('marksFull') !== '0';
  const applyRung = (r: Rung, scale: number, index: number, isWarm = false) => {
    // (Held only at a change of the settings themselves: a resize puts the same back and never holds live play.)
    if (!isWarm) { if (applied?.r !== r || applied.scale !== scale) isHeld = true; applied = { r, scale, index }; }
    // (A pipeline does not depend on the picture's size: the warm-up behind another screen leaves the canvas alone.)
    if (isSizing && !isWarm) {
      // (On a plain rung (no TRAA, no occlusion, no FXAA: each of those sized to the canvas) the canvas at its full size
      // and the scene's picture drawn at the rung's scale: the last pass scales it up and draws the marks and the overlay
      // at the screen's own pixels (else the watch and the marks soft on the laptop); ?marksFull=0 keeps the canvas at the
      // rung's scale, the fallback if a laptop's last pass costs too much at full size.)
      const base = r.hiDpi ? window.devicePixelRatio : Math.min(1, window.devicePixelRatio), isPlain = !r.traa && !r.ao && !r.fxaa && !!look.marks && FULL_SIZE_MARKS;
      look.post?.setScale(isPlain ? scale : 1);
      renderer.setPixelRatio(isPlain ? base : base * scale);
      renderer.setSize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight, false);
      rig.measure();
    }
    if (!isWarm) setPost(r);
    // (The sun keeps casting; its shadows shown or not without a shader built again: daylight.ts setSunShadows.)
    look.sun.castShadow = true;
    setSunShadows(look.sun, r.shadows);
    // (What moves out of the map drawn once, before it is drawn.)
    // (The battle's layers' own settings: battleLayers.ts.)
    for (const l of layers.list) l.setQuality?.(r);
    still.setOn(r.staticShadows);
    if (look.near) look.near.mesh.visible = r.grass;
    if (!isWarm) look.woods?.setQuality({ budget: r.trees, standInShadows: r.standInShadows, standInsOnly: r.standInsOnly });
    for (const o of [...(look.parts.wallfoot ?? []), ...(look.parts.hedges ?? [])]) o.visible = r.pieces;
    ROOMS_ON.value = r.rooms ? 1 : 0;
    look.setGround(groundDrawnOf(r), r.liteHouses);
    if (!isWarm) report.rung = index;
  };
  const firstRung = heldRung !== null ? Math.max(0, Math.min(RUNGS.length - 1, Number(heldRung) || 0)) : -1;
  // (The ground's bake made before the first rung draws with it, plain or far: its pipeline built in the background, not
  // in a frame.)
  if (groundDrawnOf(rungOf(firstRung)) !== 'full') await look.prepareBake();
  const settings = createQualityHolder(applyRung, firstRung < 0 ? startSettings : firstRung);
  /** The latest settings asked for while others are being warmed (only the last is put in). */
  let wanted: Rung | null = null, isWarming = false;
  /** The settings whose shaders are built (presetWarm.ts shaderKey): the start's, then warmMore's and warmLive's. */
  const warmed = new Set<string>();
  /** Settings `r` put into the picture live (the graphics panel), their shaders built first where they are not yet
   * (presetWarm.ts: the likely ones are built behind the sand table, warmMore): a slice of the scene a frame drawn off
   * the screen with them on and put back in the same task (warmLive), the picture drawn meanwhile with the settings it
   * had; then put in. (Drawn whole in one frame, three built every lit material's shader at once on the main thread: the
   * picture froze 2 to 9 s at a preset's first press on the 5080, 6 s on the laptop.) The ground's bake made first where
   * it is asked for (the plain ground, or the full ground's far). */
  const setWarmed = async (r: Rung): Promise<void> => {
    wanted = r;
    // (A warm-up aside in play (warmAside) waited for when it builds these very settings, stopped when it builds others.)
    if (aside) { if (aside.key !== shaderKey(r)) aside.stop.abort(); await aside.done; }
    if (isWarming) { await waitWarmed(); return; }
    isWarming = true;
    try {
      while (wanted) {
        const next: Rung = wanted;
        wanted = null;
        if (groundDrawnOf(next) !== 'full') await look.prepareBake();
        if (!warmed.has(shaderKey(next))) await warmLive(next);
        // (And none of its frame left to make: a pipeline the warm-up's slices missed (the post chain's set for the
        // whole frame) made now, while the picture keeps the settings it has.)
        report.readyLive = await untilWhole(next);
        settings.set(next);
      }
    } finally { isWarming = false; for (const done of warmedWaiters.splice(0)) done(); }
  };
  /** Settings `r`'s shaders built a slice a frame (warmUp.ts warmShown) while the picture keeps drawing with the
   * settings it has: each slice drawn off the screen through the battle's chain with `r` on, its pipelines made by the
   * GPU's compiler in the background (createRenderPipelineAsync, as warmMore does), the settings put back in the same
   * task. Stopped by `signal`. */
  const warmLive = async (r: Rung, signal = new AbortController().signal): Promise<void> => {
    const cur = applied;
    if (!cur) return;
    const target = offScreenTarget(renderer), t = performance.now();
    const offScreenNow = (): Promise<unknown> => {
      const promises: Promise<unknown>[] = [];
      // (In a node frame of its own: the battle's frame has drawn its passes in this one, and three draws a pass once a
      // node frame, so the slice's draw was passed over and the next frame built and uploaded all it skipped at once.)
      nextNodeFrame(renderer);
      drawOffScreen(renderer, target, promises, () => { void look.renderAsIs(); });
      return Promise.all(promises).catch(() => undefined);
    };
    try {
      report[`warmLive ${r.name ?? postKey(r)}`] = await warmShown(scene, offScreenNow, signal, {
        enter: () => { setPost(r); applyRung(r, r.scale, -1, true); },
        leave: () => { setPost(cur.r); applyRung(cur.r, cur.scale, cur.index, true); },
      }, { overDraw: true });
      stages[`warmLive ${r.name ?? postKey(r)}`] = Math.round(performance.now() - t);
      warmed.add(shaderKey(r));
    } finally { target.dispose(); }
  };
  /** One test frame of the readiness check (core/drawReady.ts): the battle's frame drawn as it stands into its own target
   * (never the canvas), through its whole chain, in a node frame of its own; with settings `r` put on for it and taken
   * off again in the same task (null: the settings in use), and behind another screen with the view's own renderer
   * settings round it. */
  const probeWith = (r: Rung | null): ReadyProbe => (made, skipped) => {
    const cur = r ? applied : null, own = swap.mine(), theirs = own ? swap.now() : null;
    if (own) swap.put(own);
    if (r && cur) { setPost(r); applyRung(r, r.scale, -1, true); }
    try {
      nextNodeFrame(renderer);
      notingUnready(renderer, skipped, () => drawOffScreen(renderer, fader.battleTarget(), made, () => { void look.renderAsIs(); }));
    } finally {
      if (r && cur) { setPost(cur.r); applyRung(cur.r, cur.scale, cur.index, true); }
      if (theirs) swap.put(theirs);
    }
  };
  /** Settles once a frame of the battle with settings `r` (null: those in use) draws everything: every pipeline it lacks
   * made by the GPU's compiler and waited for (core/drawReady.ts), the picture drawn meanwhile as it was. */
  const untilWhole = (r: Rung | null, signal?: AbortSignal) => untilDrawable(probeWith(r), nextFrame, signal);
  /** The warm-up aside in play (warmAside): the settings it builds, its stop, its end (never rejects); null when none. */
  let aside: { key: string; stop: AbortController; done: Promise<void> } | null = null;
  /** The settings put in (applied) whose other sun the aside last took up. */
  let asideFor: { r: Rung } | null = null;
  /** Settings `r`'s shaders built in the battle's pause, a slice a frame behind the picture (warmLive), nothing put in:
   * the materials in use with the other sun, so a press of SHADOWS ONCE (in the graphics panel, which pauses) finds them
   * built (in the strike video game; the try-out link built the start's behind its loading screen, 25.6 s of the
   * laptop's ~60 s cold load, for a press most never make). Only paused: in play its slices' new materials held frames
   * up to 123 ms on the 5080. Left when the settings are built already, a warm-up runs, or the world is on the table;
   * stopped by the clock running again (built again from where three's caches stand at the next pause), a press of
   * other settings (setWarmed), the world put on the table, or the view freed. */
  const warmAside = (r: Rung): void => {
    const key = shaderKey(r);
    if (aside || isWarming || isOnTable || warmed.has(key)) return;
    const stop = new AbortController(), t = performance.now();
    const done = warmLive(r, stop.signal).then(() => { stages[`warmAside ${r.name ?? postKey(r)}${r.staticShadows ? ' once' : ''}`] = Math.round(performance.now() - t); }, (e: unknown) => { asideFor = null; if (!stop.signal.aborted) console.warn('warmAside', e); }).finally(() => { if (aside?.stop === stop) aside = null; });
    aside = { key, stop, done };
  };
  /** The warm-up aside kept to the battle's pauses (draw: each whole frame): the settings in use with the other sun
   * (SHADOWS ONCE the other way) begun while the clock stands, stopped as it runs again. On both paths: behind the table
   * warmMore builds the start's first, but a START pressed before it is done leaves it. */
  const asideIn = (isPaused: boolean) => {
    if (!isPaused) { aside?.stop.abort(); return; }
    // (Asked once for each settings put in: nothing made in a paused frame once they are built.)
    if (aside || !applied || asideFor === applied) return;
    const r = applied.r;
    asideFor = applied;
    warmAside({ ...r, staticShadows: !r.staticShadows });
  };
  /** Those waiting for the settings asked for to be in. */
  const warmedWaiters: (() => void)[] = [];
  const waitWarmed = () => new Promise<void>(done => warmedWaiters.push(done));
  let lastFrameAt = 0, drawnAt = 0;
  /** The canvas's size (CSS px) and the device's pixel ratio the picture was last fitted to (draw: -1 to fit again). */
  const fitted = { w: -1, h: -1, ratio: 0 };
  // The slow frames after the first: each over SLOW_FRAME_MS ms, with the battle's time it was drawn at; the look smoke
  // fails on any over its limit.
  const slow: { ms: number; at: number }[] = [];
  report.slow = slow;
  // ?hide=a,b: the scene's parts hidden (a measure of what each costs; not for play).
  for (const name of (textFlag('hide') ?? '').split(',').filter(Boolean)) for (const o of look.parts[name] ?? []) o.visible = false;
  stages.view = Math.round(performance.now() - t0);
  // The world as the sand table's model (tableWorld.ts): what the table draws of it, and how.
  let tableFog: THREE.Fog | THREE.FogExp2 | null = null, tableFogNode: unknown = null, wasStill = false;
  // (Cut to the patch's square while on the table: the far ground, the woods and the houses round it are the relief's.)
  // (The scene's things under one clipping group from the view's making, its planes wide open in the battle and set to
  // the table's cut there: only the planes' numbers change between the two. Moved under it for the table and out again,
  // three built every material again for the battle's first frames.)
  const OPEN = 1e9, cutPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), OPEN), new THREE.Plane(new THREE.Vector3(-1, 0, 0), OPEN), new THREE.Plane(new THREE.Vector3(0, 0, 1), OPEN), new THREE.Plane(new THREE.Vector3(0, 0, -1), OPEN)];
  const cut = new THREE.ClippingGroup();
  // (The scene and its clipping group never move: held still, so three's matrix walk, on every render call, forces no
  // matrix under them again and passes over what is held still there: core/stillMatrices.ts.)
  holdOne(scene);
  holdOne(cut);
  const tableHid: THREE.Object3D[] = [];
  /** The table's cut while on the table (warmMore puts the world back on it after each slice); null in the battle. */
  let onTableCut: { x0: number; y0: number; x1: number; y1: number } | undefined | null = null;
  /** Whether the world is on the table now (setOnTable's last). */
  let isOnTable = false;
  cut.clippingPlanes = cutPlanes;
  const gather = () => { for (const o of [...scene.children]) if (o !== cut && !(o as THREE.Light).isLight) cut.add(o); scene.add(cut); };
  const table: TableWorld = {
    scene,
    box: patch.box,
    reach: look.reach,
    setOnTable(on, box) {
      // (Once each way: a second setOnTable(true) without a false between saved the table's own state (no fog, the
      // static sun on, nothing hidden) as the battle's, and the battle after "again" came back with its sky and the
      // ground beyond the far ground still hidden (a white sky, the terrain ending in a straight cut). Asked again, only
      // the cut is moved.)
      const fogged = scene as unknown as { fogNode: unknown };
      onTableCut = on ? box : null;
      // (A warm-up aside in play stopped: the table draws the world, and the battle after it sets one again.)
      if (on) aside?.stop.abort();
      // (The table's world lit as it always is; the beam laid over the map's cut it is laid into.)
      if (on) { projector.toDay(); if (box) projector.setCut(box, heightAt((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2)); }
      if (on === isOnTable) {
        if (on) { const b = box ?? { x0: patch.box.x0, y0: patch.box.y0, x1: patch.box.x0 + patch.box.w, y1: patch.box.y0 + patch.box.h }; cutPlanes[0]!.constant = -b.x0; cutPlanes[1]!.constant = b.x1; cutPlanes[2]!.constant = b.y1; cutPlanes[3]!.constant = -b.y0; }
        return;
      }
      isOnTable = on;
      // (Taken by the table: the canvas and the renderer's settings the table's until the battle's next frame takes them
      // back.)
      if (on && swap.hasTaken()) isSizing = false;
      if (on) {
        tableFog = scene.fog; scene.fog = null; tableFogNode = fogged.fogNode; fogged.fogNode = null; wasStill = still.isOn(); still.setOn(true);
        const b = box ?? { x0: patch.box.x0, y0: patch.box.y0, x1: patch.box.x0 + patch.box.w, y1: patch.box.y0 + patch.box.h };
        cutPlanes[0]!.constant = -b.x0; cutPlanes[1]!.constant = b.x1; cutPlanes[2]!.constant = b.y1; cutPlanes[3]!.constant = -b.y0;
        // (Anything added to the scene since, under the planes too.)
        gather();
        // (The battle's own lights (the fires) left out on the table: what three builds for each object is keyed to the
        // lights it is drawn with, and the fires a battle left lit made the table build every material of the world
        // again on the way back, a frame of 0.8 to 1.9 s.)
        tableHid.length = 0;
        scene.traverse(o => { const l = o as THREE.Light; if (l.isLight && l.visible && l !== look.sun && l !== still.light && !(l as THREE.HemisphereLight).isHemisphereLight) { l.visible = false; tableHid.push(l); } });
        // (Only the world itself on the table: its ground, woods and houses (lookScene's parts). The battle's things (its
        // units and their markers, the posts, the smoke, fires and debris) left out: made again each battle, the table
        // built them all at once the frame the world came back, 0.7 to 0.9 s each way back.)
        const keep = new Set<THREE.Object3D>([look.ground, ...Object.values(look.parts).flat()]);
        for (const o of [...cut.children, ...scene.children]) if (o !== cut && !(o as THREE.Light).isLight && !keep.has(o) && o.visible) { o.visible = false; tableHid.push(o); }
      } else {
        scene.fog = tableFog; fogged.fogNode = tableFogNode; still.setOn(wasStill);
        for (const l of tableHid) l.visible = true;
        tableHid.length = 0;
        for (const q of cutPlanes) q.constant = OPEN;
      }
      if (look.near) look.near.mesh.visible = !on;
      blobs.setOn(on || wasStill);
    },
    update(camera) { look.prepareFor(camera); },
    shadowsAgain() { still.redraw(); },
    warmMore: signal => warmMore(signal),
    warmLater: signal => warmLater(signal),
  };
  const view: LookView = {
    table,
    ...(look.marks ? { marks: look.marks.layer } : {}),
    footprint: k => look.footprint?.(k) ?? null,
    /** Resolves once the GPU has done all the work sent so far (frame times measured with the GPU waited for). */
    waitGpu: () => gpuIdle(renderer),
    /** The last frame's GPU time, ms (its passes' timestamps summed). */
    gpuMs: () => lastGpu,
    /** The last frame's GPU time per pass, ms (passTimes.ts: shadows, world, ao, reflections, traa, post, screen). */
    gpuPasses: () => lastPasses,
    graphics: {
      set: r => setWarmed(r),
      get: () => settings.state().settings,
      frameStats: () => ({ draws: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles, gpuMs: lastGpu, cpuMs: settings.state().ms }),
    },
    /** Each tree variant's stand-in against its tree (forest.ts standInsUpright: the check's). */
    standInsUpright: () => look.woods?.standInsUpright() ?? Promise.resolve([]),
    backend: 'webgpu',
    overlay: look.overlay,
    props,
    listen(on) { picks = on; },
    restartTiming() { lastFrameAt = 0; settings.restart(); restartLayers(); },
    isWhole: () => stages.firstFrame !== undefined && !isHeld,
    draw(s0: Snapshot) {
      const s = bench ? bench.snapshot(s0) : s0;
      // (A view built behind another screen takes the canvas on its first frame: its size and pixel ratio, its rung's.)
      // (And again on the first frame back from the sand table ("again", or the next mission on the place): the table set
      // the renderer for itself (its rung's size, its shadows and exposure), and the battle drawn with them on a laptop
      // rung was the wrong size and built every material again.)
      // (The world taken back from the table too, whatever the table did: the battle never draws with the table's cut,
      // its hidden sky and ground, or its static sun.)
      if (!isSizing) { isSizing = true; if (isOnTable) table.setOnTable(false); swap.take(); fitted.w = -1; }
      // (The window's size read every frame, not trusted to a resize event: one during the table's dive or the hand-over
      // comes before the battle listens, and the picture would stay stretched at the old size.)
      const fitW = canvas.clientWidth || innerWidth, fitH = canvas.clientHeight || innerHeight;
      if (fitW !== fitted.w || fitH !== fitted.h || devicePixelRatio !== fitted.ratio) { Object.assign(fitted, { w: fitW, h: fitH, ratio: devicePixelRatio }); settings.reapply(); view.resize(fitW, fitH); report.fit = { w: fitW, h: fitH, aspect: camera.aspect }; }
      stages.firstDraw ??= Math.round(performance.now() - t0);
      // (Its clock gone back, whatever the route to it (the pause menu's restart, the result's "again", the table): the
      // layers started again too.)
      if (s.clock.time < drawnAt - 0.25) restartLayers();
      // One frame in flight at a time (the post chain renders asynchronously): a draw asked for meanwhile changes nothing,
      // neither the camera nor any layer, so a frame is drawn wholly with the camera and the snapshot it began with (the
      // owner at 3 fps: "the symbology lags the 3d view").
      if (isInFlight) return;
      // (The sun's cascades, made on its first draw, kept to the shadows' setting: setSunShadows does nothing when they are.)
      const held = settings.state().settings;
      setSunShadows(look.sun, held.shadows, stillShadows.isStill(held));
      projector.apply(isProjectorLit(), s.camera.at.x, s.camera.at.y, heightAt(s.camera.at.x, s.camera.at.y));
      rig.measure();
      // (Casters added since: the vehicles' and aircraft's models as they come.)
      if (++drawn % 120 === 0) steadyShadowKeys(scene, keyed);
      const now = performance.now();
      // The trees each band draws (the look smoke checks the woods are drawn).
      if (look.woods) report.trees = { ...look.woods.stats };
      rig.place(s.camera);
      drawnAt = s.clock.time;
      frame.s = s;
      for (const l of layers.list) l.update(frame);
      setMood(s, now);
      // (The layers' JavaScript this frame, ms, for the measure.)
      report.cpuMs = +(performance.now() - now).toFixed(2);
      stages.firstCpu ??= Math.round(performance.now() - now);
      isInFlight = true;
      // The camera this frame is drawn with: the one on the screen once it is shown (project, groundAt, metresPerPx).
      rig.sending();
      // (The draws counted over the frame's every pass, for the measures: window.__look.draws.)
      renderer.info.autoReset = false;
      renderer.info.reset();
      const submit = performance.now();
      // (The frames are timed finished, one to the next: a frame asked for while one is drawn is skipped, so the
      // draws' own pace is the screen's, not the picture's.)
      renderer.setRenderTarget(fader.battleTarget());
      // (The page's marks for this frame sent with the camera it is drawn with.)
      look.marks?.layer.end(camera, rig.rect.width, rig.rect.height);
      // (Any shader the warm-ups could not reach is built by the GPU's compiler in the background, its object left out
      // of the frames until then, never built inside a frame, as the table's frames do (worldLayer.ts): a staged house's
      // pieces drawn the first time held the DAM flood's frames 50 to 200 ms each, 2026-12-08.)
      skippedNow.clear();
      const rendered = notingUnready(renderer, skippedNow, () => collectingPipelines(renderer, lateBuilds, () => look.render()));
      lateBuilds.length = 0;
      renderer.setRenderTarget(null);
      // (A frame that passed over a draw, its pipeline still being made, never shown while the picture is held: the
      // battle's start (the loading screen or the table's last frame stays) and a change of settings (the last whole
      // frame stays); the first whole one is shown and lets the battle's clock run (isWhole). Never timed: whole when the
      // GPU's compiler has made all it draws, on a fresh install as on a warm cache.)
      const isLacking = skippedNow.size > 0;
      if (isLacking && isHeld) { stages.held = (stages.held ?? 0) + 1; void rendered.finally(() => { isInFlight = false; }); return; }
      isHeld = false;
      asideIn(s.clock.isPaused);
      noteSkipped();
      void rendered.then(() => { fader.show(); rig.shown(); const done = performance.now(); report.submitMs = +(done - submit).toFixed(2); report.draws = renderer.info.render.drawCalls; stages.firstSubmit ??= Math.round(done - submit); if (lastFrameAt) { settings.frame(done - lastFrameAt); frameLog()?.push(done - lastFrameAt, drawnAt, done); if (done - lastFrameAt > SLOW_FRAME_MS && slow.length < 200) slow.push({ ms: Math.round(done - lastFrameAt), at: +drawnAt.toFixed(2) }); } lastFrameAt = done; report.frameMs = +settings.state().ms.toFixed(1); }).then(() => { stages.firstFrame ??= Math.round(performance.now() - t0); }).then(() => layers.win?.renderPicture()).finally(() => { isInFlight = false; readGpu(); });
    },
    resize(width, height) {
      if (isSizing) renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      look.overlay.camera.aspect = camera.aspect;
      look.overlay.camera.updateProjectionMatrix();
    },
    groundAt: (px, py) => rig.pick(px, py),
    project: p => rig.project(p),
    metresPerPx: p => rig.shownPerPx(p),
    async inset(from, target) {
      await look.inset(from, target);
      const ms = await renderer.resolveTimestampsAsync('render');
      return typeof ms === 'number' ? ms : null;
    },
    crossFade(from, seconds = 0.4) { fader.start(from, seconds); },
    dispose() {
      aside?.stop.abort();
      // Everything the look built on the GPU first, while it is all still in the scene (the layers' own dispose takes
      // their meshes out of it): the scene's every geometry, material, texture and shadow map (the ground, the woods,
      // the village, the aircraft and vehicle models, the layers), the overlay's, the post chain's targets (else each trip
      // back to the table leaks the battle's GPU memory).
      (look.post as { dispose?(): void } | undefined)?.dispose?.();
      projector.toDay();
      // (The look scene's own share by its own dispose; the rest, the battle's layers, by the walk.)
      look.dispose();
      disposeScene(look.overlay.scene, [], renderer);
      report.freed = disposeScene(scene, [], renderer);
      fader.dispose();
      for (const l of layers.list) l.dispose?.();
      // (The materials' built states kept for the view dropped with it: keepBuilt.ts.)
      releaseBuilt();
      if (isOwn) renderer.dispose();
    },
  };
  view.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  // Every shader built behind the loading screen, not at the first burst (warmUp.ts).
  // ... for each rung this machine is likely to use (a rung's lights, shadows, ground, houses and post chain are its own
  // shaders: the automatic choice moves rungs in the first seconds on a laptop), then its rung put back.
  // (three releases a pipeline, and its shaders, as soon as no object uses it: a rung put back after its warm-up
  // dropped all it built, and the next change to it built them again. Kept: a few hundred small GPU objects.)
  keepPipelines(renderer);
  // (And every material's built state, so SHADOWS ONCE's press finds both suns' built: keepBuilt.ts.)
  const releaseBuilt = keepBuilt(renderer);
  skipEmptyInstances(renderer);
  /** The objects the last frame's draw passed over, their pipelines not made yet (rendererInternals.ts notingUnready). */
  const skippedNow = new Set<THREE.Object3D>();
  /** The battle's frames shown that passed over a draw (window.__look.unready, the checks': tools/groundPaint.mjs): the
   * time since the first shown, ms, how many, the largest few by vertices. */
  const unready: { at: number; n: number; top: string[] }[] = [];
  report.unready = unready;
  let firstAt = 0;
  const noteSkipped = () => {
    const now = performance.now();
    firstAt ||= now;
    if (!skippedNow.size || unready.length >= 400) return;
    const verts = (o: THREE.Object3D) => ((o as THREE.Mesh).geometry?.attributes?.position?.count ?? 0);
    const top = [...skippedNow].sort((a, b) => verts(b) - verts(a)).slice(0, 4).map(o => `${o.name || o.type}:${verts(o)}`);
    unready.push({ at: Math.round(now - firstAt), n: skippedNow.size, top });
  };
  /** The pipelines a frame asked the GPU's compiler for in the background (their promises, not waited for). */
  const lateBuilds: Promise<unknown>[] = [];
  /** The likely settings not yet warmed (presetWarm.ts likelyRungs: the start's, every preset nearest first, the post
   * chains one press of the panel away), built behind the table while it shows the world laid in (its lamp lit), a
   * slice a frame, until `signal` (the table's Start, or the world handed back): each slice the world taken off the
   * table, the rung put on, drawn off the screen through the battle's chain, and all put back in the same task
   * (warmUp.ts warmShown), so the table never draws it so; the post chain set for the rung meanwhile (the table never
   * draws it), its own put back at the end or at once on `signal`. Settings pressed before they are warmed build then
   * (setWarmed). */
  async function warmMore(signal: AbortSignal): Promise<void> {
    // (First the start's materials with the other sun, SHADOWS ONCE the other way: the scene's lights another set, every
    // lit material built again for it (keepBuilt.ts), so a press of SHADOWS ONCE, or a preset with it, finds them built.)
    const otherSun: Rung = { ...rungOf(warmFrom), staticShadows: !rungOf(warmFrom).staticShadows };
    const rest = [otherSun, ...likelyRungs(rungOf(warmFrom), warmFrom, RUNGS)].filter((r, k, all) => !warmed.has(shaderKey(r)) && all.findIndex(o => shaderKey(o) === shaderKey(r)) === k), cur = applied, mine = swap.mine();
    if (!rest.length || !cur || !mine || onTableCut === null) return;
    const target = offScreenTarget(renderer), tableCut = onTableCut;
    // (Sent at once, with the view's settings on only round the sending; its pipelines' promises returned.)
    const offScreenNow = (): Promise<unknown> => {
      const promises: Promise<unknown>[] = [], theirs = swap.now();
      swap.put(mine);
      try { drawOffScreen(renderer, target, promises, () => { void look.renderAsIs(); }); } finally { swap.put(theirs); }
      return Promise.all(promises);
    };
    const putPost = () => setPost(cur.r);
    signal.addEventListener('abort', putPost, { once: true });
    try {
      for (const r of rest) {
        const key = r.name ?? postKey(r);
        // (The ground's bake made first where the settings draw with it: plain, or the full ground's far.)
        if (groundDrawnOf(r) !== 'full') await look.prepareBake();
        signal.throwIfAborted();
        setPost(r);
        report[`warmMore ${key}`] = await warmShown(scene, offScreenNow, signal, {
          enter: () => { table.setOnTable(false); applyRung(r, r.scale, -1, true); },
          leave: () => { applyRung(cur.r, cur.scale, cur.index, true); table.setOnTable(true, tableCut); },
        });
        stages[`warmMore ${key}`] = Math.round(performance.now() - t0);
        warmed.add(shaderKey(r));
      }
    } finally {
      signal.removeEventListener('abort', putPost);
      putPost();
      target.dispose();
    }
  }
  /** What the battle builds later than the view (the staged collapses' bakes, loaded after it) built behind the table,
   * with the battle's settings, off the screen, a slice a frame: their pipelines made by the GPU's compiler in the
   * background, and their buffers, while the table stands, not 2.5 s into the battle (collapse.ts warmParts). */
  async function warmLater(signal: AbortSignal): Promise<void> {
    const later = await look.collapses?.warmParts();
    if (!later) return;
    const { parts } = later;
    const cur = applied, mine = swap.mine();
    try {
      signal.throwIfAborted();
      if (!cur || !mine || onTableCut === null) return;
      const target = offScreenTarget(renderer), tableCut = onTableCut, t = performance.now();
      const offScreenNow = (): Promise<unknown> => {
        const promises: Promise<unknown>[] = [], theirs = swap.now();
        swap.put(mine);
        try { drawOffScreen(renderer, target, promises, () => { void look.renderAsIs(); }); } finally { swap.put(theirs); }
        return Promise.all(promises);
      };
      try {
        report.warmLater = await warmShown(scene, offScreenNow, signal, {
          enter: () => { table.setOnTable(false); applyRung(cur.r, cur.scale, -1, true); },
          leave: () => { applyRung(cur.r, cur.scale, cur.index, true); table.setOnTable(true, tableCut); },
        }, { only: parts });
        stages.warmLater = Math.round(performance.now() - t);
        later.done();
      } finally { target.dispose(); }
    } finally { parts.removeFromParent(); }
  }
  /** The warm-up behind another screen: each likely rung's shaders built off the screen, a slice a frame, into a target
   * of the canvas's size (the post chain's last quad draws into the renderer's target: the canvas is left alone). */
  async function warmBehind() {
    const target = offScreenTarget(renderer);
    // Each slice's pipelines made by the GPU's own compiler in the background (createRenderPipelineAsync), in the very
    // passes the battle draws with, the slice waiting for them without holding the page: three makes a pipeline that way
    // only while it is given a list for their promises (its compileAsync does), else at once in the draw, and the draw
    // waited for the GPU's compiler (setPipeline: a second and more in one frame behind the table).
    // (The pipelines waited for with the host's settings back on: they take frames, and the host's frames drawn
    // meanwhile with the view's own settings on (a laptop rung's table without shadows, the world with them) made the
    // table build its every material again each frame: 190 s to lay a world in at ?rung=5.)
    const offScreen = async (): Promise<Sent> => {
      const promises: Promise<unknown>[] = [];
      // (Drawn as it stands, nothing chosen for the camera first: look.render() chose the woods' bands for the loading
      // camera, so the near trees were set back to none and never drawn, their textures and pipelines made in the battle
      // the first time the camera came near a wood, 50 to 125 ms frames on the 3070, profile-1 at 35 to 38 s.)
      await swap.asOwn(async () => { await drawOffScreen(renderer, target, promises, () => look.renderAsIs()); });
      return { wait: Promise.all(promises) };
    };
    rig.place({ at: { x: LOADING.x, y: LOADING.y }, az: LOADING.az, el: LOADING.el, dist: LOADING.dist });
    // (At the start, the table's own draws joined to the walk (core/tableWarm.ts): each batch drawn through the table's
    // chain too, the world on the table for it, so the table's pipelines are made alongside the battle's, not in a walk
    // of the table's after this one (some 10 s of the load's tail on the 5080, the GPU's compiler busy, the page idle).
    // Its woods' bands chosen first, before the uploads, so the meshes walked and sent are those the table draws.)
    const side = isStarting() ? tableWarmOf(table) : null;
    side?.prepare();
    report.tableJoined = !!side;
    const walked = side ? async (): Promise<Sent> => { const own = await offScreen(), its = await side.draw(); return { wait: Promise.all([own.wait, its.wait]) }; } : offScreen;
    try {
      // Every texture uploaded first, a few a frame (their first draw uploaded them all at once).
      // (Every bound worked out first, a few a frame: the warm-up's first draw worked them out in one.)
      await boundInSlices([scene, look.overlay.scene], signal);
      report.uploaded = await uploadInSlices(renderer, scene, signal, [look.overlay.scene]);
      // (And the large geometry buffers, a few a frame: made in the warm-up's batches, a dozen of the woods' at once.)
      report.attributes = await attributesInSlices(renderer, [scene, look.overlay.scene], signal);
      stages.uploaded = Math.round(performance.now() - t0);
      // (The start rung only, before the table's lamp is lit, so a slow machine starts; the rest warmed behind the table
      // after (warmMore), for as long as it is shown.)
      // (The staged collapses' bakes built with the world, as the link's warm-up does: left to the table's warmLater, a
      // Start pressed before it ended left their pipelines to the battle's own hidden warm-up, ~3 s into play.)
      const staged = await look.collapses?.warmParts();
      if (staged) staged.parts.visible = true;
      const rungs = [warmFrom];
      try {
        for (const [n, k] of rungs.entries()) {
          applyRung(rungOf(k), rungOf(k).scale, k);
          // (`overDraw` with the table's side: the table's whole chain round its world pass (the room) drawn with each
          // batch, its cost left out of the slice's budget, as the table's own walk did.)
          const r = await warmInSlices(scene, walked, signal, f => { progress(BUILT_SHARE + (1 - BUILT_SHARE) * READY_SHORT * ((n + f) / rungs.length)); side?.progress((n + f) / rungs.length); }, { overDraw: !!side });
          stages[`warmRung${k}`] = Math.round(performance.now() - t0);
          report[`warmRung${k}`] = r;
          warmed.add(shaderKey(rungOf(k)));
          // (Its materials with the other sun, SHADOWS ONCE the other way, are warmMore's first, behind the lit table: 13.6 s
          // of the dark lamp on the 3070. A press before they are built builds them in the graphics panel's pause.)
        }
        staged?.done();
        side?.done();
      } finally { staged?.parts.removeFromParent(); }
      // The page's own pictures drawn into their targets with the view's settings on (the unit shelf's: drawn behind the
      // table with the table's, its every material would be built again in the dive).
      for (const draw of [...(options.warmDraws ?? []), ...(later?.warmDraws ?? [])]) await swap.asOwn(async () => { draw(); });
      // The copy's and the fade's quads drawn once, unseen: their pipelines built now, not on the battle's first frame.
      fader.warm();
      // Nothing of the battle's frame left to make (core/drawReady.ts): the last of the progress only once it is whole.
      report.ready = await untilWhole(null, signal);
      stages.ready = Math.round(performance.now() - t0);
      progress(1);
    } finally { target.dispose(); side?.free(); }
  }
  /** The warm-up behind the try-out link's loading screen (?mission=): the start's settings only, through the battle's
   * own chain into a target of the canvas's size (its pipelines the very ones the battle's frame asks for: drawn on the
   * canvas, the readiness check found 2 frames' worth still to make), the pipelines made by the GPU's compiler in the
   * background, in the start's large slices (warmUp.ts warmInSlices). The staged collapses' bakes (house, core, inside,
   * and their shadows) built in the same slices, as warmBehind does: no longer a draw of the whole scene shown at once
   * for them alone (16.7 s of the laptop's ~60 s cold load). The other sun's (SHADOWS ONCE) built in play
   * (warmAside), not here (25.6 s). */
  async function warmLink() {
    const target = offScreenTarget(renderer), t = performance.now();
    const offScreen = async (): Promise<Sent> => {
      const promises: Promise<unknown>[] = [];
      await drawOffScreen(renderer, target, promises, () => look.renderAsIs());
      return { wait: Promise.all(promises) };
    };
    const staged = await look.collapses?.warmParts();
    try {
      applyRung(rungOf(warmFrom), rungOf(warmFrom).scale, warmFrom);
      report[`warmRung${warmFrom}`] = await warmInSlices(scene, offScreen, signal, undefined, { isStart: true });
      stages[`warmRung${warmFrom}`] = Math.round(performance.now() - t);
      warmed.add(shaderKey(rungOf(warmFrom)));
      staged?.done();
    } finally { staged?.parts.removeFromParent(); target.dispose(); }
    // The copy's and the fade's quads drawn once, unseen, as behind the table.
    fader.warm();
  }
  // (?warmFrom=N: as if the machine started at rung N: a measure of the laptop's loading on a fast card.)
  // (?rung=N holds rung N, so the warm-up starts there too: from the adapter's rung, a fast card's 0, the
  // battle at ?rung=5 built some 240 of the world's pipelines on its first frames.)
  const warmFrom = Number(textFlag('warmFrom') ?? (heldRung !== null ? firstRung : -1));
  // The position's things built before the shaders are (their first draw after the warm-up built them again: 245 ms).
  layers.updatePosts(options.positions ?? [], [], 0, metresPerPx);
  // (Before the shaders are built, so the warm-up builds them with the test.)
  gather();
  // (The small instanced meshes' matrices in storage buffers, before their shaders are built: storageInstances.ts.)
  report.storageInstances = storageInstances(scene) + storageInstances(look.overlay.scene);
  steadyShadowKeys(scene, keyed);
  if (isBehind) await warmBehind(); else await warmLink();
  settings.reapply();
  if (isBehind) { stages.warm = Math.round(performance.now() - t0); return view; }
  // The start rung drawn once more and the GPU let finish all it was given: the warm-up's shaders are compiled on the
  // GPU's side after the draws are sent, and the first frames of play waited seconds for them.
  await look.render();
  await gpuIdle(renderer);
  // Nothing of the battle's frame left to make (core/drawReady.ts), as behind the table: the loading screen stays
  // until it is whole.
  report.ready = await untilWhole(null);
  stages.warm = Math.round(performance.now() - t0);
  return view;
}
