/**
 * The whiteboard (in the strike video game; the owner's design of 2026-12-12, a draft behind `?panels=whiteboard`): a
 * 1985 whiteboard, white melamine in a bare aluminium frame with a marker tray (three felt markers and a felt eraser in
 * it), built here in three's geometry, that slides in over the battle's map; the overhead projector throws an acetate
 * slide onto it, and the slide carries the panel (boardLayout.ts, painted by boardArt.ts).
 *
 * - **Where it lies:** in the view's overlay (src/render/view.ts), flat over the map as the battle's camera sees it
 *   (boardPose.ts), to the left of the stopwatch, which stays in front (its card's draw order is after the board's),
 *   over the unit shelf (the board's draw order after the shelf's card).
 * - **Its light:** the battle has no room lamp (the case's projector, src/ui/table/projector.ts, is the table room's
 *   spot light), so the board carries the projector's light in its own materials: the lamp straight above it, its
 *   picture's falloff, cut corners and cool rim read where each point lies under the lens, and the slide's ink let
 *   through (its three colours a hair apart, the lens's aberration). The picture is fixed to the projector, not the
 *   board: the board slides in under it into the light, then the slide is pushed onto the stage, as the case's are.
 * - **Choices:** a word on the slide, hovered, is hatched in the friendly blue as the case's missions are; a scale's
 *   tick is dragged. The presses are found by the pointer's ray met with the board's plane (`at`).
 *
 * Cost: five draws (the melamine, its back, the aluminium, the small parts, the shadow on the map), one texture (the
 * slide, uploaded only when it is redrawn), drawn only while the board is out.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, cos, dot, float, floor, fract, hash, length, max, min, mix, normalize, normalWorld, positionLocal, positionWorld, pow, reflect, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GEL } from '../../render/marks/projector';
import { hatchFelt } from '../table/projector';
import { ASPECT, hitAt, scaleBox, type Box, type Slide } from './boardLayout';
import { newBoardSlide, paintBoardSlide, warmSteps } from './boardArt';
import { boardBounds, boardPose, type BoardPose, type NdcBox } from './boardPose';

/** The board, m: the melamine's width and height, the frame's face width and depth, the tray's depth (toward the eye). */
const BOARD = { w: 1.2, h: 0.9, frame: 0.026, frameD: 0.02, tray: 0.075 } as const;
/** The whole board's size with its frame and tray (what is fitted to the screen), and how far up the melamine's middle
 * lies from the whole's (the tray hangs below). */
const OUTER = { w: BOARD.w + 2 * BOARD.frame, h: BOARD.h + 2 * BOARD.frame + BOARD.tray, up: BOARD.tray / 2 } as const;

/** The projector's light over the board, in the board's metres: its frame's half sizes (a little larger than the board,
 * so the frame and the tray are lit too), its cut corners, the falloff to its edge, the dark round it. */
const LIGHT = { hx: OUTER.w / 2 + 0.07, hy: OUTER.h / 2 + 0.07, cut: 0.2, fall: 0.2, dark: 0.07 } as const;
/** The lens's aberration on the slide (a share of the slide for each unit from its middle; at most). */
const ABERRATION = { perUv: 0.0018, most: 0.0012 } as const;
/** The draw's brightness before the picture's tone map (the overlay goes through it with the world). */
const EXPOSURE = 1.6;
/** The board's draw order: after the shelf's card (9), before the stopwatch's (10). */
const ORDER = 9.5;

/** How long the board takes to slide in and out, and a slide to be pushed on or pulled off, s; the share of the board's
 * slide after which the slide is pushed. */
const MOTION = { boardS: 0.42, pushS: 0.3, pushAfter: 0.62, hatchS: 0.14 } as const;

/** What the panel on the board hears from the pointer: a press on a word or scale (`id`, at slide point `u`), a scale
 * dragged to `u`, the press let go. */
interface BoardInput { press(id: string, u: number): void; drag(id: string, u: number): void; release(): void; hover?(id: string | null): void }

