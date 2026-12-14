/**
 * Where the battle's watch lies on the screen (a video game's HUD; src/ui/stopwatch.ts; the owner, 2026-12-14: "Yes,
 * move it", the watch lying flat on the table to the left of the white ruler, as in the round 6 and 7 mock-ups), as
 * plain numbers: its box in the bottom-left corner, its picture's size in device pixels, its card in the overlay
 * camera's frame, and how it drops out of the frame and comes back as the HUD leaves and arrives (lying flat, it does not
 * swing on its bow).
 *
 * @module
 */
import { CARD_MIDDLE_TOP, cardPoseOf } from './overlayPlace';

/** Where the watch lies on the screen: its card's depth in the overlay camera's frame (m), its height as a share of the
 * view's (bow and pushers included), its margins from the left and the bottom edges (shares of the view's height: its
 * foot on the ruler's, the ruler's card starting at 0.31 of the height, shelf.ts), and its tilt (rad about x: lying on
 * its back, seen at the battle camera's usual 43 degrees, as the ruler is), turn and roll (none). */
export const WATCH_PLACE = { depth: 1, share: 0.23, margin: 0.03, bottom: 0.015, tilt: -(Math.PI / 2 - 0.75), turn: 0, roll: 0 } as const;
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
  const left = Math.round(WATCH_PLACE.margin * view.h), bottom = view.h - Math.round(WATCH_PLACE.bottom * view.h);
  return { box: { left, top: bottom - hPx, right: left + wPx, bottom }, picture: { w: Math.max(1, Math.round(wPx * dpr)), h: Math.max(1, Math.round(hPx * dpr)) } };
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

/** How high the watch stands as it leaves, CSS px of a view `viewH` high: below its place (it drops out of the frame's
 * bottom edge with the ruler, lying on the table). */
export const liftOf = (leaving: number, viewH: number): number => -leaving * leaving * viewH * 0.4;
