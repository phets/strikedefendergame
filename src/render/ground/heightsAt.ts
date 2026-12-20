/**
 * The drawn ground's heights as plain functions of plain data (in the strike video game): the patch's surface, bilinear
 * between its heights, and the far ground's height round it (farGround.ts re-exports `farHeight`). No three here, so the
 * load's workers (src/render/core/jobs.ts) rebuild the very functions the page uses from the same numbers: the houses
 * stand on the same ground to the bit wherever they were built.
 *
 * @module
 */
import type { PatchBox } from '../../area/patchBox';
import type { HeightFn } from '../types';

/** The patch's heights (heights.bin) and their grid: its box, spacing, m, and counts. */
export interface Surface { heights: Float32Array; box: PatchBox; step: number; nx: number; ny: number }

/** The area's 30 m grid's heights: its corner, spacing, m, counts and heights. */
export interface GridHeights { x0: number; y0: number; step: number; nx: number; ny: number; heights: Float32Array }

/** Over how far outside the patch the far ground's heights ease onto the grid's, m. */
const EASE = 90;

/** The patch's drawn surface (as the ground's mesh lies, to a centimetre), bilinear between its heights; clamped to
 * its box outside it. */
export function surfaceOf(s: Surface): HeightFn {
  const { heights, box, step: hs, nx: n, ny: rows } = s;
  return (x, y) => {
    const gx = Math.min(n - 1.001, Math.max(0, (x - box.x0) / hs)), gy = Math.min(rows - 1.001, Math.max(0, (y - box.y0) / hs));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * n + i;
    return (heights[k]! * (1 - u) + heights[k + 1]! * u) * (1 - v) + (heights[k + n]! * (1 - u) + heights[k + n + 1]! * u) * v;
  };
}

/** How far outside box `b` a point is, m (negative inside). */
export const outsideBox = (b: PatchBox) => (x: number, y: number) => Math.max(b.x0 - x, x - (b.x0 + b.w), b.y0 - y, y - (b.y0 + b.h));

/** three's MathUtils.lerp, to the bit. */
const lerp = (x: number, y: number, t: number) => (1 - t) * x + t * y;
/** three's MathUtils.smoothstep, to the bit. */
const smoothstep = (x: number, min: number, max: number) => {
  if (x <= min) return 0;
  if (x >= max) return 1;
  const t = (x - min) / (max - min);
  return t * t * (3 - 2 * t);
};

/** The far ground's height (its roads and villages stand on it): the grid's, bilinear; just outside the patch easing
 * from the patch's edge (`surfaceAt`, clamped to its box) onto it, over EASE m. */
export function farHeight(grid: GridHeights, patch: { box: PatchBox }, surfaceAt: HeightFn): HeightFn {
  const outside = outsideBox(patch.box);
  const gridAt = (x: number, y: number) => {
    const gx = Math.min(grid.nx - 1.001, Math.max(0, (x - grid.x0) / grid.step)), gy = Math.min(grid.ny - 1.001, Math.max(0, (y - grid.y0) / grid.step));
    const i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j, k = j * grid.nx + i, h = grid.heights;
    return (h[k]! * (1 - u) + h[k + 1]! * u) * (1 - v) + (h[k + grid.nx]! * (1 - u) + h[k + grid.nx + 1]! * u) * v;
  };
  return (x, y) => { const d = outside(x, y); return d <= 0 ? surfaceAt(x, y) : lerp(surfaceAt(x, y), gridAt(x, y), smoothstep(d, 0, EASE)); };
}
