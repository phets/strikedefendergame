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
import { createChapterTable } from './chapterTable';
import { createWorldLayer } from './worldLayer';
import { installTableHook, tripsOf } from './tableHook';
import { beginStartup, gameReady, isStarting, openingShare, openingStep, setStartProgress, startShare } from '../../game/startup';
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

/** How long the olive screen takes to fade over the opening, s; how long the loading takes before its bar fades in
 * on the olive screen, s (the owner, 2026-12-11: "If it takes more than 5s add a small simple loading bar"). */
const PICTURE_FADE_S = 0.6, BAR_AFTER_S = 5;

/** The chapter screen in `host`, drawn on the page's `gpu`: `chapters` in the order of play (their missions, the table
 * `balance` they are laid over), each one's model in `models`, chapter `focus` the one in the case; `controls` what its
 * picks and presses call. */
export async function createTableScreen(host: HTMLElement, chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, balance: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, gpu: Gpu): Promise<TableScreen> {
  const hook = installTableHook();
  // (The page's start: every warm-up whole until the start is done, src/game/startup.ts.)
  beginStartup();
  runLoadingBar();
  const startedAtMs = performance.now(), root = mountRoot(host, gpu.canvas);
  const query = new URLSearchParams(location.search), openingOff = isOpeningOff(query);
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
  p.rig = createCameraRig(camera, titleShot(zargesLayout(0, TABLE.reliefZ), TABLE.top, camera.aspect), () => st.nowS);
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

/** The share of the start's progress left for laying the built world into the table (some 10 s of some 42 on the
 * 3070), shown moving by time. */
const START_LAID = 0.2;

/** The battle's loading, on the opening's still title frame (the owner, 2026-12-11: "The world must be built when
 * the scene is static and only the 1985 is being filled in"): the chapter's case (built behind the olive screen
 * already, or now after a map's switch), then the picked mission's world built and laid into the map, its every shader
 * warmed (or at once should one fail), its progress the start's (src/game/startup.ts startProgress: the 1985 fill);
 * then the start done: the game ready, the opening told (it opens the case), the checks told (their `ready`). */
function load(p: TableParts): Promise<void> {
  const { st, hook } = p;
  const built = p.table.ensure().then(() => { p.input.reportPick(); });
  let isLaid = false, builtAt = 0;
  // (The world's build and warm-up, START_LAID of it left for laying it into the table, moving by time.)
  setStartProgress(() => {
    const picked = st.picked;
    if (isLaid || !picked || st.told !== picked) return isLaid ? 1 : 0;
    const w = st.controls.progress(picked);
    if (w < 1) return (1 - START_LAID) * startShare(w);
    builtAt ||= performance.now();
    return 1 - START_LAID + START_LAID * 0.95 * (1 - Math.exp(-(performance.now() - builtAt) / 4000));
  });
  const world = built.then(() => (st.picked ? st.controls.whenReady(st.picked).then(() => p.world.laidIn()) : undefined));
  void world.then(() => { isLaid = true; }, () => { isLaid = true; });
  // (The chapter's briefings painted with it, the case opening once they are in too: the first press on a mission
  // brings its briefing down at once, tableBrief.ts preload.)
  const briefs = built.then(() => p.brief.preload());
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

/** The screen drawn: the olive screen (the owner, 2026-12-11, "a flat military olive green screen with POINT ALPHA 1985
 * written in military font, small, in the middle of the screen", index.html and look/game.html `#splash`) faded over
 * the opening's first frame, the checks' hook set and their clock started. */
function shown(p: TableParts, startedAtMs: number): void {
  const { hook } = p;
  p.root.dataset.smoke = 'chapter';
  window.__tableShownAt ??= performance.now();
  hook.builtMs = Math.round(performance.now() - startedAtMs);
  hook.ready = !isStarting();
  // (The look's old loading meter (look/game.html) is not this screen's.)
  document.getElementById('loading')?.remove();
  fadeOlive();
}

/** The olive screen's loading bar (`#splash i`), shown once the opening's own load has taken BAR_AFTER_S, its width
 * that load's share done (src/game/startup.ts `openingShare`), until the olive screen goes. */
function runLoadingBar(): void {
  const olive = document.getElementById('splash'), bar = olive?.querySelector<HTMLElement>('i');
  if (!olive || !bar) return;
  const tick = () => {
    if (!olive.isConnected) return;
    if (performance.now() / 1000 > BAR_AFTER_S) bar.style.opacity = '1';
    bar.style.setProperty('--done', `${openingShare()}`);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** The olive screen faded off the opening, then taken away. */
function fadeOlive(): void {
  const olive = document.getElementById('splash');
  if (!olive) return;
  olive.style.transition = `opacity ${PICTURE_FADE_S}s linear`;
  requestAnimationFrame(() => { olive.style.opacity = '0'; });
  setTimeout(() => olive.remove(), PICTURE_FADE_S * 1000 + 50);
}

/** The screen the outer loop holds (src/game/stage.ts TableScreen). */
function screenOf(p: TableParts): TableScreen {
  return { show: p.table.show, prepare: p.trips.prepare, open: p.trips.open, dispose: p.trips.dispose };
}
