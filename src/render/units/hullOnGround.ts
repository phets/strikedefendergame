/**
 * A ground vehicle's hull laid on the drawn ground (in the strike video game; lookUnits.ts): the ground sampled under
 * its four track ends, a plane fitted through them, and the hull's frame built on that plane, so its tracks lie on the
 * slope along and across it. Three-free but for the matrix it fills; no allocation per call.
 *
 * (Before 2026-12-21 the hull was pitched by an Euler angle and rolled by another whose sign was turned over: on a side
 * slope it leaned the wrong way, one track floating and the other sunk; the owner's close-up of a tank on a field.)
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import type { HeightFn } from '../types';

/** The plane under a hull: its height under the middle, m, and its rise per metre forward and per metre to the right. */
export interface HullSlope { height: number; forward: number; right: number }

/** The plane fitted through the drawn ground under the four ends of a hull at (`x`, `y`) heading `heading` (rad,
 * clockwise from north, the rules' frame: y north), its tracks `length` long and `width` apart, written into `out`.
 * (Four corners of a rectangle: the least-squares plane through them is their mean, the front pair's rise over the
 * back's, the right pair's over the left's.) */
export function slopeUnder(at: HeightFn, x: number, y: number, heading: number, length: number, width: number, out: HullSlope): HullSlope {
  const fx = Math.sin(heading), fy = Math.cos(heading), rx = fy, ry = -fx;
  const hl = length / 2, hw = width / 2;
  const fr = at(x + fx * hl + rx * hw, y + fy * hl + ry * hw), fl = at(x + fx * hl - rx * hw, y + fy * hl - ry * hw);
  const br = at(x - fx * hl + rx * hw, y - fy * hl + ry * hw), bl = at(x - fx * hl - rx * hw, y - fy * hl - ry * hw);
  out.height = (fr + fl + br + bl) / 4;
  out.forward = (fr + fl - br - bl) / 2 / length;
  out.right = (fr + br - fl - bl) / 2 / width;
  return out;
}

const fwd = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3(), at3 = new THREE.Vector3();

/** `m` set to a hull's frame on plane `slope` at (`x`, `y`) heading `heading`, scaled by `scale` (three's frame: x
 * east, y up, z south; the model's forward −Z, right +X, up +Y): its forward the heading run up the plane, its up the
 * plane's normal, its right square to both and so in the plane too. Every point of the hull's underside then lies on
 * the plane. */
export function hullMatrix(m: THREE.Matrix4, x: number, y: number, heading: number, slope: HullSlope, scale: number): THREE.Matrix4 {
  const fx = Math.sin(heading), fy = Math.cos(heading);
  // (The rules' forward (fx, fy) is three's (fx, ·, −fy); its right (fy, −fx), three's (fy, ·, fx).)
  fwd.set(fx, slope.forward, -fy);
  side.set(fy, slope.right, fx);
  up.crossVectors(side, fwd).normalize();
  fwd.normalize();
  side.crossVectors(fwd, up);
  back.copy(fwd).negate();
  m.makeBasis(side.multiplyScalar(scale), up.multiplyScalar(scale), back.multiplyScalar(scale));
  return m.setPosition(at3.set(x, slope.height, -y));
}

/** How quickly a drawn hull's tilt follows the ground's, s (the time constant): a hull rocks over a crest instead of
 * snapping, and a ground's faceting does not jitter it. */
export const TILT_LAG = 0.12;

/** `held` eased toward `target` over `dt` s (TILT_LAG), its height taken at once (a hull never sinks into a rise while
 * it settles); a first sight, a jump back in time or a long gap takes the target whole. */
export function easeSlope(held: HullSlope, target: HullSlope, dt: number): HullSlope {
  const k = dt > 0 && dt < 0.5 ? 1 - Math.exp(-dt / TILT_LAG) : 1;
  held.forward += (target.forward - held.forward) * k;
  held.right += (target.right - held.right) * k;
  held.height = target.height;
  return held;
}
