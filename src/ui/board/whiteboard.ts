/**
 * The projection board (in the strike video game; the owner's design of 2026-12-12, a draft behind
 * `?panels=whiteboard`): a plain flat white board with a clean edge, no props (the owner: "I wanted a white board onto
 * which we can project information using the acetate slides system"), that slides in over the battle's map; the
 * overhead projector throws an acetate slide onto it, and the slide carries the panel (boardLayout.ts, painted by
 * boardArt.ts). Everything seen on it is the projector's: the light's pool and its cut corners, the slide's
 * edge, its ink with the lens's colour fringe, as on the case's lid.
 *
 * - **Where it stands:** in the view's overlay (src/render/view.ts), upright and square on to the viewer, a screen on
 *   the briefing room's wall (the owner, 2026-12-12: text is read as projected "onto the wall"; boardPose.ts), to the
 *   left of the stopwatch, which stays in front (its card's draw order is after the board's), over the unit shelf
 *   (the board's draw order after the shelf's card). It is pulled down from the top over the map, as a screen is.
 * - **Its light:** the battle has no room lamp (the case's projector, src/ui/table/projector.ts, is the table room's
 *   spot light), so the board carries the projector's light in its own materials: the projector in front and below,
 *   out of frame, its picture a touch wider at the top (boardPose.ts KEYSTONE); its gentle falloff and cut corners,
 *   and the slide's ink let through (its three colours a hair apart: the case's own
 *   SLIDE_ABERRATION). The picture is fixed to the projector, not the board: the board comes down into the light, then
 *   the slide is pushed onto the stage, as the case's are.
 * - **Choices:** a word on the slide, hovered, is underlined lightly in the black felt tip, ruled and laid left to right
 *   (the owner, 2026-12-13: underlines, not rings); a scale's tick is dragged, its figure underlined when hovered. The presses are found by the pointer's ray met with the board's plane (`at`).
 *
 * Cost: two draws (the board's face, its shadow on the map), two textures (the slide, uploaded only when
 * it is redrawn; the year's layer), drawn only while the board is out.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, clamp, cos, dot, float, fwidth, ivec2, length, max, min, mix, normalize, normalWorld, positionLocal, positionWorld, pow, reflect, sin, smoothstep, step, texture, textureLoad, uniform, uv, vec2, vec3 } from 'three/tsl';
import { SLIDE_ABERRATION } from '../table/projector';
import { ASPECT, capOf, FIGURE, hitAt, mmV, scaleBox, SLIDE_CHANGE, slideChangeAt, UNDER_MM, widthOf, type Box, type Slide } from './boardLayout';
import { glassDust, HOVER_PEN, isFaceReady, newBoardSlide, paintBoardSlide, SHEET, SLIDE_SIZE, warmSteps } from './boardArt';
import { handPushAt, handS, newHandError, type HandError } from './handPush';
import { boardOfSlide, boardPose, KEYSTONE, PICTURE, slideOfBoard, type BoardPose, type NdcBox } from './boardPose';
import { penShadeOf } from './penShadow';
import { createBeamMotes } from './beamMotes';

/** The board, m: its face's width and height (4 by 3, the slide's), and how far under it its shadow lies. */
const BOARD = { w: 1.24, h: 0.93, d: 0.012 } as const;
/** The whole board's size (what is fitted to the screen). */
const OUTER = { w: BOARD.w, h: BOARD.h } as const;

/** The projector's light on the screen, in the screen's metres (the case's pool, src/ui/table/projector.ts paintLight;
 * the owner, 2026-12-13: one even light as the table's pool, no rim band, no warmer middle): its frame's half sizes
 * (the slide's frame, PICTURE of the screen), the cut corners' share, a gentle falloff to its corners, its soft edge,
 * its colour (the table lamp's, projector.ts 0xfff6ea), and the unlit screen round it in the room's dim light. */
const LIGHT = { hx: (1.24 / 2) * PICTURE, hy: (0.93 / 2) * PICTURE, cut: 0.14, fall: 0.12, soft: 0.012, tint: [1, 0.965, 0.918], room: 0.1 } as const;
/** How much deeper the glass's dust is laid in the light than its picture says (boardArt.ts glassDust: 0.955 to 0.985,
 * the mock-up's, read on the screen): the light is multiplied before the tone map, whose shoulder near white flattened
 * a 4 % dip to nothing. */
const DUST_GAIN = 3;
/** The draw's brightness before the picture's tone map (the overlay goes through it with the world). */
const EXPOSURE = 1.6;
/** How far the screen's top is tilted forward toward the projector, rad (turned about its foot). */
const SCREEN_TILT = 0.07;
/** The slide's sampling on the screen (the art director, 2026-12-14: at 1366x768 a thin red felt-tip stroke read
 * salmon): its mip bias (`mipBias`, a little sharper than the screen's own choice: the slide's 1536 texels high fall
 * about 2.5 to a pixel at 1366x768, and the trilinear mean of mips 1 and 2 smeared a 3 px stroke into the white round
 * it), and the lens's colour split held to `splitPx` of a screen pixel each way (SLIDE_ABERRATION, in the slide's u v,
 * came to about 1.4 px each way at 1366x768 and 2 at 1920x1080: red and blue nearly 3 px apart, over a thin
 * stroke's whole width). */
const SAMPLING = { mipBias: -0.5, splitPx: 0.4 } as const;

/** The board's draw order: after the shelf's card (9), before the stopwatch's (10). */
const ORDER = 9.5;

/** The most of a frame's time the marks painted ahead take (warmSoon), ms: one at least a frame, a mark whole. */
const AHEAD_MS = 2.5;
/** How far the board has risen (its share of MOTION.boardS) before marks are painted ahead while it rises, and then one
 * mark a frame: the rise's frames (the camera leaving the battle, the wall coming into view) are already 11-15 ms, and
 * two marks in one of them, or one in its first frames, made the result's rise's worst frame 27-37 ms. */
const AHEAD_FROM_SHOWN = 0.25;

/** How long the board takes to slide in and out, and a slide to be pulled off, s; the hand's push of a slide on, s (to
 * its firm stop: then its pause and correction, handPush.ts); the share of the board's slide after which the slide is
 * pushed; how long the hovered word's underline takes to be laid. */
const MOTION = { boardS: 0.8, pushS: 0.3, handS: 0.22, pushAfter: 1, lineS: 0.14 } as const;

/** How far off the glass a slide lies before its push (a share of the slide's width), and its turn there, rad. */
const PUSH_TRAVEL = 1.15, PUSH_TURN = 0.05;

/** A sheet's trailing side lifted off the glass at its most (handPush.ts `lift` 1; the owner's reference of 2026-12-14:
 * "The projection of the lifted side on the screen is therefore distorted and out of focus"): its picture there
 * magnified about the lens's axis by `mag` (nearer the lens: the lifted side drawn larger, keystoned toward it), and
 * out of focus by `blur` mip levels; its cut edge softened `edge` times. Graded along the sheet from 0 at the edge on
 * the glass. */
const LIFT = { mag: 0.12, blur: 3.2, edge: 6 } as const;

