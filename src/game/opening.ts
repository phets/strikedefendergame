/**
 * The battle's opening camera (a video game): where the view starts, from the mission's file (src/rules/mission.ts
 * `look.camera`) or by default on the first wave's entry. `frame` puts the first wave's entry near the middle of the
 * screen, where the newcomer draws the first call, with every position held in view beyond it: centred a little from
 * the entry toward the positions, as far out as their spread needs. Always north up (the owner, 2026-12-15, mission 1's
 * review: the dive from the table into the battle must not turn the map; it lands on the table's own north-up map), so
 * a mission names no heading. A start value only: the player moves (and turns) the camera from there as ever. Pure.
 *
 * @module
 */
import { positionsOf } from '../rules/spec';
import type { Balance } from '../rules/spec';
import type { Route } from '../rules/road';
import type { CameraState } from '../contract/snapshot';

/** A mission's opening camera: a point (m, the area's frame) and a distance, m, or `frame`. */
export type OpeningCamera = 'frame' | { at: [number, number]; dist: number };

/** The opening camera's heading, rad clockwise from north: north up, as the table's map lies. */
export const NORTH_UP_AZ = 0;

/** The tilt the battle opens at, rad, and a frame's. */
const OPEN_EL = 0.75, FRAME_EL = 0.9;
/** Where a frame's centre lies from the first wave's entry toward the positions held (a share of the way). */
const FRAME_TOWARD = 0.15;
/** How far out a frame stands for each metre from its centre to the farthest point it holds, within its least and
 * most, m (the look's camera goes no further than 2 km). */
const FRAME_PER_M = 2.6, FRAME_MIN_M = 900, FRAME_MAX_M = 2000;

/** The opening camera of a battle on table `b` with its `routes`, as `given` (the default when absent). */
export function openingCamera(b: Balance, routes: readonly Route[], given?: OpeningCamera): CameraState {
  const entry = routes[0]!.pts[0]!;
  if (given && given !== 'frame') {
    const [x, y] = given.at;
    return { at: { x, y }, az: NORTH_UP_AZ, el: OPEN_EL, dist: given.dist };
  }
  if (!given) return { at: { x: entry[0], y: entry[1] }, az: NORTH_UP_AZ, el: OPEN_EL, dist: 800 };
  const ps = positionsOf(b), held = { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };
  const at = { x: entry[0] + (held.x - entry[0]) * FRAME_TOWARD, y: entry[1] + (held.y - entry[1]) * FRAME_TOWARD };
  const far = Math.max(Math.hypot(entry[0] - at.x, entry[1] - at.y), ...ps.map(p => Math.hypot(p.x - at.x, p.y - at.y)));
  return { at, az: NORTH_UP_AZ, el: FRAME_EL, dist: Math.min(FRAME_MAX_M, Math.max(FRAME_MIN_M, far * FRAME_PER_M)) };
}
