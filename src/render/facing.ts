/**
 * Quads turned to the camera, their matrices written straight into an instance array (a video game; the busy minute,
 * 2026-11-30): `Matrix4.compose` and `setMatrixAt` for each of thousands of puffs and glows a frame boxed every number
 * on the way, a gigabyte of garbage a minute and the collector's pauses with it. The camera's turn is worked out once a
 * frame (`facingOf`), each quad then only scaled and placed (`putFacing`): the same sums as compose, in the same order.
 *
 * @module
 */

import type * as THREE from 'three/webgpu';

/** The nine terms of `q`'s turn, column by column, into `out` (compose's, before its scale). */
export function facingOf(q: THREE.Quaternion, out: Float64Array): Float64Array {
  const x = q.x, y = q.y, z = q.z, w = q.w;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  out[0] = 1 - (yy + zz); out[1] = xy + wz; out[2] = xz - wy;
  out[3] = xy - wz; out[4] = 1 - (xx + zz); out[5] = yz + wx;
  out[6] = xz + wy; out[7] = yz - wx; out[8] = 1 - (xx + yy);
  return out;
}

/** Instance matrix `o` of `e`: turned by `r` (facingOf), `size` across, at (x, y, z) in the scene's frame. */
export function putFacing(e: Float32Array, o: number, r: Float64Array, x: number, y: number, z: number, size: number): void {
  const at = o * 16;
  e[at] = r[0]! * size; e[at + 1] = r[1]! * size; e[at + 2] = r[2]! * size; e[at + 3] = 0;
  e[at + 4] = r[3]! * size; e[at + 5] = r[4]! * size; e[at + 6] = r[5]! * size; e[at + 7] = 0;
  e[at + 8] = r[6]! * size; e[at + 9] = r[7]! * size; e[at + 10] = r[8]! * size; e[at + 11] = 0;
  e[at + 12] = x; e[at + 13] = y; e[at + 14] = z; e[at + 15] = 1;
}

/** Instance matrix `o` of `e`: flat on the ground, `across` wide and `high` tall (unturned), at (x, y, z). */
export function putFlat(e: Float32Array, o: number, x: number, y: number, z: number, across: number, high: number): void {
  const at = o * 16;
  e[at] = across; e[at + 1] = 0; e[at + 2] = 0; e[at + 3] = 0;
  e[at + 4] = 0; e[at + 5] = high; e[at + 6] = 0; e[at + 7] = 0;
  e[at + 8] = 0; e[at + 9] = 0; e[at + 10] = across; e[at + 11] = 0;
  e[at + 12] = x; e[at + 13] = y; e[at + 14] = z; e[at + 15] = 1;
}
