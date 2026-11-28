/**
 * The battle's stopwatch (a video game's HUD; the owner's pick of 2026-11-27, placement A): a 1950s decimal stopwatch,
 * 3D MODELS' model (packed/props/stopwatch.glb), held still in the top-right corner of the view. It replaces the clock
 * plate and the wave's strip.
 *
 * - **Its own camera** (the owner's note of 2026-11-28): a narrow one looking straight at it draws it into a picture of
 *   its own, multisampled, which a flat card in the view's overlay scene shows in the corner (the look's post chain
 *   composites it over the world; the stand-in view draws it after its scene). The overlay's wide camera stretched the
 *   model into an oval there; a card square to it keeps its picture's shape, so the face is a true circle.
 * - **In front of everything** (the owner, 2026-11-28: "EVERYTHING except the debris ... has to be behind the
 *   watch"): the page's battle layers are masked by its outline, read back from its picture once per size, so no
 *   plate, card, chip, label or mark the page draws ever shows over it; the world's marks are drawn under it.
 *
 * - **The main hand** sweeps the game time: one turn ten game minutes, the dial's 0 to 9 the minutes, its hundred ticks
 *   six seconds each. **The window** at six o'clock prints the time; **the red figure** left of the centre the speed.
 * - **The sub-dial**, between the 0 and the centre, counts the next wave down: its scale printed for the countdown (30,
 *   60, 120 s), its hand at 0 as the wave comes in, its last five seconds in red; the wave's number in its window.
 * - **Paused**, the hands stop and the dial dims.
 * - **The crown** pauses and resumes (P, Space); **the pusher at two** toggles normal and fast, ×1 and ×4 (the
 *   owner, 2026-11-28; ] sets fast, [ normal, sinking the pushers at two and four); **the pusher at ten** opens the
 *   pause panel (Escape). Each part sinks when pressed, by the pointer or its key; each press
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
import { nextSpeed, toggledSpeed, type Clock } from '../rules/clock';
import { FACE, INK, loadTableKit, paint, Pen, type Painted } from './table/tableArt';
import { setKeepOut } from './edgeChip';
import { isHudAway } from './feedback';
import { SOON_S, TURN_S, watchLook, type WatchLook } from './stopwatchLook';

/** The model's file (3D MODELS': assets/props/stopwatch, packed). */
const MODEL = new URL('../../packed/props/stopwatch.glb', import.meta.url).href;
/** Where the watch stands on the screen: its card's depth in the overlay camera's frame (m), its height as a share of the
 * view's (bow and pushers included), the margin from the top and right edges (a share of the view's height), and its
 * turn toward the screen's middle (rad about x, y, z: so slight that its face stays a true circle, about 0.3 % out). */
const PLACE = { depth: 1, share: 0.34, margin: 0.025, tilt: 0.05, turn: -0.08, roll: 0.04 } as const;
/** The watch's own camera (the owner's note of 2026-11-28: the overlay's wide camera stretched it into an oval in its
 * corner): narrow, looking straight at it, its field of view in degrees; the picture's multisampling (a clean rim). */
