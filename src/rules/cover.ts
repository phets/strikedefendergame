/**
 * Forest cover (a video game's rules; P5 of the Harz design, 2026-11-30, on with the table's `column.cover`): a vehicle
 * on a stretch of road under forest can't be picked by a call that picks a vehicle (a point weapon's or a guided one's:
 * the nearest in the open is taken instead, or none), while a pattern's hits land on it as anywhere. A route carries
 * whether each leg is under trees (withCover, from the area's land classes, read once when the battle's routes are
 * made), so the battle stays pure and deterministic. Off when the table sets no `column.cover`. Pure.
 *
 * @module
 */
import { densified, legAt } from './climb';
import type { Route } from './road';

/** Route `r` (densified, src/rules/climb.ts) with whether each leg runs under forest, read at the leg's middle by
 * `isForest`. */
export function withCover(r: Route, isForest: (x: number, y: number) => boolean): Route {
  const d = densified(r), legs = d.pts.slice(1).map((b, k) => { const a = d.pts[k]!; return isForest((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
  return { ...d, cover: [legs[0] ?? false, ...legs] };
}

/** Whether a vehicle `along` m on route `r` is under trees (false without cover read, and off the road's ends). */
export const isCovered = (r: Route, along: number): boolean => !!r.cover && along >= 0 && along <= r.length && !!r.cover[legAt(r, along)];

/** The share of route `r`'s length under trees, 0 to 1 (0 without cover read). */
export function coveredShare(r: Route): number {
  if (!r.cover || r.length <= 0) return 0;
  let under = 0;
  for (let k = 1; k < r.cum.length; k++) if (r.cover[k]) under += r.cum[k]! - r.cum[k - 1]!;
  return under / r.length;
}
