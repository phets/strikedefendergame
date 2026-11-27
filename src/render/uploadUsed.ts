/**
 * An instance buffer sent to the GPU for its used part only: the layers keep room for thousands of instances (smoke's
 * puffs, the flight effects' quads, the ground marks), and `needsUpdate` alone sent all of it every frame, used or
 * not: 11.6 MB a frame on the look, 20 to 43 MB while the woods' lists were made again (the Architect's 2 s of slow
 * frames after the camera's jump to the aircraft; a laptop pays for every megabyte).
 *
 * @module
 */

import type * as THREE from 'three/webgpu';

/** Marks `attr`'s first `count` items to be sent at the next draw, and nothing else (nothing at all if none). */
export function uploadUsed(attr: THREE.BufferAttribute | THREE.InstancedBufferAttribute | null | undefined, count: number): void {
  if (!attr) return;
  attr.clearUpdateRanges();
  if (count <= 0) return;
  attr.addUpdateRange(0, count * attr.itemSize);
  attr.needsUpdate = true;
}

/** Writes four numbers into `arr` from `at`, in place (an array literal per call, `arr.set([a, b, c, d], at)`, was most
 * of a busy minute's 19 GB of garbage: tools/busyMinute.mjs). */
export function set4(arr: Float32Array, at: number, a: number, b: number, c: number, d: number): void {
  arr[at] = a; arr[at + 1] = b; arr[at + 2] = c; arr[at + 3] = d;
}
