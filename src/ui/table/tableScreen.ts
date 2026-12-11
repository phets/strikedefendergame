/**
 * The chapter screen as an endless table (a video game; the owner's "infinite table"): the table (room.ts) with its
 * chooser's dossiers and each chapter's sand table (tableScene.ts) sunk in its middle, drawn on the page's one renderer
 * (src/game/gpu.ts) under the look's own grade (src/render/core/grade.ts), with its camera and its controls. One page
 * from the table to the battle and back, and between chapters (the one-page plan, src/game/stage.ts): nothing here
 * loads a page.
 *
 * - **The chooser** (the first screen): six dossiers in a row. A press on an open chapter's (or its number key) slides
 *   them off the frame and rises its sand map out of the table (about 1.5 s, chooser.ts); a locked one's shakes and
 *   the refusal sounds. Escape over the whole table sinks the map back and the dossiers return.
 * - **At a table.** The camera opens over the whole table and drifts; a press on a flag picks its mission and eases the
 *   camera to it (the mission plate shows its stars); Escape, or a press beside everything, goes back over the table.
 *   Each pick, and the suggested mission once at a table's opening, is told to the outer loop (`controls.pick`), which
 *   builds its world.
 * - **The start.** The start key's lamp says whether the picked mission's world is ready: dark while it is built, lit
 *   once it is. The start key, a second press on the picked flag, Enter or Space, or a mission's number key starts it:
 *   at once when its world is ready; else the press is kept (the lamp blinks) and the start follows the moment it is,
 *   never a wait half-way. The camera dives into the model and ends at the battle's opening camera
 *   (src/game/opening.ts), the heights easing from the model's raise to the real ground's over the last part; its last
 *   frame drawn into a render target, the hand-over goes to the battle in memory.
 * - **After the battle** (`open`): the camera starts where the battle's ended and pulls out to the mission's sign; a
 *   chapter the result opened is unlocked on the chooser (the map sinks back to it, then its dossier's seal, string and
 *   grey come off); with `next` given (Retry, Next) that starts at once and the unlocking waits for the chooser.
 * - A press on a desk model buys its offer (when the funds allow).
 * - The upgrade tree (treeStand.ts): a press on a unit's stand grows its tree out of its model (again: drops it; an
 *   unowned unit's tree all locked with its price at the foot, and a second press buys it),
 *   the rest of the table blurred (treeFocus.ts); a press on a lens (or the refit cap) picks it, a second press on it
 *   buys it (when the funds allow); any other press, or Escape, drops the tree.
 *
 * The presses land on plain buttons laid over the picture at each thing's place, moved every frame (the sound's
 * `data-sound`, the checks' `data-smoke` hooks on them). No sentence, nothing scrolls.
 *
 * Quality follows the battle's ladder (src/render/core/quality.ts): the rung an integrated chip starts at, or `?rung=`;
 * its resolution scale and its shadows. `window.__table` is the pictures' and the measures' hook (tableHook.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { TABLE } from './tableScene';
import type { Gpu } from '../../game/gpu';
import type { ChapterModel } from '../../game/outerModel';
import type { TableControls, TableScreen } from '../../game/stage';
import { ktx2Loader } from '../../render/core/ktx2';
import type { Balance } from '../../rules/spec';
import type { Chapter } from '../../rules/chapter';
import type { Mission } from '../../rules/mission';
import { EXAGGERATION } from './relief';
import { loadTableKit } from './tableArt';
import { titlePullOf } from './titleFocus';
import { createTableTree } from './tableTree';
import { NEAR_PLANE, overview } from './tableShots';
import { createSeats } from './tableSeats';
import { createWorldLayer } from './worldLayer';
import { installTableHook, tripsOf } from './tableHook';
import { beginStartup, gameReady, isStarting, setStartProgress, startShare } from '../../game/startup';
import { createCameraRig } from './cameraRig';
import { createHitLayer } from './hitLayer';
import { createTableState, modelAt, type TableParts } from './tableState';
import { createTableRenderer } from './tableRenderer';
import { createTableInput } from './tableInput';
import { createTableFrames } from './tableFrames';
import { createTableTrips } from './tableTrips';

/** The endless table in `host`, drawn on the page's `gpu`: `chapters` in the order of play (their missions, the table `balance`
 * they are laid over), each one's model in `models`, chapter `focus` the one at its table; `controls` what its picks
 * and presses call. */
