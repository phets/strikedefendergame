/**
 * The battle's stopwatch (a video game's HUD; the owner's pick of 2026-11-27, placement A): a 1950s decimal stopwatch,
 * 3D MODELS' model (packed/props/stopwatch.glb), held still in the top-right corner of the view, turned toward the
 * screen's middle, drawn in the view's overlay scene (the look's post chain composites it over the world; the stand-in
 * view draws it after its scene). It replaces the clock plate and the wave's strip.
 *
 * - **The main hand** sweeps the game time: one turn ten game minutes, the dial's 0 to 9 the minutes, its hundred ticks
 *   six seconds each. **The window** at six o'clock prints the time; **the red figure** left of the centre the speed.
 * - **The sub-dial**, between the 0 and the centre, counts the next wave down: its scale printed for the countdown (30,
 *   60, 120 s), its hand at 0 as the wave comes in, its last five seconds in red; the wave's number in its window.
 * - **Paused**, the hands stop and the dial dims.
 * - **The crown** pauses and resumes (P, Space); **the pusher at two** goes faster (]), **at four** slower ([); **the
 *   pusher at ten** opens the pause panel (Escape). Each part sinks when pressed, by the pointer or its key; each press
 *   is told to the page (`strike:watch`, for Sound), and so is each of the countdown's last five seconds.
 *
 * The presses land on plain buttons laid over the parts' places on the screen (the sound's `data-sound`, the checks'
 * `data-watch`), in a host that keeps every press on the watch from the map. The host carries the readout for the
 * checks (`data-time`, `data-speed`, `data-paused`). No sentence anywhere (docs/HOUSE-RULES.md 0b).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { HudModel } from '../game/hudModel';
import { gltfLoader, ktx2Loader } from '../render/look/ktx2';
import { nextSpeed, type Clock } from '../rules/clock';
import { FACE, INK, loadTableKit, paint, Pen, type Painted } from './table/tableArt';
import { setKeepOut } from './edgeChip';
import { SOON_S, TURN_S, watchLook, type WatchLook } from './stopwatchLook';

/** The model's file (3D MODELS': assets/props/stopwatch, packed). */
const MODEL = new URL('../../packed/props/stopwatch.glb', import.meta.url).href;
/** Where the watch stands in the overlay camera's view: its depth (m), its height as a share of the view's (bow and
 * pushers included), the margin from the top and right edges (a share of the view's height), and its turn toward the
 * screen's middle (rad about x, y). */
const PLACE = { depth: 1, share: 0.34, margin: 0.025, tilt: 0.06, turn: -0.17 } as const;
/** How far the watch comes down each frame as the HUD arrives (from 1, up out of the frame, to 0: about a third of a
 * second at 60 frames a second, with the plates; feedback.css `kit-arrive`). */
const LAND_STEP = 0.05;
/** How long a pressed part stays down, ms. */
const PRESS_MS = 140;
/** The dials' paintings' sizes, px. */
const DIAL_PX = 768, SUB_PX = 384;

/** The parts that are pressed: the crown and the three pushers (the model's node names), by what they do. */
const PARTS = { crown: 'crown', faster: 'pusher_right_top', slower: 'pusher_right_bottom', menu: 'pusher_left' } as const;
type Part = keyof typeof PARTS;

/** The model's measures (its root's extras, m): the parts' travel when pressed. */
interface Extras { pressTravel: number }

/** The main dial's paper and its fixed printing (the grain, the decimal track, the minutes), painted once per page: its
 * grain reads the whole canvas back, which cost the battle's first frame about 200 ms when done on every redraw. */
let dialFace: HTMLCanvasElement | null = null;

/** The dial's fixed face, `px` across (dialFace). */
function faceOf(px: number): HTMLCanvasElement {
  if (dialFace?.width === px) return dialFace;
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
  // (Kept in memory, not on the GPU: the grain's read back is then a copy, not a wait on the GPU.)
  canvas.getContext('2d', { willReadFrequently: true });
  const p = new Pen(canvas);
  const c = px / 2, R = c - 6, g = p.g, ink = '#202426';
  const grad = g.createRadialGradient(c, c * 0.9, R * 0.1, c, c, R);
  grad.addColorStop(0, '#f1f2e6'); grad.addColorStop(1, '#dadccb');
  g.fillStyle = grad; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  p.grain(0.05, 3);
  const at = (a: number, r: number) => [c + Math.sin(a) * r, c - Math.cos(a) * r] as const;
  g.strokeStyle = ink; g.lineWidth = 2.5; g.beginPath(); g.arc(c, c, R * 0.96, 0, 7); g.stroke(); g.beginPath(); g.arc(c, c, R * 0.87, 0, 7); g.stroke();
  for (let k = 0; k < 100; k++) { const a = (k / 100) * Math.PI * 2, [x0, y0] = at(a, R * (k % 10 ? 0.9 : 0.84)), [x1, y1] = at(a, R * 0.96); p.line(x0, y0, x1, y1, ink, k % 10 ? 2 : 5); }
  // The minutes, outside the sub-dial's circle.
  for (let k = 0; k < 10; k++) { const [x, y] = at((k / 10) * Math.PI * 2, R * 0.75); p.text(`${k}`, x, y + 6, 104, ink, FACE.name, 'center'); }
  return (dialFace = canvas);
}

