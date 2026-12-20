/**
 * The chapter screen (a video game; the owner's opening and case chooser, 2026-12-11): a blue-grey Formica table in
 * the dark under an overhead projector (room.ts), drawn on the page's one renderer (src/game/gpu.ts) under the look's
 * own grade, with its camera and its controls. One page from the table to the battle and back (the one-page plan,
 * src/game/stage.ts): nothing here loads a page.
 *
 * - **The opening** (tableOpening.ts), at every start, while the game loads: the FEZ GAMES slide on the projector, the
 *   Zarges dropped into the light, POINT ALPHA on its lid and the year's slide, 1985 filling as the start's true share
 *   is done; then the latches, the lid opening flat, the camera easing in. A click skips the show, not the loading.
 * - **The chooser** (the open case, Point Alpha's): the map in the lid with the mission slide over it, the foam tray in
 *   the base (tableScene.ts). Hover inks an area's border bolder, a press hatches it (its mission picked: its world
 *   built behind) and pulls the wall's screen down with its briefing (tableBrief.ts); START there starts it: the camera
 *   dives into the map to the battle's opening camera, its last frame handed over in memory. A press on a unit's DYMO
 *   label buys it.
 * - **After the battle** (`open`): the camera starts where the battle's ended and rises back to the open case; a star
 *   won is filled in live on the slide. Retry and Next start at once.
 *
 * The presses land on plain buttons laid over the picture (a mission's writing, a unit's label: `data-mission`,
 * `data-offer`; the briefing's START on the wall, `data-smoke="start"`) and on the pointer's place over the map. No sentence, nothing scrolls.
 * `window.__table` is the pictures' and the measures' hook (tableHook.ts).
 *
 * @module
 */
import { bakeSceneOf } from '../room/roomBakeScene';
import { OPS_ROOM } from '../room/opsRoom';
import * as THREE from 'three/webgpu';
import type { Gpu } from '../../game/gpu';
import type { ChapterModel } from '../../game/outerModel';
import type { TableControls, TableScreen } from '../../game/stage';
import { ktx2Loader } from '../../render/core/ktx2';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { EXAGGERATION } from './relief';
import { loadTableKit } from './tableArt';
import { NEAR_PLANE, titleShot } from './tableShots';
import { galleryShot, isOpsRoom } from '../room/opsRoom';
import { isLiveRoom, onOpsLayout } from '../room/opsLayout';
import { mountLiveReadout } from '../room/roomLiveDev';
import { createChapterTable } from './chapterTable';
import { createWorldLayer } from './worldLayer';
import { installTableHook, tripsOf } from './tableHook';
import { beginStartup, gameReady, isStarting, loadShareOf, openingShare, openingStep, setStartProgress, startProgress, startShare, whenGameReady } from '../../game/startup';
import { createCameraRig } from './cameraRig';
import { createHitLayer } from './hitLayer';
import { createTableState, nextOf, type TableParts } from './tableState';
import { freeScene } from './sceneMemory';
import { createTableRenderer } from './tableRenderer';
import { createTableInput } from './tableInput';
import { createTableFrames } from './tableFrames';
import { createTableTrips } from './tableTrips';
import { createTableBrief } from './tableBrief';
import { createOpening, isOpeningOff } from './tableOpening';
import { zargesLayout } from './zargesLayout';
import { forgetStar, TABLE } from './tableScene';
import { fadeIntro, followLoad, isIntroShown } from '../intro/introScreen';
import { tableShareOf } from '../intro/introTimeline';

/** The chapter screen in `host`, drawn on the page's `gpu`: `chapters` in the order of play (their missions, the table
 * `balance` they are laid over), each one's model in `models`, chapter `focus` the one in the case; `controls` what its
 * picks and presses call. */
