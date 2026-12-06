/**
 * The next wave's sign in the world (a video game; the lead's brief of 2026-11-28 for #249: "a physical object at the
 * road's entry: a painted plate on a post, lit and depth-tested, with a minimum screen size; it swings up and folds as
 * now; the edge plate an overlay-scene 3D plate; the road chevrons in the world"). With no words:
 *
 * - **at the entry:** a square steel plate on a post beside the road, facing the camera and leaning back, its face
 *   printed (src/ui/waveFace.ts): the wave's kinds as unit symbols with their counts, the countdown on the time strip.
 *   Its size on the screen is held, so its counts stay about 30 px from any distance. It swings up out of the ground
 *   as a wave is announced and folds down as it comes in.
 * - **the early call:** while the next wave may be called early (the rules' `canCall`), the strip is gold; the pointer
 *   over it shows the bonus the call pays; a press calls the wave (paused too).
 * - **on the road:** red chevrons painted on the ground from the entry inward, flowing the way the column will come.
 * - **off the screen:** the same face on a plate held inside the screen's edge in the overlay, a red arrow beside it
 *   pointing to the entry.
 *
 * Drawing and input only: the rules decide the wave and the call.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { dot, float, mix, step, texture, uniform, uv, vec3 } from 'three/tsl';
import { printBoard, printOn, type PrintBoard } from '../render/marks/printOn';
import { loaded } from './table/deskModel';
import type { MarkLayer } from '../render/marks/markLayer';
import { edgePoint, keptOut } from './edgeChip';
import { countsOf, printFace, rowsOf, stripBox, URGENT_S, type Kind } from './waveFace';
import type { XY } from '../rules/pattern';
import { smoothstep } from './easing';
import { addHitButton } from './hitButton';
import { metresPerPxOf } from './overlayPlace';

/** The next wave as the sign shows it: where it enters (and the way its road runs in, a unit vector), its seconds to
 * come, its vehicles' types, whether it may be called early and what that pays. */
interface WaveSignView { at: XY; along: XY; inS: number; mix: readonly string[]; canCall: boolean; callBonus: number }
/** What the sign needs of the page: the screen's point of a point (the rules' frame), the ground's height, the
 * camera's heading (rad, clockwise from north), the metres a pixel covers at a point, the screen's size. */
interface WaveSignContext {
  project(p: { x: number; y: number; z: number }): { x: number; y: number; isVisible: boolean };
  heightAt(x: number, y: number): number;
  az(): number;
  metresPerPx(p: { x: number; y: number; z: number }): number;
  view(): { w: number; h: number };
}

/** The sign: the plate's height on the screen at 1080 px, px; its post's height over the plate's side; its lean back,
 * rad; how far beside the road (over its side, and m) and back from the entry (over its side); its swing's seconds; the
 * chevrons' width, m a px, spacing over width, count, flow (spacings a second); the edge plate's height at 1080 px, its
 * margin, px. */
const SIGN = { px: 150, post: 0.55, lean: 0.45, beside: 0.7, clearM: 30, behind: 0.5, swingS: 0.6, chevronPx: 56, spacing: 1.6, chevrons: 4, flow: 0.8, edgePx: 120, margin: 30 } as const;
/** The plate's painted steel, where the file gives no albedo. */
const STEEL = { plate: 0x34362e } as const;
/** The plate's steel as the print's ground (linear). */
const PLATE_RGB = (() => { const c = new THREE.Color(STEEL.plate); return vec3(c.r, c.g, c.b); })();
/** The chevrons' red. */
const CHEVRON = { rgb: '208,58,42' } as const;
/** The pause's drain pushed back on the plate (the marks' `keep`, markNode.ts undrainSat and undrainGain): the gold
 * strip holds its gold while paused, when an early call is planned. */
const UNDRAIN = { sat: uniform(1), gain: uniform(1) };
/** `colour` pushed against the pause's drain on the time strip only (its band, from uv; the rest of the plate drains with
 * the world, as steel does). */
const kept = (colour: THREE.Node<'vec3'>, q: THREE.Node<'vec2'>): THREE.Node<'vec3'> => {
  const lum = dot(colour, vec3(0.2126, 0.7152, 0.0722)), s = stripBox();
  const inStrip = step(float(1 - s.y1), q.y).mul(step(q.y, float(1 - s.y0))).mul(step(float(s.x0), q.x)).mul(step(q.x, float(s.x1)));
  // (Its saturation pushed no further than its colour stays in gamut: a channel pushed below 0 was clipped and the
  // gold came out of the drain salmon.)
  const least = colour.x.min(colour.y).min(colour.z), k = UNDRAIN.sat.min(lum.div(lum.sub(least).max(1e-4)));
  return mix(colour, mix(vec3(lum, lum, lum), colour, k).mul(UNDRAIN.gain), inStrip) as THREE.Node<'vec3'>;
};