/** The main dial's printing for `w`: its fixed face (faceOf), the speed in red, the time's window, the mark. */
function drawDial(p: Pen, w: WatchLook): void {
  const c = p.w / 2, R = c - 6, g = p.g;
  g.drawImage(faceOf(p.w), 0, 0);
  // The speed, large and bold in red, left of the centre; the time in its window at six; the outfit's mark.
  // (The second thing the eye finds after the hands: large, heavy, outlined in its own red.)
  const size = R * 0.4, sx = c - R * 0.36, sy = c + R * 0.1;
  g.font = `${size}px "${FACE.name}"`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fit = Math.min(1, (R * 0.44) / Math.max(1, g.measureText(w.speed).width));
  g.font = `${size * fit}px "${FACE.name}"`;
  g.lineJoin = 'round'; g.lineWidth = R * 0.025; g.strokeStyle = INK.red; g.strokeText(w.speed, sx, sy);
  g.fillStyle = INK.red; g.fillText(w.speed, sx, sy);
  p.rect(c - R * 0.33, c + R * 0.36, R * 0.66, R * 0.22, '#1b1d1c', 8);
  p.text(w.time, c, c + R * 0.47 + 4, R * 0.17, '#efe9cf', FACE.num, 'center');
  // The seconds to the next wave, beside the sub-dial at about one o'clock (off the main hand's line in the minute it
  // spends over the sub-dial), red in the last seconds.
  if (w.toNext !== null) {
    // (In a window outlined in red, theirs: not read as one of the minutes.)
    const x = c + R * 0.42, y = c - R * 0.4;
    p.rect(x - R * 0.17, y - R * 0.12, R * 0.34, R * 0.24, w.isSoon ? INK.red : '#f4f1e2', 6);
    g.strokeStyle = INK.red; g.lineWidth = R * 0.025; g.strokeRect(x - R * 0.17, y - R * 0.12, R * 0.34, R * 0.24);
    p.text(`${Math.ceil(w.toNext)}`, x, y + 3, R * 0.19, w.isSoon ? '#fbf6e6' : INK.red, FACE.num, 'center', { most: R * 0.3 });
  }
  // The wave's number in a window at three o'clock (as a date's on a watch).
  if (w.wave) { p.rect(c + R * 0.26, c - R * 0.04, R * 0.28, R * 0.2, '#1b1d1c', 6); p.text(w.wave, c + R * 0.4, c + R * 0.06 + 3, R * 0.16, '#efe9cf', FACE.num, 'center'); }
  if (w.isStopped) { g.fillStyle = 'rgba(18,20,22,.24)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); }
}

/** The sub-dial's printing for `w`, made to read at about 45 px across: bold ticks, the last five seconds in red before
 * 0 (the hand runs back to it); its figure is printed beside it on the main dial (drawDial), off the main hand's line. */
function drawSub(p: Pen, w: WatchLook): void {
  const c = p.w / 2, R = c - 3, g = p.g, ink = '#202426';
  g.fillStyle = '#e6e8d8'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill();
  g.strokeStyle = ink; g.lineWidth = R * 0.06; g.beginPath(); g.arc(c, c, R * 0.95, 0, 7); g.stroke();
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; p.line(c + Math.sin(a) * R * 0.74, c - Math.cos(a) * R * 0.74, c + Math.sin(a) * R * 0.92, c - Math.cos(a) * R * 0.92, ink, k % 3 ? R * 0.035 : R * 0.07); }
  g.strokeStyle = INK.red; g.lineWidth = R * 0.16; g.beginPath(); g.arc(c, c, R * 0.82, -Math.PI / 2, -Math.PI / 2 + (5 / w.scale) * Math.PI * 2); g.stroke();
  if (w.isStopped) { g.fillStyle = 'rgba(18,20,22,.24)'; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); }
}

