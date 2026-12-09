/**
 * The moving front's ground (a video game's rules; src/rules/front.ts): a front mission's own figures and the rules'
 * numbers as its table holds them, and the strip's frame, through which every front rule reaches the ground: a point
 * from a depth along the axis and a distance across it (`pointOf`), a point's depth (`depthOf`), a stretch's left
 * end (`leftOf`), and the land along each stretch (`landOf`). Pure.
 *
 * @module
 */
import type { XY } from './pattern';

/** The front's rules' numbers (src/balance.json `frontRules`; a mission's `front` may set its own): how far a
 * standing tank keeps from a road's middle and a house's wall at the start, m; a tank's fire at the line (its reach,
 * m, its damage a shot, the time between shots, s, and the share of a shot a standing tank takes); a stretch's speed
 * (m/s for each tank of difference, the most, m/s, the share of it kept under forest) and a tank's own off the road
 * on its way to its line, m/s; where an arriving column chooses its stretch and where it leaves its road, m short of
 * its line; the line's reactions to its shape (the module's note: how far past its neighbour a line is exposed and
 * flanks it, m; how far ahead of all its neighbours a stretch of ours waits, m; how far behind one it hurries, m, and
 * how many times as fast; the share of the most at which a flanked group falls back); and how near the far edge, m,
 * every stretch must be for the mission to be won. */
export interface FrontRules {
  clear: number;
  fire: { range: number; damage: number; reload: number; standing: number };
  move: { step: number; max: number; free: number; forest: number; join: number };
  join: { choose: number; leave: number };
  shape: { flank: number; wait: number; behind: number; hurry: number; back: number };
  won: number;
}

/** A front mission's own figures (its file's `front`): the strip's axis from the middle of our edge to the middle of
 * the far edge (m, the area's frame); how many stretches cut it across and each one's width, m; our line at the start
 * (its tanks' type, how many a stretch, how far along the axis, m) and our platoons' schedule (the first at `first`
 * s, then one every `every` s, of `tanks` tanks, each starting `ahead` m along our road, already on its way, 0 when
 * absent; none when absent); and the enemy's line (its type, how many a
 * stretch, the gap between the two lines, m). */
export interface FrontPlan {
  from: [number, number]; to: [number, number]; stretches: number; width: number;
  ours: { type: string; each: number; at: number; arrive?: { first: number; every: number; tanks: number; ahead?: number } };
  theirs: { type: string; each: number; gap: number };
}

/** A front as a battle's table holds it (`Balance.front`, src/rules/mission.ts): the mission's figures over the
 * rules' numbers. */
export interface FrontSpec extends FrontPlan, FrontRules {
  /** Each stretch's land class along its middle, from our edge to the far edge, one every LAND_STEP_M (src/area/area.ts
   * LAND; null off the ground): read once from the area at the battle's start (landOf), never from the file. */
  land?: (number | null)[][];
}

/** How far apart along a stretch its land is read, m. */
export const LAND_STEP_M = 50;

/** The strip's frame: its length, m, the unit vector along its axis and the one across it (to the right of the
 * advance), the heading of the advance (rad, clockwise from north), and its whole width, m. */
export function frameOf(f: FrontPlan): Frame {
  let q = FRAMES.get(f);
  if (!q) FRAMES.set(f, (q = frameMade(f)));
  return q;
}

/** The strip's frame (frameOf). */
export interface Frame { length: number; ux: number; uy: number; rx: number; ry: number; heading: number; width: number }

/** Each front's frame, made once (the step asks for it for every tank). */
const FRAMES = new WeakMap<FrontPlan, Frame>();

/** The frame of strip `f`, worked out. */
function frameMade(f: FrontPlan): Frame {
  const dx = f.to[0] - f.from[0], dy = f.to[1] - f.from[1], length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
  return { length, ux, uy, rx: uy, ry: -ux, heading: Math.atan2(ux, uy), width: f.stretches * f.width };
}

/** The point `depth` m along the strip's axis and `across` m to the right of it. */
export function pointOf(f: FrontPlan, depth: number, across: number): XY {
  const q = frameOf(f);
  return { x: f.from[0] + q.ux * depth + q.rx * across, y: f.from[1] + q.uy * depth + q.ry * across };
}

/** How far along the strip's axis the point (x, y) is, m. */
export const depthOf = (f: FrontPlan, q: Frame, x: number, y: number): number => (x - f.from[0]) * q.ux + (y - f.from[1]) * q.uy;

/** How far across the axis stretch `k`'s left end is, m (stretch 0 is the left of the advance). */
export const leftOf = (f: FrontPlan, k: number): number => (k - f.stretches / 2) * f.width;

/** Each stretch's land class along its middle from our edge to the far edge, one every LAND_STEP_M, as `classAt`
 * gives it (the area's, src/area/area.ts): what a front mission's balance keeps as `front.land`. */
export function landOf(f: FrontPlan, classAt: (x: number, y: number) => number | null): (number | null)[][] {
  const steps = Math.floor(frameOf(f).length / LAND_STEP_M) + 1;
  return Array.from({ length: f.stretches }, (_, k) => Array.from({ length: steps }, (_, n) => { const p = pointOf(f, n * LAND_STEP_M, leftOf(f, k) + f.width / 2); return classAt(p.x, p.y); }));
}