export async function createTableScreen(host: HTMLElement, chapters: readonly Chapter[], missions: Readonly<Record<string, Mission>>, balance: Balance, models: Readonly<Record<string, ChapterModel>>, focus: string, controls: TableControls, gpu: Gpu): Promise<TableScreen> {
  const hook = installTableHook();
  // (The page's start: every warm-up whole until the start is done, src/game/startup.ts.)
  beginStartup();
  const startedAtMs = performance.now(), root = mountRoot(host, gpu.canvas);
  const query = new URLSearchParams(location.search);
  // The settings the player chose in the graphics panel (graphicsSettings.ts, kept in this browser), or the checks' ?rung.
  const rd = createTableRenderer(gpu, query);
  hook.rung = rd.heldAt ?? 0;
  rd.take();
  ktx2Loader(gpu.renderer);
  await loadTableKit();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, NEAR_PLANE.least, 60);
  // (The first screen is the chooser; the checks and the shot tools may open on the chapter's table: `?table`.)
  const st = createTableState(chapters, missions, balance, models, focus, controls, query.has('table') ? 'table' : 'chooser');
  // (The title's cut-out arriving from the lamp, on unless the page asks it off: `?titleFocus=off`.)
  st.isTitlePulled = titlePullOf(query);
  const p = makeParts({ st, root, camera, hook, rd }, gpu.canvas, query.has('timing'));
  p.input.listen();
  await p.trips.build();
  // Behind the loading screen, the room warmed as prepare() warms it (its first frames hold the page over a second
  // writing its textures): a break is allowed at the page's load, none once it shows.
  await p.trips.warmRoom();
  p.input.reportPick();
  Object.assign(hook, hookCalls(p), hookMeasures(p));
  await p.frames.draw();
  shown(p, startedAtMs);
  // (Every open chapter's sand table made behind the first frames, so a press on its dossier rises at once.)
  startDone(p, p.seats.ensureOpen());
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

/** The screen's layer in `host`, over the page's `canvas`. (See-through: the picture is the canvas's; only the hit areas
 * are this screen's. Its own layer, so the page's canvas, added to the page whenever it is made, never covers the
 * presses.) */
function mountRoot(host: HTMLElement, canvas: HTMLCanvasElement): HTMLElement {
  const root = host.appendChild(Object.assign(document.createElement('div'), { className: 'table-screen' }));
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:1';
  if (!canvas.style.position) canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  return root;
}

/** The screen's parts made round what is made first (`base`), each reading the others through the parts when it acts. */
function makeParts(base: Pick<TableParts, 'st' | 'root' | 'camera' | 'hook' | 'rd'>, canvas: HTMLCanvasElement, timing: boolean): TableParts {
  const { st, root, camera, hook, rd } = base, p = { ...base } as TableParts;
  // The hit areas over the picture: the full table's (made again with each table built), the room's tables'.
  p.hitLayer = createHitLayer(root);
  // The world built behind the table and laid into it (worldLayer.ts).
  p.world = createWorldLayer({ renderer: rd.renderer, camera, controls: st.controls, chapters: st.chapters, missions: st.missions, scene: () => st.scene, picked: () => st.picked, chain: () => ({ pipeline: rd.pipeline, worldPass: rd.worldPass }) });
  // The camera: from one view to the next, eased; a slow drift once there (cameraRig.ts).
  p.rig = createCameraRig(camera, overview(camera.aspect, 0), () => st.nowS);
  // The seats' tables, each built when its chapter is turned to, and their unlocking (tableSeats.ts).
  p.seats = createSeats(p);
  // The upgrade tree's presses and focus (tableTree.ts); its state is the table's own (tableScene.ts treeState).
  p.tree = createTableTree({
    scene: () => st.scene, hitLayer: p.hitLayer, camera, controls: st.controls, chapterId: () => st.chapters[st.at]!.id, show: next => p.seats.show(next), isBusy: () => st.busy, hook,
  });
  p.input = createTableInput(p);
  p.frames = createTableFrames(p, canvas, timing);
  p.trips = createTableTrips(p);
  return p;
}

/** The checks' calls on the screen (tableHook.ts): pick, start, dive, the room, a seat, an unlocking, a result's
 * unlocking rehearsed, the clock held. */
function hookCalls(p: TableParts) {
  const { st, input } = p;
  return {
    pick: input.pick, start: input.start, dive: p.trips.dive,
    room: () => { st.focused = null; input.toChooser(); },
    seat: (k: number) => input.choose(k),
    unlock: (k: number) => input.unlockAt(k),
    // (A result opening seat `k` rehearsed, its battle left out: the seat locked as takeOn locks it, made ready and the
    // room warmed as prepare() does behind the result, then its unlocking played as open() plays it.)
    afterResult: async (k: number) => {
      st.seats = st.seats.map((q, j) => (j === k ? { ...q, state: 'locked' } : q));
      p.seats.show(modelAt(st));
      await p.seats.readyToOpen(k);
      await p.trips.warmRoom();
      return performance.now();
    },
    at: (sec: number | null) => { st.heldS = sec; },
    titleFrom: () => st.room?.titleFromS() ?? null,
    now: () => st.nowS,
    lock: (ids: readonly string[]) => st.scene?.lock(ids),
    lookFrom: (pos: readonly [number, number, number], look: readonly [number, number, number], fov: number) => {
      p.camera.fov = fov; p.camera.updateProjectionMatrix();
      p.rig.jumpTo({ pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look), fov });
    },
    depot: () => { const s = st.scene; return s ? { ...s.hole, top: TABLE.top, stands: [...s.shelf.keys()] } : null; },
  };
}

