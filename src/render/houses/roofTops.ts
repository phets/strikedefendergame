/**
 * The drawn roofs' heights by place (a video game; the strike game's nests, 2026-12-01): what stands on a roof (the
 * paratroopers' flag and the enemy's SAM set, paraDrop.ts) stands on the roof as houseShapes.ts drew it, not at the
 * map's top, which is the eaves at most (the drawn eaves go by storeys and the ridge rises over them: a kit put at the
 * map's top stood inside the roof and was never seen near). The houses' outlines kept in 25 m buckets; a point finds
 * its own house's highest roof point.
 *
 * @module
 */

import type { Built, Footprint } from './houseShapes';

/** A bucket's side, m. */
const BUCKET = 25;

/** Whether (x, y) is inside outline `r` (x, y pairs). */
function isInside(r: ArrayLike<number>, x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, m = r.length / 2, j = m - 1; i < m; j = i++) {
    const xi = r[2 * i]!, yi = r[2 * i + 1]!, xj = r[2 * j]!, yj = r[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** The highest drawn roof point (three's y, m) of the house of `footprints` (as drawn: `built`) that (x, y) is inside,
 * or null off every house. */
export function roofTops(footprints: readonly Footprint[], built: readonly Built[]): (x: number, y: number) => number | null {
  const buckets = new Map<number, Built[]>();
  const key = (i: number, j: number) => i * 100003 + j;
  for (const b of built) {
    const r = footprints[b.n]?.ring;
    if (!r || !Number.isFinite(b.top)) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]!); x1 = Math.max(x1, r[k]!); y0 = Math.min(y0, r[k + 1]!); y1 = Math.max(y1, r[k + 1]!); }
    for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) {
      const list = buckets.get(key(i, j)) ?? [];
      list.push(b);
      buckets.set(key(i, j), list);
    }
  }
  return (x, y) => {
    for (const b of buckets.get(key(Math.floor(x / BUCKET), Math.floor(y / BUCKET))) ?? []) if (isInside(footprints[b.n]!.ring, x, y)) return b.top;
    return null;
  };
}