const OWN = { fov: 18, samples: 4 } as const;
/** How far a hand turns before the watch's picture is drawn again, rad (about a third of a pixel at its tip). */
const HAND_STEP = 0.002;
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
  // (Its glass blended over the dial without thinning the picture's coverage: plain blending lowered the alpha under it
  // to about 0.8, and the world and the marks showed through the face.)
  root.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (!m?.transparent) return;
    Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  });
  const main = node('hand_main'), subHand = node('hand_sub'), parts = Object.fromEntries(Object.entries(PARTS).map(([k, n]) => [k, node(n)])) as Record<Part, THREE.Object3D>;
  const rest = new Map(Object.values(parts).map(o => [o, o.position.clone()]));
  // The watch in its own scene, before its own narrow camera looking straight at it: drawn into a picture of its own
  // (multisampled: a clean rim), which a flat card in the overlay shows in the screen's corner. A card square to the
  // overlay camera keeps its picture's shape wherever it stands, so the face stays round.
  const own = new THREE.Scene(), turn = new THREE.Group();
  turn.rotation.set(PLACE.tilt, PLACE.turn, PLACE.roll);
  turn.add(root); own.add(turn);
  const box = new THREE.Box3().setFromObject(turn), size = box.getSize(new THREE.Vector3());
  turn.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-1);
  const half = Math.tan((OWN.fov * Math.PI) / 360), dist = size.y / 2 / half + size.z / 2;
  const camera = new THREE.PerspectiveCamera(OWN.fov, size.x / size.y, dist / 10, dist * 10);
  camera.position.set(0, 0, dist);
  // (Its frame fitted to the box at the box's front, where the bow and the pushers stand.)
  camera.fov = (2 * Math.atan(size.y / 2 / (dist - size.z / 2)) * 180) / Math.PI; camera.updateProjectionMatrix();
  const picture = new THREE.RenderTarget(64, 64, { samples: OWN.samples, type: THREE.HalfFloatType, depthBuffer: true });
  // The card: its pivot at its top middle, the bow (it swings on it as it comes down).
  const plane = new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0);
  // (A WebGPU target's rows run from its top: the card reads it upside down unless its v is turned over.)
  const uvs = plane.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < uvs.count; k++) uvs.setY(k, 1 - uvs.getY(k));
  const card = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: picture.texture, transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false, toneMapped: false }));
  card.renderOrder = 10;
  // (In front of the overlay's camera until it is placed: the view's warm-up draws it, so it must not be culled.)
  const group = new THREE.Group();
  group.add(card); card.position.set(0, 0, -PLACE.depth); card.scale.setScalar(0.3);
  const look0 = watchLook(0, 1, false, false, { wave: 0, next: null });
  dial.redraw(p => drawDial(p, look0)); subArt.redraw(p => drawSub(p, look0));
  const model = { group, card, own, camera, picture, aspect: size.x / size.y, renderer, dial, subArt, main, subHand, parts, rest, travel, env };
  // Drawn once here, behind the table, at its size on this screen (placeWatch): its pipelines and its targets are made
  // before the battle (drawn first at the battle's landing, it cost that frame about 34 ms).
  const hPx = Math.round(PLACE.share * innerHeight), dpr = devicePixelRatio || 1;
  picture.setSize(Math.max(1, Math.round(hPx * model.aspect * dpr)), Math.max(1, Math.round(hPx * dpr)));
  drawPicture(model);
  return model;
}

/** The watch drawn into its picture by its own camera (the renderer's target, clear colour and shadows put back after). */
function drawPicture(m: { own: THREE.Scene; camera: THREE.Camera; picture: THREE.RenderTarget; renderer: THREE.WebGPURenderer }): void {
  const r = m.renderer, was = r.getRenderTarget(), clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
  // (Shadows off while it is drawn: its materials are keyed by the renderer's shadow setting, which the table and the
  // battle set differently, and every one of them was built again on the battle's first frame, about 35 ms.)
  const shadows = r.shadowMap.enabled;
  r.shadowMap.enabled = false;
  r.setRenderTarget(m.picture);
  r.setClearColor(0x000000, 0);
  r.clear();
  r.render(m.own, m.camera);
  r.setRenderTarget(was);
  r.setClearColor(clear, alpha);
  r.shadowMap.enabled = shadows;
}

/** The stopwatch's model as loaded (loadStopwatch). */
export type StopwatchModel = Awaited<ReturnType<typeof buildStopwatch>>;

/** The stopwatch `model` in `host`, acting on `clock` (`menu` opens the pause panel), listening for its keys until
 * `signal` aborts. Returns how to place it in a view's overlay and its update for each frame. */
