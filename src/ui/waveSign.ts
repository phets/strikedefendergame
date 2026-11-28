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
import { float, uv, vec3 } from 'three/tsl';
import { printBoard, printOn, type PrintBoard } from '../render/marks/printOn';
import type { MarkLayer } from '../render/marks/markLayer';
import { edgePoint, keptOut } from './edgeChip';
import { countsOf, printFace, rowsOf, stripBox, URGENT_S } from './waveFace';
import type { XY } from '../rules/pattern';

/** The next wave as the sign shows it: where it enters (and the way its road runs in, a unit vector), its seconds to
 * come, its vehicles' types, whether it may be called early and what that pays. */
export interface WaveSignView { at: XY; along: XY; inS: number; mix: readonly string[]; canCall: boolean; callBonus: number }
/** What the sign needs of the page: the screen's point of a point (the rules' frame), the ground's height, the
 * camera's heading (rad, clockwise from north), the metres a pixel covers at a point, the screen's size. */
export interface WaveSignContext {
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
export const SIGN = { px: 150, post: 0.55, lean: 0.45, beside: 0.7, clearM: 30, behind: 0.5, swingS: 0.6, chevronPx: 56, spacing: 1.6, chevrons: 4, flow: 0.8, edgePx: 120, margin: 30 } as const;
/** The plate's steel and the post's. */
const STEEL = { plate: 0x2a2622, back: 0x1d1a17, post: 0x3a352f } as const;
/** The plate's steel as the print's ground (linear). */
const PLATE_RGB = (() => { const c = new THREE.Color(STEEL.plate); return vec3(c.r, c.g, c.b); })();
/** The chevrons' red and dark. */
const CHEVRON = { rgb: '208,58,42', dark: '42,12,8' } as const;

/** The sign's parts, made once a page: its face's board, its world group (`root`, the plate swung on `swing`) and its
 * edge plate (`edge`, its arrow). The world's build puts them in its warm-up (src/render/look/lookWorld.ts), so their
 * pipelines are made in the real chain before play: the printed plate built on its first frame froze the battle's
 * start (135 ms). */
export interface SignParts { board: PrintBoard; root: THREE.Group; swing: THREE.Group; plate: THREE.Mesh; edge: THREE.Group; edgePlate: THREE.Mesh; arrow: THREE.Mesh }
let parts: SignParts | undefined;
/** The page's sign parts. */
export const signParts = (): SignParts => (parts ??= makeParts());

/** The sign's parts made. */
function makeParts(): SignParts {
  const board = printBoard(96), face = printOn(board, uv(), PLATE_RGB);
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.78, metalness: 0.15 });
  // (Lit by the scene, and a little by itself: its print reads in a valley's shade.)
  mat.colorNode = face; mat.emissiveNode = face.mul(float(0.3));
  const root = new THREE.Group(), swing = new THREE.Group();
  root.rotation.order = 'YXZ'; root.add(swing); root.visible = false;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  plate.position.y = SIGN.post + 0.5;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.05, 1.05, 0.04), new THREE.MeshStandardMaterial({ color: STEEL.back, roughness: 0.7, metalness: 0.3 }));
  back.position.set(0, SIGN.post + 0.5, -0.025);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, SIGN.post + 0.5, 10), new THREE.MeshStandardMaterial({ color: STEEL.post, roughness: 0.6, metalness: 0.4 }));
  post.position.set(0, (SIGN.post + 0.5) / 2, -0.06);
  for (const m of [plate, back, post]) { m.castShadow = true; m.frustumCulled = false; swing.add(m); }
  // The edge plate: the same face, in the overlay, and its arrow.
  const edge = new THREE.Group(), edgePlate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  const arrow = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.62, 0, 0), new THREE.Vector3(0.5, 0.1, 0), new THREE.Vector3(0.5, -0.1, 0)]), new THREE.MeshBasicMaterial({ color: 0xd03a2a, side: THREE.DoubleSide, depthTest: false }));
  edge.add(edgePlate, arrow); edge.visible = false; edgePlate.renderOrder = arrow.renderOrder = 7;
  edgePlate.frustumCulled = arrow.frustumCulled = false;
  return { board, root, swing, plate, edge, edgePlate, arrow };
}

