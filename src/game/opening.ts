/**
 * The battle's opening camera (a video game): where the view starts, from the mission's file (src/rules/mission.ts
 * `look.camera`) or by default on the first wave's entry looking toward the position. `frame` puts the first wave's
 * entry near the middle of the screen, where the newcomer draws the first call, with every position held in view
 * beyond it: centred between the entry and the positions, looking across that way so it runs over the screen's
 * width (the entry left, the positions right), as far out as their spread needs. A start value only: the player moves the camera from there as ever. Pure.
 *
 * @module
 */
import { positionsOf } from '../rules/battle';
import type { Balance } from '../rules/spec';
import type { Route } from '../rules/road';
import type { CameraState } from '../contract/snapshot';

/** A mission's opening camera: a point (m, the area's frame) and a distance, m, with a heading (rad, clockwise from
 * north; toward the main position when absent), or `frame`. */
export type OpeningCamera = 'frame' | { at: [number, number]; dist: number; az?: number };

/** The tilt the battle opens at, rad, and a frame's. */
const OPEN_EL = 0.75, FRAME_EL = 0.9;
/** Where a frame's centre lies from the first wave's entry toward the positions held (a share of the way). */
const FRAME_TOWARD = 0.15;
/** How far out a frame stands for each metre from its centre to the farthest point it holds, within its least and
 * most, m (the look's camera goes no further than 2 km). */
const FRAME_PER_M = 2.6, FRAME_MIN_M = 900, FRAME_MAX_M = 2000;

/** The opening camera of a battle on table `b` with its `routes`, as `given` (the default when absent). */
export function openingCamera(b: Balance, routes: readonly Route[], given?: OpeningCamera): CameraState {
  const entry = routes[0]!.pts[0]!, main = b.position;
  if (given && given !== 'frame') {
    const [x, y] = given.at;
    return { at: { x, y }, az: given.az ?? Math.atan2(main.x - x, main.y - y), el: OPEN_EL, dist: given.dist };
  }
  if (!given) return { at: { x: entry[0], y: entry[1] }, az: Math.atan2(main.x - entry[0], main.y - entry[1]), el: OPEN_EL, dist: 800 };
  const ps = positionsOf(b), held = { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };
  const at = { x: entry[0] + (held.x - entry[0]) * FRAME_TOWARD, y: entry[1] + (held.y - entry[1]) * FRAME_TOWARD };
  const far = Math.max(Math.hypot(entry[0] - at.x, entry[1] - at.y), ...ps.map(p => Math.hypot(p.x - at.x, p.y - at.y)));
  // Looking across the way from the entry to the positions, so it runs left to right over the screen's width: the
  // entry on the left, mid-height, where the first call is drawn; the positions to the right, clear of the consoles
  // along the top and the desk at the bottom left (along the road the 2 km the camera allows cannot hold both).
  const across = Math.atan2(held.x - entry[0], held.y - entry[1]) - Math.PI / 2;
  return { at, az: across, el: FRAME_EL, dist: Math.min(FRAME_MAX_M, Math.max(FRAME_MIN_M, far * FRAME_PER_M)) };
}
