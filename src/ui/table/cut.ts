/**
 * The sand table's cut (a video game's chapter screen): the box of a chapter's ground its relief model shows, round
 * the places it must hold (every mission's entries and positions) with a margin, about twice as wide as deep, kept
 * inside the area's grid (smaller, its shape kept, where the grid is not that large). Pure.
 *
 * @module
 */
import type { Grid } from '../../area/area';

/** The margin round what the cut must hold, m, its least size (m east, m north), and its shape (width over depth). */
export const CUT = { margin: 900, least: [3600, 1800], aspect: 2.05 } as const;

/** The ground's box the model shows (m, the area's frame). */
export interface Cut { x0: number; y0: number; x1: number; y1: number }

/** The cut round `places` (m, the area's frame), kept inside `g`, `aspect` its width over its depth. */
export function cutRound(places: readonly [number, number][], g: Pick<Grid, 'x0' | 'y0' | 'step' | 'nx' | 'ny'>, aspect: number = CUT.aspect): Cut {
  const xs = places.map(p => p[0]), ys = places.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  let w = Math.max(CUT.least[0], Math.max(...xs) - Math.min(...xs) + 2 * CUT.margin), h = Math.max(CUT.least[1], Math.max(...ys) - Math.min(...ys) + 2 * CUT.margin);
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  const gx1 = g.x0 + (g.nx - 1) * g.step, gy1 = g.y0 + (g.ny - 1) * g.step;
  // (No wider or deeper than the grid, its shape kept: the Harz's places, deep north to south, made it 35.4 km wide on a
  // 34 km grid, and the table's west edge read the grid's last column smeared across 1.4 km, the owner's shot of
  // 2026-12-01. The margin round the places is what gives.)
  const fit = Math.min(1, (gx1 - g.x0) / w, (gy1 - g.y0) / h);
  w *= fit; h *= fit;
  const x0 = Math.min(Math.max(g.x0, cx - w / 2), gx1 - w), y0 = Math.min(Math.max(g.y0, cy - h / 2), gy1 - h);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}
