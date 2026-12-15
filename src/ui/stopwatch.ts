/**
 * The battle's watch (a video game's HUD; the owner's 12-hour watch of 2026-12-14): 3D MODELS' pocket stopwatch
 * (packed/props/stopwatch.glb) dressed as a 12-hour watch (src/ui/stopwatchModel.ts), lying on its back on the
 * table to the left of the white ruler (the owner's "Yes, move it" of 2026-12-14), seen as the ruler is. It shows the mission's time of day (src/ui/missionClock.ts): the wave the briefing times comes
 * at the briefed time.
 *
 * - **Its own camera:** a narrow one, the watch tilted back before it as the battle camera sees the table, draws it
 *   into a picture of its own, multisampled, which a flat card in the view's overlay scene shows in the corner (the look's post chain
 *   composites it over the world; the stand-in view draws it after its scene). The overlay's wide camera would stretch
 *   the model into an oval there; a card square to it keeps its picture's shape, so the face is a true circle.
 * - **In front of everything** but the debris: the page's battle layers are masked by its outline, read back from its
 *   picture once per size, so no plate, card, chip, label or mark the page draws ever shows over it; the world's marks
 *   are drawn under it.
 *
 * - **The hands**, black: the hour's, the minute's and the second's, stepping a whole game second at a time (with the
 *   escapement's tick, src/audio/watch.ts). Nothing counts down to a wave: no sub-dial, no window, no wave's number
 *   (the owner: "There has to be no countdown to enemy waves neither on the watch, nor in the audio cue").
 * - **Paused**, the hands stop and the dial dims.
 * - **The crown** pauses and resumes (P, Space); **the pusher at two** toggles normal and fast, ×1 and ×4 (] sets
 *   fast, [ normal, each sinking it; the model's pusher at four is hidden: no dead control); **the pusher at ten** opens the
 *   pause panel (Escape). Each part sinks when pressed, by the pointer or its key; each press
 *   is told to the page (`strike:watch`, for Sound).
 * - **The speed** has no printing (a real watch's face has no room for it): fast, the pusher at two stays latched in,
 *   sunk its whole travel, and the second hand steps four times as often, with its ticks.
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
import type { Clock } from '../rules/clock';
import { setKeepOut } from './edgeChip';
import { isHudAway } from './feedback';
import { coverageOf, maskLayers, pngDataUrl } from './outlineMask';
import { drawDial, drawSub } from './stopwatchDial';
import { watchPresses } from './stopwatchInput';
import { watchLook } from './stopwatchLook';
import { drawPicture, lightWatchBy, PARTS, type Part, type StopwatchModel } from './stopwatchModel';
import { isProjectorLit } from './projectorLight';
import { cardPose, leavingNext, liftOf, WATCH_PLACE, watchBox } from './stopwatchPlace';
import { clipPathOf } from './watchOutline';

export { loadStopwatch } from './stopwatchModel';

/** How long a pressed part stays down, ms. */
const PRESS_MS = 140;

/** The watch `model` in `host`, showing the mission's clock from `startS` (its time of day at game time 0, s after
 * midnight: src/ui/missionClock.ts clockStartS), acting on `clock` (`menu` opens the pause panel), listening for its
 * keys until `signal` aborts. Returns how to place it in a view's overlay and its update for each frame. */
