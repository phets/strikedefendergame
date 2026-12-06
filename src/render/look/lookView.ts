/**
 * The game drawn on the look (the joint scope with the Architect, approved by the lead): `createLookView(area, canvas)`
 * gives the game's View (src/render/view.ts) over the look's scene (lookScene.ts: the patch round Geisa, its trees,
 * houses and near ground, under the day's light), so the game's code is unchanged and picks this view by a flag.
 *
 * - **Vehicles** (src/render/units/lookUnits.ts): the T-72 by each UnitPose, draped on the drawn ground.
 * - **Rings, scorch marks, bursts** (src/render/units/groundMarks.ts): in the world, on the ground, soft-edged.
 * - **Aircraft** (src/render/standin/aircraft.ts, until the A-10's model): an arrowhead, its drop line and shadow.
 * - **What flies** (src/render/units/flightFx.ts): missiles and their trails, contrails, tracks, tracer, flashes.
 * - **Picking** (`groundAt`): the camera's ray marched over the drawn ground (the patch's heights; the area's grid
 *   outside it), so an order lands where the ground is drawn, not on the stand-in's.
 * - **`project`, `metresPerPx`, `groundAt`** as the stand-in view's, with the camera of the frame on the screen.
 *
 * Rendering decides nothing: the rules' x and y are drawn as they are; only heights come from the drawn ground.
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { texture, uniform } from 'three/tsl';
import type { TableWorld } from './tableWorld';
import { LAND, type Area } from '../../area/area';
import { houseStages } from '../destruction/houseStages';
import type { StagePose } from '../../contract/snapshot';
import { houseFlames, type FirePoint } from '../units/houseFlames';
import type { CameraState, FallenPose, PickHandlers, PositionPose, Snapshot, UnitPose, View, Xyz } from '../view';
import { ktx2Loader } from './ktx2';
import type { Place } from './patchFiles';
import { lookScene } from './lookScene';
import { lookUnits } from '../units/lookUnits';
import { groundMarks } from '../units/groundMarks';
import { unitMarkers } from '../units/unitMarkers';
import { smoke } from '../units/smoke';
import type { HurtCuts } from '../units/hurtSmoke';
import { commandPost } from '../units/commandPost';
import { aaReach } from '../units/aaReach';
import { unitFire } from '../units/unitFire';
import type { FxExtra } from '../units/flightFx';
import type { LoosePuff } from '../units/smoke';
import { bridgeSpans } from '../destruction/bridgeSpans';
import { paintRoad } from '../ground/hardEdges';
import { pontoonBridges } from '../units/pontoons';
import { booms } from '../units/booms';
import { setFxSun } from '../units/blast/gpuFx';
import { blastSheets } from '../units/blast/blasts';
import { debris } from '../units/debris';
import { gunFire } from '../units/gunFire';
import { recognitionPanels } from '../units/recognitionPanels';
import { paraDrop } from '../units/paraDrop';
import { preparedPositions } from '../units/preparedPositions';
import type { Signal } from '../units/smoke';
import { aircraftLayer } from '../standin/aircraft';
import { flightFx } from '../units/flightFx';
import { qualityHolder, RUNGS, type Rung } from './quality';
import { loadGraphics, postKey, postVariants } from './graphicsSettings';
import { passTimer, type PassTimes } from './passTimes';
import { shadowWatch } from './shadowWatch';
import { setSunShadows } from './daylight';
import { ROOMS_ON } from '../houses/windowRooms';
import { lookAircraft } from '../units/lookAircraft';
import { blobShadows } from '../units/blobShadows';
import { staticSun } from './staticSun';
import { storageInstances } from './storageInstances';
import { boundInSlices, uploadInSlices, warmInSlices, warmShown, warmUp, type Sent } from './warmUp';
import { disposeScene } from '../disposeScene';
import { frameSlicer } from '../../game/worldBuild';
import { aircraftWindow } from '../cards/aircraftWindow';
import type { HudModel } from '../../game/hudModel';
import balance from '../../balance.json';
import { emitStrike } from '../../contract/events';

/** The renderer's settings that three keys what it draws to: a screen's own, kept apart from another's. */
interface RendererSettings { shadows: boolean; tone: THREE.ToneMapping; exposure: number; space: string }

/** How far the picking ray is marched, m, its first step, m, and how finely the hit is refined, m. */
const PICK: { far: number; step: number; fine: number } = { far: 12000, step: 2, fine: 0.05 };
/** No building brought down (a snapshot without its fallen). */
const NO_FALLEN: readonly FallenPose[] = [];
/** No building damaged (a snapshot without its stages). */
const NO_STAGED: readonly StagePose[] = [];
/** No house burning in its own flames. */
const NO_FIRES: readonly FirePoint[] = [];
/** The camera's least height over the ground under it, m (the stand-in view's). */
const CLEARANCE = 20;
/** Whether the player's position is drawn in the world (`?post=0` leaves it out: its cost measured against none). */
const SHOW_POST = new URLSearchParams(location.search).get('post') !== '0';
/** The picture's mood: how long the pause takes to settle in or lift, s; how long a hit's red takes to fade to a
 * third, s; how long the hold must have stood still for its next drop to be a new hit, s. */
const MOOD = { ease: 0.25, hit: 0.45, beat: 1.2 } as const;
/** Whether the anti-aircraft's reach is shown by its fire (`?reach=0` leaves it out: its cost measured against none). */
const SHOW_REACH = new URLSearchParams(location.search).get('reach') !== '0';
/** `?scorchOff`: the woods' scorch never stamped (its cost measured apart from the bursts'). */
const SCORCH_OFF = new URLSearchParams(globalThis.location?.search ?? '').has('scorchOff');

/** A frame slower than this, ms, after the first, is logged (window.__look.slow). */
const SLOW = 50;

/** The drawn frames' log, when a measure asks for it (tools/busyMinute.mjs sets `window.__frameLog` to an array): each
 * drawn frame's time since the last one, ms, the game time it showed, s, and when it was done (performance.now), in
 * threes. */
const frameLog = () => (globalThis as { __frameLog?: number[] }).__frameLog;

/** The least alpha test given every opaque shadow caster (steadyShadowKeys). */
const CASTER_ALPHA_TEST = 1e-4;

/** Gives every opaque shadow caster in `scene` a tiny alpha test, once a material. three's shadow pass copies each
 * caster's alpha test onto its one shadow material, and its setter bumps that material's version whenever the test
 * goes from none to some (the leaves) and back (the houses, the vehicles): every caster after a flip then had its whole
 * cache key computed again, about 180 times a frame, a tenth of a busy minute's main thread (tools/busyMinute.mjs).
 * With every caster tested, the version stays put. (A test at 1e-4 discards nothing of an opaque surface.) */
function steadyShadowKeys(scene: THREE.Scene, done: WeakSet<THREE.Material>): void {
  scene.traverse(o => {
    const m = (o as THREE.Mesh).isMesh && o.castShadow ? (o as THREE.Mesh).material : null;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      if (done.has(mat)) continue;
      done.add(mat);
      if (mat.alphaTest === 0) mat.alphaTest = CASTER_ALPHA_TEST;
    }
  });
}

/** A small extra view (a picture-in-picture: a second camera on a subject, drawn into a texture the page frames):
 * draws the scene from `camera` into `target` and returns its GPU time, ms (null where timestamps are missing). */
type Inset = (camera: THREE.Camera, target: THREE.RenderTarget) => Promise<number | null>;

/** Where the pictures drawn while the look loads are seen from: over the patch's middle (Geisa), m and rad, near the
 * game's own opening view. */
const LOADING = { x: 900, y: -4376, z: 300, az: (20 * Math.PI) / 180, el: 0.75, dist: 1500 } as const;

/** The look's view of the game over `area`, drawing into `canvas`. */
/** How a look view is made: timed (the trial page), its positions, its place, the page's renderer (src/game/gpu.ts);
 * `behind`, built behind another screen (the sand table, the one-page plan of 2026-11-27): nothing drawn on the canvas
 * while it builds, its shaders built off the screen a slice a frame (warmUp.ts warmInSlices); `signal` stops it. */
interface LookViewOptions { timestamps?: boolean; positions?: readonly PositionPose[]; place?: Place; renderer?: THREE.WebGPURenderer; behind?: boolean; signal?: AbortSignal; onProgress?: (share: number) => void; overlayParts?: readonly THREE.Object3D[]; propParts?: readonly THREE.Object3D[]; warmDraws?: readonly (() => void)[] }

