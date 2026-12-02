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
  inst.instanceMatrix.needsUpdate = true;
}