export function mountStopwatch(model: StopwatchModel, host: HTMLElement, clock: Clock, menu: () => void, signal: AbortSignal, under: readonly HTMLElement[] = [], startS = 0) {
  host.className = 'hud watch';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
  const { card, camera: ownCamera, picture, aspect, renderer, dial, subArt, subAt, dialPx, hands, parts, rest, travel, outline: shape } = model;
  let camera: THREE.PerspectiveCamera | null = null;
  /** The watch's box on the screen, CSS px (its card's, at rest): the map's edge chips keep out of it
   * (src/ui/edgeChip.ts). */
  const keepOut = { left: 0, top: 0, right: 0, bottom: 0 };
  /** How far up the card stands as it leaves, CSS px; whether the picture must be drawn again. */
  let lift = 0, isStale = true;
  /** The watch placed: its picture sized to its box on the screen in device pixels, its card square to the overlay
   * camera at the bottom-left corner, left of the ruler (watchBox). */
  const placeWatch = () => {
    if (!camera) return;
    const { box, picture: size } = watchBox({ w: innerWidth, h: innerHeight }, aspect, devicePixelRatio || 1);
    Object.assign(keepOut, box);
    if (picture.width !== size.w || picture.height !== size.h) { picture.setSize(size.w, size.h); isStale = true; outlineFor = ''; }
    // (Set only once the watch is placed: a box of nothing at the corner would push the chips off the top left.)
    setKeepOut(keepOut);
  };
  /** The card where the watch lies now (dropped as it leaves; cardPose). */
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
  // (The block clipped to the drawn watch's outline: a press beside it, by its rim or its bow, reaches the map.)
  block.style.clipPath = clipPathOf(shape);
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

  // The frame's work, nothing made per frame (Rendering's ask): the paintings only when the pause changes, the hands
  // once a game second, the placing and the hit areas only when the view's size changes or while the watch leaves.
  const pressing = (Object.keys(PARTS) as Part[]).map(part => ({ part, o: parts[part], at: rest.get(parts[part])!, depth: 0 }));
  // (Up out of the frame from the start while the HUD is away: it comes down as the plates arrive.)
  let leaving = isHudAway() ? 1 : 0, placedW = 0, placedH = 0;
  let second = -1, speed = -1, stopped = false;

  /** The dial painted again only when the pause changes; the hands set and the readout written only when the game's
   * whole second or the speed changes (they step a second at a time: the picture is drawn again once a game second). */
  const moveHands = (time: number, isLost: boolean) => {
    const isStopped = clock.isPaused && !isLost, whole = Math.floor(Math.max(0, time));
    if (whole === second && clock.speed === speed && isStopped === stopped) return;
    const w = watchLook(time, startS, clock.speed, clock.isPaused, isLost);
    if (isStopped !== stopped || second < 0) {
      dial.redraw(p => { drawDial(p, w.isStopped); });
      subArt.redraw(p => { drawSub(p, w.isStopped, subAt, dialPx); });
    }
    second = whole; speed = clock.speed; stopped = isStopped; isStale = true;
    // (Clockwise from the 12, seen from the dial's front: a turn about −z.)
    hands.hour.rotation.z = -w.hour * Math.PI * 2; hands.minute.rotation.z = -w.minute * Math.PI * 2; hands.second.rotation.z = -w.second * Math.PI * 2;
    host.dataset.time = w.time; host.dataset.speed = w.speed.slice(1); host.dataset.paused = `${w.isStopped}`;
  };
  /** Each pressed part sunk along its own axis and back over PRESS_MS; the pusher at two latched in, its whole travel,
   * while the clock runs fast (the speed's only sign on the watch). */
  const sinkPressed = (now: number) => {
    for (const q of pressing) {
      const u = (now - (pressedAt[q.part] ?? -1e9)) / PRESS_MS, latch = q.part === 'faster' && clock.speed > 1 ? 1 : 0;
      const depth = Math.max(latch, u < 1 ? Math.sin(u * Math.PI) : 0);
      if (depth === q.depth) continue;
      q.depth = depth;
      q.o.position.copy(q.at).add(v.set(0, -depth * travel, 0).applyQuaternion(q.o.quaternion));
      isStale = true;
    }
  };
  /** Away (the dive not landed yet) or over (the battle's end): the plates are off their edges (feedback.ts setHudAway,
   * `over`), the watch down out of the frame with the ruler; it comes up as they arrive, and drops as they leave. Placed
   * again only when the view's size changes or while it moves. */
  const placeIfMoved = () => {
    const isAway = isHudAway();
    const was = leaving;
    leaving = leavingNext(leaving, isAway);
    if (!camera || (innerWidth === placedW && innerHeight === placedH && leaving === was)) return;
    placedW = innerWidth; placedH = innerHeight;
    placeWatch();
    lift = liftOf(leaving, innerHeight);
    placeCard(0);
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
    /** The watch for this frame: game time `time`, the battle lost or not. */
    update(time: number, isLost: boolean) {
      moveHands(time, isLost);
      sinkPressed(performance.now());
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