/** The stopwatch's model as loaded on each renderer: once per page (it was loaded and painted again for every battle,
 * about 350 ms off each, the Architect measured); a battle's end only takes it out of the overlay. */
const loaded = new WeakMap<THREE.WebGPURenderer, Promise<StopwatchModel>>();

/** The stopwatch's model on `renderer`, loaded once per page (buildStopwatch) and kept for every battle: called behind
 * the table, it is ready before the dive. A load that failed is tried again on the next call. */
export function loadStopwatch(renderer: THREE.WebGPURenderer): Promise<StopwatchModel> {
  let model = loaded.get(renderer);
  if (!model) {
    model = buildStopwatch(renderer);
    loaded.set(renderer, model);
    model.catch(() => loaded.delete(renderer));
  }
  return model;
}

/** The stopwatch's model, loaded and dressed on `renderer` (its dials' paintings made, the first painted), before the
 * battle's view is made: handed to the view (its overlay's parts), so the view's warm-up draws it in its real chain,
 * its pipelines and textures built before play (Rendering's way: compiling it later cost the battle's first frame
 * 105 to 184 ms). */
async function buildStopwatch(renderer: THREE.WebGPURenderer) {
  await loadTableKit();
  // (The page's KTX2 loader made here too: the stand-in view, unlike the look, never makes it.)
  ktx2Loader(renderer);
  const gltf = await gltfLoader().loadAsync(MODEL), root = gltf.scene, extras = (root.getObjectByName('stopwatch')?.userData ?? root.userData) as Partial<Extras>;
  const travel = extras.pressTravel ?? 0.0015;
  const node = (n: string) => root.getObjectByName(n)!;
  // The chrome reflects a room (its own map: nothing else in the overlay is lit by it).
  const env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  // (Lit by its reflection map alone: a light added to the overlay would change every lit overlay material's key.)
  root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.isMeshStandardMaterial) { m.envMap = env; m.envMapIntensity = 1.1; } });
  const dial: Painted = paint(DIAL_PX, DIAL_PX, p => p.fill('#ddd')), subArt: Painted = paint(SUB_PX, SUB_PX, p => p.fill('#ddd'));
  for (const [name, art, glare] of [['dial', dial, 0.7], ['subdial', subArt, 0.7]] as const) {
    const m = (node(name) as THREE.Mesh).material as THREE.MeshStandardMaterial;
    // (glTF's UVs read an image top down: no flip, as its own textures.)
    art.texture.flipY = false;
    // (The paper's own light a little, so its printing reads without a lamp on it.)
    m.map = art.texture; m.color.set(0xffffff); m.envMapIntensity = glare; m.emissiveMap = art.texture; m.emissive.set(0xffffff); m.emissiveIntensity = 0.5; m.needsUpdate = true;
  }
  ((node('crystal') as THREE.Mesh).material as THREE.MeshStandardMaterial).envMapIntensity = 0.35;
  const main = node('hand_main'), subHand = node('hand_sub'), parts = Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, node(n)])) as Record<Part, THREE.Object3D>;
  const rest = new Map(Object.values(parts).map(o => [o, o.position.clone()]));
  // The watch's group: turned toward the middle, scaled and placed in the overlay camera's frame each resize.
  const watch = new THREE.Group(), turn = new THREE.Group();
  turn.rotation.set(PLACE.tilt, PLACE.turn, 0.04);
  turn.add(root); watch.add(turn);
  const box = new THREE.Box3().setFromObject(turn), mid = box.getCenter(new THREE.Vector3());
  turn.position.copy(mid).multiplyScalar(-1);
  // (In front of the overlay's camera until it is placed: the view's warm-up draws it, so it must not be culled.)
  watch.position.set(0, 0, -PLACE.depth); watch.scale.setScalar(6);
  const look0 = watchLook(0, 1, false, false, { wave: 0, next: null });
  dial.redraw(p => drawDial(p, look0)); subArt.redraw(p => drawSub(p, look0));
  return { group: watch, turn, dial, subArt, main, subHand, parts, rest, travel, box, mid, env };
}

/** The stopwatch's model as loaded (loadStopwatch). */
export type StopwatchModel = Awaited<ReturnType<typeof buildStopwatch>>;

/** The stopwatch `model` in `host`, acting on `clock` (`menu` opens the pause panel), listening for its keys until
 * `signal` aborts. Returns how to place it in a view's overlay and its update for each frame. */
