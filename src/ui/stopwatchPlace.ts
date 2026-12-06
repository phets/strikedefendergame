/**
 * Where the battle stopwatch stands on the screen (a video game's HUD; src/ui/stopwatch.ts), as plain numbers: its box
 * in the top-right corner, its picture's size in device pixels, its card in the overlay camera's frame, and how it
 * rises out of the frame and swings down on its bow as the HUD leaves and arrives.
 *
 * @module
 */
import { CARD_MIDDLE_TOP, cardPoseOf } from './overlayPlace';

/** Where the watch stands on the screen: its card's depth in the overlay camera's frame (m), its height as a share of the
 * view's (bow and pushers included), the margin from the top and right edges (a share of the view's height), and its
 * turn toward the screen's middle (rad about x, y, z: so slight that its face stays a true circle, about 0.3 % out). */
export const WATCH_PLACE = { depth: 1, share: 0.34, margin: 0.025, tilt: 0.05, turn: -0.08, roll: 0.04 } as const;
/** How far the watch comes down each frame as the HUD arrives (from 1, up out of the frame, to 0: about a third of a
 * second at 60 frames a second, with the plates; feedback.css `kit-arrive`), and how far it goes up as it leaves. */
const LAND_PER_FRAME = 0.05, LEAVE_PER_FRAME = 0.04;

/** A box on the screen, CSS px. */
interface Box { left: number; top: number; right: number; bottom: number }

/** The watch's box on a view `w` × `h` CSS px for a picture of `aspect` (width over height), and its picture's size
 * in device pixels at `dpr` (one texel a pixel: crisp; the screen's own pixels, not the renderer's, so a low quality
 * rung draws the world at fewer, never the watch). */
export function watchBox(view: { w: number; h: number }, aspect: number, dpr: number): { box: Box; picture: { w: number; h: number } } {
  const hPx = Math.round(WATCH_PLACE.share * view.h), wPx = Math.round(hPx * aspect);
  const right = view.w - Math.round(WATCH_PLACE.margin * view.h), top = Math.round(WATCH_PLACE.margin * view.h);
  return { box: { left: right - wPx, top, right, bottom: top + hPx }, picture: { w: Math.max(1, Math.round(wPx * dpr)), h: Math.max(1, Math.round(hPx * dpr)) } };
}

/** The card showing the watch in `box` raised by `lift` CSS px, in the overlay camera's frame (its origin, looking down
 * −Z, `fov` degrees high, `aspect` wide): its middle-top point's x and y at the card's depth (m) and its width and
 * height (m). Across and down each by its own share of the view, through the camera's own aspect: the card lands on
 * the hit areas' box even if the camera's aspect is not the window's (as when the window was resized while the battle
 * was built behind the sand table). */
export function cardPose(box: Box, lift: number, camera: { fov: number; aspect: number }, view: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  return cardPoseOf({ left: box.left, top: box.top, w: box.right - box.left, h: box.bottom - box.top }, CARD_MIDDLE_TOP, camera, WATCH_PLACE.depth, view, lift);
}

/** How far the watch is out of the frame this frame (0 in place, 1 up and out) from `leaving` last frame, the HUD away
 * or not. */
export const leavingNext = (leaving: number, isAway: boolean): number => Math.min(1, Math.max(0, leaving + (isAway ? LEAVE_PER_FRAME : -LAND_PER_FRAME)));

/** How high the watch stands as it leaves, CSS px of a view `viewH` high. */
export const liftOf = (leaving: number, viewH: number): number => leaving * leaving * viewH * 0.6;
/** The watch's swing on its bow as it comes down, rad: a turn that dies out as it lands; none while it leaves. */
export const swingOf = (leaving: number, isAway: boolean): number => (isAway ? 0 : Math.sin(leaving * Math.PI * 2.5) * leaving * 0.3);
