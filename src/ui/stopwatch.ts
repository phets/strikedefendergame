/**
 * The battle's stopwatch (a video game's HUD): a 1950s decimal stopwatch,
 * 3D MODELS' model (packed/props/stopwatch.glb), held still in the top-right corner of the view. It replaces the clock
 * plate and the wave's strip.
 *
 * - **Its own camera:** a narrow one looking straight at it draws it into a picture of
 *   its own, multisampled, which a flat card in the view's overlay scene shows in the corner (the look's post chain
 *   composites it over the world; the stand-in view draws it after its scene). The overlay's wide camera would stretch
 *   the model into an oval there; a card square to it keeps its picture's shape, so the face is a true circle.
 * - **In front of everything** but the debris: the page's battle layers are masked by its outline, read back from its
 *   picture once per size, so no plate, card, chip, label or mark the page draws ever shows over it; the world's marks
 *   are drawn under it.
 *
 * - **The main hand** sweeps the game time: one turn ten game minutes, the dial's 0 to 9 the minutes, its hundred ticks
 *   six seconds each. **The window** at six o'clock prints the time; **the red figure** left of the centre the speed.
 * - **The sub-dial**, between the 0 and the centre, counts the next wave down: its scale printed for the countdown (30,
 *   60, 120 s), its hand at 0 as the wave comes in, its last five seconds in red; the wave's number in its window.
 * - **Paused**, the hands stop and the dial dims.
 * - **The crown** pauses and resumes (P, Space); **the pusher at two** toggles normal and fast, ×1 and ×4 (] sets
 *   fast, [ normal, sinking the pushers at two and four); **the pusher at ten** opens the
 *   pause panel (Escape). Each part sinks when pressed, by the pointer or its key; each press
 *   is told to the page (`strike:watch`, for Sound), and so is each of the countdown's last five seconds.
 *
 * The host carries the readout for the checks (`data-time`, `data-speed`, `data-paused`). No sentence anywhere
 * (docs/HOUSE-RULES.md 0b).
 *
 * Its parts: the dials' paintings (stopwatchDial.ts), the model and its picture (stopwatchModel.ts), the presses
 * (stopwatchInput.ts), where it stands (stopwatchPlace.ts) and the outline mask (outlineMask.ts). This file places it
 * and runs its frames.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import type { HudModel } from '../game/hudModel';
import type { Clock } from '../rules/clock';
import { setKeepOut } from './edgeChip';
import { isHudAway } from './feedback';
import { coverageOf, maskLayers, pngDataUrl } from './outlineMask';
import { drawDial, drawSub } from './stopwatchDial';
import { watchPresses } from './stopwatchInput';
import { SOON_S, TURN_S, watchLook } from './stopwatchLook';
import { drawPicture, lightWatchBy, PARTS, type Part, type StopwatchModel } from './stopwatchModel';
import { isProjectorLit } from './projectorLight';
import { cardPose, leavingNext, liftOf, WATCH_PLACE, swingOf, watchBox } from './stopwatchPlace';
import { emitStrike } from '../contract/events';

export { loadStopwatch } from './stopwatchModel';

/** How far a hand turns before the watch's picture is drawn again, rad (about a third of a pixel at its tip). */
const HAND_STEP_RAD = 0.002;
/** How long a pressed part stays down, ms. */
const PRESS_MS = 140;

/** The stopwatch `model` in `host`, acting on `clock` (`menu` opens the pause panel), listening for its keys until
 * `signal` aborts. Returns how to place it in a view's overlay and its update for each frame. */