export function stopwatch(model: StopwatchModel, host: HTMLElement, clock: Clock, menu: () => void, signal: AbortSignal) {
  host.className = 'hud watch';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { group: watch, dial, subArt, main, subHand, parts, rest, travel, box, mid } = model;
  let camera: THREE.PerspectiveCamera | null = null;
  /** The watch's box on the screen, CSS px: the map's edge chips keep out of it (src/ui/edgeChip.ts). */
  const keepOut = { left: 0, top: 0, right: 0, bottom: 0 };
  /** The watch placed in the overlay camera's view: its height a share of the view's, its box inside the top-right
   * corner with a margin, at 1280 × 720 and wider. */
  const placeWatch = () => {
    if (!camera) return;
    const h = 2 * PLACE.depth * Math.tan((camera.fov * Math.PI) / 360), w = h * camera.aspect;
    watch.position.set(w / 2 - h * 0.2, h / 2 - h * 0.2, -PLACE.depth);
    // (Facing the camera before its own turn: the overlay's wide camera stretches whatever stands square in its corner.)
    watch.lookAt(camera.position);
    // Sized and moved by its box as the camera sees it (its near side larger in perspective): its height the share of
    // the view's, its top and right edges the margin inside the view's.
    for (let pass = 0; pass < 3; pass++) {
      const b = screenBox();
      if (!pass) watch.scale.multiplyScalar(PLACE.share / Math.max(1e-6, (b.y1 - b.y0) / 2));
      const s = screenBox(), m = PLACE.margin * 2;
      watch.position.x += ((1 - m) - s.x1) / 2 * w;
      watch.position.y += ((1 - m) - s.y1) / 2 * h;
      watch.lookAt(camera.position);
    }
    // Its box on the screen, for whatever must keep clear of it (the map's edge chips), as CSS px on the page's root.
    const s = screenBox(), px = (x: number, y: number) => [((x + 1) / 2) * innerWidth, ((1 - y) / 2) * innerHeight];
    const [l, t] = px(s.x0, s.y1), [r, bt] = px(s.x1, s.y0);
    Object.assign(keepOut, { left: l!, top: t!, right: r!, bottom: bt! });
    // (Set only once the watch is placed: a box of nothing at the corner would push the chips off the top left.)
    setKeepOut(keepOut);
  };
  /** The watch's box on the screen, in the overlay camera's normalised coordinates (-1 to 1). */
  const screenBox = () => {
    watch.updateMatrixWorld(true);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).sub(mid).applyMatrix4(watch.matrixWorld).project(camera!);
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
    }
    return { x0, y0, x1, y1 };
  };

  // The presses: buttons over the parts, the keys; a part sinks; each press told to the page.
  const pressedAt: Partial<Record<Part, number>> = {};
  const press = (part: Part) => { pressedAt[part] = performance.now(); dispatchEvent(new CustomEvent('strike:watch', { detail: { part } })); };
  const act = (part: Part) => {
    press(part);
    if (part === 'crown') clock.isPaused = !clock.isPaused;
    if (part === 'faster') clock.speed = nextSpeed(clock.speed, 1);
    if (part === 'slower') clock.speed = nextSpeed(clock.speed, -1);
    if (part === 'menu') menu();
  };
  const block = host.appendChild(document.createElement('div'));
  block.style.cssText = 'position:absolute;pointer-events:auto';
  block.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  const buttons = (Object.keys(PARTS) as Part[]).map(part => {
    const b = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
    b.style.cssText = 'position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    Object.assign(b.dataset, { watch: part, sound: part === 'crown' ? 'watch-crown' : 'watch-pusher' });
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); act(part); });
    return { b, part };
  });
  addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Space') { e.preventDefault(); act('crown'); }
    if (e.code === 'BracketLeft') act('slower');
    if (e.code === 'BracketRight') act('faster');
    // (Escape is the pause panel's own key: the pusher only sinks with it.)
    if (e.code === 'Escape') press('menu');
  }, { signal });
  const v = new THREE.Vector3(), corner = new THREE.Vector3();
  /** The buttons and the block laid over the parts and the watch on the screen. */
  const placeHits = () => {
    if (!camera) return;
    watch.updateMatrixWorld(true);
    const toScreen = (p: THREE.Vector3) => { p.project(camera!); return { x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight }; };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) { corner.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).sub(mid).applyMatrix4(watch.matrixWorld); const s = toScreen(corner); x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y); }
    Object.assign(block.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
    const side = Math.max(28, (x1 - x0) * 0.16);
    for (const { b, part } of buttons) {
      const s = toScreen(parts[part].getWorldPosition(v));
      Object.assign(b.style, { left: `${s.x - side / 2}px`, top: `${s.y - side / 2}px`, width: `${side}px`, height: `${side}px` });
    }
  };

  // The frame's work, nothing made per frame (Rendering's ask): the paintings only when a figure shown changes, the
  // placing and the hit areas only when the view's size changes or while the watch leaves.
  const pressing = (Object.keys(PARTS) as Part[]).map(part => ({ part, o: parts[part], at: rest.get(parts[part])!, isDown: false }));
  // (Up out of the frame from the start while the HUD is away: it comes down as the plates arrive.)
  let shown = '', ticked = -1, leaving = document.documentElement.classList.contains('kit-over') ? 1 : 0, placedW = 0, placedH = 0;
  let second = -1, next = -2, speed = -1, stopped = false, scale = -1, wave = -1;
  return {
    /** Places the watch in a view's overlay (its camera; the view put the model in its scene before its warm-up). */
    attach(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) { camera = overlay.camera; if (!watch.parent) overlay.scene.add(watch); placedW = 0; },
    /** Takes it out of the overlay, before the view frees its overlay's scene (the model, its paintings and its
     * reflection stay for the page's next battle: loadStopwatch), its parts at rest and the watch back where the next
     * view's warm-up sees it. */
    dispose() {
      setKeepOut(null); watch.removeFromParent(); host.replaceChildren();
      for (const [o, at] of rest) o.position.copy(at);
      watch.position.set(0, 0, -PLACE.depth); watch.rotation.set(0, 0, 0); watch.scale.setScalar(6);
    },
    /** The watch for this frame: game time `time`, the battle lost or not, the panels' model's wave and next. */
    update(time: number, isLost: boolean, m: Pick<HudModel, 'wave' | 'next'>) {
      const now = performance.now(), toNext = m.next ? Math.max(0, m.next.inS) : null;
      const sc = toNext === null || toNext <= 30 ? 30 : toNext <= 60 ? 60 : 120, isStopped = clock.isPaused && !isLost;
      // The paintings again only when what they show changes (a second, the speed, the pause, the scale, the wave).
      const nextS = toNext === null ? -1 : Math.ceil(toNext);
      if (Math.floor(time) !== second || nextS !== next || clock.speed !== speed || isStopped !== stopped || sc !== scale || m.wave !== wave) {
        second = Math.floor(time); next = nextS; speed = clock.speed; stopped = isStopped; scale = sc; wave = m.wave;
        const w = watchLook(time, clock.speed, clock.isPaused, isLost, m), key = `${w.time} ${nextS} ${w.speed} ${w.isStopped} ${w.scale} ${w.wave}`;
        if (key !== shown) {
          shown = key;
          dial.redraw(p => drawDial(p, w));
          subArt.redraw(p => drawSub(p, w));
          host.dataset.time = w.time; host.dataset.speed = w.speed.slice(1); host.dataset.paused = `${w.isStopped}`;
        }
      }
      main.rotation.z = -((time % TURN_S) / TURN_S) * Math.PI * 2;
      subHand.rotation.z = -((toNext ?? 0) / sc) * Math.PI * 2;
      // The countdown's last seconds, told once each (Sound's tick-tick).
      const s = toNext !== null && toNext <= SOON_S && !isStopped ? Math.ceil(toNext) : -1;
      if (s > 0 && s !== ticked) dispatchEvent(new CustomEvent('strike:watch', { detail: { part: 'countdown', seconds: s } }));
      ticked = s;
      for (const q of pressing) {
        const u = (now - (pressedAt[q.part] ?? -1e9)) / PRESS_MS;
        if (u >= 1 && !q.isDown) continue;
        q.isDown = u < 1;
        q.o.position.copy(q.at).add(v.set(0, -(q.isDown ? Math.sin(u * Math.PI) * travel : 0), 0).applyQuaternion(q.o.quaternion));
      }
      // Away (the dive not landed yet) or over (the battle's end): the plates are off their edges (feedback.ts hudAway,
      // `over`), the watch up out of the frame; it swings down on its bow as they arrive, and rises as they leave.
      const isAway = document.documentElement.classList.contains('kit-over');
      const was = leaving;
      leaving = Math.min(1, Math.max(0, leaving + (isAway ? 0.04 : -LAND_STEP)));
      if (camera && (innerWidth !== placedW || innerHeight !== placedH || leaving !== was)) {
        placedW = innerWidth; placedH = innerHeight;
        placeWatch();
        watch.position.y += leaving * leaving * 2 * PLACE.depth * Math.tan((camera.fov * Math.PI) / 360) * 0.6;
        // (Swinging on its bow as it comes down: a turn that dies out as it lands.)
        if (!isAway) watch.rotateZ(Math.sin(leaving * Math.PI * 2.5) * leaving * 0.3);
        placeHits();
      }
    },
  };
}
