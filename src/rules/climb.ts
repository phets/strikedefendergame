/**
 * Climbs (a video game's rules; P2 of the Harz design, 2026-11-30, on with the table's `column.climb`): a column
 * climbing a road is slowed by its grade, so it labours up out of a valley and bunches on the climb; level and downhill
 * it drives at its speed. A route carries its ground's height at each point (withHeights, from the area's height grid,
 * read once when the battle's routes are made); the rules then read only those numbers, so the battle stays pure and
 * deterministic. Off when the table sets no `column.climb`: every route then drives as before. Pure.
 *
 * @module
 */
import type { Balance } from './battle';
import { routeOf, type Route } from './road';

/** The least share of its speed a column keeps on the steepest climb. */
export const CLIMB_FLOOR = 0.4;

/** How far apart, m at most, the heights of a route are read (a long straight leg over a valley is cut into pieces). */
export const HEIGHT_STEP_M = 50;

/** The share of its speed a vehicle keeps on a grade `grade` (rise over run) with the table's `climb` (the share lost
 * per unit of grade: 4 loses 32 % on an 8 % climb): 1 level or downhill, never under CLIMB_FLOOR. */
export const climbShare = (grade: number, climb: number): number => Math.max(CLIMB_FLOOR, 1 - climb * Math.max(0, grade));

/** Route `r` cut so that no leg is longer than HEIGHT_STEP_M m (its own points kept, its water stretch and position
 * too); unchanged when it already is. */
export function densified(r: Route): Route {
  const pts: [number, number][] = [r.pts[0]!];
  for (let k = 1; k < r.pts.length; k++) {
    const a = r.pts[k - 1]!, b = r.pts[k]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / HEIGHT_STEP_M));
    // (A sea route's first leg stays one: its landing is its second point, src/rules/water.ts.)
    const pieces = r.water !== undefined && k === 1 ? 1 : n;
    for (let j = 1; j <= pieces; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / pieces, a[1] + ((b[1] - a[1]) * j) / pieces]);
  }
  if (pts.length === r.pts.length) return r;
  const { cum, length } = routeOf(pts);
  return { ...r, pts, cum, length };
}

/** Route `r` with its ground's height at each point, read from `heightAt` every HEIGHT_STEP_M m at most (densified). */
export function withHeights(r: Route, heightAt: (x: number, y: number) => number): Route {
  const d = densified(r);
  return { ...d, zs: d.pts.map(([x, y]) => heightAt(x, y)) };
}

/** The grade of route `r`'s leg `k` (from point k − 1 to point k), rise over run; 0 without heights. */
export function gradeOf(r: Route, k: number): number {
  const z = r.zs, run = r.cum[k]! - r.cum[k - 1]!;
  return z && run > 0 ? (z[k]! - z[k - 1]!) / run : 0;
}

/** The leg of route `r` a vehicle `along` m is on (1 to the last; the first before the start, the last past the end). */
export function legAt(r: Route, along: number): number {
  let k = 1;
  while (k < r.cum.length - 1 && r.cum[k]! <= along) k++;
  return k;
}

/** How far along route `r` a vehicle at `along` m gets in `dt` s at road speed `speed`, m/s: each leg at its climb's
 * share (`climb`) and, afloat, at `share` (src/rules/water.ts); before the start and past the end at the first and the
 * last leg's. */
export function advanceClimbing(r: Route, along: number, o: { speed: number; share: number; dt: number; climb: number }): number {
  const { speed, share, climb } = o;
  let at = along, left = o.dt;
  if (speed <= 0) return along;
  for (let guard = 0; left > 0 && guard < 100000; guard++) {
    const k = legAt(r, at), afloat = r.water !== undefined && at < r.water;
    const v = speed * climbShare(gradeOf(r, k), climb) * (afloat ? share : 1);
    // To the leg's end (or the landing, or the route's end); past the end, the rest at the last leg's speed.
    const end = at < 0 ? 0 : k < r.cum.length - 1 || at < r.length ? Math.min(r.cum[k]!, afloat ? r.water! : Infinity) : Infinity;
    const t = end === Infinity ? left : Math.max(0, (end - at) / v);
    if (t >= left) return at + v * left;
    at = end;
    left -= t;
    if (t === 0) at += 1e-6;
  }
  return at;
}

/** The share of its speed a vehicle `along` m on route `r` keeps for the climb under it (`climb`); 1 without heights. */
export const climbShareAt = (r: Route, along: number, climb: number): number => climbShare(gradeOf(r, legAt(r, Math.max(0, along))), climb);

/** `routes` with their ground's heights when table `b` reads climbs (`column.climb`) and `heightAt` is given; else as
 * they are. */
export const climbingRoutes = (routes: Route[], b: Pick<Balance, 'column'>, heightAt?: (x: number, y: number) => number): Route[] =>
  (b.column.climb && heightAt ? routes.map(r => withHeights(r, heightAt)) : routes);