/** 3D Models' kit-steel sign (#281): its ground plate, its hinge (rotation.x 0 up, -pi/2 folded back), its painted
 * tube post with its clamp, its plate (bolts, worn edges, a dent) and its printable `face` (UV 0 to 1 over the square,
 * its worn albedo the print's ground). Origin at the post's foot, the face's middle 1.05 up, in the sign's units. */
const FILE = new URL('../../packed/props/wavesign.glb', import.meta.url).href;

/** The sign's parts, made once a page: its face's board, its world group (`root`, the plate swung on `swing`, the
 * file's hinge), its face (`plate`) and that face's square in its own frame (`square`), and its edge plate (`edge`, its
 * arrow). The world's build puts them in its warm-up (src/render/look/lookWorld.ts), so their pipelines are made in the
 * real chain before play: the printed plate built on its first frame froze the battle's start (135 ms). */
interface SignParts { board: PrintBoard; root: THREE.Group; swing: THREE.Object3D; plate: THREE.Mesh; square: THREE.Box3; edge: THREE.Group; edgePlate: THREE.Mesh; arrow: THREE.Mesh }
let parts: Promise<SignParts> | undefined;
/** The page's sign parts, loaded once. */
export const signParts = (): Promise<SignParts> => (parts ??= makeParts());

/** The sign's parts made from 3D Models' file. */
async function makeParts(): Promise<SignParts> {
  const file = await loaded(FILE), sign = file.getObjectByName('sign')!.clone(true);
  const swing = sign.getObjectByName('hinge')!, plate = sign.getObjectByName('face') as THREE.Mesh;
  const was = plate.material as THREE.MeshStandardMaterial;
  // The face's print laid on its worn paint (the file's albedo), and a little light of its own: it reads in a
  // valley's shade.
  // (The face's v runs up, as the print's square wants it, #286; a plane's too.)
  const board = printBoard(128);
  /** The face's material, its print read at square point `q` (v up). */
  const printed = (q: THREE.Node<'vec2'>) => {
    const under = was.map ? (texture(was.map, uv()).rgb as unknown as THREE.Node<'vec3'>) : PLATE_RGB, face = kept(printOn(board, q, under), q);
    const m = new THREE.MeshStandardNodeMaterial({ roughness: was.roughness ?? 0.72, metalness: was.metalness ?? 0.25, roughnessMap: was.roughnessMap, metalnessMap: was.metalnessMap });
    m.colorNode = face; m.emissiveNode = face.mul(float(0.3));
    return m;
  };
  plate.material = printed(uv() as unknown as THREE.Node<'vec2'>);
  plate.geometry.computeBoundingBox();
  const square = plate.geometry.boundingBox!.clone();
  const root = new THREE.Group();
  root.rotation.order = 'YXZ'; root.add(sign); root.visible = false;
  sign.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
  // The edge plate: the same face, in the overlay, and its arrow.
  const edge = new THREE.Group(), edgePlate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), printed(uv() as unknown as THREE.Node<'vec2'>));
  const arrow = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.62, 0, 0), new THREE.Vector3(0.5, 0.1, 0), new THREE.Vector3(0.5, -0.1, 0)]), new THREE.MeshBasicMaterial({ color: 0xd03a2a, side: THREE.DoubleSide, depthTest: false }));
  edge.add(edgePlate, arrow); edge.visible = false; edgePlate.renderOrder = arrow.renderOrder = 7;
  edgePlate.frustumCulled = arrow.frustumCulled = false;
  return { board, root, swing, plate, square, edge, edgePlate, arrow };
}

/** The sign (its page's `parts`, signParts) in `props` (the world's, View.props) and, off the screen, in `overlay`; its strip's presses in `host`;
 * `call()` asked for when the gold strip is pressed. */
