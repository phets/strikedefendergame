/**
 * A table's box (a video game's detailed terrain patch): a rectangle in the area's frame, and how a file writes it. A
 * square table's files keep giving its side (`size`) and its grids one count (`n`), as they always did; a rectangle's
 * give its width and height (`w`, `h`) and each grid two counts (`nx`, `ny`). The code reads both as a rectangle.
 *
 * @module
 */

/** A table's box: its south-west corner, its width (east) and its height (north), m, in the area's frame. */
export interface PatchBox { x0: number; y0: number; w: number; h: number }

/** A box as a file gives it: a square by its side, or a rectangle by its width and height (m). */
export type BoxFile = { x0: number; y0: number; size: number } | { x0: number; y0: number; w: number; h: number };

/** A grid's cell counts as a file gives them: one for a square (`n` a row, `n` rows), or a row's and the rows'. */
export type CountsFile = { n: number } | { nx: number; ny: number };

/** The box file `f` gives. */
export function patchBox(f: BoxFile): PatchBox {
  return 'size' in f ? { x0: f.x0, y0: f.y0, w: f.size, h: f.size } : { x0: f.x0, y0: f.y0, w: f.w, h: f.h };
}

/** Box `b` as a file writes it: a square by its side. */
export function boxFile(b: PatchBox): BoxFile {
  return b.w === b.h ? { x0: b.x0, y0: b.y0, size: b.w } : { x0: b.x0, y0: b.y0, w: b.w, h: b.h };
}

/** The cells a row (`nx`) and the rows (`ny`) file `f` gives. */
export function gridCounts(f: CountsFile): { nx: number; ny: number } {
  return 'n' in f ? { nx: f.n, ny: f.n } : { nx: f.nx, ny: f.ny };
}

/** A grid's counts as a file writes them: one count for a square. */
export function countsFile(nx: number, ny: number): CountsFile {
  return nx === ny ? { n: nx } : { nx, ny };
}

/** Whether (x, y) lies in box `b` (its south and west edges in, its north and east edges out). */
export function isInBox(b: PatchBox, x: number, y: number): boolean {
  return x >= b.x0 && y >= b.y0 && x < b.x0 + b.w && y < b.y0 + b.h;
}
