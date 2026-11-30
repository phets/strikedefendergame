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

/** A data texture's whole picture, and the shorter one sent in its place (uploadRows). */
interface Rows { full: { data: Float32Array; width: number; height: number }; sent: boolean }

/** Data texture `t` sent at its next draw for its first `rows` rows only (the marks' lists and shapes, a few rows used of
 * 32 and 64: their whole textures were 420 KB a frame, the writes the busy minute's slowest frames waited on). three
 * writes a data texture from its picture's size at the origin, into the texture it made at the first upload: so the
 * picture is a shorter view of the same numbers until that upload, then the whole one again (`onUpdate`). The first
 * upload is always whole (it makes the texture, at the picture's size). The rows past `rows` keep what they had: only
 * for a texture whose rows past those in use are never read. */
export function uploadRows(t: THREE.DataTexture, rows: number): void {
  const mine = (t.userData.rows ??= { full: t.image, sent: false }) as Rows, full = mine.full;
  const n = Math.max(1, Math.min(full.height, Math.ceil(rows)));
  t.image = mine.sent && n < full.height ? { data: full.data.subarray(0, n * full.width * (full.data.length / (full.width * full.height))), width: full.width, height: n } : full;
  t.onUpdate = () => { t.image = full; mine.sent = true; };
  t.needsUpdate = true;
}

/** Data texture `t`'s whole numbers (uploadRows may have a shorter view of them in its picture until its next draw). */
export function wholeData(t: THREE.DataTexture): Float32Array {
  return ((t.userData.rows as Rows | undefined)?.full ?? t.image).data as Float32Array;
}
