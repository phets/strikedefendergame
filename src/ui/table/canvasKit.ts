/**
 * The slides' seeded draw and their canvas (in the strike video game), apart from slideArt.ts so a worker can paint
 * with them (src/ui/board/briefWorker.ts: the briefings painted off the page's thread) without slideArt's projector and
 * three.js coming with them.
 *
 * @module
 */

/** A seeded random draw (the same slide every page). */
export function seeded(seed: number): () => number {
  let s = seed % 2147483647; if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** A canvas `w` x `h`: the page's own, or in a worker (no document) an OffscreenCanvas. Typed as the page's: the
 * painters use only what the two share (its size, its 2D context, drawn from with drawImage). */
export const canvasOf = (w: number, h: number): HTMLCanvasElement =>
  typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : (new OffscreenCanvas(w, h) as unknown as HTMLCanvasElement);

/** A painted picture drawn from: a canvas, or a bitmap handed over from a worker. */
export type Picture = HTMLCanvasElement | ImageBitmap;
