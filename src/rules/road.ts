/**
 * A road as the rules drive it: a polyline with the distance along it at each point; a place and a heading at any
 * distance. Pure.
 *
 * @module
 */

/** A road to drive: its points (m, the area's frame), the distance along it at each, m, its length, m, and the
 * position it leads to (its index in the battle's positions, src/rules/battle.ts positionsOf; the main one when
 * absent). */
export interface Route { pts: [number, number][]; cum: number[]; length: number; to?: number;
  /** From the sea: how far, m from its start, it runs on the water to its landing (src/rules/water.ts); absent on land. */
  water?: number;
  /** A stretch driven slowly, m along it, and the share of its speed a vehicle keeps there: a crossing made for the
   * game (src/rules/bridges.ts, BRIDGE's pontoons); absent on most routes. */
  slow?: { from: number; to: number; share: number };
  /** The ground's height at each point, m (src/rules/climb.ts withHeights); absent when the battle reads no climbs. */
  zs?: number[];
  /** Whether each leg runs under forest (leg k, from point k − 1 to point k; the first entry the first leg's again:
   * src/rules/cover.ts withCover); absent when the battle reads no cover. */
  cover?: boolean[] }

/** The route along `pts`. */
export function routeOf(pts: [number, number][]): Route {
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1]! + Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]));
  return { pts, cum, length: cum[cum.length - 1] ?? 0 };
}

/** The place `d` m along the route (held at its ends) and the heading there (rad, clockwise from north). */
export function placeAlong(r: Route, d: number): { x: number; y: number; heading: number } {
  const at = Math.max(0, Math.min(r.length, d));
  let k = 1;
  while (k < r.cum.length - 1 && r.cum[k]! < at) k++;
  const a = r.pts[k - 1]!, b = r.pts[k]!, seg = r.cum[k]! - r.cum[k - 1]! || 1, u = (at - r.cum[k - 1]!) / seg;
  return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, heading: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}
