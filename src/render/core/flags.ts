/**
 * The page's URL flags the look reads (a video game: the look pages' and the measures' switches, `?sunEl=30&fill=0.7`):
 * safe without `location` (the tests).
 *
 * @module
 */

/** A number from the page's URL for the look pages' tests (?sunEl=30&fill=0.7...), else `fallback` (0 counts as none). */
export function tuned(name: string, fallback: number): number {
  const v = Number(new URLSearchParams(globalThis.location?.search ?? '').get(name));
  return Number.isFinite(v) && v !== 0 ? v : fallback;
}