/** The board: shows a slide (`kind` names the panel; another kind's slide is pulled off first), redraws the one on, is
 * taken away; its hover; its frame's motion; and whether it is up and whose slide it carries. */
export interface Whiteboard {
  show(kind: string, slide: Slide, input: BoardInput): void;
  redraw(slide: Slide): void;
  hide(kind?: string): void;
  hover(id: string | null): void;
  readonly hovered: string | null;
  /** The panel whose slide is on (or coming on), or null. */
  readonly kind: string | null;
  /** Each frame: the board's motion and its place under the camera's tilt `el` (rad). */
  tick(el: number): void;
  /** Where slide point (u, v) is on the page (CSS px), for the pictures' tools; and whether the board lies still with
   * its slide on (presses taken). */
  pageOf(u: number, v: number): { x: number; y: number };
  /** The hatched box of word or scale `id` on the slide (u, v), or null. */
  boxOf(id: string): Box | null;
  readonly isLive: boolean;
  /** The marks of `slides` painted ahead in the page's idle moments (a panel's first showing then lays kept marks). */
  warm(slides: readonly Slide[]): void;
  /** The pictures' slow motion: the board's and the slide's motion at `pace` of their speed (1: as played). */
  slow(pace: number): void;
  dispose(): void;
}

/** A box geometry `w` x `h` x `d` (m) at (x, y, z), its corners rounded by `r`, coloured `rgb` (linear). */
function part(w: number, h: number, d: number, x: number, y: number, z: number, r: number, rgb: readonly [number, number, number]): THREE.BufferGeometry {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) c.set(rgb, k * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (g.index) return g.toNonIndexed();
  return g;
}

/** A cylinder along x (a marker's body or cap): radius `r`, length `len`, middle (x, y, z), coloured `rgb`. */
function rod(r: number, len: number, x: number, y: number, z: number, rgb: readonly [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, 14, 1).rotateZ(Math.PI / 2).translate(x, y, z);
  const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) c.set(rgb, k * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g.index ? g.toNonIndexed() : g;
}

/** The parts' colours (linear): bare aluminium, the tray's grey plastic end caps, the markers' grey bodies and their
 * caps (black, red, blue: the manual's inks), the eraser's black top and grey felt. */
const RGB = { alu: [0.5, 0.52, 0.55], plastic: [0.2, 0.21, 0.22], body: [0.52, 0.52, 0.5], black: [0.025, 0.025, 0.028], red: [0.5, 0.03, 0.02], blue: [0.02, 0.08, 0.42], top: [0.04, 0.04, 0.045], felt: [0.16, 0.16, 0.17], back: [0.09, 0.085, 0.08] } as const;

