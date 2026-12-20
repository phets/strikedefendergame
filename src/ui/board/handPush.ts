/**
 * A slide pushed onto the projector's glass by a hand (in the strike video game; the owner, 2026-12-14: "A human would
 * slide it in quickly and the adjust its position to the final one. The initial error in positioning should vary
 * slightly from animation to animation."). Pure but for the draw of each push's error (`newHandError`), which is the
 * UI's own (never the simulation's) and can be seeded for the tests and pictures (`seedHands`).
 *
 * The beats (the owner's reference of 2026-12-14, a lecturer laying a sheet on an overhead projector: "the slide reaches
 * the projector one side first, while the other side is still in the hand and lifted ... Once the sheet completely
 * reaches the projector and is let go from the hand, it is not in its correct final position. The professor asses the
 * position and then refines it with a nudge"; no hand drawn):
 *
 * 1. **Laid on:** pushed in at full speed to a short firm stop (no slow ease, no spring), its leading edge on the glass
 *    and its trailing side still lifted (`lift` 1: its projection magnified toward that side and out of focus, the
 *    board's face shader).
 * 2. **Flat:** the lifted side let fall, quickly (`lift` to 0), the sheet sharp and flat, a little short of or past
 *    its place, off a little across and turned a touch (the error, fresh each push).
 * 3. **Looked at:** a short pause.
 * 4. **Nudged:** one fingertip correction, eased in and out, square on the place. Never a second, never past it.
 *
 * @module
 */
import { seeded } from '../table/canvasKit';

/** A push's landing error and its beats: off along the push (a share of the slide's width; + short of the place, -
 * past it), off across (a share of the slide's width, + down), its turn (rad), the pause before the correction and the
 * correction's length, s. */
export interface HandError { along: number; across: number; turn: number; pauseS: number; fixS: number }

/** No error: the push lands square on its place (its fall, pause and correction still timed, still). */
export const NO_HAND_ERROR: HandError = { along: 0, across: 0, turn: 0, pauseS: 0.1, fixS: 0.2 };

/** The lifted side's fall flat, s; how lifted the trailing side is as the push starts and as it stops (1 the most the
 * face draws: LIFT in whiteboard.ts). */
export const FALL = { s: 0.09, from: 1, to: 0.8 } as const;

/** The draws' ranges (each a least and most): the error along (a few px to about 1.8 % of the width) and across (up
 * to 1 %), its turn (0.15° to 0.8°), the pause and the correction, s; the share of the push at full speed (the rest a
 * short, firm stop). */
export const HAND = { along: [0.004, 0.018], across: [0, 0.01], turn: [0.0026, 0.014], pauseS: [0.08, 0.15], fixS: [0.15, 0.25], fullSpeed: 0.72 } as const;

/** The longest fall, pause and correction together, s (a push of `s` lands by s - HAND_TAIL_S to be done by `s`). */
export const HAND_TAIL_S = FALL.s + HAND.pauseS[1] + HAND.fixS[1];

let draw: () => number = Math.random;

/** The errors drawn from seed `seed` from now on (the tests', the pictures'); null: fresh each page again. */
export function seedHands(seed: number | null): void { draw = seed === null ? Math.random : seeded(seed); }

/** A fresh push's error. */
export function newHandError(): HandError {
  const within = (r: readonly [number, number]) => r[0] + (r[1] - r[0]) * draw(), sign = () => (draw() < 0.5 ? -1 : 1);
  return { along: sign() * within(HAND.along), across: sign() * within(HAND.across), turn: sign() * within(HAND.turn), pauseS: within(HAND.pauseS), fixS: within(HAND.fixS) };
}

/** The push's share of its way at share `u` of its time: full speed, then a short, even stop (its speed falling to 0
 * over the last 1 - HAND.fullSpeed of the time); never past 1. */
function pushShare(u: number): number {
  const a = HAND.fullSpeed, v = 2 / (1 + a), w = Math.min(1, Math.max(0, u));
  return w <= a ? v * w : v * a + v * (w - a) - (v * (w - a) ** 2) / (2 * (1 - a));
}

/** The hand's slide at `t` s after the push began, from `travel` (a share of the width, + on the side it comes from)
 * and turned `turn0` (rad), pushed for `pushS` s with error `e`: how far off its place along the push (`x`, a share of
 * the width, + toward where it came from) and across (`y`), its turn (rad), how far its trailing side is lifted (0
 * flat, 1 the most), and whether it lies square on its place. */
export function handPushAt(t: number, travel: number, turn0: number, pushS: number, e: HandError): { x: number; y: number; turn: number; lift: number; isDone: boolean } {
  if (t < pushS) {
    const p = pushShare(t / pushS);
    return { x: travel + (e.along - travel) * p, y: e.across * p, turn: turn0 + (e.turn - turn0) * p, lift: FALL.from + (FALL.to - FALL.from) * p, isDone: false };
  }
  // (The lifted side let fall: slow to leave the hand, then quick.)
  const falling = t - pushS;
  if (falling < FALL.s) { const u = falling / FALL.s; return { x: e.along, y: e.across, turn: e.turn, lift: FALL.to * (1 - u * u), isDone: false }; }
  const held = falling - FALL.s - e.pauseS;
  if (held <= 0) return { x: e.along, y: e.across, turn: e.turn, lift: 0, isDone: false };
  if (held >= e.fixS) return { x: 0, y: 0, turn: 0, lift: 0, isDone: true };
  const u = held / e.fixS, left = 1 - u * u * (3 - 2 * u);
  return { x: e.along * left, y: e.across * left, turn: e.turn * left, lift: 0, isDone: false };
}

/** The whole push's length, s. */
export const handS = (pushS: number, e: HandError): number => pushS + FALL.s + e.pauseS + e.fixS;