/** The share of a world's preparation the building takes (the rest is the warm-up's), for its progress. */
const BUILT_SHARE = 0.5;
/** Where the build stands as each of lookScene's stages is reached, a share of the build's time (the 5080 at rungs 0
 * and 5: ground 1 s, trees 4.5 to 5.4, far 4.9 to 5.6, houses 7.2 to 7.5 of 7.3 to 7.8 s), for the table's progress. */
const BUILD_MARKS: readonly { name: string; at: number }[] = [{ name: 'ground', at: 0.12 }, { name: 'trees', at: 0.6 }, { name: 'far', at: 0.66 }, { name: 'houses', at: 0.95 }];
/** The share a slice of the build adds between two marks (a few hundred slices a build). */
const BUILD_CREEP = 0.003;

export async function createLookView(area: Area, canvas: HTMLCanvasElement, options: LookViewOptions = {}): Promise<View & { inset: Inset; gpuMs(): number | null; gpuPasses(): PassTimes; waitGpu(): Promise<void>; table: TableWorld; standInsUpright(): Promise<{ upright: number; flipped: number }[]> }> {
  const behind = !!options.behind, signal = options.signal;
  // No MSAA: the day's post chain antialiases (TRAA) and its ambient occlusion reads the depth.
  // (GPU timestamps only where they are measured, the trial page: on some integrated chips' drivers they cost.)
  // (The page's renderer when it hands one, src/game/gpu.ts: kept when the view is freed.)
  const isOwn = !options.renderer;
  const renderer = options.renderer ?? new THREE.WebGPURenderer({ canvas, antialias: false, trackTimestamp: !!options.timestamps, powerPreference: 'high-performance' });
  // (Behind another screen the canvas's size is that screen's: a resize clears the canvas. The view sizes it on its
  // first frame, `isSizing`.)
  let isSizing = !behind;
  // (Behind another screen, the renderer's settings are that screen's too: they are part of what three keys every
  // object it draws to, and the day's light, set on the shared renderer while the world built, made the sand table
  // build all its materials again. The view keeps its own (`own`) and puts them on only around its own work: its
  // build's steps and its warm-up's draws, then for good at the battle's first frame.)
  const settingsOf = (): RendererSettings => ({ shadows: renderer.shadowMap.enabled, tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, space: renderer.outputColorSpace });
  const put = (r: RendererSettings) => { renderer.shadowMap.enabled = r.shadows; renderer.toneMapping = r.tone; renderer.toneMappingExposure = r.exposure; renderer.outputColorSpace = r.space; };
  let host: RendererSettings | null = behind ? settingsOf() : null, own: RendererSettings | null = null;
  /** The view's own settings once it has taken the canvas (own and host are then gone): warmMore's draws on the table. */
  let viewSettings: RendererSettings | null = null;
  /** Runs `work` with the view's own settings on, the host's put back after (behind another screen; else just runs it). */
  const asOwn = async <T>(work: () => Promise<T>): Promise<T> => {
    if (!host || !own) return work();
    host = settingsOf();
    put(own);
    try { return await work(); } finally { own = settingsOf(); put(host); }
  };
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
    if (!behind) await draw();
    report.firstPicture ??= Math.round(performance.now() - t0);
  };
  // Behind another screen the scene is built a slice a frame (src/game/worldBuild.ts frameSlicer, the Architect's).
  const slicer = behind ? frameSlicer(signal ?? new AbortController().signal) : null;
  const progress = options.onProgress ?? (() => {});
  // (The build's share done: each stage's mark, and between marks a creep a slice of the build, short of the next.)
  let built = 0, nextMark = BUILD_MARKS[0]!.at;
  const creep = () => { const was = built; built = Math.min(nextMark - 0.01, built + BUILD_CREEP); if (built > was) progress(BUILT_SHARE * 0.8 * built); };
  // (Behind: the host's settings back while the build waits for the next frame, the view's own while it works.)
  const step = slicer ? async () => { const mine = settingsOf(); put(host!); try { await slicer.step(); } finally { host = settingsOf(); put(mine); creep(); } } : null;
  const look = await lookScene(renderer, { fields: true, edges: true, day: true, area: true, near: true, houses: true, far: true, stage, ...(options.place ? { place: options.place } : {}), ...(step ? { step } : {}) });
  // (Built: the view's settings kept for its own work, the host's back on the renderer.)
  if (host) { own = settingsOf(); put(host); }
  progress(BUILT_SHARE * 0.8);
  // What the game stands over the world (the stopwatch), in the overlay before the warm-up: drawn by it in the real
  // chain, its pipelines and textures made before play (Rendering's agreement with the UI expert, 2026-11-27).
  for (const o of options.overlayParts ?? []) look.overlay.scene.add(o);
  stages.scene = Math.round(performance.now() - t0);
  signal?.throwIfAborted();
  const { scene, camera: cam, patch } = look;
  // What the page stands in the world (View.props): the next wave's board.
  const props = new THREE.Group(); props.name = 'page props'; scene.add(props);
  // (And what it will stand there, in it for the warm-up: built in the real chain, not on the battle's first frame.)
  for (const o of options.propParts ?? []) props.add(o);
  const inPatch = (x: number, y: number) => x >= patch.box.x0 && y >= patch.box.y0 && x <= patch.box.x0 + patch.box.size && y <= patch.box.y0 + patch.box.size;
  /** The drawn ground's height: the patch's surface on it, the area's grid round it. */
  // (The drawn ground, and over a pontoon bridge its deck: what crosses rides on it, pontoons.ts.)
  const groundAt = (x: number, y: number) => (inPatch(x, y) ? look.surfaceAt(x, y) : area.heightAt(x, y));
  let deckAt: (x: number, y: number) => number | null = () => null;
  const heightAt = (x: number, y: number) => deckAt(x, y) ?? groundAt(x, y);
  // The marks' ground (their faint test under trees and roofs), a slice a frame behind another screen.
  if (look.marks) await look.marks.layer.setGround(heightAt, step ?? undefined);
  // The anti-aircraft vehicles (the balance table's types with an `aa`): their highlight their own colour.
  const antiAir = new Set(Object.entries((balance as unknown as { types: Record<string, { aa?: unknown }> }).types).filter(([, t]) => t.aa).map(([k]) => k));
  const isAntiAir = (type: string) => antiAir.has(type);
  // (Each file named whole, so the build finds and bundles it.)
  const vehicleUrls: Record<string, string> = { t72: new URL('../../../packed/vehicles/t72.glb', import.meta.url).href, zsu23_4: new URL('../../../packed/vehicles/zsu23_4.glb', import.meta.url).href, sa9: new URL('../../../packed/vehicles/sa9.glb', import.meta.url).href, pt76: new URL('../../../packed/vehicles/pt76.glb', import.meta.url).href, btr60: new URL('../../../packed/vehicles/btr60.glb', import.meta.url).href, btr80: new URL('../../../packed/vehicles/btr80.glb', import.meta.url).href, bmp2: new URL('../../../packed/vehicles/bmp2.glb', import.meta.url).href, m1: new URL('../../../packed/vehicles/m1.glb', import.meta.url).href, m3: new URL('../../../packed/vehicles/m3.glb', import.meta.url).href, uaz: new URL('../../../packed/vehicles/uaz.glb', import.meta.url).href };
  const units = await lookUnits(scene, f => vehicleUrls[f], heightAt, isAntiAir);
  stages.units = Math.round(performance.now() - t0);
  signal?.throwIfAborted();
  // (The marks read the water below, isWater, when they draw: a hit there leaves no scorch.)
  const marks = groundMarks(scene, heightAt, isAntiAir, (x, y) => isWater(x, y)), markers = unitMarkers(scene, heightAt, isAntiAir), smokes = smoke(scene, heightAt, look.sun, (balance as { column: { hurt?: HurtCuts } }).column.hurt);
  // The player's positions as defended places (their roadblocks where the roads cross their edges), one each by id:
  // those known at the start made with the view (and built before the shaders are, below), any other on its first draw.
  // The anti-aircraft's reach drawn by its fire (searching tracer, flak, ranging shots).
  const reach = aaReach(heightAt);
  // Our ground units' fire (TOW streaks, the tank's flash and tracer), and the effects of both gathered for flightFx.ts
  // and smoke.ts.
  const fire = unitFire();
  // The houses' damage stages short of their fall: soot, fire in the windows, smoke from the roof (houseStages.ts).
  // (The smoke from a staged house's roof hole, and no glow of its own where its flames burn: houseFlames.ts.)
  const opening = (k: number) => { const o = look.collapses?.openingOf(k); return o ? { x: o.x, y: o.y, roof: Math.max(0, o.z - heightAt(o.x, o.y)) } : null; };
  const houseDamage = houseStages({ damage: (k, soot, heat) => look.damageHouse(k, soot, heat), houseAt: k => opening(k) ?? look.houseAt(k), hasFlames: k => !!look.collapses?.openingOf(k) });
  const sheets = await blastSheets(renderer), flames = houseFlames(scene, sheets.flame), allFires: FirePoint[] = [];
  /** The buildings fallen, by index (made again only when the snapshot's list changes). */
  let fallenFor: readonly FallenPose[] | null = null;
  const fallenSet = new Set<number>(), eyeAt = { x: 0, y: 0 };
  // A gun pass's muzzle flash and rounds (the A-10's dive: src/game/drawnPass.ts).
  const guns = gunFire();
  const extra = { rounds: [] as FxExtra['rounds'][number][], sparks: [] as FxExtra['sparks'][number][], trails: [] as FxExtra['trails'][number][], flashes: [] as FxExtra['flashes'][number][] }, loose: LoosePuff[] = [];
  // Ours marked for the pilots: recognition panels at the empty prepared positions and on our vehicles' decks.
  const panels = recognitionPanels(scene, heightAt);
  // (The paratroopers' canopies, chutes and occupied kits: src/render/units/paraDrop.ts.)
  const para = await paraDrop(scene, heightAt, (x, y) => look.roofTopAt(x, y)).catch(e => { console.error(e); return null; });
  // The prepared positions themselves (3D MODELS' scrape, at each spot, empty or filled).
  const spots = await preparedPositions(scene, new URL('../../../packed/positions/position.glb', import.meta.url).href, heightAt);
  const posts = new Map<string, ReturnType<typeof commandPost>>();
  const postOf = (id: string) => { let p = posts.get(id); if (!p) posts.set(id, p = commandPost(scene, heightAt, area.roads)); return p; };
  for (const p of options.positions ?? []) postOf(p.id);
  /** The posts' tracer and smoke this frame (gathered from each). */
  const postFire: { from: Xyz; to: Xyz }[] = [], postSignals: Signal[] = [];
  const updatePosts = (positions: readonly PositionPose[], units: readonly UnitPose[], t: number) => {
    postFire.length = postSignals.length = 0;
    for (const p of positions) postOf(p.id);
    for (const [id, post] of posts) {
      post.update(SHOW_POST ? positions.find(p => p.id === id) : undefined, units, t, perPx);
      postFire.push(...post.fire);
      postSignals.push(...post.signals);
    }
  };
  /** The picture's mood (daylight.ts dayPost): paused, easing in and out over MOOD.ease s; hit, one beat fading over
   * MOOD.hit s when the held position is hit: an enemy more inside it, or its hold dropping again after MOOD.beat s
   * without a drop (not a beat on every frame of its draining). */
  const mood = { paused: 0, hit: 0, hold: NaN, inside: 0, at: 0, droppedAt: -1e9 };
  const setMood = (s: Snapshot, now: number) => {
    const dt = mood.at ? Math.min(0.25, (now - mood.at) / 1000) : 0, hold = s.positions?.[0]?.hold ?? NaN, inside = s.positions?.[0]?.inside ?? 0;
    mood.at = now;
    mood.paused += Math.sign((s.clock.isPaused ? 1 : 0) - mood.paused) * Math.min(Math.abs((s.clock.isPaused ? 1 : 0) - mood.paused), dt / MOOD.ease);
    const isDropping = hold < mood.hold - 1e-6, isHit = inside > mood.inside || (isDropping && now - mood.droppedAt > MOOD.beat * 1000);
    mood.hit = isHit ? 1 : mood.hit * Math.exp(-dt / MOOD.hit);
    if (isDropping) mood.droppedAt = now;
    mood.hold = hold;
    mood.inside = inside;
    look.post?.setMood(mood.paused, mood.hit, document.documentElement.dataset.style === 'console' ? 1 : 0, boom.dip());
  };
  // (A hit for the pictures: window.__look.hit() as if the position had just taken damage.)
  report.hit = () => { mood.hit = 1; };
  // (Whether a place is in the woods, for the scorch's pictures: window.__look.isWoods(x, y).)
  report.isWoods = (x: number, y: number) => look.scorch?.isWoods(x, y) ?? false;
  /** How many of the battle's fallen buildings the landmarks have been told of. */
  let landmarksSeen = 0;
  // The aircraft: the stand-in's arrowhead, drop line and shadow, on the drawn ground, until 3D MODELS' A-10 (on layer
  // 1: the main camera's only, so the aircraft's window shows the model, not the arrowhead).
  const planes = aircraftLayer(scene, 1, true), fx = flightFx(scene, heightAt, 1);
  /** The battle's layers that keep what they saw by id and time, started again (a new battle on this world: its clock
   * back at 0, the same ids again; the owner's restart after a strike drew the last battle's contrail as a white tube). */
  const restartLayers = () => { fx.restart(); guns.restart(); fire.restart(); smokes.restart(); };
  // The explosions (booms.ts, blast/): their flash, fireball, sparks, chunks, earth, columns and the camera's shake;
  // their baked sheets loaded first, so the warm-up builds their pipelines with them.
  // (Water by the area's land classes, the rules' own grid: a blast or a piece there makes spray or sinks, never burns.)
  const isWater = (x: number, y: number) => { const c = area.classAt(x, y); return c === LAND.lake || c === LAND.sea || c === LAND.pond; };
  // (`?slick=always`: every vehicle knocked out at the water spills a burning slick, for pictures; petrolSlick.ts.)
  const boom = booms(scene, heightAt, sheets, isWater, new URLSearchParams(location.search).get('slick') === 'always' ? 1 : undefined);
  // The battle's destructible bridges as structures, standing or fallen (bridgeSpans.ts), the road paint under their decks
  // left out (hardEdges.ts).
  const spans = bridgeSpans(scene, new URL('../../../packed/landmarks', import.meta.url).href, paintRoad);
  // The battle's crossings made for the game, as pontoon bridges on the water (pontoons.ts).
  const pontoons = pontoonBridges(scene, groundAt, isWater);
  deckAt = pontoons.deckAt;
  // (The blasts' baked cards turned to the scene's own sun: gpuFx.ts fxSunTurn.)
  setFxSun(look.sun);
  // (The explosion bench, ?fxbench=1, dev only: src/render/units/fxlab/bench.ts; no build carries it.)
  const bench = import.meta.env.DEV && new URLSearchParams(location.search).has('fxbench') ? (await import('../units/fxlab/bench')).fxBench(heightAt, () => lastGpu) : null;
  // Debris thrown by kills and big blasts, and now and then a chunk at the camera (src/render/units/debris.ts).
  // (The near miss thrown in the game now that its chunk is a real wreck part (3D Models' #154); `?nearmiss=0` turns it
  // off. Its parts loaded before the warm-up below, so their shader is built behind the loading screen.)
  const bits = debris(scene, heightAt, new URLSearchParams(location.search).get('nearmiss') !== '0', undefined, isWater);
  await bits.ready;
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  /** The camera shaken by `px` pixels on the screen (the explosions'), round the point it looks at. */
  const shakeCamera = (px: number, s: CameraState) => {
    if (px <= 0.05) return;
    const mpp = perPx(s.at.x, s.at.y, heightAt(s.at.x, s.at.y)), t = performance.now() / 1000;
    right.setFromMatrixColumn(cam.matrixWorld, 0);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    cam.position.addScaledVector(right, (Math.sin(t * 83.1) + Math.sin(t * 47.3)) * 0.5 * px * mpp).addScaledVector(up, (Math.sin(t * 71.7) + Math.sin(t * 39.9)) * 0.5 * px * mpp);
    cam.updateMatrixWorld();
  };
  // The attack aircraft itself in the world, 3D MODELS' A-10, in place of the arrowhead (main camera only: the window's
  // camera draws its own).
  // Every packed aircraft model, by its id (packed/aircraft/<id>.glb): a type without one keeps the arrowhead.
  const aircraftUrls = Object.fromEntries(Object.entries(import.meta.glob<string>('../../../packed/aircraft/*.glb', { query: '?url', import: 'default', eager: true })).map(([path, url]) => [path.replace(/^.*\/|\.glb$/g, ''), url]));
  const aircraft3d = await lookAircraft(scene, aircraftUrls, 1, look.sun);
  stages.aircraft = Math.round(performance.now() - t0);
  // The laptop's rungs' shadows: the sun's drawn once over the patch, the vehicles' as ovals (quality.ts staticShadows).
  const still = staticSun(scene, look.sun, patch.box, heightAt), blobs = blobShadows(scene, heightAt, new THREE.Vector3().subVectors(look.sun.position, look.sun.target.position).normalize());
  cam.layers.enable(1);
  // The attack aircraft's window (a trial: src/render/cards/aircraftWindow.ts), when its model is packed.
  const centre = { x: patch.box.x0 + patch.box.size / 2, y: patch.box.y0 + patch.box.size / 2 };
  // (A trial, on only in a build that asks for it, VITE_LOOK_WINDOW=1, so a commit is one game whatever is on disk;
  // that build needs the model packed, packed/aircraft, until 3D MODELS' A-10 is on main.)
  const a10 = import.meta.env.VITE_LOOK_WINDOW !== '1' ? {} : import.meta.glob<string>(['../../../packed/aircraft/a10.glb', '../../../packed/aircraft/a10_damage.ktx2'], { query: '?url', import: 'default', eager: true });
  const model = Object.entries(a10).find(([k]) => k.endsWith('.glb'))?.[1], damage = Object.entries(a10).find(([k]) => k.endsWith('.ktx2'))?.[1];
  if (import.meta.env.VITE_LOOK_WINDOW === '1' && !(model && damage)) throw new Error('VITE_LOOK_WINDOW=1: the aircraft window needs packed/aircraft/a10.glb and a10_damage.ktx2');
  const win = model && damage ? await aircraftWindow(renderer, scene, look.overlay, cam, look.inset, centre, heightAt, { model, damage }).catch(() => null) : null;
  let picks: PickHandlers | null = null, winAsset = -1;
  const toNdc = (ev: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: ((ev.clientX - r.left) / r.width) * 2 - 1, y: -((ev.clientY - r.top) / r.height) * 2 + 1 }; };
  // The pane's place on the screen as a page element, transparent, over the canvas (its box round the slanted slab, kept
  // up each frame): the pointer over it is the window's, so the map's ground cursor leaves and the map's orders never
  // see a press there, as with any panel of the page (and a check that keeps clear of the panels sees it).
  const hit = win ? document.body.appendChild(document.createElement('div')) : null;
  if (hit) hit.style.cssText = 'position: fixed; left: 0; top: 0; width: 0; height: 0; background: transparent;';
  hit?.addEventListener('pointermove', ev => win?.point(toNdc(ev)));
  hit?.addEventListener('pointerleave', () => win?.point(null));
  hit?.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    win?.point(toNdc(ev));
    const what = win?.clickTarget(), hud = lastHud;
    if (!what || !hud || winAsset < 0 || !picks) return;
    picks.pickAsset(winAsset);
  });
  let lastHud: HudModel | undefined;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), v = new THREE.Vector3(), w = new THREE.Vector3();
  // (The canvas's size and place read once a frame (measure()): read for every streak, puff and mark, they were 8 % of a
  // busy minute's main thread, each read a layout query.)
  let rect = canvas.getBoundingClientRect(), viewH = Math.max(1, rect.height), drawn = 0;
  const keyed = new WeakSet<THREE.Material>();
  /** Whether the shadow maps stand this frame (nothing moved): G4. */
  const stillShadows = shadowWatch(scene, cam, look.sun);
  const measure = () => { rect = canvas.getBoundingClientRect(); viewH = Math.max(1, rect.height); };
  const perPx = (x: number, y: number, z: number) => (2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.distanceTo(w.set(x, z, -y))) / viewH;
  /** The camera of the frame on the screen, and of the frame being drawn: the page's marks (the SVG overlay, the clicks)
   * follow the picture shown, not the camera already moved for the next frame. */
  const shown = cam.clone(), drawing = cam.clone();
  const shownPerPx = (x: number, y: number, z: number) => (2 * Math.tan((shown.fov * Math.PI) / 360) * shown.position.distanceTo(w.set(x, z, -y))) / viewH;
  let inFlight = false, lastGpu: number | null = null, lastPasses: PassTimes = {};
  /** The GPU's time per pass (passTimes.ts), named only while timestamps are tracked. */
  const passes = passTimer(renderer);
  if ((renderer.backend as unknown as { trackTimestamp?: boolean }).trackTimestamp) passes.install();
  /** The GPU's time for the frames drawn, read back without holding the next frame: the read-back waits for the GPU to
   * finish and for its result to map, which landed after the next display refresh, so a frame that waited for it
   * skipped one (24 ms a frame where the picture took 8, while the stats overlay's timestamps were on; Rendering,
   * 2026-12-04). One read-back at a time (three's pool hands a second caller the pending one); the queries of the frames
   * drawn meanwhile wait for the next, which gives the latest frame's time. */
  const readGpu = () => { void renderer.resolveTimestampsAsync('render').then(ms => { if (typeof ms === 'number') { lastGpu = ms; lastPasses = passes.times() ?? lastPasses; } }); };
  /** The cross-fade from the sand table (the one-page seam): its last frame over the battle's, fading over `seconds`, from
   * the first frame drawn after it is asked for. Laid over the finished picture, untouched by the tone mapping: the
   * table's frame is finished already. */
  const fade: { quad: THREE.QuadMesh | null; mat: THREE.MeshBasicNodeMaterial | null; at: number; seconds: number } = { quad: null, mat: null, at: NaN, seconds: 0.4 };
  // (Its strength a uniform of its own: the material's opacity, set between frames, did not reach the quad's draw.)
  const fadeLeft = uniform(1);
  // The battle landed (the lead's AAA review, 2026-11-27: the HUD comes in only then, never over the dive): the fade
  // from the table done, or a battle's first frame where there was none: 'strike:landed' on the window, once a battle
  // (a new fade, the next battle's, waits for its own end).
  let landed = false;
  const land = () => { if (landed || fade.quad) return; landed = true; emitStrike('strike:landed', { at: performance.now() }); };
  const fadeOver = () => {
    if (!fade.quad || !fade.mat) return;
    const now = performance.now();
    if (Number.isNaN(fade.at)) fade.at = now;
    const left = 1 - (now - fade.at) / (fade.seconds * 1000);
    if (left <= 0) { fade.mat.dispose(); fade.quad = fade.mat = null; return; }
    fadeLeft.value = left;
    (report.fadeLog as number[] | undefined)?.push(+left.toFixed(2));
    fadeOverOnce();
  };
  /** The fade's quad drawn once over the canvas at its strength now: as three's own render pipeline draws its last quad,
   * straight onto the canvas, its colour put out in the shader (with the renderer's tone mapping on, three drew it
   * through a frame buffer of its own, copied over the battle's picture whole). */
  // The battle's picture drawn into a target of its own (the warm-up's format), then laid onto the canvas by a plain
  // quad: the chain's last quad onto the canvas (the canvas's own format) could not be built behind the table without
  // drawing on it, and was built at once on the battle's first frame (125 to 290 ms); this quad is, drawn unseen
  // (opacity 0) by the warm-up, as the fade's is.
  const copy = { target: new THREE.RenderTarget(1, 1), opacity: uniform(1), quad: null as THREE.QuadMesh | null };
  {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    // (The chain's picture as the screen shows it, put out as it is: see crossFade.)
    mat.colorNode = texture(copy.target.texture).rgb;
    mat.opacityNode = copy.opacity;
    copy.quad = new THREE.QuadMesh(mat);
  }
  const sizeBuffer = new THREE.Vector2();
  /** The battle's target at the canvas's drawing size. */
  const battleTarget = () => {
    renderer.getDrawingBufferSize(sizeBuffer);
    const w = Math.max(1, sizeBuffer.x), h = Math.max(1, sizeBuffer.y);
    if (copy.target.width !== w || copy.target.height !== h) copy.target.setSize(w, h);
    return copy.target;
  };
  /** The battle's picture laid onto the canvas (`clear`: the canvas cleared first; unseen at opacity 0, for the
   * warm-up, over whatever it shows). */
  const copyToCanvas = (clear: boolean) => {
    const was = renderer.autoClear, target = renderer.getRenderTarget(), tone = renderer.toneMapping, space = renderer.outputColorSpace;
    renderer.autoClear = clear;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    renderer.setRenderTarget(null);
    copy.quad!.render(renderer);
    renderer.setRenderTarget(target);
    renderer.toneMapping = tone;
    renderer.outputColorSpace = space;
    renderer.autoClear = was;
  };
  const fadeOverOnce = () => {
    if (!fade.quad) return;
    const was = renderer.autoClear, target = renderer.getRenderTarget(), tone = renderer.toneMapping, space = renderer.outputColorSpace;
    renderer.autoClear = false;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.ColorManagement.workingColorSpace;
    renderer.setRenderTarget(null);
    fade.quad.render(renderer);
    renderer.setRenderTarget(target);
    renderer.toneMapping = tone;
    renderer.outputColorSpace = space;
    renderer.autoClear = was;
  };

  /** The camera placed where the state says, kept above the drawn ground. */
  const place = (s: CameraState) => {
    const z = heightAt(s.at.x, s.at.y), h = Math.cos(s.el) * s.dist;
    const x = s.at.x - Math.sin(s.az) * h, y = s.at.y - Math.cos(s.az) * h;
    cam.position.set(x, Math.max(z + Math.sin(s.el) * s.dist, heightAt(x, y) + CLEARANCE), -y);
    cam.lookAt(s.at.x, z, -s.at.y);
    cam.updateMatrixWorld();
  };

  /** Where the ray from the camera through (px, py) first meets the drawn ground: marched, then halved down to PICK.fine. */
  const pick = (px: number, py: number) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((px - r.left) / r.width) * 2 - 1, -((py - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, shown);
    const o = ray.ray.origin, d = ray.ray.direction, at = (t: number) => ({ x: o.x + d.x * t, y: -(o.z + d.z * t), z: o.y + d.y * t });
    const above = (t: number) => { const p = at(t); return p.z - heightAt(p.x, p.y); };
    let t0 = 0, t1 = PICK.step;
    while (t1 < PICK.far && above(t1) > 0) { t0 = t1; t1 += Math.max(PICK.step, t1 * 0.01); }
    if (t1 >= PICK.far) return null;
    while (t1 - t0 > PICK.fine) { const mid = (t0 + t1) / 2; if (above(mid) > 0) t0 = mid; else t1 = mid; }
    const p = at(t1);
    return { x: p.x, y: p.y, z: heightAt(p.x, p.y) };
  };

  // The adapter, reported (the start is the full look on every machine: the owner, 2026-12-04).
  const info = (renderer.backend as unknown as { device?: { adapterInfo?: { vendor?: string; architecture?: string; description?: string; isFallbackAdapter?: boolean } } }).device?.adapterInfo;
  report.adapter = info ? `${info.vendor ?? ''} ${info.architecture ?? ''} ${info.description ?? ''}`.trim() : null;
  // The settings the player chose (graphicsSettings.ts: kept in this browser, the full look on a fresh install), or the
  // preset ?rung=N holds for the checks; `rungOf(-1)` is them, `rungOf(k)` preset k.
  const heldRung = new URLSearchParams(location.search).get('rung'), startSettings: Rung = heldRung !== null ? RUNGS[Math.max(0, Math.min(RUNGS.length - 1, Number(heldRung) || 0))]! : loadGraphics().rung;
  const rungOf = (k: number): Rung => (k < 0 ? startSettings : RUNGS[k]!);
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
  const FULL_SIZE_MARKS = new URLSearchParams(location.search).get('marksFull') !== '0';
  const applyRung = (r: Rung, scale: number, index: number, isWarm = false) => {
    if (!isWarm) applied = { r, scale, index };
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
      measure();
    }
    if (!isWarm) setPost(r);
    // (The sun keeps casting; its shadows shown or not without a shader built again: daylight.ts setSunShadows.)
    look.sun.castShadow = true;
    setSunShadows(look.sun, r.shadows);
    // (What moves out of the map drawn once, before it is drawn.)
    units.setCastShadow(!r.staticShadows);
    aircraft3d.setCastShadow(!r.staticShadows);
    blobs.setOn(r.staticShadows);
    still.setOn(r.staticShadows);
    if (look.near) look.near.mesh.visible = r.grass;
    if (!isWarm) look.woods?.setQuality({ budget: r.trees, standInShadows: r.standInShadows, standInsOnly: r.standInsOnly });
    for (const o of [...(look.parts.wallfoot ?? []), ...(look.parts.hedges ?? [])]) o.visible = r.pieces;
    smokes.setQuality({ lights: r.fireLights, shadows: r.smokeShadows });
    boom.setLevel(r.standInsOnly ? 'least' : r.liteGround ? 'lite' : 'full');
    bits.setLevel(r.standInsOnly ? 'least' : r.liteGround ? 'lite' : 'full');
    ROOMS_ON.value = r.rooms ? 1 : 0;
    aircraft3d.setShowOff(r.showOff);
    look.setGroundLite(r.liteGround, r.liteHouses);
    if (!isWarm) report.rung = index;
  };
  const firstRung = heldRung !== null ? Math.max(0, Math.min(RUNGS.length - 1, Number(heldRung) || 0)) : -1;
  // (The plain ground baked before the first rung puts it on: its pipeline built in the background, not in a frame.)
  if (rungOf(firstRung).liteGround) await look.prepareGroundLite();
  const settings = qualityHolder(applyRung, firstRung < 0 ? startSettings : firstRung);
  /** The latest settings asked for while others are being warmed (only the last is put in). */
  let wanted: Rung | null = null, isWarming = false;
  /** Settings `r` put into the picture live (the graphics panel), their pipelines built first: drawn once off the screen
   * with them on, each pipeline made by the GPU's compiler in the background (createRenderPipelineAsync, as warmMore
   * does), the picture drawn meanwhile with the settings it had; then put in. (Put in at once, a new post chain's
   * pipelines were compiled in the draw: the GPU's process held the page's frames 15 s and more, Rendering measured.)
   * The plain ground baked first where it is asked for. */
  const setWarmed = async (r: Rung): Promise<void> => {
    wanted = r;
    if (isWarming) { await waitWarmed(); return; }
    isWarming = true;
    try {
      while (wanted) {
        const next: Rung = wanted;
        wanted = null;
        if (next.liteGround) await look.prepareGroundLite();
        const cur = applied, size = renderer.getDrawingBufferSize(new THREE.Vector2()), target = new THREE.RenderTarget(Math.max(1, size.x), Math.max(1, size.y));
        const pipes = (renderer as unknown as { _pipelines: { updateForRender(o: unknown): void; getForRender(o: unknown, p: Promise<unknown>[] | null): void } })._pipelines;
        const promises: Promise<unknown>[] = [], was = renderer.getRenderTarget(), ownPipes = pipes.updateForRender;
        setPost(next);
        applyRung(next, next.scale, -1, true);
        renderer.setRenderTarget(target);
        pipes.updateForRender = o => pipes.getForRender(o, promises);
        try { void look.renderAsIs(); } finally {
          pipes.updateForRender = ownPipes;
          renderer.setRenderTarget(was);
          if (cur) { setPost(cur.r); applyRung(cur.r, cur.scale, cur.index, true); }
        }
        await Promise.all(promises).catch(() => undefined);
        target.dispose();
        settings.set(next);
      }
    } finally { isWarming = false; for (const done of warmedWaiters.splice(0)) done(); }
  };
  /** Those waiting for the settings asked for to be in. */
  const warmedWaiters: (() => void)[] = [];
  const waitWarmed = () => new Promise<void>(done => warmedWaiters.push(done));
  let lastFrameAt = 0, drawnAt = 0;
  /** The canvas's size (CSS px) and the device's pixel ratio the picture was last fitted to (draw: -1 to fit again). */
  const fitted = { w: -1, h: -1, ratio: 0 };
  // The slow frames after the first (the owner: "big almost 10s freezes always before explosions"): each over SLOW ms,
  // with the battle's time it was drawn at; the look smoke fails on any over its limit.
  const slow: { ms: number; at: number }[] = [];
  report.slow = slow;
  // ?hide=a,b: the scene's parts hidden (a measure of what each costs; not for play).
  for (const name of (new URLSearchParams(location.search).get('hide') ?? '').split(',').filter(Boolean)) for (const o of look.parts[name] ?? []) o.visible = false;
  stages.view = Math.round(performance.now() - t0);
  // The world as the sand table's model (tableWorld.ts): what the table draws of it, and how.
  let tableFog: THREE.Fog | THREE.FogExp2 | null = null, tableFogNode: unknown = null, wasStill = false;
  // (Cut to the patch's square while on the table: the far ground, the woods and the houses round it are the relief's.)
  // (The scene's things under one clipping group from the view's making, its planes wide open in the battle and set to
  // the table's cut there: only the planes' numbers change between the two. Moved under it for the table and out again,
  // three built every material again for the battle's first frames.)
  const OPEN = 1e9, cutPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), OPEN), new THREE.Plane(new THREE.Vector3(-1, 0, 0), OPEN), new THREE.Plane(new THREE.Vector3(0, 0, 1), OPEN), new THREE.Plane(new THREE.Vector3(0, 0, -1), OPEN)];
  const cut = new THREE.ClippingGroup();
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
      if (on === isOnTable) {
        if (on) { const b = box ?? { x0: patch.box.x0, y0: patch.box.y0, x1: patch.box.x0 + patch.box.size, y1: patch.box.y0 + patch.box.size }; cutPlanes[0]!.constant = -b.x0; cutPlanes[1]!.constant = b.x1; cutPlanes[2]!.constant = b.y1; cutPlanes[3]!.constant = -b.y0; }
        return;
      }
      isOnTable = on;
      // (Taken by the table: the canvas and the renderer's settings the table's until the battle's next frame takes them
      // back.)
      if (on && viewSettings) isSizing = false;
      if (on) {
        tableFog = scene.fog; scene.fog = null; tableFogNode = fogged.fogNode; fogged.fogNode = null; wasStill = still.isOn(); still.setOn(true);
        const b = box ?? { x0: patch.box.x0, y0: patch.box.y0, x1: patch.box.x0 + patch.box.size, y1: patch.box.y0 + patch.box.size };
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
  };
  const view: View & { inset: Inset; gpuMs(): number | null; gpuPasses(): PassTimes; waitGpu(): Promise<void>; table: TableWorld; standInsUpright(): Promise<{ upright: number; flipped: number }[]> } = {
    table,
    ...(look.marks ? { marks: look.marks.layer } : {}),
    footprint: k => look.footprint?.(k) ?? null,
    showField: on => { if (look.marks) look.marks.u.field.value = on; },
    /** Resolves once the GPU has done all the work sent so far (frame times measured with the GPU waited for). */
    waitGpu: async () => { await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device?.queue.onSubmittedWorkDone(); },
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
    ...(look.marks ? { undrain: { sat: look.marks.u.undrainSat, gain: look.marks.u.undrainGain } } : {}),
    listen(on) { picks = on; },
    restartTiming() { lastFrameAt = 0; settings.restart(); restartLayers(); },
    draw(s0: Snapshot) {
      const s = bench ? bench.snapshot(s0) : s0;
      // (A view built behind another screen takes the canvas on its first frame: its size and pixel ratio, its rung's.)
      // (And again on the first frame back from the sand table ("again", or the next mission on the place): the table set
      // the renderer for itself (its rung's size, its shadows and exposure), and the battle drawn with them on a laptop
      // rung was the wrong size and built every material again.)
      // (The world taken back from the table too, whatever the table did: the battle never draws with the table's cut,
      // its hidden sky and ground, or its static sun.)
      if (!isSizing) { isSizing = true; if (isOnTable) table.setOnTable(false); const mine = own ?? viewSettings; if (mine) put(mine); viewSettings = settingsOf(); host = own = null; fitted.w = -1; }
      // (The window's size read every frame, not trusted to a resize event: one during the table's dive or the hand-over
      // came while the table held the canvas and the battle's listener was not yet on, and the battle stayed at the old
      // size, its picture stretched to the new window (the owner's fullscreen mid-dive: the watch's hit areas 70 to 110 px
      // off the watch drawn).)
      const fitW = canvas.clientWidth || innerWidth, fitH = canvas.clientHeight || innerHeight;
      if (fitW !== fitted.w || fitH !== fitted.h || devicePixelRatio !== fitted.ratio) { Object.assign(fitted, { w: fitW, h: fitH, ratio: devicePixelRatio }); settings.reapply(); view.resize(fitW, fitH); report.fit = { w: fitW, h: fitH, aspect: cam.aspect }; }
      stages.firstDraw ??= Math.round(performance.now() - t0);
      // (Its clock gone back, whatever the route to it (the pause menu's restart, the result's "again", the table): the
      // layers started again too.)
      if (s.clock.time < drawnAt - 0.25) restartLayers();
      // One frame in flight at a time (the post chain renders asynchronously): a draw asked for meanwhile changes nothing,
      // neither the camera nor any layer, so a frame is drawn wholly with the camera and the snapshot it began with (the
      // owner at 3 fps: "the symbology lags the 3d view").
      if (inFlight) return;
      // (The sun's cascades, made on its first draw, kept to the shadows' setting: setSunShadows does nothing when they are.)
      const held = settings.state().settings;
      setSunShadows(look.sun, held.shadows, stillShadows.isStill(held));
      measure();
      // (Casters added since: the vehicles' and aircraft's models as they come.)
      if (++drawn % 120 === 0) steadyShadowKeys(scene, keyed);
      const now = performance.now();
      // The trees each band draws (the look smoke checks the woods are drawn: the lead found them bare once).
      if (look.woods) report.trees = { ...look.woods.stats };
      place(s.camera);
      guns.update(s.aircraft, s.clock.time, perPx);
      boom.update(s.marks, s.units, s.clock.time, cam, s.clock.isPaused, guns.starts());
      bits.update(s.marks, s.units, s.clock.time, cam, s.clock.isPaused);
      // (The shake by the view's height, 720 p its measure; the punch a zoom of up to 2 %.)
      shakeCamera(boom.shake() * viewH / 720, s.camera);
      cam.zoom = 1 + 0.02 * boom.punch();
      cam.updateProjectionMatrix();
      drawnAt = s.clock.time;
      fire.update(s.unitShots ?? [], s.clock.time);
      units.update(s.units, perPx, s.clock.time, fire.isRaised);
      panels.update(s.prepared ?? [], s.units, perPx, units.deckOf);
      para?.update(s.para?.drops ?? [], s.para?.cloths ?? [], s.para?.held ?? [], s.clock.time, perPx, s.para?.nests ?? []);
      (report as Record<string, unknown>).para = { ...(para?.group.userData.report ?? {}), loaded: !!para, inScene: !!para?.group.parent };
      spots.update(s.prepared ?? [], perPx);
      blobs.update(s.units);
      // The enemy's pins and finding rings on theirs only (ours are marked by their panel).
      const theirs = s.units.some(u => u.side === 'ours') ? s.units.filter(u => u.side !== 'ours') : s.units;
      markers.update(theirs, cam, perPx);
      updatePosts(s.positions ?? [], s.units, s.clock.time);
      setMood(s, now);
      reach.update(SHOW_REACH ? s.aa ?? [] : [], s.clock.time, perPx);
      for (const k of ['rounds', 'sparks', 'trails', 'flashes'] as const) { (extra[k] as unknown[]).length = 0; (extra[k] as unknown[]).push(...reach.extra[k], ...fire.extra[k], ...boom.extra[k], ...guns.extra[k]); }
      // The houses brought down: hidden, their collapses played from their fall, their dust with the smoke.
      look.collapses?.sync(s.fallen ?? NO_FALLEN, s.clock.time, cam.position, s.staged ?? NO_STAGED);
      // (The props wrecked where the bursts have landed by now.)
      look.props?.update(s.marks, s.clock.time);
      spans.sync(s.bridges, s.bridgesDown, s.clock.time);
      pontoons.sync(s.crossings, s.clock.time);
      if (s.fallen !== fallenFor) { fallenFor = s.fallen ?? null; fallenSet.clear(); for (const f of s.fallen ?? NO_FALLEN) fallenSet.add(f.index); }
      eyeAt.x = cam.position.x; eyeAt.y = -cam.position.z;
      houseDamage.sync(s.staged ?? NO_STAGED, fallenSet, s.clock.time, eyeAt);
      // (Their smoke with the posts': the list is made afresh each frame by updatePosts.)
      for (const sg of houseDamage.signals) postSignals.push(sg);
      // (The houses' fires and the strikes' ground fires, one layer of flames.)
      allFires.length = 0;
      for (const f of look.collapses?.fires ?? NO_FIRES) allFires.push(f);
      for (const f of boom.fires) allFires.push(f);
      flames.update(allFires, performance.now() / 1000, cam);
      // (The landmarks the rules have felled, at their time; all standing again for a new battle.)
      const fallenNow = s.fallen ?? NO_FALLEN;
      if (fallenNow.length < landmarksSeen) look.standLandmarks();
      for (let k = Math.min(landmarksSeen, fallenNow.length); k < fallenNow.length; k++) look.fellLandmark(fallenNow[k]!.index, fallenNow[k]!.t);
      landmarksSeen = fallenNow.length;
      loose.length = 0;
      loose.push(...reach.puffs, ...fire.puffs, ...boom.puffs, ...bits.puffs, ...(para?.dust ?? []), ...(look.collapses?.dust ?? []), ...look.landmarkDust(s.clock.time));
      smokes.update(s.marks, s.clock.time, cam, s.units, postSignals, loose, s.smokes ?? []);
      // (For the checks: the smoke screens standing, and the first one's centre.)
      (report as Record<string, unknown>).screens = s.smokes?.length ? [s.smokes.length, Math.round(s.smokes[0]!.x), Math.round(s.smokes[0]!.y), s.smokes[0]!.t] : 0;
      planes.update(s.aircraft, perPx, heightAt, aircraft3d.hasModel);
      aircraft3d.update(s, perPx);
      // (The roadblocks' tracer drawn as the guns' fire; the anti-aircraft's searching rounds and ranging trails added.)
      fx.update(postFire.length ? { ...s, aaGuns: [...s.aaGuns, ...postFire] } : s, cam, perPx, extra);
      if (win) {
        // The attack aircraft: the fleet's first HOG, the A-10 the window's model is (the trial's one window).
        lastHud = s.hud;
        winAsset = s.hud?.assets.findIndex(a => (a.spec.template ?? a.spec.id) === 'hog' && a.state.kind !== 'down') ?? -1;
        if (winAsset >= 0) win.update(s, winAsset, cam.aspect);
        const b = win.box(), r = canvas.getBoundingClientRect();
        if (hit) Object.assign(hit.style, { left: `${r.left + ((b.x0 + 1) / 2) * r.width}px`, top: `${r.top + ((1 - b.y1) / 2) * r.height}px`, width: `${((b.x1 - b.x0) / 2) * r.width}px`, height: `${((b.y1 - b.y0) / 2) * r.height}px` });
      }
      // (No sphere of a flash: the explosions draw theirs.)
      marks.update(theirs, [], s.marks, s.clock.time, perPx);
      // (The woods scorched by the landed bursts: the picture only, from the same record, so a replay draws the same.)
      if (!SCORCH_OFF) look.scorch?.sync(s.marks);
      // (The layers' JavaScript this frame, ms, for the measure.)
      report.cpuMs = +(performance.now() - now).toFixed(2);
      stages.firstCpu ??= Math.round(performance.now() - now);
      inFlight = true;
      // The camera this frame is drawn with: the one on the screen once it is shown (project, groundAt, metresPerPx).
      drawing.copy(cam);
      // (The draws counted over the frame's every pass, for the measures: window.__look.draws.)
      renderer.info.autoReset = false;
      renderer.info.reset();
      const submit = performance.now();
      // (The frames are timed finished, one to the next: a frame asked for while one is drawn is skipped, so the
      // draws' own pace is the screen's, not the picture's.)
      renderer.setRenderTarget(battleTarget());
      // (The page's marks for this frame sent with the camera it is drawn with.)
      look.marks?.layer.end(cam, rect.width, rect.height);
      const rendered = look.render();
      renderer.setRenderTarget(null);
      void rendered.then(() => { copyToCanvas(true); fadeOver(); land(); shown.copy(drawing); const done = performance.now(); report.submitMs = +(done - submit).toFixed(2); report.draws = renderer.info.render.drawCalls; stages.firstSubmit ??= Math.round(done - submit); if (lastFrameAt) { settings.frame(done - lastFrameAt); frameLog()?.push(done - lastFrameAt, drawnAt, done); if (done - lastFrameAt > SLOW && slow.length < 200) slow.push({ ms: Math.round(done - lastFrameAt), at: +drawnAt.toFixed(2) }); } lastFrameAt = done; report.frameMs = +settings.state().ms.toFixed(1); }).then(() => { stages.firstFrame ??= Math.round(performance.now() - t0); }).then(() => win?.renderPicture()).finally(() => { inFlight = false; readGpu(); });
    },
    resize(width, height) {
      if (isSizing) renderer.setSize(width, height, false);
      cam.aspect = width / Math.max(1, height);
      cam.updateProjectionMatrix();
      look.overlay.camera.aspect = cam.aspect;
      look.overlay.camera.updateProjectionMatrix();
    },
    groundAt: pick,
    project(p) {
      const r = rect;
      v.set(p.x, p.z, -p.y).project(shown);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, isVisible: v.z < 1 && v.z > -1 };
    },
    metresPerPx: p => shownPerPx(p.x, p.y, p.z),
    async inset(from, target) {
      await look.inset(from, target);
      const ms = await renderer.resolveTimestampsAsync('render');
      return typeof ms === 'number' ? ms : null;
    },
    crossFade(from, seconds = 0.4) {
      fade.mat?.dispose();
      fade.mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      // (The picture as the screen showed it: graded, tone-mapped and encoded already by the table's chain, so drawn
      // as it is, with the renderer's output left linear: encoded again here it came out washed out, a pale cream.)
      fade.mat.colorNode = texture(from.texture).rgb;
      fade.mat.opacityNode = fadeLeft;
      fade.quad = new THREE.QuadMesh(fade.mat);
      fade.at = NaN;
      fade.seconds = seconds;
      landed = false;
    },
    dispose() {
      fade.mat?.dispose();
      // Everything the look built on the GPU first, while it is all still in the scene (the layers' own dispose takes
      // their meshes out of it): the scene's every geometry, material, texture and shadow map (the ground, the woods,
      // the village, the aircraft and vehicle models, the layers), the overlay's, the post chain's targets (the one-page
      // way back: a trip left about 1 GB, one-page-leak-2026-11-27.md).
      (look.post as { dispose?(): void } | undefined)?.dispose?.();
      // (The look scene's own share by its own dispose, the Architect's; the rest, the battle's layers, by the walk.)
      look.dispose();
      disposeScene(look.overlay.scene, [], renderer);
      report.freed = disposeScene(scene, [], renderer);
      copy.target.dispose();
      (copy.quad?.material as THREE.Material | undefined)?.dispose();
      units.dispose();
      marks.dispose();
      markers.dispose();
      smokes.dispose();
      planes.dispose();
      aircraft3d.dispose();
      blobs.dispose();
      win?.dispose();
      hit?.remove();
      fx.dispose();
      boom.dispose();
      pontoons.dispose();
      bits.dispose();
      if (isOwn) renderer.dispose();
    },
  };
  view.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
  // Every shader built behind the loading screen, not at the first burst (warmUp.ts).
  // ... for each rung this machine is likely to use (a rung's lights, shadows, ground, houses and post chain are its own
  // shaders: the automatic choice moves rungs in the first seconds on a laptop), then its rung put back.
  // (three releases a pipeline, and its shaders, as soon as no object uses it: a rung put back after its warm-up
  // dropped all it built, and the next change to it built them again. Kept: a few hundred small GPU objects.)
  const pipelines = (renderer as unknown as { _pipelines: { _releasePipeline(p: unknown): void; _releaseProgram(p: unknown): void } })._pipelines;
  pipelines._releasePipeline = () => {};
  pipelines._releaseProgram = () => {};
  /** The warm-up behind another screen: each likely rung's shaders built off the screen, a slice a frame, into a target
   * of the canvas's size (the post chain's last quad draws into the renderer's target: the canvas is left alone). */
  /** The rungs whose shaders are built (warmBehind's start rung, then warmMore's). */
  const warmedRungs = new Set<number>();
  /** The post chains warmed behind the table (graphicsSettings.ts postKey), each once. */
  const warmedPost = new Set<string>();
  /** The likely rungs not yet warmed, built behind the table while it shows the world laid in (its lamp lit), a slice
   * a frame, until `signal` (the table's Start, or the world handed back): each slice the world taken off the table, the
   * rung put on, drawn off the screen through the battle's chain, and all put back in the same task (warmUp.ts
   * warmShown), so the table never draws it so; the post chain set for the rung meanwhile (the table never draws it),
   * its own put back at the end or at once on `signal`. A rung set before it is warmed builds then. */
  async function warmMore(signal: AbortSignal): Promise<void> {
    // (The settings' own rung if not yet warmed, then the post chains one press of the panel away, each once.)
    const rest = [...(warmedRungs.has(warmFrom) ? [] : [rungOf(warmFrom)]), ...postVariants(rungOf(warmFrom)).filter(r => !warmedPost.has(postKey(r)))], cur = applied, mine = viewSettings ?? own;
    if (!rest.length || !cur || !mine || onTableCut === null) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), target = new THREE.RenderTarget(Math.max(1, size.x), Math.max(1, size.y));
    const pipes = (renderer as unknown as { _pipelines: { updateForRender(r: unknown): void; getForRender(r: unknown, p: Promise<unknown>[] | null): void } })._pipelines;
    const tableCut = onTableCut;
    // (Sent at once, with the view's settings on only round the sending; its pipelines' promises returned.)
    const offScreenNow = (): Promise<unknown> => {
      const promises: Promise<unknown>[] = [], was = renderer.getRenderTarget(), ownPipes = pipes.updateForRender, theirs = settingsOf();
      put(mine);
      renderer.setRenderTarget(target);
      pipes.updateForRender = r => pipes.getForRender(r, promises);
      try { void look.renderAsIs(); } finally { pipes.updateForRender = ownPipes; renderer.setRenderTarget(was); put(theirs); }
      return Promise.all(promises);
    };
    const putPost = () => setPost(cur.r);
    signal.addEventListener('abort', putPost, { once: true });
    try {
      for (const r of rest) {
        const key = postKey(r);
        setPost(r);
        report[`warmMore ${key}`] = await warmShown(scene, offScreenNow, signal, {
          enter: () => { table.setOnTable(false); applyRung(r, r.scale, -1, true); },
          leave: () => { applyRung(cur.r, cur.scale, cur.index, true); table.setOnTable(true, tableCut); },
        });
        stages[`warmMore ${key}`] = Math.round(performance.now() - t0);
        warmedPost.add(key);
        if (r === rungOf(warmFrom)) warmedRungs.add(warmFrom);
      }
    } finally {
      signal.removeEventListener('abort', putPost);
      putPost();
      target.dispose();
    }
  }
  async function warmBehind() {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), target = new THREE.RenderTarget(Math.max(1, size.x), Math.max(1, size.y));
    // Each slice's pipelines made by the GPU's own compiler in the background (createRenderPipelineAsync), in the very
    // passes the battle draws with, the slice waiting for them without holding the page: three makes a pipeline that way
    // only while it is given a list for their promises (its compileAsync does), else at once in the draw, and the draw
    // waited for the GPU's compiler (setPipeline: a second and more in one frame behind the table).
    const pipes = (renderer as unknown as { _pipelines: { updateForRender(r: unknown): void; getForRender(r: unknown, p: Promise<unknown>[] | null): void } })._pipelines;
    // (The pipelines waited for with the host's settings back on: they take frames, and the host's frames drawn
    // meanwhile with the view's own settings on (a laptop rung's table without shadows, the world with them) made the
    // table build its every material again each frame: 190 s to lay a world in at ?rung=5.)
    const offScreen = async (): Promise<Sent> => {
      const promises: Promise<unknown>[] = [];
      await asOwn(async () => {
        const was = renderer.getRenderTarget(), ownPipes = pipes.updateForRender;
        renderer.setRenderTarget(target);
        pipes.updateForRender = r => pipes.getForRender(r, promises);
        let drawn: Promise<void>;
        try { drawn = look.render(); } finally { pipes.updateForRender = ownPipes; renderer.setRenderTarget(was); }
        await drawn;
      });
      return { wait: Promise.all(promises) };
    };
    place({ at: { x: LOADING.x, y: LOADING.y }, az: LOADING.az, el: LOADING.el, dist: LOADING.dist });
    try {
      // Every texture uploaded first, a few a frame (their first draw uploaded them all at once).
      // (Every bound worked out first, a few a frame: the warm-up's first draw worked them out in one.)
      await boundInSlices([scene, look.overlay.scene], signal);
      report.uploaded = await uploadInSlices(renderer, scene, signal, [look.overlay.scene]);
      stages.uploaded = Math.round(performance.now() - t0);
      // (The start rung only, before the table's lamp is lit (the owner on his laptop: "the game never starts": the five
      // likely rungs warmed first). The rest warmed behind the table after (warmMore), for as long as it is shown.)
      const rungs = [warmFrom];
      for (const [n, k] of rungs.entries()) {
        applyRung(rungOf(k), rungOf(k).scale, k);
        const r = await warmInSlices(scene, offScreen, signal, f => progress(BUILT_SHARE + (1 - BUILT_SHARE) * ((n + f) / rungs.length)));
        stages[`warmRung${k}`] = Math.round(performance.now() - t0);
        report[`warmRung${k}`] = r;
        warmedRungs.add(k);
      }
      // The page's own pictures drawn into their targets with the view's settings on (the unit shelf's: drawn behind the
      // table with the table's, its every material was built again in the dive, Rendering measured, 2026-12-02).
      for (const draw of options.warmDraws ?? []) await asOwn(async () => { draw(); });
      // The cross-fade's quad drawn once, unseen (opacity 0, over the canvas as it will be): its pipeline built now, not
      // on the battle's first frame.
      // The copy's quad onto the canvas drawn once, unseen (opacity 0), its pipeline built now.
      copy.opacity.value = 0;
      copyToCanvas(false);
      copy.opacity.value = 1;
      const probe = new THREE.RenderTarget(1, 1);
      view.crossFade?.(probe, 1e-6);
      if (fade.mat) { fade.at = performance.now(); fadeLeft.value = 0; fadeOverOnce(); fade.mat.dispose(); fade.quad = fade.mat = null; }
      probe.dispose();
    } finally { target.dispose(); }
  }
  // (?warmFrom=N: as if the machine started at rung N: a measure of the laptop's loading on a fast card.)
  // (?rung=N holds rung N, so the warm-up starts there too: from the adapter's rung, a fast card's 0, the
  // battle at ?rung=5 built some 240 of the world's pipelines on its first frames.)
  const warmFrom = Number(new URLSearchParams(location.search).get('warmFrom') ?? (heldRung !== null ? firstRung : -1));
  // The position's things built before the shaders are (their first draw after the warm-up built them again: 245 ms).
  updatePosts(options.positions ?? [], [], 0);
  // (Before the shaders are built, so the warm-up builds them with the test.)
  gather();
  // (The small instanced meshes' matrices in storage buffers, before their shaders are built: storageInstances.ts.)
  report.storageInstances = storageInstances(scene) + storageInstances(look.overlay.scene);
  steadyShadowKeys(scene, keyed);
  if (behind) await warmBehind(); else for (const k of [warmFrom]) { applyRung(rungOf(k), rungOf(k).scale, k); await warmUp(scene, () => look.render()); }
  settings.reapply();
  if (behind) { stages.warm = Math.round(performance.now() - t0); return view; }
  // The start rung drawn once more and the GPU let finish all it was given: the warm-up's shaders are compiled on the
  // GPU's side after the draws are sent, and the first frames of play waited seconds for them.
  await look.render();
  await (renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<void> } } }).device?.queue.onSubmittedWorkDone();
  stages.warm = Math.round(performance.now() - t0);
  return view;
}