/** The dark room behind the table and the wall the screen hangs on (board metres): how far below the screen's foot the
 * wall is wholly dark, how far further down the table's far edge falls into that darkness (the map dimming toward its
 * far edge, no seam), the plaster's paint, the room's light on it (near black, as the opening's room), the projector's
 * spill round the screen (its strength, and how far out it fades), and the pull-down screen's roller housing and
 * batten (dark grey, in the room's light). */
const WALL = { foot: 0.14, dark: 0.45, rgb: [0.55, 0.54, 0.5], room: 0.012, spill: 0.025, spillM: 0.22, housing: [0.05, 0.05, 0.053] } as const;

/** What the panel on the board hears from the pointer: a press on a word or scale (`id`, at slide point `u`), a scale
 * dragged to `u`, the press let go. */
export interface BoardInput { press(id: string, u: number): void; drag(id: string, u: number): void; release(): void; hover?(id: string | null): void }

/** The board: shows a slide (`kind` names the panel; another kind's slide is pulled off first), redraws the one on, is
 * taken away; its hover; its motion; and whether it is up and whose slide it carries. */
export interface Whiteboard {
  /** Slide `slide` on the screen for panel `kind`, its presses to `input`; or a picture painted already (`picture`: a
   * slide's canvas, the opening's logo and title), taking no presses. `focus`: the word underlined lightly once it lies
   * on the screen (the keys' choice). */
  show(kind: string, slide: Slide | BoardPicture, input?: BoardInput, focus?: string | null): void;
  /** The slide on the glass changed for `slide` (the same panel's next sheet, the owner's "the old slide slides out, the
   * new one slides in": boardLayout.ts slideChangeAt), going `dir` (1 deeper, -1 back), its presses to `input` once it
   * has landed, `focus` underlined lightly then. */
  change(slide: Slide, input: BoardInput, dir: 1 | -1, focus?: string | null): void;
  redraw(slide: Slide | BoardPicture): void;
  /** The motion driven from outside (the opening's clock): how far the screen is up (0 to 1, before its ease), the
   * slide's push (0 off, 1 on) and its turn, rad; null: the board's own motion again. */
  drive(d: { shown: number; push: number; turn: number; down?: number; lift?: number } | null): void;
  /** How far the projector's lamp is on, 0 off to 1 (the ops room's opening switches it on; 1 until told). */
  power(on: number): void;
  /** The title's 1985 on the slide on (the opening): its outline's ink (R), its fill's ink (G) and each point's order (A:
   * 0 none, else 1 + order x 254), SLIDE_SIZE; null: none. How far the outline is traced and the fill shown (0 to 1). */
  year(codes: Uint8Array | null): void;
  fill(fill: number, trace: number): void;
  /** The felt-tip pen's shadow on the projector's glass (the opening's loading sheet, src/ui/table/loadingSheet.ts;
   * the board with `withYear` only): there (`on` 0 or 1), its nib at (x, y) mm on the sheet, lifted `hover` (0 on the
   * glass, 1 just off it). */
  pen(on: number, x: number, y: number, hover: number): void;
  hide(kind?: string): void;
  hover(id: string | null): void;
  readonly hovered: string | null;
  /** The panel whose slide is on (or coming on), or null. */
  readonly kind: string | null;
  /** How far a slide change has got, s (null: none under way; the pictures' strips). */
  readonly changeS: number | null;
  /** Where the sheet lies on the glass now (the pictures' measures): its push (1 on its place), how far across and down
   * (shares of the slide's width), its turn, rad, and its trailing side's lift (0 to 1). */
  readonly sheetAt: { push: number; across: number; down: number; turn: number; lift: number };
  /** Each frame: the board's motion and its place. */
  tick(): void;
  /** The projector's light on the screen now (the ops room's bounce, src/ui/room/roomBounce.ts): how far it is on (0 the
   * screen rolled up and the lamp off, 1 down and lit) and the colour the screen throws back (the slide's average over
   * the lamp's white, the bare light's white without a slide), linear 0 to 1. */
  readonly light: { on: number; rgb: [number, number, number] };
  /** How far the camera has risen from the table to the wall's screen (0 to 1, eased): the page tilts its own camera
   * up as far (the world's, or the table room's). */
  readonly lift: number;
  /** Where slide point (u, v) is on the page (CSS px), for the pictures' tools; and whether the board lies still with
   * its slide on (presses taken). */
  pageOf(u: number, v: number): { x: number; y: number };
  /** The box of word or scale `id` on the slide that takes its presses (u, v), or null. */
  boxOf(id: string): Box | null;
  readonly isLive: boolean;
  /** The marks of `slides` painted ahead now, in slices of the frames (AHEAD_MS each, the board's tick): a slide waits
   * to be painted, and a slide change on its bare light, until they are in (the ESC menu's first opening, the result's
   * while the board rises). Never during play: a mark painted in play's idle moments made a frame of 20-30 ms.
   * `isOnRise` (the result's): from AHEAD_FROM_SHOWN of the board's rise, one mark a frame while it rises. */
  warmSoon(slides: readonly Slide[], isOnRise?: boolean, isBackground?: boolean): void;
  /** Whether marks are still waiting to be painted ahead (warmSoon). */
  readonly isWarming: boolean;
  /** The pictures' slow motion: the board's and the slide's motion at `pace` of their speed (1: as played). */
  slow(pace: number): void;
  /** The pictures' fixed clock: the board's and the slide's motion moved on by `s` s at its next frame, whatever its
   * pace (with `slow(0)`, frame by frame on a virtual clock). */
  stepBy(s: number): void;
  dispose(): void;
}

/** How the board is laid: fixed to the camera (`attach`: the table room's, whose camera moves; else laid in an overlay
 * scene whose camera stands at its origin), the page layer its presses' layer is put before (`before`: the
 * stopwatch's, whose presses stay its own), whether the screen fills the view (`fill`: no stopwatch beside it, the
 * table room's), whether it carries the title's 1985 (`withYear`: the opening's, a texture of its own), and whether it
 * is the battle's, the result's screen (`forResult`, by default; the table room's is not). */
export interface BoardMount { attach?: boolean; before?: Element | null; fill?: boolean; withYear?: boolean; forResult?: boolean; world?: BoardWorld }

/** A board standing in the room's world (the ops room's pull-down screens, `?room=ops`, src/ui/room/roomScreens.ts),
 * not in a view's overlay: its face's middle when down, its turn (the face's +Z its front), its scale (room metres a
 * board metre), the projector's way (toward the lens from the face, world), and the screen's roll (0 up, 1 down: the
 * room's fabric and slat moved with it). Its light is drawn on its face; the room's own wall, roller and slat stand in
 * for the board's; its presses are taken over its words only (the table stays live round it). */
export interface BoardWorld { at: THREE.Vector3; turn: THREE.Quaternion; scale: number; lamp: THREE.Vector3; roll(down: number): void }

/** A slide painted already: its picture (SLIDE_SIZE, the light let through), drawn as it is. */
interface BoardPicture { picture: HTMLCanvasElement }

