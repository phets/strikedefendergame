/**
 * The moving front's open flank (a video game's rules; src/rules/front.ts, "The open flank"; the Geisa campaign
 * plan's G5): a front mission may say that one side of its strip is open to ground the enemy holds (`front.flank`).
 * There the strip's edge is no wall.
 *
 * - **What the enemy does through it:** a column the mission marks (a wave `flank`) comes by its road on that side,
 *   leaves it where it passes nearest the end of our line there, and its tanks take places beyond the strip's side,
 *   `off` m out, round the end of our line (from half a gap behind it to half a gap past it): the enemy's line bent
 *   round our corner. They belong to the edge stretch: they count on it, fire into it and are fired at from it, and
 *   they keep to our line's end as it moves. They face into the strip, so their shots take our tanks in the side
 *   (the table's side share, src/rules/armour.ts) while ours take them in the front.
 * - **Pressed, then turned:** with them counted, the edge stretch is outnumbered and goes back. Once it stands
 *   `shape.flank` m behind the stretch beside it, that one is exposed in its turn (the line's shape: the enemy on
 *   the edge stretch fires into its side), and so the line is rolled up from the open side, stretch by stretch.
 * - **The enemy's own flank there is open too:** his group on the edge stretch is never cut off on that side (the
 *   ground beside it is his), so it does not give up while only our tanks inside the strip stand level with it.
 * - **How it ends:** when the tanks round our corner are knocked out, by our tanks on the edge stretch or by the
 *   player's calls on the column as it comes or where it stands.
 *
 * The cue is the units themselves: a column's zone coming along its road at that side, then the enemy's zone
 * bending round our zone's end (a joining column's arrow is not drawn: the owner, 2026-12-10). No dice. Pure.
 *
 * @module
 */
import type { XY } from './pattern';
import { leftOf, pointOf, type Frame, type FrontPlan } from './frontFrame';

/** A front's open flank (its file's `front.flank`): the side of the advance that is open to the enemy's ground, and
 * how far beyond the strip's edge there his flanking tanks stand, m (OFF_M when absent; the ground's cells reach
 * `OFF_MOST_M` at the most). */
export interface FlankPlan { side: 'left' | 'right'; off?: number }

/** How far beyond the strip's side the flanking tanks stand when the mission does not say, m. */
const OFF_M = 80;
/** The furthest beyond the strip's side they may stand, m (the strip's ground in cells reaches 130 m past it). */
export const OFF_MOST_M = 105;
/** Half the width of the band across the strip a flanking tank takes its place in, m. */
const BAND_M = 22;

/** The stretch at the open flank of front `f`: the leftmost or the rightmost; -1 on a front without one. */
export const flankStretch = (f: FrontPlan): number => (!f.flank ? -1 : f.flank.side === 'left' ? 0 : f.stretches - 1);

/** Whether the place beside stretch `k` on its side `j` (`k - 1` or `k + 1`) is off the strip on its open flank. */
export const isOpenSide = (f: FrontPlan, j: number): boolean => !!f.flank && (f.flank.side === 'left' ? j < 0 : j >= f.stretches);

/** How far across the strip's axis the middle of the flanking tanks' band is, m. */
function flankAcross(f: FrontPlan): number {
  const off = f.flank?.off ?? OFF_M;
  return f.flank?.side === 'left' ? leftOf(f, 0) - off : leftOf(f, f.stretches) + off;
}

/** The band across the strip a flanking tank takes its place in, m (written into LANES). */
export function flankLanes(f: FrontPlan, lanes: { left: number; right: number }): void {
  const mid = flankAcross(f);
  lanes.left = mid - BAND_M;
  lanes.right = mid + BAND_M;
}

/** The way a flanking tank faces, rad clockwise from north: into the strip, across its axis. */
export const flankFacing = (f: FrontPlan, q: Frame): number => q.heading + (f.flank?.side === 'left' ? Math.PI / 2 : -Math.PI / 2);

/** Where the flanking tanks stand round our line's end, our line there `line` m along the strip: the middle of
 * their band. */
export const flankCorner = (f: FrontPlan, line: number): XY => pointOf(f, line, flankAcross(f));
