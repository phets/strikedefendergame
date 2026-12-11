/**
 * One instance of an instanced mesh hidden and put back (a video game's picture: a house's chimneys and wall-foot pieces
 * left out while its collapse stands in its place, src/render/houses/village.ts).
 *
 * @module
 */

import type * as THREE from 'three/webgpu';

/** Instance `c` of `inst` folded to nothing (its matrix kept in userData to put back), or put back. */
export function hideInstance(inst: THREE.InstancedMesh, c: number, isHidden: boolean): void {
  const a = inst.instanceMatrix.array as Float32Array, kept = (inst.userData.kept ??= new Map<number, Float32Array>()) as Map<number, Float32Array>;
  if (isHidden && !kept.has(c)) { kept.set(c, a.slice(16 * c, 16 * c + 16)); a.fill(0, 16 * c, 16 * c + 16); }
  else if (!isHidden && kept.has(c)) { a.set(kept.get(c)!, 16 * c); kept.delete(c); }
  else return;
  // (Only its own matrix sent, and only when it changed: marked whole, a collapse's first frame sent the wall foot's
  // every matrix, 3.5 MB, and each of the kit's other meshes, the GPU's queue waiting up to 39 ms for the copies, a
  // frame of 60 to 85 ms on the 3070, profile-1 at 35.0 s.)
  inst.instanceMatrix.addUpdateRange(16 * c, 16);
  inst.instanceMatrix.needsUpdate = true;
}