export function mountStopwatch(model: StopwatchModel, host: HTMLElement, clock: Clock, menu: () => void, signal: AbortSignal, under: readonly HTMLElement[] = []) {
  host.className = 'hud watch';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { card, camera: ownCamera, picture, aspect, renderer, dial, subArt, main, subHand, parts, rest, travel } = model;
  let camera: THREE.PerspectiveCamera | null = null;
  /** The watch's box on the screen, CSS px (its card's, at rest): the map's edge chips keep out of it
   * (src/ui/edgeChip.ts). */
  const keepOut = { left: 0, top: 0, right: 0, bottom: 0 };
  /** How far up the card stands as it leaves, CSS px; whether the picture must be drawn again. */
  let lift = 0, isStale = true;
  /** The watch placed: its picture sized to its box on the screen in device pixels, its card square to the overlay
   * camera at the top-right corner with a margin (watchBox). */
  const placeWatch = () => {
    if (!camera) return;
    const { box, picture: size } = watchBox({ w: innerWidth, h: innerHeight }, aspect, devicePixelRatio || 1);
    Object.assign(keepOut, box);
    if (picture.width !== size.w || picture.height !== size.h) { picture.setSize(size.w, size.h); isStale = true; outlineFor = ''; }
    // (Set only once the watch is placed: a box of nothing at the corner would push the chips off the top left.)
    setKeepOut(keepOut);
  };
  /** The card where the watch stands now (lifted as it leaves, swung on its bow as it lands; cardPose). */
  const placeCard = (swing: number) => {
    if (!camera) return;
    const pose = cardPose(keepOut, lift, camera, { w: innerWidth, h: innerHeight });
    card.position.set(pose.x, pose.y, -WATCH_PLACE.depth);
    card.scale.set(pose.w, pose.h, 1);
    card.rotation.set(0, 0, swing);
    maskLayers(under, outline, keepOut, lift);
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
    const url = await pngDataUrl(coverageOf(px, w, h), w, h);
    if (signal.aborted) return;
    outline = url; outlineFor = key; reading = '';
    maskLayers(under, outline, keepOut, lift);
  };

  // The presses: buttons over the parts, the keys; a part sinks; each press told to the page (stopwatchInput.ts).
  const pressedAt: Partial<Record<Part, number>> = {};
  const { block, buttons } = watchPresses(host, clock, menu, signal, pressedAt);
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

  /** The dials painted again, only when what they show changes (a second, the speed, the pause, the scale, the wave). */
  const redrawFaces = (time: number, isLost: boolean, m: Pick<HudModel, 'wave' | 'next'>, toNext: number | null, sc: number, isStopped: boolean) => {
    const nextS = toNext === null ? -1 : Math.ceil(toNext);
    if (Math.floor(time) === second && nextS === next && clock.speed === speed && isStopped === stopped && sc === scale && m.wave === wave) return;
    second = Math.floor(time); next = nextS; speed = clock.speed; stopped = isStopped; scale = sc; wave = m.wave;
    const w = watchLook(time, clock.speed, clock.isPaused, isLost, m), key = `${w.time} ${nextS} ${w.speed} ${w.isStopped} ${w.scale} ${w.wave}`;
    if (key === shown) return;
    shown = key; isStale = true;
    dial.redraw(p => drawDial(p, w));
    subArt.redraw(p => drawSub(p, w));
    host.dataset.time = w.time; host.dataset.speed = w.speed.slice(1); host.dataset.paused = `${w.isStopped}`;
  };
  /** The hands to the game time and the countdown, the picture drawn again only once one has moved enough to show (a
   * third of a pixel at its tip); the countdown's last seconds told once each (Sound's tick-tick). */
  const moveHands = (time: number, toNext: number | null, sc: number, isStopped: boolean) => {
    const mainAt = -((time % TURN_S) / TURN_S) * Math.PI * 2, subAt = -((toNext ?? 0) / sc) * Math.PI * 2;
    if (Math.abs(mainAt - main.rotation.z) > HAND_STEP_RAD || Math.abs(subAt - subHand.rotation.z) > HAND_STEP_RAD) { main.rotation.z = mainAt; subHand.rotation.z = subAt; isStale = true; }
    const s = toNext !== null && toNext <= SOON_S && !isStopped ? Math.ceil(toNext) : -1;
    if (s > 0 && s !== ticked) emitStrike('strike:watch', { part: 'countdown', seconds: s });
    ticked = s;
  };
  /** Each pressed part sunk along its own axis and back over PRESS_MS. */
  const sinkPressed = (now: number) => {
    for (const q of pressing) {
      const u = (now - (pressedAt[q.part] ?? -1e9)) / PRESS_MS;
      if (u >= 1 && !q.isDown) continue;
      q.isDown = u < 1;
      q.o.position.copy(q.at).add(v.set(0, -(q.isDown ? Math.sin(u * Math.PI) * travel : 0), 0).applyQuaternion(q.o.quaternion));
      isStale = true;
    }
  };
  /** Away (the dive not landed yet) or over (the battle's end): the plates are off their edges (feedback.ts setHudAway,
   * `over`), the watch up out of the frame; it swings down on its bow as they arrive, and rises as they leave. Placed
   * again only when the view's size changes or while it moves. */
  const placeIfMoved = () => {
    const isAway = isHudAway();
    const was = leaving;
    leaving = leavingNext(leaving, isAway);
    if (!camera || (innerWidth === placedW && innerHeight === placedH && leaving === was)) return;
    placedW = innerWidth; placedH = innerHeight;
    placeWatch();
    lift = liftOf(leaving, innerHeight);
    placeCard(swingOf(leaving, isAway));
    placeHits();
  };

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
      card.position.set(0, 0, -WATCH_PLACE.depth); card.rotation.set(0, 0, 0); card.scale.setScalar(0.3);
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
      redrawFaces(time, isLost, m, toNext, sc, isStopped);
      moveHands(time, toNext, sc, isStopped);
      sinkPressed(now);
      placeIfMoved();
      // (Lit as the battle is: the OPTIONS' LIGHTING, switched live.)
      if (isProjectorLit() !== model.lamp.isOn) { lightWatchBy(model, isProjectorLit()); isStale = true; }
      if (isStale && camera) {
        isStale = false;
        drawPicture(model);
        if (outlineFor !== `${picture.width}x${picture.height}`) void readOutline();
      }
    },
  };
}