/** The board on `overlay` (the view's), its presses taken in `host` (the page's layer for them). */
export function createWhiteboard(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }, host: HTMLElement): Whiteboard {
  const { w: W, h: H, frame: F, frameD: FD, tray: T } = BOARD, up = OUTER.up;
  // The slide: one canvas, its texture sent only when redrawn.
  const canvas = newBoardSlide(), tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8;
  // The uniforms: the board's slide across (m, the light stays put), the slide's push and turn, the hovered box and how
  // far its hatching is laid, the lamp's way (the board's face, in the overlay's frame).
  const shiftU = uniform(0), pushU = uniform(0), turnU = uniform(0), hoverBox = uniform(new THREE.Vector4(-1, -1, -1, -1)), laidU = uniform(0);
  const lampU = uniform(new THREE.Vector3(0, 0, 1));
  /** The projector's light at a board point (x, y m from the melamine's middle, the board's slide added): its frame's
   * cut corners, its falloff, warm in the middle and cooler to the edge; the room's dark round it. */
  const lightAt = (x: THREE.Node<'float'>, y: THREE.Node<'float'>) => {
    const lu = x.add(shiftU).div(LIGHT.hx), lv = y.div(LIGHT.hy), ax = abs(lu), ay = abs(lv);
    const edge = max(max(ax, ay), ax.add(ay).div(2 - LIGHT.cut));
    const inside = float(1).sub(smoothstep(0.985, 1.0, edge));
    const r = length(vec2(lu, lv.mul(0.92)));
    const fall = mix(float(1), float(1 - LIGHT.fall), smoothstep(0.15, 1.05, r));
    const tint = mix(vec3(1, 0.985, 0.955), vec3(0.93, 0.95, 1), smoothstep(0.3, 1, r));
    // (A faint cool rim just inside the frame's edge, the Fresnel's.)
    const rim = smoothstep(0.955, 0.985, edge).mul(float(1).sub(smoothstep(0.985, 1, edge))).mul(0.12);
    return tint.mul(fall).add(vec3(0, 0.02, 0.08).mul(rim)).mul(inside).add(vec3(LIGHT.dark, LIGHT.dark, LIGHT.dark * 1.15).mul(float(1).sub(inside)));
  };
  /** A part's colour `albedo` lit: the lamp straight above the board (`lampU`) and its picture at the point, a little
   * of the room's bounce, a highlight `spec` sharp as `shine`. */
  const lit = (albedo: THREE.Node<'vec3'>, spec: number, shine: number, x: THREE.Node<'float'>, y: THREE.Node<'float'>) => {
    const n = normalize(normalWorld), key = max(dot(n, lampU), 0), view = normalize(cameraPosition.sub(positionWorld));
    const hi = pow(max(dot(reflect(lampU.negate(), n), view), 0), shine).mul(spec);
    const light = lightAt(x, y);
    return albedo.mul(key.mul(0.86).add(0.14)).mul(light).add(light.mul(hi)).mul(EXPOSURE);
  };
  const px = positionLocal.x, py = positionLocal.y.sub(up);
  // The melamine: white, faintly ghosted where old marker was wiped, the slide's ink over it, the hovered word hatched.
  const melamine = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, depthTest: true });
  {
    const suv = vec2(px.add(shiftU).div(W).add(0.5), float(0.5).sub(py.div(H)));
    // (The slide pushed in from the right, turned a little while it moves.)
    const d = suv.sub(vec2(float(1.15).mul(float(1).sub(pushU)).add(0.5), 0.5)).mul(vec2(ASPECT, 1)), c = cos(turnU), s = sin(turnU);
    const su = vec2(d.x.mul(c).sub(d.y.mul(s)).div(ASPECT), d.x.mul(s).add(d.y.mul(c))).add(0.5);
    const onSheet = step(0, su.x).mul(step(su.x, 1)).mul(step(0, su.y)).mul(step(su.y, 1)).mul(step(0.001, pushU));
    const fromAxis = su.sub(0.5), part = fromAxis.mul(min(length(fromAxis).mul(ABERRATION.perUv), ABERRATION.most).div(length(fromAxis).max(1e-4)));
    const ink = vec3(texture(tex, su.sub(part)).r, texture(tex, su).g, texture(tex, su.add(part)).b);
    // (The hover: quick diagonal felt-tip strokes in the friendly blue over the word's box, laid left to right.)
    const inBox = step(hoverBox.x, su.x).mul(step(su.x, hoverBox.z)).mul(step(hoverBox.y, su.y)).mul(step(su.y, hoverBox.w));
    const across = su.x.mul(ASPECT * 0.866).add(su.y.mul(0.5)).mul(150), n = floor(across), r = hash(n.add(17.3));
    const stroke = smoothstep(0.02, 0.12, fract(across)).mul(smoothstep(0.98, float(0.86).sub(r.mul(0.2)), fract(across)));
    const pressure = float(0.72).add(r.mul(0.28)).mul(float(0.85).add(sin(su.y.mul(37).add(r.mul(40))).mul(0.15))).mul(hatchFelt(su, n, fract(across)));
    const laidTo = su.x.sub(hoverBox.x).div(max(hoverBox.z.sub(hoverBox.x), 1e-4));
    const strokes = stroke.mul(pressure).mul(step(laidTo, laidU)).min(1);
    const share = inBox.mul(onSheet).mul(strokes.mul(0.82).add(min(laidU.mul(3), 1).mul(0.32)));
    const through = mix(vec3(1, 1, 1), ink, onSheet).mul(mix(vec3(1, 1, 1), vec3(...GEL.ours), share));
    // (Old marker wiped off: a faint grey ghost in long smears.)
    const ghost = float(1).sub(smoothstep(0.55, 1, sin(px.mul(9.1).add(sin(py.mul(5.3)).mul(2))).mul(sin(py.mul(13.7).add(px.mul(2.1))))).mul(0.035));
    const white = vec3(0.9, 0.91, 0.915).mul(ghost);
    melamine.colorNode = lit(white.mul(through), 0.06, 30, px, py);
  }
  // The other parts lit by the same lamp: the aluminium brushed and bright at its edges, the small parts by their own
  // colour (vertex colours), the hardboard back.
  const colour = attribute('color', 'vec3') as unknown as THREE.Node<'vec3'>;
  const metal = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, depthTest: true });
  metal.colorNode = lit(colour, 0.55, 14, px, py);
  const plain = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, depthTest: true });
  plain.colorNode = lit(colour, 0.18, 24, px, py);
  // The board's shadow on the map, soft round its edges (the lamp straight above: even all round).
  const shadow = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  {
    const dx = max(abs(px).sub(OUTER.w / 2 - 0.01), 0), dy = max(abs(py.add(up)).sub(OUTER.h / 2 - 0.01), 0);
    shadow.colorNode = vec3(0, 0, 0);
    shadow.opacityNode = float(0.62).mul(float(1).sub(smoothstep(0, 0.09, length(vec2(dx, dy)))));
  }
  // The geometry, every part in the board's own frame (the melamine's middle `up` above the whole's).
  const yTop = up + H / 2 + F / 2, yBot = up - H / 2 - F / 2, xSide = W / 2 + F / 2;
  const alu = mergeGeometries([
    part(W + 2 * F, F, FD, 0, yTop, FD / 2 - 0.006, 0.005, RGB.alu), part(W + 2 * F, F, FD, 0, yBot, FD / 2 - 0.006, 0.005, RGB.alu),
    part(F, H, FD, -xSide, up, FD / 2 - 0.006, 0.005, RGB.alu), part(F, H, FD, xSide, up, FD / 2 - 0.006, 0.005, RGB.alu),
    // (The tray: its floor and its front lip, the board's width less its end caps.)
    part(W * 0.92, T - 0.008, 0.004, 0, up - H / 2 - F - (T - 0.008) / 2, 0.002, 0, RGB.alu),
    part(W * 0.92, 0.006, 0.026, 0, up - H / 2 - F - T + 0.011, 0.012, 0.002, RGB.alu),
  ].map(g => g.deleteAttribute('uv')))!;
  const trayY = up - H / 2 - F - T * 0.45;
  const small = mergeGeometries([
    part(0.024, T, 0.03, -W * 0.46 - 0.012, up - H / 2 - F - T / 2 + 0.004, 0.014, 0.004, RGB.plastic),
    part(0.024, T, 0.03, W * 0.46 + 0.012, up - H / 2 - F - T / 2 + 0.004, 0.014, 0.004, RGB.plastic),
    // (Three felt markers lying in the tray, their caps the manual's inks.)
    ...([[-0.38, RGB.black], [-0.22, RGB.red], [-0.07, RGB.blue]] as const).flatMap(([x, cap], k) => [
      rod(0.0095, 0.105, x + k * 0.004, trayY + (k % 2) * 0.006, 0.0115, RGB.body),
      rod(0.0105, 0.04, x + k * 0.004 + 0.07, trayY + (k % 2) * 0.006, 0.0115, cap),
    ]),
    // (A felt eraser, its black top, its grey felt.)
    part(0.13, 0.05, 0.016, 0.33, trayY, 0.019, 0.004, RGB.top),
    part(0.128, 0.048, 0.008, 0.33, trayY, 0.006, 0.002, RGB.felt),
  ].map(g => g.deleteAttribute('uv')))!;
  const back = part(W + 2 * F, H + 2 * F, 0.012, 0, up, -0.007, 0, RGB.back).deleteAttribute('uv');
  const face = new THREE.PlaneGeometry(W, H).translate(0, up, 0.0005);
  const under = new THREE.PlaneGeometry(OUTER.w + 0.22, OUTER.h + 0.22).translate(0, 0, -0.02);
  const group = new THREE.Group(), faceMesh = new THREE.Mesh(face, melamine);
  const meshes = [faceMesh, new THREE.Mesh(back, plain), new THREE.Mesh(alu, metal), new THREE.Mesh(small, plain), new THREE.Mesh(under, shadow)];
  meshes.forEach((m, k) => { m.renderOrder = k === 4 ? ORDER - 0.05 : ORDER; m.frustumCulled = false; group.add(m); });
  group.visible = false;
  overlay.scene.add(group);

  // The presses: a layer over the board's outline only (the stopwatch beside it keeps its own), over the shelf's.
  const catcher = host.appendChild(Object.assign(document.createElement('div'), { className: 'board-presses' }));
  catcher.style.cssText = 'position:fixed;inset:0;z-index:2;display:none;touch-action:none';
  /** The state: the panel on, its slide and its words' boxes, the panel coming (pushed once the old is off), the
   * board's share in (0 to 1) and where it is going, the slide's push and where it is going, the hovered word, its
   * hatching, the drag, the last frame's time. */
  const st = {
    kind: null as string | null, slide: null as Slide | null, boxes: new Map<string, Box>(), input: null as BoardInput | null,
    next: null as { kind: string; slide: Slide; input: BoardInput } | null,
    shown: 0, toShown: 0, push: 0, toPush: 0, hovered: null as string | null, laid: 0, drag: null as string | null, last: performance.now(), pace: 1, warmFrames: 3, pose: null as BoardPose | null, polygon: '',
  };
  let disposed = false;
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), normal = new THREE.Vector3(), point = new THREE.Vector3();
  /** The slide point (u, v) under the page point (x, y) CSS px, on the board's plane (beyond its edge too: a drag). */
  const at = (x: number, y: number): [number, number] | null => {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, overlay.camera);
    group.updateMatrixWorld();
    normal.set(0, 0, 1).transformDirection(group.matrixWorld);
    point.set(0, up, 0).applyMatrix4(group.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, point);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    group.worldToLocal(hit);
    return [hit.x / W + 0.5, 0.5 - (hit.y - up) / H];
  };
  const isLive = () => st.shown >= 1 && st.push >= 1 && !st.next && st.slide !== null;
  const hover = (id: string | null) => {
    if (id === st.hovered) return;
    st.hovered = id; st.laid = 0;
    const b = id ? boxOf(id) : null;
    hoverBox.value.set(b ? b.u0 : -1, b ? b.v0 : -1, b ? b.u1 : -1, b ? b.v1 : -1);
    st.input?.hover?.(id);
  };
  /** The hatched box of `id`: a word's written box, a scale's line and figure, a little round each. */
  const boxOf = (id: string): Box | null => {
    const s = st.slide?.items.find(it => (it.kind === 'word' || it.kind === 'scale') && it.id === id);
    if (!s) return null;
    const b = s.kind === 'scale' ? { ...scaleBox(s), u1: scaleBox(s).u1 + 0.1 } : st.boxes.get(id);
    if (!b) return null;
    const pv = 0.012, pu = pv / ASPECT;
    return { u0: b.u0 - pu, v0: b.v0 - pv, u1: b.u1 + pu, v1: b.v1 + pv };
  };
  catcher.addEventListener('pointermove', e => {
    if (!isLive()) return;
    const q = at(e.clientX, e.clientY);
    if (st.drag) { if (q) st.input?.drag(st.drag, q[0]); return; }
    const id = q ? hitAt(st.slide!, st.boxes, q[0], q[1]) : null;
    hover(id);
    catcher.style.cursor = id ? 'pointer' : '';
  });
  catcher.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    if (!isLive() || e.button !== 0) return;
    const q = at(e.clientX, e.clientY), id = q ? hitAt(st.slide!, st.boxes, q[0], q[1]) : null;
    if (!id || !q) return;
    hover(id);
    if (st.slide!.items.some(it => it.kind === 'scale' && it.id === id)) { st.drag = id; catcher.setPointerCapture(e.pointerId); }
    st.input?.press(id, q[0]);
  });
  const release = () => { if (st.drag) { st.drag = null; } st.input?.release(); };
  catcher.addEventListener('pointerup', release);
  catcher.addEventListener('pointercancel', release);
  catcher.addEventListener('contextmenu', e => e.preventDefault());

  /** Paints `slide` onto the sheet and sends it. */
  const paint = (slide: Slide) => {
    const p = paintBoardSlide(canvas, slide);
    st.slide = slide; st.boxes = p.boxes; tex.needsUpdate = true;
    // (The hatched box follows a word that moved or was ringed, its hatching kept as laid: the graphics' live numbers
    // redraw the slide four times a second, and a hatching laid afresh each time flickered.)
    const b = st.hovered ? boxOf(st.hovered) : null;
    if (st.hovered && !b) hover(null);
    else if (b) hoverBox.value.set(b.u0, b.v0, b.u1, b.v1);
  };
  const ease = (t: number) => 1 - (1 - t) ** 3, inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const lens = { fov: 70, aspect: 1 }, fitBox: NdcBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  return {
    get kind() { return st.next?.kind ?? (st.toShown > 0 ? st.kind : null); },
    get hovered() { return st.hovered; },
    get isLive() { return isLive(); },
    boxOf,
    slow(pace) { st.pace = pace; },
    warm(slides) {
      const steps = warmSteps(slides);
      type Idle = (cb: (d: { timeRemaining(): number }) => void, o?: { timeout: number }) => number;
      const idle: Idle = (window as { requestIdleCallback?: Idle }).requestIdleCallback ?? (cb => window.setTimeout(() => cb({ timeRemaining: () => 8 }), 50));
      // (A few marks each idle moment while it has time left, one at least: each is a few ms of felt, and a page drawing
      // flat out has no idle moments, only the timeout's.)
      const run = (d: { timeRemaining(): number }) => {
        if (disposed) return;
        do steps.shift()?.(); while (steps.length && d.timeRemaining() > 6);
        if (steps.length) idle(run, { timeout: 300 });
      };
      idle(run, { timeout: 1000 });
    },
    pageOf(u, v) {
      group.updateMatrixWorld();
      hit.set((u - 0.5) * W, up + (0.5 - v) * H, 0).applyMatrix4(group.matrixWorld).project(overlay.camera);
      return { x: ((hit.x + 1) / 2) * innerWidth, y: ((1 - hit.y) / 2) * innerHeight };
    },
    show(kind, slide, input) {
      if (st.kind === kind && st.toShown > 0 && !st.next) { st.input = input; this.redraw(slide); return; }
      st.next = { kind, slide, input }; st.toShown = 1; st.toPush = 0;
      st.drag = null; hover(null);
    },
    redraw(slide) { if (st.next) st.next.slide = slide; else paint(slide); },
    hide(kind) {
      if (kind && this.kind !== kind) return;
      st.next = null; st.toPush = 0; st.toShown = 0; st.drag = null; hover(null);
    },
    hover,
    tick(el) {
      const now = performance.now(), dt = Math.min(0.1, (now - st.last) / 1000) * st.pace;
      st.last = now;
      // The board's motion: in, then the slide pushed; the slide pulled off, then out (or the next one painted, pushed).
      if (st.next && st.push <= 0) {
        st.kind = st.next.kind; st.input = st.next.input; paint(st.next.slide); st.next = null; st.toPush = 1;
      }
      const boardStep = dt / MOTION.boardS, pushStep = dt / MOTION.pushS;
      if (st.toShown > st.shown) st.shown = Math.min(1, st.shown + boardStep);
      else if (st.toShown < st.shown && st.push <= 0.35) st.shown = Math.max(0, st.shown - boardStep * 1.3);
      const wantPush = st.next ? 0 : st.toPush && st.shown >= MOTION.pushAfter ? 1 : 0;
      if (wantPush > st.push) st.push = Math.min(1, st.push + pushStep);
      else if (wantPush < st.push) st.push = Math.max(0, st.push - pushStep * 1.4);
      if (st.hovered && st.laid < 1) st.laid = Math.min(1, st.laid + dt / MOTION.hatchS);
      // (Its first frames, the battle's first (the HUD's prepaint, the clock held): the board drawn once off the screen's
      // right edge and the blank slide sent, so its pipelines and the slide's mips are built then, not at the first
      // Escape: that took a 110 ms frame.)
      if (st.warmFrames > 0 && st.shown <= 0) {
        if (st.warmFrames === 3) tex.needsUpdate = true;
        st.warmFrames--;
        group.visible = st.warmFrames > 0;
        group.position.set(40, 0, -3); group.rotation.set(0, 0, 0); group.scale.setScalar(1);
        return;
      }
      const isOut = st.shown > 0;
      group.visible = isOut;
      if (!isOut) { if (st.kind && st.toShown === 0) { st.kind = null; st.input = null; } catcher.style.display = 'none'; return; }
      // Its place: flat over the map under the camera's tilt, left of the stopwatch (its box, the watch's share of the
      // screen's height and a margin).
      const cam = overlay.camera;
      lens.fov = cam.fov; lens.aspect = cam.aspect;
      const watchW = (0.3 * innerHeight) / Math.max(1, innerWidth) * 2;
      fitBox.x0 = -0.93; fitBox.x1 = 0.96 - watchW; fitBox.y0 = -0.95; fitBox.y1 = 0.9;
      const pose = boardPose(lens, el, OUTER.w, OUTER.h, fitBox);
      st.pose = pose;
      // (Slid in from the right, across the map: off past the screen's right edge, eased to its place.)
      const viewW = 2 * -pose.z * Math.tan((cam.fov * Math.PI) / 360) * cam.aspect, off = (1 - ease(st.shown)) * (viewW / 2 - pose.x + (OUTER.w * pose.scale) / 2 + 0.05);
      group.position.set(pose.x + off, pose.y, pose.z);
      group.rotation.set(pose.turn, 0, 0);
      group.scale.setScalar(pose.scale);
      shiftU.value = off / pose.scale;
      lampU.value.set(0, -Math.sin(pose.turn), Math.cos(pose.turn));
      pushU.value = inOut(st.push); turnU.value = (1 - st.push) * 0.05;
      laidU.value = st.laid;
      // The presses taken over the board's outline only, once it lies still.
      const live = isLive();
      catcher.style.display = live ? '' : 'none';
      if (live) {
        const b = boardBounds(lens, OUTER.w, OUTER.h, pose), cx = (n: number) => ((n + 1) / 2) * 100, cy = (n: number) => ((1 - n) / 2) * 100;
        const poly = `polygon(${cx(b.x0)}% ${cy(b.y1)}%, ${cx(b.x1)}% ${cy(b.y1)}%, ${cx(b.x1)}% ${cy(b.y0)}%, ${cx(b.x0)}% ${cy(b.y0)}%)`;
        if (poly !== st.polygon) { st.polygon = poly; catcher.style.clipPath = poly; }
      }
    },
    dispose() {
      disposed = true;
      overlay.scene.remove(group);
      for (const m of meshes) m.geometry.dispose();
      for (const m of [melamine, metal, plain, shadow]) m.dispose();
      tex.dispose();
      catcher.remove();
    },
  };
}