export async function createTableScreen(host: HTMLElement, chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, balance: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, gpu: Gpu): Promise<TableScreen> {
  const hook = installTableHook();
  // (The page's start: every warm-up whole until the start is done, src/game/startup.ts.)
  beginStartup();
  // (The intro's held title's bar following the room's and the battle's load: src/ui/intro/introScreen.ts.)
  followLoad(() => tableShareOf(openingShare(), startProgress()));
  const startedAtMs = performance.now(), root = mountRoot(host, gpu.canvas);
  // (The intro is the opening now (the owner, 2026-12-20): under it the room opens at once, its load behind the held title.)
  const query = new URLSearchParams(location.search), openingOff = isOpeningOff(query) || isIntroShown();
  const rd = createTableRenderer(gpu, query);
  hook.rung = rd.heldAt ?? 0;
  rd.take();
  ktx2Loader(gpu.renderer);
  await loadTableKit();
  openingStep('kit');
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, NEAR_PLANE.least, 60);
  const st = createTableState(chapters, missions, balance, models, focus, controls, openingOff ? 'table' : 'opening');
  const p = makeParts({ st, root, camera, hook, rd }, gpu.canvas, query.has('timing'));
  p.input.listen();
  if (isLiveRoom()) liveDev(p);
  await p.trips.build();
  openingStep('room');
  // Behind the olive screen: the room warmed (its shaders made: the opening's first frames never wait), and the
  // chapter's case built and warmed (the battle's own load waits for the opening's still title frame).
  await p.trips.warmRoom();
  openingStep('warm');
  await p.table.ensure();
  openingStep('table');
  if (openingOff) { p.opening.opened(); void load(p); }
  Object.assign(hook, hookCalls(p), hookMeasures(p));
  // (The case dropped with the year's slide on, then open, each drawn once under the olive screen.)
  await p.frames.draw(openingOff ? [] : [[4.7, 0, false], [6, 0, false], [12, 1, true]]);
  shown(p, startedAtMs);
  const screen = screenOf(p);
  Object.assign(hook, hookTrips(p, screen));
  return screen;
}

/** The ops room's live mode (`?room=ops&live=1`): the frame-time readout on its hidden key, and the gallery's camera
 * moved to each new layout's (opsLayout.ts) while the room is shown. */
function liveDev(p: TableParts): void {
  mountLiveReadout(p.frames.recent);
  const L0 = zargesLayout(0, TABLE.reliefZ);
  onOpsLayout(lay => {
    if (p.st.view !== 'table') return;
    const shot = galleryShot(L0, TABLE.top, lay);
    p.camera.fov = shot.fov; p.camera.updateProjectionMatrix();
    p.rig.jumpTo(shot);
  });
}

/** The checks' trips to the battle and back without the battle (tableHook.ts tripsOf) on `screen`. */
function hookTrips(p: TableParts, screen: TableScreen) {
  const { st } = p, focusNow = () => st.chapters[st.at]!.id;
  return tripsOf({
    dive: p.trips.dive,
    handOver: id => { st.played = id; p.trips.leave(); screen.dispose(); },
    open: from => screen.open({ from, models: st.all, focus: focusNow() }),
    prepare: () => screen.prepare!({ models: st.all, focus: focusNow() }),
    memory: () => { const mem = p.rd.renderer.info.memory as { geometries: number; textures: number }; return { geometries: mem.geometries, textures: mem.textures }; },
  });
}

/** The screen's layer in `host`, over the page's `canvas` (see-through: only the hit areas are this screen's). */
function mountRoot(host: HTMLElement, canvas: HTMLCanvasElement): HTMLElement {
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: 'table-screen' }));
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:1';
  if (!canvas.style.position) canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  return root;
}

/** The screen's parts made round what is made first (`base`), each reading the others through the parts when it acts. */
function makeParts(base: Pick<TableParts, 'st' | 'root' | 'camera' | 'hook' | 'rd'>, canvas: HTMLCanvasElement, timing: boolean): TableParts {
  const { st, root, camera, rd } = base, p = { ...base } as TableParts;
  p.hitLayer = createHitLayer(root);
  p.world = createWorldLayer({ renderer: rd.renderer, camera, controls: st.controls, chapters: st.chapters, missions: st.missions, scene: () => st.scene, picked: () => st.picked, chain: () => ({ pipeline: rd.pipeline, worldPass: rd.worldPass }) });
  const L0 = zargesLayout(0, TABLE.reliefZ);
  p.rig = createCameraRig(camera, isOpsRoom() ? galleryShot(L0, TABLE.top) : titleShot(L0, TABLE.top, camera.aspect), () => st.nowS);
  p.table = createChapterTable(p);
  p.opening = createOpening(p, () => { void load(p); }, id => reload(p, id));
  p.input = createTableInput(p);
  p.frames = createTableFrames(p, canvas, timing);
  p.trips = createTableTrips(p);
  p.brief = createTableBrief(p);
  return p;
}

/** The checks' calls on the screen (tableHook.ts): pick, start, dive, the opening held, the clock held. */
function hookCalls(p: TableParts) {
  const { st, input } = p;
  return {
    pick: input.pick, start: input.start, dive: p.trips.dive, brief: p.brief.show,
    at: (sec: number | null) => { st.heldS = sec; },
    holdOpening: p.opening.hold, forgetStar, switchMap: p.opening.switchMap,
    now: () => st.nowS,
    lock: (ids: readonly string[]) => st.scene?.lock(ids),
    roomBake: () => {
      const room = st.room?.scene.getObjectByName(OPS_ROOM);
      return room && st.scene ? bakeSceneOf(room, st.scene.relief.mesh) : null;
    },
    lookFrom: (pos: readonly [number, number, number], look: readonly [number, number, number], fov: number) => {
      p.camera.fov = fov; p.camera.updateProjectionMatrix();
      p.rig.jumpTo({ pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov });
    },
  };
}