export function stopwatch(model: StopwatchModel, host: HTMLElement, clock: Clock, menu: () => void, signal: AbortSignal, under: readonly HTMLElement[] = []) {
  host.className = 'hud watch';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { card, camera: ownCamera, picture, aspect, renderer, dial, subArt, main, subHand, parts, rest, travel } = model;
  let camera: THREE.PerspectiveCamera | null = null;
  /** The watch's box on the screen, CSS px (its card's, at rest): the map's edge chips keep out of it
   * (src/ui/edgeChip.ts). */
  const keepOut = { left: 0, top: 0, right: 0, bottom: 0 };
  /** How far up the card stands as it leaves, CSS px; whether the picture must be drawn again. */
  let lift = 0, isStale = true;
  /** The watch placed: its picture sized to its box on the screen in device pixels (one texel a pixel: crisp), its card
   * square to the overlay camera at the top-right corner with a margin. */
  const placeWatch = () => {
    if (!camera) return;
    // (The screen's own pixels, not the renderer's: a low quality rung draws the world at fewer, never the watch.)
    const dpr = devicePixelRatio || 1, hPx = Math.round(PLACE.share * innerHeight), wPx = Math.round(hPx * aspect);
    const right = innerWidth - Math.round(PLACE.margin * innerHeight), top = Math.round(PLACE.margin * innerHeight);
    Object.assign(keepOut, { left: right - wPx, top, right, bottom: top + hPx });
    const pw = Math.max(1, Math.round(wPx * dpr)), ph = Math.max(1, Math.round(hPx * dpr));
    if (picture.width !== pw || picture.height !== ph) { picture.setSize(pw, ph); isStale = true; outlineFor = ''; }
    // (Set only once the watch is placed: a box of nothing at the corner would push the chips off the top left.)
    setKeepOut(keepOut);
  };
  /** The card where the watch stands now (lifted as it leaves, swung on its bow as it lands), in the overlay camera's
   * frame (its origin, looking down −Z): a CSS px is `k` m at the card's depth. */
  const placeCard = (swing: number) => {
    if (!camera) return;
    // (Across and down each by its own share of the view, through the camera's own aspect: the card lands on the hit
    // areas' box even if the camera's aspect is not the window's, as when the window was resized while the battle was
    // built behind the sand table and the owner's hotspots stood off the watch.)
    const viewH = 2 * PLACE.depth * Math.tan((camera.fov * Math.PI) / 360), ky = viewH / Math.max(1, innerHeight), kx = (viewH * camera.aspect) / Math.max(1, innerWidth);
    const w = keepOut.right - keepOut.left, h = keepOut.bottom - keepOut.top;
    card.position.set((keepOut.left + w / 2 - innerWidth / 2) * kx, (innerHeight / 2 - keepOut.top + lift) * ky, -PLACE.depth);
    card.scale.set(w * kx, h * ky, 1);
    card.rotation.set(0, 0, swing);
    maskUnder();
  };
  /** The watch's outline as a picture (its picture's coverage, read back once per size), for the page's mask. */
  let outline = '', outlineFor = '', reading = '';
  const readOutline = async () => {
    const key = `${picture.width}x${picture.height}`;
    if (reading === key || outlineFor === key) return;
    reading = key;
    const { width: w, height: h } = picture;
    const px = (await renderer.readRenderTargetPixelsAsync(picture, 0, 0, w, h)) as Uint16Array;
    if (reading !== key || signal.aborted) return;
    const canvas = new OffscreenCanvas(w, h), data = new ImageData(w, h);
    // (Its rows run from its top, as a WebGPU target's do, each padded to 256 bytes, a copy's rule; its alpha the
    // coverage.)
    const row = px.length === w * h * 4 ? w * 4 : (Math.ceil((w * 8) / 256) * 256) / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.data[(y * w + x) * 4 + 3] = Math.round(Math.min(1, THREE.DataUtils.fromHalfFloat(px[y * row + x * 4 + 3]!)) * 255);
    canvas.getContext('2d')!.putImageData(data, 0, 0);
    // (A data address, not a blob's: a mask's picture is fetched as another origin's, and the page opened from disk, as
    // the owner opens it, has none, so a blob's was refused and the mask did nothing.)
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const url = await new Promise<string>(done => { const f = new FileReader(); f.onload = () => done(String(f.result)); f.readAsDataURL(blob); });
    if (signal.aborted) return;
    outline = url; outlineFor = key; reading = '';
    maskUnder();
  };
  /** The page's battle layers (`under`: every plate, card, chip, label and mark the page draws) hidden wherever the
   * watch stands: its outline cut out of them, one mask for all (the owner, 2026-11-28: "EVERYTHING ... has to be
   * behind the watch"). The mask is in each layer's own box, laid over the whole view; nothing outside its layers is
   * clipped. */
  const maskUnder = () => {
    for (const el of under) {
      const s = el.style;
      if (!outline) { s.maskImage = ''; continue; }
      const r = el.getBoundingClientRect(), ox = -r.left, oy = -r.top;
      s.maskImage = `url(${outline}), linear-gradient(#000 0 0)`;
      s.maskPosition = `${keepOut.left + ox}px ${keepOut.top - lift + oy}px, ${ox}px ${oy}px`;
      s.maskSize = `${keepOut.right - keepOut.left}px ${keepOut.bottom - keepOut.top}px, ${innerWidth}px ${innerHeight}px`;
      s.maskRepeat = 'no-repeat';
      // (The outline taken out of the whole view: what it covers hidden, partly at its soft rim; the layers' fixed
      // parts stand outside their own box, so nothing is clipped to it.)
      s.maskComposite = 'exclude';
      s.maskClip = 'no-clip';
    }
  };

  // The presses: buttons over the parts, the keys; a part sinks; each press told to the page.
  const pressedAt: Partial<Record<Part, number>> = {};
  const press = (part: Part) => { pressedAt[part] = performance.now(); dispatchEvent(new CustomEvent('strike:watch', { detail: { part } })); };
  const act = (part: Part) => {
    press(part);
    if (part === 'crown') clock.isPaused = !clock.isPaused;
    // (Normal and fast only, one toggle: the pusher at two; ] sets fast and [ normal, whatever was set.)
    if (part === 'faster') clock.speed = toggledSpeed(clock.speed);
    if (part === 'slower') clock.speed = nextSpeed(clock.speed, -1);
    if (part === 'menu') menu();
  };
  const block = host.appendChild(document.createElement('div'));
  block.style.cssText = 'position:absolute;pointer-events:auto';
  block.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
  // (No button over the pusher at four: one toggle, the pusher at two; [ still sinks it.)
  const buttons = (Object.keys(PARTS) as Part[]).filter(part => part !== 'slower').map(part => {
    const b = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
    b.style.cssText = 'position:absolute;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none';
    Object.assign(b.dataset, { watch: part, sound: part === 'crown' ? 'watch-crown' : 'watch-pusher' });
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); act(part); });
    return { b, part };
  });
  addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Space') { e.preventDefault(); act('crown'); }
    if (e.code === 'BracketLeft') act('slower');
    if (e.code === 'BracketRight') { press('faster'); clock.speed = nextSpeed(clock.speed, 1); }
    // (Escape is the pause panel's own key: the pusher only sinks with it.)
    if (e.code === 'Escape') press('menu');
  }, { signal });
  const v = new THREE.Vector3();
  /** The buttons and the block laid over the parts and the watch on the screen. */
  const placeHits = () => {
    if (!camera) return;
    const { left, top, right, bottom } = keepOut, w = right - left, h = bottom - top, y0 = top - lift;
    // (A part's place in the watch's own picture, then on its card.)
    const toScreen = (p: THREE.Vector3) => { p.project(ownCamera); return { x: left + ((p.x + 1) / 2) * w, y: y0 + ((1 - p.y) / 2) * h }; };
    Object.assign(block.style, { left: `${left}px`, top: `${y0}px`, width: `${w}px`, height: `${h}px` });
    const side = Math.max(28, w * 0.16);
    for (const { b, part } of buttons) {
      const s = toScreen(parts[part].getWorldPosition(v));
      Object.assign(b.style, { left: `${s.x - side / 2}px`, top: `${s.y - side / 2}px`, width: `${side}px`, height: `${side}px` });
    }
  };

  // The frame's work, nothing made per frame (Rendering's ask): the paintings only when a figure shown changes, the
  // placing and the hit areas only when the view's size changes or while the watch leaves.
  const pressing = (Object.keys(PARTS) as Part[]).map(part => ({ part, o: parts[part], at: rest.get(parts[part])!, isDown: false }));
  // (Up out of the frame from the start while the HUD is away: it comes down as the plates arrive.)
  let shown = '', ticked = -1, leaving = isHudAway() ? 1 : 0, placedW = 0, placedH = 0;
  let second = -1, next = -2, speed = -1, stopped = false, scale = -1, wave = -1;
  return {
    /** Places the watch in a view's overlay (its camera; the view put the model in its scene before its warm-up). */
    attach(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }) { camera = overlay.camera; if (!model.group.parent) overlay.scene.add(model.group); placedW = 0; },
    /** Takes it out of the overlay, before the view frees its overlay's scene (the model, its paintings, its picture
     * and its reflection stay for the page's next battle: loadStopwatch), its parts at rest and its card back where
     * the next view's warm-up sees it. */
    dispose() {
      setKeepOut(null); model.group.removeFromParent(); host.replaceChildren();
      reading = ''; outlineFor = '';
      for (const el of under) el.style.maskImage = '';
      outline = '';
      for (const [o, at] of rest) o.position.copy(at);
      card.position.set(0, 0, -PLACE.depth); card.rotation.set(0, 0, 0); card.scale.setScalar(0.3);
      drawPicture(model);
    },
    /** Shows or hides the watch's card (the checks: the watch's own pixels, from two pictures with and without it). */
    setShown(on: boolean) { card.visible = on; },
    /** Where each part shows on the screen, CSS px, found through its card as drawn (its own transform and the overlay
     * camera's), not through the hit areas' placing: the checks press there with the real pointer. */
    partsOnScreen(): Record<Part, { x: number; y: number }> | null {
      if (!camera) return null;
      card.updateMatrixWorld(true); camera.updateMatrixWorld();
      const at = {} as Record<Part, { x: number; y: number }>;
      for (const part of Object.keys(PARTS) as Part[]) {
        // (The part in its picture, 0 to 1 from the top left; that point on the card, its top middle the origin.)
        const p = parts[part].getWorldPosition(v).project(ownCamera), u = (p.x + 1) / 2, w = (1 - p.y) / 2;
        const q = v.set(u - 0.5, -w, 0).applyMatrix4(card.matrixWorld).project(camera);
        at[part] = { x: ((q.x + 1) / 2) * innerWidth, y: ((1 - q.y) / 2) * innerHeight };
      }
      return at;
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
          shown = key; isStale = true;
          dial.redraw(p => drawDial(p, w));
          subArt.redraw(p => drawSub(p, w));
          host.dataset.time = w.time; host.dataset.speed = w.speed.slice(1); host.dataset.paused = `${w.isStopped}`;
        }
      }
      const mainAt = -((time % TURN_S) / TURN_S) * Math.PI * 2, subAt = -((toNext ?? 0) / sc) * Math.PI * 2;
      // (The picture drawn again only once a hand has moved enough to show: a third of a pixel at its tip.)
      if (Math.abs(mainAt - main.rotation.z) > HAND_STEP || Math.abs(subAt - subHand.rotation.z) > HAND_STEP) { main.rotation.z = mainAt; subHand.rotation.z = subAt; isStale = true; }
      // The countdown's last seconds, told once each (Sound's tick-tick).
      const s = toNext !== null && toNext <= SOON_S && !isStopped ? Math.ceil(toNext) : -1;
      if (s > 0 && s !== ticked) dispatchEvent(new CustomEvent('strike:watch', { detail: { part: 'countdown', seconds: s } }));
      ticked = s;
      for (const q of pressing) {
        const u = (now - (pressedAt[q.part] ?? -1e9)) / PRESS_MS;
        if (u >= 1 && !q.isDown) continue;
        q.isDown = u < 1;
        q.o.position.copy(q.at).add(v.set(0, -(q.isDown ? Math.sin(u * Math.PI) * travel : 0), 0).applyQuaternion(q.o.quaternion));
        isStale = true;
      }
      // Away (the dive not landed yet) or over (the battle's end): the plates are off their edges (feedback.ts hudAway,
      // `over`), the watch up out of the frame; it swings down on its bow as they arrive, and rises as they leave.
      const isAway = isHudAway();
      const was = leaving;
      leaving = Math.min(1, Math.max(0, leaving + (isAway ? 0.04 : -LAND_STEP)));
      if (camera && (innerWidth !== placedW || innerHeight !== placedH || leaving !== was)) {
        placedW = innerWidth; placedH = innerHeight;
        placeWatch();
        lift = leaving * leaving * innerHeight * 0.6;
        // (Swinging on its bow as it comes down: a turn that dies out as it lands.)
        placeCard(isAway ? 0 : Math.sin(leaving * Math.PI * 2.5) * leaving * 0.3);
        placeHits();
      }
      if (isStale && camera) {
        isStale = false;
        drawPicture(model);
        if (outlineFor !== `${picture.width}x${picture.height}`) void readOutline();
      }
    },
  };
}
