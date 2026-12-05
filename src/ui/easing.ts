/**
 * The UI's easing curves, one place for each by name (a video game: the marks and signs that move over the sand
 * table). Each takes a share `t` of a motion, 0 to 1, and returns how far the motion has got, 0 to 1. None clamps:
 * the caller keeps `t` in 0..1 (outside it the polynomials run on).
 *
 * Add a curve here, by its own name, when a second file needs it; never a generic `ease` whose curve a reader must
 * look up.
 *
 * @module
 */

/** Ease out, cubic: fast at first, settling at the end. */
export const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

/** Smoothstep (the cubic `3t² − 2t³`): slow at both ends. */
export const smoothstep = (t: number): number => t * t * (3 - 2 * t);
