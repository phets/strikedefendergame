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

/** The page's URL query (empty without `location`: the tests). */
const query = () => new URLSearchParams(globalThis.location?.search ?? '');

/** A flag's text in the page's URL (`?slick=always`), or null when it is not given. */
export function textFlag(name: string): string | null {
  return query().get(name);
}

/** Whether the page's URL names a flag at all (`?scorchOff`, `?fxbench=1`). */
export function hasFlag(name: string): boolean {
  return query().has(name);
}