/** The board on `overlay` (the view's overlay, or the table room's scene and camera), its presses taken in `host`. */
export function createWhiteboard(overlay: { scene: THREE.Scene; camera: THREE.PerspectiveCamera }, host: HTMLElement, mount: BoardMount = {}): Whiteboard {
  const { w: W, h: H, d: D } = BOARD;
  // The slide: one canvas, its texture sent only when redrawn.
  const canvas = newBoardSlide(), tex = new THREE.CanvasTexture(canvas);
  // (Its pixels are sRGB, as every canvas is: read as linear, a mid-tone came out lifted (the briefing's red read pink,
  // its green and blue pastel; black and white alike either way).
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8;
  // The uniforms: the board's slide across (m, the light stays put), the slide's push and turn, the hovered word's
  // underline (its left and right ends, u, and its line, v) and how far it is laid, the lamp's way (the board's face,
  // in the overlay's frame).
  // (And the hand's: how far across and down the sheet lies, shares of the slide's width; a slide change's or a push's
  // landing error.)
  const shiftU = uniform(0), pushU = uniform(0), turnU = uniform(0), hoverLine = uniform(new THREE.Vector3(-1, -1, -1)), laidU = uniform(0), acrossU = uniform(0), downU = uniform(0);
  // (And how far the sheet's trailing side is lifted off the glass (0 flat, 1 the most) and which side that is (+1 its
  // right, -1 its left): the hand laying it on, handPush.ts.)
  const liftU = uniform(0), liftSideU = uniform(1);
  const lampU = uniform(new THREE.Vector3(0, 0, 1));
  // (How far the projector's lamp is on, 0 to 1: the ops room's opening switches the left screen's on; 1 elsewhere.)
  const powerU = uniform(1);
  // (How far a world board's screen is pulled down, 0 to 1: its face shown only down to there. 1 elsewhere.)
  const rollU = uniform(1), world = mount.world;
  // The dust on the projector's glass (the owner, 2026-12-13: "Yes, build it"): soft specks and a hair, fixed to the
  // projector, not the slide (they stay put through a slide change and on the bare light), multiplied into its light;
  // one small texture painted once.
  // (A texel of clear glass until the screen first comes down: the dust painted and sent then, not in the battle's
  // start-up frames, where the board's warm-up draws it once.)
  const clearGlass = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat);
  clearGlass.needsUpdate = true;
  let dustTex: THREE.Texture | null = null;
  // The title's 1985 (the opening's): its outline's and fill's ink and their order, a texture of its own (the table
  // room's board only; elsewhere a texel), its trace and fill moved by uniforms: no slide is painted as it fills.
  const yearSize = mount.withYear ? SLIDE_SIZE : { w: 1, h: 1 }, yearData = new Uint8Array(yearSize.w * yearSize.h * 4).fill(255);
  for (let k = 3; k < yearData.length; k += 4) yearData[k] = 0;
  const yearTex = new THREE.DataTexture(yearData, yearSize.w, yearSize.h, THREE.RGBAFormat);
  yearTex.magFilter = THREE.LinearFilter; yearTex.minFilter = THREE.LinearFilter; yearTex.generateMipmaps = false; yearTex.needsUpdate = true;
  const yearOnU = uniform(0), fillU = uniform(0), traceU = uniform(0);
  // The pen's shadow (the opening's loading sheet): its nib (x, y mm on the sheet), there (z) and lifted (w).
  const penU = uniform(new THREE.Vector4(0, 0, 0, 1));
  /** The projector's light at a board point (x, y m from the board's middle, where it stands still: the board's slide
   * added; x the keystone undone): its pool's cut corners and soft edge, one even colour with a gentle falloff (the
   * owner, 2026-12-13, one even light, no dots); the room's dim light round it. (The glass's dust is a pane of its own
   * over the face, `dustMesh`: sampled in this shader, it made the face's pipeline, built in the battle's start-up
   * frames, slower to compile; their worst frame came about 25 ms later than main's.) */
  const dustNode = texture(clearGlass);
  const lightAt = (x: THREE.Node<'float'>, y: THREE.Node<'float'>) => {
    const lu = x.div(LIGHT.hx), lv = y.div(LIGHT.hy), ax = abs(lu), ay = abs(lv);
    const edge = max(max(ax, ay), ax.add(ay).div(2 - LIGHT.cut));
    const inside = float(1).sub(smoothstep(1 - LIGHT.soft, 1.0, edge));
    const r = length(vec2(lu, lv.mul(0.92)));
    const fall = mix(float(1), float(1 - LIGHT.fall), smoothstep(0, 1.15, r).pow(1.3));
    const pool = vec3(...LIGHT.tint).mul(fall);
    return pool.mul(inside).add(vec3(LIGHT.room, LIGHT.room * 0.99, LIGHT.room * 0.96).mul(float(1).sub(inside)));
  };
  /** A part's colour `albedo` lit: the projector in front of the board (`lampU`) and its picture at the point, a little
   * of the room's bounce, a highlight `spec` sharp as `shine`. */
  const lit = (albedo: THREE.Node<'vec3'>, spec: number, shine: number, x: THREE.Node<'float'>, y: THREE.Node<'float'>) => {
    const n = normalize(normalWorld), key = max(dot(n, lampU), 0), view = normalize(cameraPosition.sub(positionWorld));
    const hi = pow(max(dot(reflect(lampU.negate(), n), view), 0), shine).mul(spec);
    const light = lightAt(x, y);
    return albedo.mul(key.mul(0.86).add(0.14)).mul(light).add(light.mul(hi)).mul(EXPOSURE).mul(powerU);
  };
  // (A board point where it stands still under the projector (the board's slide down undone), and across as the
  // projector throws it: the keystone undone, the picture a touch wider at the top.)
  const py = positionLocal.y.add(shiftU), px = positionLocal.x.div(float(1).add(py.div(H).mul(2 * KEYSTONE)));
  // The face: plain white, the slide's ink over it, the hovered word underlined.
  const faceMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  {
    const suv = vec2(px.div(W * PICTURE).add(0.5), float(0.5).sub(py.div(H * PICTURE)));
    // (The slide pushed in from the right, turned a little while it moves; slid across in a slide change: picture
    // point `q` to sheet point.)
    const c = cos(turnU), s = sin(turnU);
    const sheetOf = (q: THREE.Node<'vec2'>) => {
      const d = q.sub(vec2(float(PUSH_TRAVEL).mul(float(1).sub(pushU)).add(0.5).add(acrossU), downU.mul(ASPECT).add(0.5))).mul(vec2(ASPECT, 1));
      return vec2(d.x.mul(c).sub(d.y.mul(s)).div(ASPECT), d.x.mul(s).add(d.y.mul(c))).add(0.5);
    };
    // (The trailing side lifted toward the lens: how lifted sheet point `p` is, 0 on the glass to liftU at the lifted
    // edge; its picture magnified about the light's middle by that, undone here in one step from the flat point.)
    const liftedAt = (p: THREE.Node<'vec2'>) => clamp(mix(float(1).sub(p.x), p.x, step(0, liftSideU)), 0, 1).mul(liftU);
    const su = sheetOf(suv.sub(0.5).div(liftedAt(sheetOf(suv)).mul(LIFT.mag).add(1)).add(0.5)), lifted = liftedAt(su);
    // (The A4 sheet, boardArt.ts SHEET: how far inside its edge, slide texels (below 0 off it), a texel's share of the
    // screen pixel's for its edge's width; its body the faintest darkening, its cut edge a thin line about edgePx
    // texels wide, at least a screen pixel and as much fainter.)
    const toEdge = min(float(SHEET.halfU).sub(abs(su.x.mul(2).sub(1))).mul(SLIDE_SIZE.w / 2), float(SHEET.halfV).sub(abs(su.y.mul(2).sub(1))).mul(SLIDE_SIZE.h / 2));
    const isOut = step(0.001, pushU), texel = fwidth(toEdge).max(1e-3).mul(lifted.mul(LIFT.edge).add(1)), onSheet = step(0, toEdge).mul(isOut);
    const edgeLine = float(1).sub(smoothstep(max(texel, SHEET.edgePx).mul(0.5), max(texel, SHEET.edgePx).mul(0.5).add(texel), abs(toEdge))).mul(min(float(1), float(SHEET.edgePx).div(texel))).mul(isOut);
    const film = mix(float(1), float(SHEET.body), smoothstep(texel.mul(-0.5), texel.mul(0.5), toEdge).mul(isOut)).mul(mix(float(1), float(SHEET.edge), edgeLine));
    // (The slide's picture drawn smaller about its middle, inside the sheet: its own u v, `tu`.)
    const tu = su.sub(0.5).div(SHEET.content).add(0.5);
    // (The lens's split: the case's, at most SAMPLING.splitPx of a screen pixel each way; the slide a touch sharper.)
    const fromAxis = tu.sub(0.5), axisR = length(fromAxis), onePx = max(fwidth(tu.x), fwidth(tu.y));
    const part = fromAxis.div(axisR.max(1e-4)).mul(min(min(max(axisR, SLIDE_ABERRATION.from).mul(SLIDE_ABERRATION.perUv), SLIDE_ABERRATION.most), onePx.mul(SAMPLING.splitPx)));
    const bias = lifted.mul(LIFT.blur).add(SAMPLING.mipBias), ink = vec3(texture(tex, tu.sub(part), null, bias).r, texture(tex, tu, null, bias).g, texture(tex, tu.add(part), null, bias).b);
    // (The hover: one straight felt-tip line under the word, ruled, the one black pen as a light pass (HOVER_PEN.density),
    // laid left to right; square-ended, its pressure swelling a little along it.)
    const laidTo = tu.x.sub(hoverLine.x).div(max(hoverLine.y.sub(hoverLine.x), 1e-4)), aa = fwidth(tu.y).max(1e-5);
    const across = float(1).sub(smoothstep(float(HOVER_PEN.width / 2).sub(aa.mul(0.5)), float(HOVER_PEN.width / 2).add(aa.mul(0.5)), abs(tu.y.sub(hoverLine.z))));
    const share = step(0, laidTo).mul(step(laidTo, laidU)).mul(across).mul(onSheet).mul(float(0.9).add(sin(tu.x.mul(61)).mul(0.06))).mul(HOVER_PEN.density);
    // (The title's 1985: its outline as far as traced, its fill as far as shown, each point by its order.)
    const yr = texture(yearTex, tu), code = textureLoad(yearTex, ivec2(clamp(tu.mul(vec2(yearSize.w, yearSize.h)), vec2(0, 0), vec2(yearSize.w - 1, yearSize.h - 1)))).a.mul(255).add(0.5).floor();
    const order = code.sub(1).div(254), isCoded = step(0.5, code).mul(yearOnU).mul(onSheet);
    const year = mix(float(1), yr.r, isCoded.mul(step(order, traceU))).mul(mix(float(1), yr.g, isCoded.mul(step(order, fillU))));
    // (The pen's shadow on the glass, fixed to the projector's light, not the sheet: the opening's board only.)
    const pen = mount.withYear ? penShadeOf(suv.sub(0.5).div(SHEET.content).add(0.5), penU) : vec3(1, 1, 1);
    const through = mix(vec3(1, 1, 1), ink, onSheet).mul(film).mul(year).mul(mix(vec3(1, 1, 1), vec3(...HOVER_PEN.rgb), share)).mul(pen);
    const white = vec3(0.9, 0.905, 0.91);
    faceMat.colorNode = lit(white.mul(through), 0.06, 30, px, py);
    // (A world board's face only as far as its screen is pulled down, from its top.)
    faceMat.opacityNode = step(float(H / 2 + 1e-4).sub(rollU.mul(H + 2e-4)), positionLocal.y);
    // (In the room the face stands among the room's things: hidden behind what is nearer, as they are.)
    faceMat.depthTest = !!world;
  }
  // The room: the wall near black, the faintest plaster tone where the projector's spill reaches round the screen; under
  // its foot the darkness the table's far edge falls into (the map dimmed toward its far edge, no seam).
  const wallMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  {
    const wx = positionLocal.x, wy = positionLocal.y, out = length(vec2(max(abs(wx).sub(W / 2), 0), max(abs(wy).sub(H / 2), 0)));
    const spill = float(1).sub(smoothstep(0, WALL.spillM, out)).pow(2).mul(WALL.spill);
    wallMat.colorNode = vec3(...WALL.rgb).mul(spill.add(WALL.room)).mul(EXPOSURE);
    wallMat.opacityNode = smoothstep(-H / 2 - WALL.foot - WALL.dark, -H / 2 - WALL.foot, wy).pow(1.6);
  }
  const darkMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  darkMat.colorNode = vec3(...WALL.housing).mul(EXPOSURE);
  // The screen's shadow on the wall, soft round its edges (the projector in front: even all round).
  const shadow = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false });
  {
    const dx = max(abs(px).sub(OUTER.w / 2 - 0.01), 0), dy = max(abs(py).sub(OUTER.h / 2 - 0.01), 0);
    shadow.colorNode = vec3(0, 0, 0);
    shadow.opacityNode = float(0.42).mul(float(1).sub(smoothstep(0, 0.035, length(vec2(dx, dy)))));
  }
  // The geometry, in the screen's own frame: the wall (far wider than any view, its foot under the screen), the screen's
  // shadow on it, the face (its edge clean), the roller housing over it and the batten at its foot. Drawn in this order
  // over what is behind (no depth: in the table room the rig stands nearer the camera than the room's things).
  const wall = new THREE.PlaneGeometry(16, 10 + WALL.dark).translate(0, 5 - H / 2 - WALL.foot - WALL.dark / 2, -0.03);
  const under = new THREE.PlaneGeometry(OUTER.w + 0.08, OUTER.h + 0.08).translate(0, 0, -D);
  // (The screen as the owner's reference, whiteboard/ref-OHP-sch.jpg: hung from a slim roller case, its top tilted
  // forward toward the projector, a slim bottom bar with a pull ring and its cord hanging below. Its parts in a frame of
  // their own, turned about the screen's foot; the face's own frame centred on it, for the presses.)
  const face = new THREE.PlaneGeometry(W, H).translate(0, 0, 0.0005);
  const housing = new THREE.BoxGeometry(W * 1.03, 0.022, 0.026).translate(0, H + 0.011, 0.008);
  const batten = new THREE.BoxGeometry(W * 0.97, 0.009, 0.01).translate(0, -0.0045, 0.004);
  const ring = new THREE.TorusGeometry(0.013, 0.0022, 6, 20).translate(0, -0.03, 0.004);
  // (Short enough to end above the unit shelf, which stands nearer the camera: drawn over the picture, it would hang
  // in front of the shelf.)
  const cord = new THREE.BoxGeometry(0.0028, 0.075, 0.0028).translate(0, -0.08, 0.004);
  const group = new THREE.Group(), screen = new THREE.Group(), faceMesh = new THREE.Mesh(face, faceMat);
  screen.position.set(0, -H / 2, 0); screen.rotation.x = SCREEN_TILT; faceMesh.position.y = H / 2;
  const meshes = [new THREE.Mesh(wall, wallMat), new THREE.Mesh(under, shadow), faceMesh, new THREE.Mesh(housing, darkMat), new THREE.Mesh(batten, darkMat), new THREE.Mesh(ring, darkMat), new THREE.Mesh(cord, darkMat)];
  meshes.forEach((m, k) => { m.renderOrder = ORDER - 0.1 + k * 0.02; m.frustumCulled = false; (k < 2 ? group : screen).add(m); });
  group.add(screen);
  // The glass's dust: a pane the light pool's size laid over the face, multiplying it (the overlay's colour only, its
  // alpha kept), the dust found in the light rather than seen; drawn from the screen's first coming down (its pipeline
  // built then, not in the battle's start-up frames).
  const dustMat = new THREE.MeshBasicNodeMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  dustMat.colorNode = vec3(float(1).sub(float(1).sub(dustNode.sample(vec2(uv().x, float(1).sub(uv().y))).r).mul(DUST_GAIN)));
  const dustMesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * LIGHT.hx, 2 * LIGHT.hy).translate(0, H / 2, 0.001), dustMat);
  dustMesh.renderOrder = ORDER - 0.1 + 2 * 0.02 + 0.01; dustMesh.frustumCulled = false; dustMesh.visible = false;
  dustMat.depthTest = !!world;
  // (A world board draws its face alone: the room's wall, roller, slat and cord stand for the rest; its screen hangs
  // straight.)
  if (world) { for (const m of meshes) m.visible = m === faceMesh; screen.rotation.x = 0; }
  screen.add(dustMesh);
  // The dust in the projector's beam: a few motes in its cone between the lens and the screen, over the face.
  const motes = createBeamMotes({ hx: LIGHT.hx, hy: LIGHT.hy, floorY: -H / 2 - WALL.foot });
  motes.mesh.renderOrder = ORDER + 0.2;
  group.add(motes.mesh);
  group.visible = false;
  // (Fixed to the table room's camera, which moves; else in the overlay, whose camera stands at its origin.)
  if (mount.attach) { overlay.camera.add(group); if (!overlay.camera.parent) overlay.scene.add(overlay.camera); } else overlay.scene.add(group);

  // The presses: a layer over the whole view while the wall is up (no press reaches the map behind it), under the
  // stopwatch's (its presses stay its own: put before it).
  const catcher = host.insertBefore(Object.assign(document.createElement('div'), { className: 'board-presses' }), mount.before && mount.before.parentElement === host ? mount.before : null);
  // (A world board's layer lets every press through but on its words: the table round it stays live.)
  catcher.style.cssText = `position:fixed;inset:0;z-index:2;display:none;touch-action:none${world ? ';pointer-events:none' : ''}`;
  const listening = new AbortController();
  /** The checks' and the tools' hooks on the presses' layer (as the old panels' DOM carried them): its classes name the
   * panel on (`pause open`, the smoke's), `data-smoke="result"` while the result is on, and a hit area over each word
   * and scale (`data-do` its id, its id a class too): a press there is the layer's own. */
  const hits = new Map<string, HTMLElement>();
  const placeHits = () => {
    const kind = st.kind ?? '', cls = `board-presses${kind ? ` ${kind} open` : ''}`;
    if (catcher.className !== cls) catcher.className = cls;
    // (The result's hook only once it takes presses: its slide lying on the screen. A check that found it at once
    // pressed AGAIN while the slide was still being pushed on, and the press did nothing.)
    if (kind === 'result' && isLive()) catcher.dataset.smoke = 'result'; else delete catcher.dataset.smoke;
    // (The briefing's START carries the checks' start hook (`data-smoke="start"`, `data-start`: the mission), once it
    // takes presses: the table's areas no longer start a briefed mission, src/ui/table/tableBrief.ts.)
    const startsHere = kind === 'brief' && isLive(), briefed = st.slide?.items.find(it => it.kind === 'map'), mission = briefed?.kind === 'map' ? briefed.key : '';
    const ids = st.slide ? st.slide.items.flatMap(it => (it.kind === 'word' || it.kind === 'scale' ? [it.id] : [])) : [];
    for (const [id, el] of hits) if (!ids.includes(id)) { el.remove(); hits.delete(id); }
    for (const id of ids) {
      const b = boxOf(id);
      if (!b) continue;
      const a = api.pageOf(b.u0, b.v0), z = api.pageOf(b.u1, b.v1);
      const css = `position:absolute;left:${Math.min(a.x, z.x).toFixed(1)}px;top:${Math.min(a.y, z.y).toFixed(1)}px;width:${Math.abs(z.x - a.x).toFixed(1)}px;height:${Math.abs(z.y - a.y).toFixed(1)}px${world ? ';pointer-events:auto;cursor:pointer' : ''}`;
      let el = hits.get(id);
      if (!el) { el = catcher.appendChild(Object.assign(document.createElement('div'), { className: id })); el.dataset.do = id; hits.set(id, el); }
      if (el.style.cssText !== css) el.style.cssText = css;
      if (id === 'start' && startsHere) { el.dataset.smoke = 'start'; el.dataset.start = mission; }
      else { delete el.dataset.smoke; delete el.dataset.start; }
    }
  };
  /** The state: the panel on, its slide and its words' boxes, the panel coming (pushed once the old is off), the
   * board's share in (0 to 1) and where it is going, the slide's push and where it is going, the hovered word, its
   * underline laid, the drag, the last frame's time; a slide change under way (its time, way, the sheet coming and
   * whether it is painted yet), and the word underlined once the slide lies on the screen. */
  const st = {
    kind: null as string | null, slide: null as Slide | null, boxes: new Map<string, Box>(), input: null as BoardInput | null,
    next: null as { kind: string; slide: Slide | BoardPicture; input: BoardInput | null } | null, drive: null as { shown: number; push: number; turn: number; down?: number; lift?: number } | null,
    shown: 0, toShown: 0, push: 0, toPush: 0, hovered: null as string | null, laid: 0, drag: null as string | null, last: performance.now(), pace: 1, stepS: 0, warmFrames: 3, pose: null as BoardPose | null,
    swap: null as { t: number; dir: 1 | -1; slide: Slide; input: BoardInput; isPainted: boolean; hand: HandError } | null,
    hand: null as { t: number; e: HandError } | null, focus: null as string | null, wasLive: false,
  };
  /** The marks a slide coming on waits for (warmSoon's but `isBackground`'s, and its own: put first): a slide waits for
   * its own marks only, never the briefings' painted ahead in the background (with them queued, the ESC menu waited up
   * to 30 s). */
  const urgent = new Set<() => void | boolean>();
  /** Slide `slide`'s own marks put first in the queue, and waited for. */
  const urgentFor = (slide: Slide | BoardPicture) => { if ('picture' in slide) return; const s = warmSteps([slide]); ahead.unshift(...s); for (const x of s) urgent.add(x); };
  /** The marks waiting to be painted ahead in the frames' slices (warmSoon). */
  const ahead: (() => void | boolean)[] = [];
  /** Whether the marks waiting are paced to the board's rise (warmSoon's `isOnRise`), until they are all in. */
  let isAheadOnRise = false;
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), ndc = new THREE.Vector2(), hit = new THREE.Vector3(), normal = new THREE.Vector3(), point = new THREE.Vector3();
  /** The slide point (u, v) under the page point (x, y) CSS px, on the board's plane (beyond its edge too: a drag). */
  const at = (x: number, y: number): [number, number] | null => {
    ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, overlay.camera);
    group.updateMatrixWorld();
    normal.set(0, 0, 1).transformDirection(faceMesh.matrixWorld);
    point.set(0, 0, 0).applyMatrix4(faceMesh.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(normal, point);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    faceMesh.worldToLocal(hit);
    const [su, sv] = slideOfBoard(hit.x / W + 0.5, 0.5 - hit.y / H);
    // (In the slide's own u v: its picture is drawn smaller inside the sheet, boardArt.ts SHEET.content.)
    return [0.5 + (su - 0.5) / SHEET.content, 0.5 + (sv - 0.5) / SHEET.content];
  };
  const isLive = () => st.shown >= 1 && st.push >= 1 && !st.next && !st.swap && st.slide !== null;
  const hover = (id: string | null) => {
    if (id === st.hovered) return;
    st.hovered = id; st.laid = 0;
    const l = id ? lineOf(id) : null;
    hoverLine.value.set(l ? l.u0 : -1, l ? l.u1 : -1, l ? l.v : -1);
    st.input?.hover?.(id);
  };
  /** Where the hovered `id`'s underline lies: under a word's writing, under a scale's figure (u0 to u1 at v). */
  const lineOf = (id: string): { u0: number; u1: number; v: number } | null => {
    const s = st.slide?.items.find(it => (it.kind === 'word' || it.kind === 'scale') && it.id === id);
    if (!s) return null;
    if (s.kind === 'scale') { const u0 = s.u1 + FIGURE.gap; return { u0, u1: u0 + widthOf(s.figure, 'typed'), v: s.v + capOf('typed') / 2 + mmV(UNDER_MM.typed) }; }
    const b = st.boxes.get(id);
    return b && b.under !== undefined ? { u0: b.u0, u1: b.u1, v: b.under } : null;
  };
  /** The box of `id` the presses take: a word's written box and its underline, a scale's line and figure, a little
   * round each. */
  const boxOf = (id: string): Box | null => {
    const s = st.slide?.items.find(it => (it.kind === 'word' || it.kind === 'scale') && it.id === id);
    if (!s) return null;
    const w = st.boxes.get(id);
    const b = s.kind === 'scale' ? { ...scaleBox(s), u1: s.u1 + FIGURE.gap + widthOf(s.figure, 'typed') + 0.01 } : w && { ...w, v1: Math.max(w.v1, w.under ?? w.v1) };
    if (!b) return null;
    const pv = 0.012, pu = pv / ASPECT;
    return { u0: b.u0 - pu, v0: b.v0 - pv, u1: b.u1 + pu, v1: b.v1 + pv };
  };
  // (A world board hears the pointer over the whole page, its layer being open: the hover leaves its words too.)
  (world ? window : catcher).addEventListener('pointermove', (e: Event) => {
    if (!isLive() || !(e instanceof PointerEvent)) return;
    const q = at(e.clientX, e.clientY);
    if (st.drag) { if (q) st.input?.drag(st.drag, q[0]); return; }
    const id = q ? hitAt(st.slide!, st.boxes, q[0], q[1]) : null;
    hover(id);
    if (!world) catcher.style.cursor = id ? 'pointer' : '';
  }, { signal: listening.signal });
  catcher.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    if (!isLive() || e.button !== 0) return;
    const q = at(e.clientX, e.clientY), id = q ? hitAt(st.slide!, st.boxes, q[0], q[1]) : null;
    if (!id || !q) return;
    hover(id);
    if (st.slide!.items.some(it => it.kind === 'scale' && it.id === id)) { st.drag = id; (world ? e.target as Element : catcher).setPointerCapture(e.pointerId); }
    st.input?.press(id, q[0]);
  });
  const release = () => { if (st.drag) { st.drag = null; } st.input?.release(); };
  catcher.addEventListener('pointerup', release);
  catcher.addEventListener('pointercancel', release);
  catcher.addEventListener('contextmenu', e => e.preventDefault());

  /** Paints `slide` onto the sheet (or lays a picture painted already) and sends it. */
  const paint = (slide: Slide | BoardPicture) => {
    const at = performance.now();
    paintOn(slide);
    performance.measure('board-paint', { start: at });
  };
  const paintOn = (slide: Slide | BoardPicture) => {
    if ('picture' in slide) {
      const g = canvas.getContext('2d')!;
      g.globalCompositeOperation = 'copy'; g.drawImage(slide.picture, 0, 0, canvas.width, canvas.height); g.globalCompositeOperation = 'source-over';
      st.slide = { items: [], controls: [] }; st.boxes = new Map(); tex.needsUpdate = true; hover(null);
      if (world) averageOf(canvas, slideRgb);
      return;
    }
    const p = paintBoardSlide(canvas, slide);
    st.slide = slide; st.boxes = p.boxes; tex.needsUpdate = true;
    if (world) averageOf(canvas, slideRgb);
    // (The underline follows a word that moved, kept as laid: the graphics' live numbers redraw the slide four times a
    // second, and a line laid afresh each time flickered.)
    const l = st.hovered ? lineOf(st.hovered) : null;
    if (st.hovered && !l) hover(null);
    else if (l) hoverLine.value.set(l.u0, l.u1, l.v);
  };
  const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  // (A slide pulled off: slow to leave, then quick. Its push on is the hand's, handPush.ts.)
  const pushed = (t: number) => 1 - (1 - t) ** 3;
  const lens = { fov: 70, aspect: 1 }, fitBox: NdcBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  /** The slide's average colour (a world board's: the room's bounce), and the light's state handed out. */
  const slideRgb: [number, number, number] = [1, 1, 1], light = { on: 0, rgb: [1, 1, 1] as [number, number, number] };
  const api: Whiteboard = {
    get kind() { return st.next?.kind ?? (st.toShown > 0 ? st.kind : null); },
    get hovered() { return st.hovered; },
    get changeS() { return st.swap?.t ?? null; },
    get sheetAt() { return { push: pushU.value, across: acrossU.value, down: downU.value, turn: turnU.value, lift: liftU.value }; },
    get isLive() { return isLive(); },
    get lift() { return world ? 0 : inOut(st.shown); },
    get light() {
      // (The bare light white; the sheet's average as far as it is pushed on.)
      const on = world && group.visible ? inOut(st.shown) * powerU.value : 0, k = Math.min(1, Math.max(0, pushU.value));
      for (let c = 0; c < 3; c++) light.rgb[c] = 1 + (slideRgb[c]! - 1) * k;
      light.on = on;
      return light;
    },
    boxOf,
    slow(pace) { st.pace = pace; },
    stepBy(s) { st.stepS += s; },
    warmSoon(slides, isOnRise = false, isBackground = false) {
      // (Waited-for marks go ahead of the background's, after those waited for already.)
      const s = warmSteps(slides);
      if (isBackground) ahead.push(...s);
      else { const at = ahead.findIndex(x => !urgent.has(x)); ahead.splice(at < 0 ? ahead.length : at, 0, ...s); for (const x of s) urgent.add(x); }
      isAheadOnRise ||= isOnRise;
    },
    get isWarming() { return ahead.length > 0; },
    pageOf(u, v) {
      group.updateMatrixWorld();
      const [bu, bv] = boardOfSlide(0.5 + (u - 0.5) * SHEET.content, 0.5 + (v - 0.5) * SHEET.content);
      hit.set((bu - 0.5) * W, (0.5 - bv) * H, 0).applyMatrix4(faceMesh.matrixWorld).project(overlay.camera);
      return { x: ((hit.x + 1) / 2) * innerWidth, y: ((1 - hit.y) / 2) * innerHeight };
    },
    show(kind, slide, input, focus = null) {
      st.focus = focus; st.wasLive = false;
      if (st.kind === kind && st.toShown > 0 && !st.next) { st.swap = null; st.input = input ?? null; this.redraw(slide); return; }
      st.next = { kind, slide, input: input ?? null }; st.toShown = 1; st.toPush = 0; st.swap = null;
      urgentFor(slide);
      st.drag = null; hover(null);
    },
    change(slide, input, dir, focus = null) {
      // (Not yet on the screen, or another panel's coming: no change to show, the new sheet simply the one coming.)
      urgentFor(slide);
      if (st.next) { st.next.slide = slide; st.next.input = input; st.focus = focus; return; }
      st.swap = { t: 0, dir, slide, input, isPainted: false, hand: newHandError() }; st.focus = focus; st.wasLive = false;
      st.drag = null; hover(null);
    },
    redraw(slide) {
      if (st.next) st.next.slide = slide;
      else if (st.swap && !st.swap.isPainted && !('picture' in slide)) st.swap.slide = slide;
      else paint(slide);
    },
    hide(kind) {
      if (kind && this.kind !== kind) return;
      st.next = null; st.swap = null; st.toPush = 0; st.toShown = 0; st.drag = null; hover(null);
    },
    hover,
    drive(d) { st.drive = d; },
    power(on) { powerU.value = Math.min(1, Math.max(0, on)); },
    year(codes) {
      yearOnU.value = codes ? 1 : 0;
      if (codes && mount.withYear && codes.length === yearData.length) { yearData.set(codes); yearTex.needsUpdate = true; }
    },
    fill(fill, trace) { fillU.value = fill; traceU.value = trace; },
    pen(on, x, y, hover) { penU.value.set(x, y, on, hover); },
    tick() {
      const now = performance.now(), dt = Math.min(0.1, (now - st.last) / 1000) * st.pace + st.stepS;
      st.stepS = 0;
      st.last = now;
      // (The marks painted ahead in this frame's slice: one whole mark at least, none past AHEAD_MS; while the board
      // rises with the result's, one mark a frame from AHEAD_FROM_SHOWN.)
      const isRising = isAheadOnRise && !st.drive && st.toShown > 0 && st.shown < 1;
      if (ahead.length && isFaceReady() && !(isRising && st.shown < AHEAD_FROM_SHOWN)) {
        // (Another mark only when the last one's time says it fits in the frame's share.)
        const from = performance.now();
        let last = 0;
        do { const at = performance.now(), step = ahead[0]!; if (step() !== true) { ahead.shift(); urgent.delete(step); } last = performance.now() - at; } while (!isRising && ahead.length && performance.now() - from + last < AHEAD_MS);
      }
      if (!ahead.length) isAheadOnRise = false;
      // The board's motion: in, then the slide pushed; the slide pulled off, then out (or the next one painted, pushed).
      // (A picture painted already waits for no face: the opening's FEZ GAMES is one, up before the face is in. A slide
      // waits for its marks painted ahead: laid cold, a sheet's marks took one frame 20-30 ms.)
      if (st.next && st.push <= 0 && ('picture' in st.next.slide || (isFaceReady() && !urgent.size))) {
        st.kind = st.next.kind; st.input = st.next.input; paint(st.next.slide); st.next = null; st.toPush = 1;
      }
      const boardStep = dt / MOTION.boardS, pushStep = dt / MOTION.pushS;
      // (Driven from outside: the opening's clock sets the screen's rise and the slide's push and turn.)
      if (st.drive) { st.shown = st.drive.shown; st.push = st.drive.push; }
      else if (st.toShown > st.shown) st.shown = Math.min(1, st.shown + boardStep);
      else if (st.toShown < st.shown && st.push <= 0.35) st.shown = Math.max(0, st.shown - boardStep * 1.3);
      const wantPush = st.next ? 0 : st.toPush && st.shown >= MOTION.pushAfter ? 1 : 0;
      // (Pushed on by a hand (handPush.ts): from off the glass, its push, pause and correction, its share of them `push`;
      // pulled off evenly, eased as it leaves.)
      if (st.drive) { /* (driven) */ } else if (wantPush > st.push) {
        if (!st.hand && st.push <= 0) st.hand = { t: 0, e: newHandError() };
        if (st.hand) { st.hand.t += dt; st.push = Math.min(1, st.hand.t / handS(MOTION.handS, st.hand.e)); } else st.push = Math.min(1, st.push + pushStep);
      } else if (wantPush < st.push) { st.hand = null; st.push = Math.max(0, st.push - pushStep * 1.4); }
      if (st.push >= 1 || st.drive) st.hand = null;
      // The slide change: the old sheet out, bare light, the new one in (its picture painted as the light stands bare);
      // its presses taken once it has landed.
      let across = 0, down = 0, skew = 0, lift = 0, liftSide = 1;
      if (st.swap && st.shown >= 1 && st.push >= 1) {
        // (Held on the bare light while the new sheet's marks are still being painted ahead: its first showing.)
        const w = st.swap, c = slideChangeAt((w.t = urgent.size && w.t + dt >= SLIDE_CHANGE.outS ? Math.max(w.t, SLIDE_CHANGE.outS) : w.t + dt), w.dir, w.hand);
        if (c.sheet !== 'old' && !w.isPainted && !urgent.size) { w.isPainted = true; st.input = w.input; paint(w.slide); }
        across = c.sheet === 'none' ? 9 : c.x; down = c.y; skew = c.skew; lift = c.lift; liftSide = w.dir;
        if (c.isDone) { st.swap = null; across = 0; down = 0; skew = 0; lift = 0; }
      }
      // (The keys' choice underlined lightly once the slide lies still on the screen.)
      const live = isLive();
      if (live && !st.wasLive && st.focus) hover(st.focus);
      st.wasLive = live;
      if (st.hovered && st.laid < 1) st.laid = Math.min(1, st.laid + dt / MOTION.lineS);
      // (Its first frames, the battle's first (the HUD's prepaint, the clock held): the board drawn once off the screen's
      // right edge and the blank slide sent, so its pipelines and the slide's mips are built then, not at the first
      // Escape: that took a 110 ms frame.)
      if (st.warmFrames > 0 && st.shown <= 0 && !st.drive) {
        if (st.warmFrames === 3) tex.needsUpdate = true;
        st.warmFrames--;
        group.visible = st.warmFrames > 0;
        // (Not the beam's motes: their pipeline is built at the first ESC, not in the battle's start-up frames.)
        motes.mesh.visible = false; dustMesh.visible = false;
        group.position.set(40, 0, -3); group.rotation.set(0, 0, 0); group.scale.setScalar(1);
        // (A world board's face drawn wholly cut away: its pipeline built, nothing seen.)
        if (world) { rollU.value = 0; world.roll(0); }
        return;
      }
      const isOut = st.shown > 0;
      group.visible = isOut;
      if (!isOut) {
        if (st.kind && st.toShown === 0) { st.kind = null; st.input = null; }
        catcher.style.display = 'none'; catcher.className = 'board-presses'; delete catcher.dataset.smoke;
        world?.roll(0);
        return;
      }
      // Its place: the screen on the wall square on to the viewer, left of the stopwatch (its box, the watch's share of
      // the screen's height and a margin), the wall's foot above the shelf.
      const cam = overlay.camera;
      if (world) placeInWorld(world); else placeInOverlay(cam);
      shiftU.value = 0;
      if (st.hand) {
        const h = handPushAt(st.hand.t, PUSH_TRAVEL, PUSH_TURN, MOTION.handS, st.hand.e);
        pushU.value = 1 - h.x / PUSH_TRAVEL; turnU.value = h.turn + skew; down += h.y; lift = h.lift;
      } else { pushU.value = st.drive ? st.push : pushed(st.push); turnU.value = (st.drive ? st.drive.turn : (1 - st.push) * PUSH_TURN) + skew; }
      acrossU.value = across; downU.value = down + (st.drive?.down ?? 0);
      liftU.value = lift + (st.drive?.lift ?? 0); liftSideU.value = liftSide;
      laidU.value = st.laid;
      // (The beam's motes placed for this frame: the camera's place in the rig's own frame, its lens.)
      group.updateMatrixWorld();
      // (The glass's dust and the motes from the screen's first coming down.)
      if (!dustTex) {
        dustTex = new THREE.CanvasTexture(glassDust());
        dustTex.flipY = false; dustTex.generateMipmaps = false; dustTex.minFilter = THREE.LinearFilter; dustTex.magFilter = THREE.LinearFilter;
        dustNode.value = dustTex;
      }
      motes.mesh.visible = !world; dustMesh.visible = true;
      if (!world) motes.place(group, cam, innerHeight);
      // The presses taken over the whole view while the wall is up (none reaches the map behind it), its hooks placed.
      catcher.style.display = st.shown >= 1 ? '' : 'none';
      placeHits();
    },
    dispose() {
      ahead.length = 0; urgent.clear(); listening.abort();
      group.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
      for (const m of [faceMat, shadow, wallMat, darkMat]) m.dispose();
      tex.dispose(); yearTex.dispose(); clearGlass.dispose(); dustTex?.dispose(); motes.dispose(); dustMesh.geometry.dispose(); dustMat.dispose();
      catcher.remove();
    },
  };
  /** The board in the overlay: the screen on the wall square on to the viewer through `cam`, left of the stopwatch
   * (its box, the watch's share of the screen's height and a margin), the wall's foot above the shelf. */
  function placeInOverlay(cam: THREE.PerspectiveCamera): void {
    lens.fov = cam.fov; lens.aspect = cam.aspect;
    const watchW = (0.3 * innerHeight) / Math.max(1, innerWidth) * 2;
    // (Filling the view where there is no watch beside it: the table room's.)
    if (mount.fill) { fitBox.x0 = -0.95; fitBox.x1 = 0.95; fitBox.y0 = -0.86; fitBox.y1 = 0.94; }
    else { fitBox.x0 = -0.9; fitBox.x1 = 0.95 - watchW; fitBox.y0 = -0.56; fitBox.y1 = 0.86; }
    const pose = boardPose(lens, OUTER.w, OUTER.h, fitBox);
    st.pose = pose;
    // (The camera rising from the table to the wall behind it: the wall and its screen come down into the view from
    // above as the page's camera tilts up (lift), eased in and out; the projector's light and the slide hang with the
    // screen.)
    const viewH = 2 * -pose.z * Math.tan((cam.fov * Math.PI) / 360), off = (1 - inOut(st.shown)) * (viewH / 2 - pose.y + (H / 2 + WALL.foot) * pose.scale + 0.05);
    group.position.set(pose.x, pose.y + off, pose.z);
    group.rotation.set(0, 0, 0);
    group.scale.setScalar(pose.scale);
  }
  /** A world board at its place in the room, its face cut to its screen's roll, the room's screen rolled with it. */
  function placeInWorld(w: BoardWorld): void {
    const down = inOut(st.shown);
    group.position.copy(w.at); group.quaternion.copy(w.turn); group.scale.setScalar(w.scale);
    rollU.value = down; lampU.value.copy(w.lamp);
    w.roll(down);
  }
  return api;
}

/** The mean colour of `canvas` into `out` (linear, 0 to 1): drawn down to a few texels and read back. */
function averageOf(canvas: HTMLCanvasElement | OffscreenCanvas, out: [number, number, number]): void {
  const n = AVERAGE_PX, small = averageCanvas ??= Object.assign(document.createElement('canvas'), { width: n, height: n });
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.clearRect(0, 0, n, n); g.drawImage(canvas, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n).data, sum = [0, 0, 0];
  for (let i = 0; i < px.length; i += 4) for (let c = 0; c < 3; c++) sum[c]! += (px[i + c]! / 255) ** 2.2;
  for (let c = 0; c < 3; c++) out[c] = sum[c]! / (n * n);
}

/** The side of the few texels a slide's mean colour is read from, and their canvas (made once a page). */
const AVERAGE_PX = 8;
let averageCanvas: HTMLCanvasElement | null = null;