/** The sign in `props` (the world's, View.props) and, off the screen, in `overlay`; its strip's presses in `host`;
 * `call()` asked for when the gold strip is pressed. */
export function waveSign(props: THREE.Group, overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera } | undefined, aa: Readonly<Record<string, 'gun' | 'missile'>>, host: HTMLElement, call: () => void, signal: AbortSignal) {
  const { board, root, swing, plate, edge, edgePlate, arrow } = signParts();
  root.visible = edge.visible = false;
  props.add(root); overlay?.scene.add(edge);
  // The strip's press: a plain button over it on the screen, while the call is open.
  const button = host.appendChild(Object.assign(document.createElement('button'), { tabIndex: -1 }));
  button.style.cssText = 'position:fixed;pointer-events:auto;background:none;border:0;padding:0;margin:0;cursor:pointer;outline:none;display:none;z-index:3';
  button.dataset.call = 'early'; button.dataset.sound = 'tile';
  let isHover = false;
  button.addEventListener('pointerenter', () => { isHover = true; });
  button.addEventListener('pointerleave', () => { isHover = false; });
  button.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); call(); }, { signal });
  let up = 0, last = 0;
  const v = new THREE.Vector3(), box: { x: number; y: number }[] = [];
  return {
    /** The sign for this frame: `wave` (null: none announced), at the page's clock `now`, s; its chevrons on `marks`. */
    update(c: WaveSignContext, wave: WaveSignView | null, now: number, marks?: MarkLayer): void {
      const dt = Math.min(0.1, now - (last || now));
      last = now;
      const isShown = !!wave && wave.inS > 0;
      up = Math.min(1, Math.max(0, up + (isShown ? dt : -dt) / SIGN.swingS));
      root.visible = up > 0 && !!wave; edge.visible = false; button.style.display = 'none';
      if (!wave || up === 0) return;
      const inS = Math.max(0, wave.inS), rate = 0.5 + 3.5 * Math.max(0, 1 - inS / 40), beat = 0.5 + 0.5 * Math.sin(now * rate * 2 * Math.PI);
      const pulse = inS < URGENT_S ? 0.5 + 0.5 * Math.sin(now * 6 * Math.PI) : 0;
      printFace(board, rowsOf(countsOf(wave.mix, aa)), inS, { canCall: wave.canCall, bonus: wave.callBonus, isHover }, beat, pulse);
      const { w: vw, h: vh } = c.view(), z = c.heightAt(wave.at.x, wave.at.y), at = c.project({ x: wave.at.x, y: wave.at.y, z }), m = SIGN.margin * 3;
      const isOn = at.isVisible && at.x >= m && at.x <= vw - m && at.y >= m && at.y <= vh - m;
      if (isOn) {
        // Its side held on the screen: the metres a pixel covers at the entry, times the pixels.
        const side = SIGN.px * (vh / 1080) * c.metresPerPx({ ...wave.at, z }), d = wave.along, across = { x: d.y, y: -d.x };
        const x = wave.at.x + across.x * (side * SIGN.beside + SIGN.clearM) - d.x * side * SIGN.behind, y = wave.at.y + across.y * (side * SIGN.beside + SIGN.clearM) - d.y * side * SIGN.behind;
        root.position.set(x, c.heightAt(x, y), -y); root.scale.setScalar(side); root.rotation.set(0, -c.az(), 0);
        // (Swung up from lying flat, eased, and leaning back.)
        const e = up * up * (3 - 2 * up);
        swing.rotation.x = -SIGN.lean - (1 - e) * (Math.PI / 2 - SIGN.lean);
        root.updateMatrixWorld(true);
        if (marks) chevrons(marks, wave, now, side);
        if (wave.canCall && up === 1) place(button, c, plate);
      } else if (overlay) {
        root.visible = false;
        const e = edgeOf(at, vw, vh);
        // (The call pressed on the edge plate's strip as on the sign's.)
        if (e && wave.canCall && up === 1) { const b = stripBox(); Object.assign(button.style, { display: 'block', left: `${e.x + (b.x0 - 0.5) * e.side}px`, top: `${e.y + (b.y0 - 0.5) * e.side}px`, width: `${(b.x1 - b.x0) * e.side}px`, height: `${(b.y1 - b.y0) * e.side}px` }); }
      }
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

  /** The button laid over the time strip of `mesh` (a plate, its square on its own uv), on the screen. */
  function place(b: HTMLElement, c: WaveSignContext, mesh: THREE.Mesh): void {
    const s = stripBox();
    box.length = 0;
    for (const [u, q] of [[s.x0, s.y0], [s.x1, s.y0], [s.x1, s.y1], [s.x0, s.y1]] as const) {
      v.set(u! - 0.5, 0.5 - q!, 0).applyMatrix4(mesh.matrixWorld);
      box.push(c.project({ x: v.x, y: -v.z, z: v.y }));
    }
    const xs = box.map(p => p.x), ys = box.map(p => p.y);
    Object.assign(b.style, { display: 'block', left: `${Math.min(...xs)}px`, top: `${Math.min(...ys)}px`, width: `${Math.max(...xs) - Math.min(...xs)}px`, height: `${Math.max(...ys) - Math.min(...ys)}px` });
  }

  /** The edge plate: held inside the screen's edge toward the entry at `at`, its arrow pointing there; its middle and
   * side on the screen, px. */
  function edgeOf(at: { x: number; y: number; isVisible: boolean }, vw: number, vh: number): { x: number; y: number; side: number } | null {
    if (!overlay) return null;
    const ph = SIGN.edgePx * (vh / 1080), r = (ph * Math.SQRT2) / 2 + 8;
    let dx = at.x - vw / 2, dy = at.y - vh / 2;
    if (!at.isVisible) { dx = -dx; dy = -dy; }
    const p = edgePoint(dx, dy, vw, vh, r + SIGN.margin, keptOut()), a = Math.atan2(dy, dx);
    const cam = overlay.camera, depth = 1, viewH = 2 * depth * Math.tan((cam.fov * Math.PI) / 360), k = viewH / Math.max(1, vh);
    edge.visible = true;
    edge.position.set((p.x - vw / 2) * k, (vh / 2 - p.y) * k, -depth);
    edgePlate.scale.setScalar(ph * k);
    arrow.scale.setScalar(ph * k * 1.25); arrow.rotation.z = -a;
    return { x: p.x, y: p.y, side: ph };
  }
}

/** The road's chevrons on `marks`' ground from the entry inward, `side` m (the plate's) setting their size, flowing. */
function chevrons(marks: MarkLayer, wave: WaveSignView, now: number, side: number): void {
  const w = side * (SIGN.chevronPx / SIGN.px), gap = w * SIGN.spacing, d = wave.along, across = { x: d.y, y: -d.x }, flow = (now * SIGN.flow) % 1;
  for (let k = 0; k < SIGN.chevrons; k++) {
    const s = (k + flow) * gap, fade = Math.sin(Math.PI * Math.min(1, (k + flow) / SIGN.chevrons));
    const pt = (a: number, b: number) => ({ x: wave.at.x + d.x * (s + a) + across.x * b, y: wave.at.y + d.y * (s + a) + across.y * b });
    const ink = { rgb: CHEVRON.rgb, alpha: 0.95 * fade, width: 5, metres: w * 0.18, casing: 1.5, under: 0.7 };
    // A chevron: its tip ahead along the road, its arms back to either side.
    marks.ground.segment(pt(-w * 0.3, w * 0.5), pt(w * 0.4, 0), ink);
    marks.ground.segment(pt(-w * 0.3, -w * 0.5), pt(w * 0.4, 0), ink);
  }
}