/** The checks' measures of the screen (tableHook.ts): the frames' paces and times, a place of the map on the screen,
 * the camera, whether a world is laid in. */
function hookMeasures(p: TableParts) {
  const { st, camera, rig } = p;
  const project = (x: number, y: number) => {
    const scene = st.scene!, v = scene.world(scene.relief.at(x, y, 0, scene.relief.mesh.scale.y * EXAGGERATION)).project(camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  };
  const cameraNow = () => {
    const d = camera.position.distanceTo(rig.look), r = st.scene?.relief;
    return { dist: r ? d / (r.scale * st.scene!.table.scale.x) : d, el: Math.asin((camera.position.y - rig.look.y) / d), fov: camera.fov, aspect: camera.aspect, ex: r?.mesh.scale.y ?? 1 };
  };
  const relief = () => { const r = st.scene?.relief; return r ? { w: r.w, d: r.d, cutW: r.cut.x1 - r.cut.x0, cutD: r.cut.y1 - r.cut.y0 } : null; };
  return { paces: p.frames.paces, frames: p.frames.measure, project, camera: cameraNow, model: () => ({ shown: p.world.isShown() }), relief };
}

/** The battle's loading, on the opening's still title frame and its loading sheet (the owner, 2026-12-11: "The world
 * must be built when the scene is static"): the chapter's case (built behind the olive screen already, or now after a
 * map's switch), then the picked mission's world built and laid into the map, its every shader warmed (or at once
 * should one fail), and the chapter's briefings painted; its progress the start's, every part of it by its usual time
 * (src/game/startup.ts loadShareOf: the sheet's ticks, the last only once all is in); then the start done: the game
 * ready, the opening told (it opens the case), the checks told (their `ready`). */
function load(p: TableParts): Promise<void> {
  const { st, hook } = p;
  const built = p.table.ensure().then(() => { p.input.reportPick(); });
  let isLaid = false, isBriefed = false;
  setStartProgress(() => {
    const picked = st.picked, isTold = !!picked && st.told === picked;
    const world = isLaid ? 1 : isTold ? startShare(st.controls.progress(picked)) : 0;
    return loadShareOf({ world, lay: isLaid ? 1 : isTold ? p.world.layShare() : 0, briefs: isBriefed ? 1 : p.brief.preloadShare() });
  });
  const world = built.then(() => (st.picked ? st.controls.whenReady(st.picked).then(() => p.world.laidIn()) : undefined));
  void world.then(() => { isLaid = true; }, () => { isLaid = true; });
  // (The chapter's briefings painted with it, the case opening once they are in too: the first press on a mission
  // brings its briefing down at once, tableBrief.ts preload.)
  const briefs = built.then(() => p.brief.preload());
  void briefs.then(() => { isBriefed = true; }, () => { isBriefed = true; });
  const done = () => { gameReady(); p.opening.ready(); hook.ready = true; };
  return Promise.all([world, briefs]).then(done, done);
}

/** A map's load with the case shut (tableOpening.ts switchMap): the old map taken out and freed, chapter `id` put in
 * the case, its map built and its world laid in, as the opening's load. */
async function reload(p: TableParts, id: string): Promise<void> {
  const { st } = p, k = st.chapters.findIndex(c => c.id === id);
  if (k < 0 || !st.room) return;
  p.world.hide();
  const old = st.room.unplace();
  if (old) { freeScene(old.lidPart); freeScene(old.basePart); }
  st.scene = null; st.at = k; st.picked = nextOf(st); st.hatched = null; st.told = null; st.kept = null;
  p.hitLayer.clear();
  p.table.drop();
  p.brief.free();
  await load(p);
}

/** The screen drawn: the intro's held title (src/ui/intro/introScreen.ts) set fading the moment the game is ready (its
 * fade's own short delay lets the room draw first: a loading screen still shown once the game is ready is a fault to
 * tools/smokeOwner.mjs), the checks' hook set and their clock started. */
function shown(p: TableParts, startedAtMs: number): void {
  const { hook } = p;
  p.root.dataset.smoke = 'chapter';
  window.__tableShownAt ??= performance.now();
  hook.builtMs = Math.round(performance.now() - startedAtMs);
  hook.ready = !isStarting();
  void whenGameReady().then(fadeIntro);
}

/** The screen the outer loop holds (src/game/stage.ts TableScreen). */
function screenOf(p: TableParts): TableScreen {
  return { show: p.table.show, prepare: p.trips.prepare, open: p.trips.open, dispose: p.trips.dispose };
}