/** The checks' measures of the screen (tableHook.ts): the frames' paces and times, a place of the relief on the screen,
 * the camera, whether a world is laid in. */
function hookMeasures(p: TableParts) {
  const { st, camera, rig } = p;
  const project = (x: number, y: number) => {
    const scene = st.scene!, v = scene.world(scene.relief.at(x, y, 0, scene.relief.mesh.scale.y * EXAGGERATION)).project(camera);
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight };
  };
  const cameraNow = () => {
    const d = camera.position.distanceTo(rig.look);
    return { dist: d / st.scene!.relief.scale, el: Math.asin((camera.position.y - rig.look.y) / d), fov: camera.fov, aspect: camera.aspect, ex: st.scene!.relief.mesh.scale.y };
  };
  // (The checks' read-out of the world on the table (tools/diveShots.mjs): whether it is laid in.)
  const relief = () => { const r = st.scene?.relief; return r ? { w: r.w, d: r.d, cutW: r.cut.x1 - r.cut.x0, cutD: r.cut.y1 - r.cut.y0 } : null; };
  return { paces: p.frames.paces, frames: p.frames.measure, project, camera: cameraNow, model: () => ({ shown: p.world.isShown() }), relief };
}

/** The share of the start's progress left for laying the built world into the table (some 10 s of some 42 on the
 * 3070), shown moving by time. */
const START_LAID = 0.2;

/** The page's start done (src/game/startup.ts) once every open chapter's sand table is made (`opened`) and the picked
 * mission's world built and laid into the table, its every shader warmed (or at once should it fail): the game ready,
 * the loading screen (look/game.html) let go and the checks told (their `ready`) only then, the table held meanwhile
 * (tableFrames.ts, tableInput.ts). (Started again later, a page's table is ready already: this changes nothing.) */
function startDone(p: TableParts, opened: Promise<unknown>): void {
  const { st, hook } = p, picked = st.picked;
  const world = picked ? st.controls.whenReady(picked).then(() => p.world.laidIn()) : Promise.resolve();
  // (The loading screen's fill: the picked world's build and warm-up, START_LAID of it left for laying it into the
  // table; the tables' own build is done before this, behind the screen's first frames.)
  let isLaid = false, builtAt = 0;
  void world.then(() => { isLaid = true; }, () => { isLaid = true; });
  setStartProgress(() => {
    if (isLaid || !picked) return isLaid ? 1 : 0;
    const w = st.controls.progress(picked);
    if (w < 1) return (1 - START_LAID) * startShare(w);
    builtAt ||= performance.now();
    return 1 - START_LAID + START_LAID * 0.95 * (1 - Math.exp(-(performance.now() - builtAt) / 4000));
  });
  const done = () => { gameReady(); document.getElementById('loading')?.remove(); hook.ready = true; };
  void Promise.all([opened, world]).then(done, done);
}

/** The screen drawn (the look's loading screen over it until the start is done, startDone); the checks' hook set
 * (tools/smokeOwner.mjs looks for a drawn screen) and their clock started. */
function shown(p: TableParts, startedAtMs: number): void {
  const { st, hook, tree } = p;
  p.root.dataset.smoke = 'chapter';
  // (The checks' clock: the table's first frame, and the world laid into it (tools/smokeOwner.mjs).)
  window.__tableShownAt ??= performance.now();
  hook.tree = () => { const k = tree.picked(); return { at: tree.at(), grown: st.scene?.tree?.grown() ?? 0, picked: k ? `${k.path}:${k.k}` : null, refusedAt: st.scene?.tree?.refusedAt() ?? NaN }; };
  hook.builtMs = Math.round(performance.now() - startedAtMs);
  // (At the page's start, ready only once the start is done: startDone.)
  hook.ready = !isStarting();
}

/** The screen the outer loop holds (src/game/stage.ts TableScreen). */
function screenOf(p: TableParts): TableScreen {
  return { show: p.seats.show, prepare: p.trips.prepare, open: p.trips.open, dispose: p.trips.dispose };
}