export function mountWaveSign(parts: SignParts, props: THREE.Group, overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | undefined, kinds: Readonly<Record<string, Kind>>, host: HTMLElement, call: () => void, signal: AbortSignal) {
  const { board, root, swing, plate, square, edge, edgePlate, arrow } = parts;
  root.visible = edge.visible = false;
  props.add(root); overlay?.scene.add(edge);
  const strip = addStripButton(host, call, signal), button = strip.button;
  // (`primed`: the sign drawn whole in the battle's first frame, before its timing starts: whatever its first draw
  // still makes, it makes there, not in play (smoke:owner: 130 ms at 0.14 s).)
  let up = 0, last = 0, primed = false;
  const v = new THREE.Vector3(), box: { x: number; y: number }[] = [];
  /** The edge plate's view and its metres a pixel (filled each frame). */
  const edgeView = { w: 0, h: 0 }, edgeK = { kx: 0, ky: 0 };
  return {
    /** The sign for this frame: `wave` (null: none announced), at the page's clock `now`, s; its chevrons on `marks`. */
    update(c: WaveSignContext, wave: WaveSignView | null, now: number, marks?: MarkLayer, undrain?: { sat: number; gain: number }): void {
      const dt = Math.min(0.1, now - (last || now));
      last = now;
      UNDRAIN.sat.value = undrain?.sat ?? 1; UNDRAIN.gain.value = undrain?.gain ?? 1;
      const isShown = !!wave && wave.inS > 0;
      up = Math.min(1, Math.max(0, up + (isShown ? dt : -dt) / SIGN.swingS));
      const isPriming = !primed && isShown; primed = true;
      if (isPriming) up = 1;
      root.visible = up > 0 && !!wave; edge.visible = false; button.style.display = 'none';
      if (!wave || up === 0) return;
      const inS = Math.max(0, wave.inS), rate = 0.5 + 3.5 * Math.max(0, 1 - inS / 40), beat = 0.5 + 0.5 * Math.sin(now * rate * 2 * Math.PI);
      const pulse = inS < URGENT_S ? 0.5 + 0.5 * Math.sin(now * 6 * Math.PI) : 0;
      printFace(board, rowsOf(countsOf(wave.mix, kinds)), inS, { canCall: wave.canCall, bonus: wave.callBonus, isHover: strip.isHover() }, beat, pulse);
      const { w: vw, h: vh } = c.view(), z = c.heightAt(wave.at.x, wave.at.y), at = c.project({ x: wave.at.x, y: wave.at.y, z }), m = SIGN.margin * 3;
      const isOn = at.isVisible && at.x >= m && at.x <= vw - m && at.y >= m && at.y <= vh - m;
      if (isOn) poseSign(c, wave, z, vh, now, marks);
      else if (overlay) {
        root.visible = false;
        const e = edgeOf(at, vw, vh);
        // (The call pressed on the edge plate's strip as on the sign's.)
        if (e && wave.canCall && up === 1) placeOnEdge(button, e);
      }
      // (The priming frame: both plates drawn, wherever they stand, and the swing begun again from flat.)
      if (isPriming) { root.visible = true; if (overlay) edge.visible = true; up = 0; button.style.display = 'none'; }
    },
    /** The screen point of the gold strip's press (CSS px), or null while the call is closed or not on the screen. */
    callAt(): { x: number; y: number } | null {
      if (button.style.display !== 'block') return null;
      const r = button.getBoundingClientRect();
      return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
    },
    /** Takes the sign out of the world and the overlay (its parts the page's, kept), and its press out of the page. */
    dispose() { root.removeFromParent(); edge.removeFromParent(); button.remove(); },
  };

  /** The sign stood by the entry, on the ground (`z` its height there; the view `vh` px high): its side held on the
   * screen, swung up from lying flat as it shows, its chevrons on `marks`, the strip's press over it while the call is
   * open. */
  function poseSign(c: WaveSignContext, wave: WaveSignView, z: number, vh: number, now: number, marks?: MarkLayer): void {
    // Its side held on the screen: the metres a pixel covers at the entry, times the pixels.
    const side = SIGN.px * (vh / 1080) * c.metresPerPx({ ...wave.at, z }), d = wave.along, across = { x: d.y, y: -d.x };
    const x = wave.at.x + across.x * (side * SIGN.beside + SIGN.clearM) - d.x * side * SIGN.behind, y = wave.at.y + across.y * (side * SIGN.beside + SIGN.clearM) - d.y * side * SIGN.behind;
    root.position.set(x, c.heightAt(x, y), -y); root.scale.setScalar(side); root.rotation.set(0, -c.az(), 0);
    // (Swung up from lying flat, eased, and leaning back.)
    const e = smoothstep(up);
    swing.rotation.x = -SIGN.lean - (1 - e) * (Math.PI / 2 - SIGN.lean);
    root.updateMatrixWorld(true);
    // (The chevrons fold out with the plate: the columns' own chevrons take over at the head once it is on the road.)
    if (marks) chevrons(marks, wave, now, side, e);
    if (wave.canCall && up === 1) place(button, c, plate);
  }

  /** The screen box (CSS px) of the part (`x0`, `y0`) to (`x1`, `y1`) of `mesh`'s square (its uv, y down). */
  function screenBox(c: WaveSignContext, mesh: THREE.Mesh, x0: number, y0: number, x1: number, y1: number): { x0: number; y0: number; x1: number; y1: number } {
    box.length = 0;
    for (const [u, q] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) {
      v.set(square.min.x + u * (square.max.x - square.min.x), square.max.y - q * (square.max.y - square.min.y), square.max.z).applyMatrix4(mesh.matrixWorld);
      box.push(c.project({ x: v.x, y: -v.z, z: v.y }));
    }
    const xs = box.map(p => p.x), ys = box.map(p => p.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  }

  /** The button laid over the time strip of `mesh` (a plate, its square on its own uv), on the screen. */
  function place(b: HTMLElement, c: WaveSignContext, mesh: THREE.Mesh): void {
    const s = stripBox(), r = screenBox(c, mesh, s.x0, s.y0, s.x1, s.y1);
    Object.assign(b.style, { display: 'block', left: `${r.x0}px`, top: `${r.y0}px`, width: `${r.x1 - r.x0}px`, height: `${r.y1 - r.y0}px` });
  }

  /** The edge plate: held inside the screen's edge toward the entry at `at`, its arrow pointing there; its middle and
   * side on the screen, px. */
  function edgeOf(at: { x: number; y: number; isVisible: boolean }, vw: number, vh: number): { x: number; y: number; side: number } | null {
    if (!overlay) return null;
    const ph = SIGN.edgePx * (vh / 1080), r = (ph * Math.SQRT2) / 2 + 8;
    let dx = at.x - vw / 2, dy = at.y - vh / 2;
    if (!at.isVisible) { dx = -dx; dy = -dy; }
    const p = edgePoint(dx, dy, vw, vh, r + SIGN.margin, keptOut()), a = Math.atan2(dy, dx);
    // (One scale both ways, the view's height's: the plate stays square whatever the camera's aspect.)
    edgeView.w = vw; edgeView.h = vh;
    const depth = 1, k = metresPerPxOf(overlay.camera, depth, edgeView, edgeK).ky;
    edge.visible = true;
    edge.position.set((p.x - vw / 2) * k, (vh / 2 - p.y) * k, -depth);
    edgePlate.scale.setScalar(ph * k);
    arrow.scale.setScalar(ph * k * 1.25); arrow.rotation.z = -a;
    return { x: p.x, y: p.y, side: ph };
  }
}

/** The strip's press: a plain button over it on the screen (hidden until placed), in `host`, calling `call` when
 * pressed until `signal` aborts; whether the pointer is over it (the strip shows the bonus then). */
function addStripButton(host: HTMLElement, call: () => void, signal: AbortSignal): { button: HTMLButtonElement; isHover(): boolean } {
  const button = addHitButton(host, { call: 'early', sound: 'tile' }, { position: 'fixed', extra: 'display:none;z-index:3', onPress: call, signal });
  let isHover = false;
  button.addEventListener('pointerenter', () => { isHover = true; });
  button.addEventListener('pointerleave', () => { isHover = false; });
  return { button, isHover: () => isHover };
}

/** The strip's press `b` laid over the edge plate's strip, the plate's middle and side on the screen `e` (px). */
function placeOnEdge(b: HTMLElement, e: { x: number; y: number; side: number }): void {
  const s = stripBox();
  Object.assign(b.style, { display: 'block', left: `${e.x + (s.x0 - 0.5) * e.side}px`, top: `${e.y + (s.y0 - 0.5) * e.side}px`, width: `${(s.x1 - s.x0) * e.side}px`, height: `${(s.y1 - s.y0) * e.side}px` });
}

/** The road's chevrons on `marks`' ground from the entry inward, `side` m (the plate's) setting their size, flowing;
 * `shown` (0 to 1) their strength as the plate swings up or folds. The columns' chevrons' shape (src/ui/columnMarks.ts):
 * a narrow V pointing the way the road runs. */
function chevrons(marks: MarkLayer, wave: WaveSignView, now: number, side: number, shown: number): void {
  const w = side * (SIGN.chevronPx / SIGN.px), gap = w * SIGN.spacing, d = wave.along, across = { x: d.y, y: -d.x }, flow = (now * SIGN.flow) % 1, h = w / 2;
  for (let k = 0; k < SIGN.chevrons; k++) {
    const s = (k + flow) * gap, fade = Math.sin(Math.PI * Math.min(1, (k + flow) / SIGN.chevrons));
    const pt = (a: number, b: number) => ({ x: wave.at.x + d.x * (s + a) + across.x * b, y: wave.at.y + d.y * (s + a) + across.y * b });
    marks.ground.polyline([pt(-h, h * 0.75), pt(h, 0), pt(-h, -h * 0.75)], { rgb: CHEVRON.rgb, alpha: 0.95 * fade * shown, width: 3.2, casing: 1, under: 0.6 });
  }
}
