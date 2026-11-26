/**
 * The battle's opening camera (a video game): where the view starts, from the mission's file (src/rules/mission.ts
 * `look.camera`) or by default on the first wave's entry looking toward the position. `frame` frames every position
 * held and the first wave's way in (a little along its road): centred between them, looking from the entry's side, as far out as their spread
 * needs. A start value only: the player moves the camera from there as ever. Pure.
 *
 * @module
 */
import { positionsOf, type Balance } from '../rules/battle';
import { placeAlong, type Route } from '../rules/road';
import type { CameraState } from '../render/view';

/** A mission's opening camera: a point (m, the area's frame) and a distance, m, with a heading (rad, clockwise from
 * north; toward the main position when absent), or `frame`. */
export type OpeningCamera = 'frame' | { at: [number, number]; dist: number; az?: number };

/** The tilt the battle opens at, rad, a frame's (steeper, so the far position clears the consoles along the top), and
 * how far out a frame stands for each metre of the spread it holds, within its least and most, m. */
const OPEN_EL = 0.75, FRAME_EL = 1.05, FRAME_PER_M = 6, FRAME_MIN_M = 1000, FRAME_MAX_M = 2000;
/** How far along the first wave's road the frame takes its entry, m: the map's edge is no place to look at. */
const FRAME_IN_M = 250;

/** The opening camera of a battle on table `b` with its `routes`, as `given` (the default when absent). */
export function openingCamera(b: Balance, routes: readonly Route[], given?: OpeningCamera): CameraState {
  const entry = routes[0]!.pts[0]!, main = b.position;
  if (given && given !== 'frame') {
    const [x, y] = given.at;
    return { at: { x, y }, az: given.az ?? Math.atan2(main.x - x, main.y - y), el: OPEN_EL, dist: given.dist };
  }
  if (!given) return { at: { x: entry[0], y: entry[1] }, az: Math.atan2(main.x - entry[0], main.y - entry[1]), el: OPEN_EL, dist: 800 };
  const ps = positionsOf(b), held = { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length };
  const way = placeAlong(routes[0]!, FRAME_IN_M), pts = [...ps.map(p => ({ x: p.x, y: p.y })), { x: way.x, y: way.y }];
  const at = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  const spread = Math.max(...pts.map(p => Math.hypot(p.x - at.x, p.y - at.y)));
  return { at, az: Math.atan2(held.x - entry[0], held.y - entry[1]), el: FRAME_EL, dist: Math.min(FRAME_MAX_M, Math.max(FRAME_MIN_M, spread * FRAME_PER_M)) };
}
