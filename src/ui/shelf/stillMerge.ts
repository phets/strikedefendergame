/**
 * The unit shelf's still pieces drawn as one mesh a material (in the strike video game; C3, the CPU cut, 2026-12-07):
 * the shelf is drawn most frames of a busy wave, its picture and its lamp's shadow, and each of its meshes costs three
 * a draw's whole work in each. Pieces that never move or change (the bays' rails) are merged, in the scene's frame, one
 * geometry a material, and the originals taken out; the measures' switch (cpuCut.ts) puts them back.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { followCpuCut } from '../../render/core/cpuCut';

/** `meshes` (still, in `scene`) drawn as one mesh a material: each geometry put into the scene's frame and merged with
 * the others of its material; the originals taken out of the scene (put back while the measures' switch is off). */
export function mergeStill(scene: THREE.Scene, meshes: readonly THREE.Mesh[]): void {
  scene.updateMatrixWorld(true);
  const byMaterial = new Map<THREE.Material, THREE.Mesh[]>();
  for (const m of meshes) byMaterial.set(m.material as THREE.Material, [...(byMaterial.get(m.material as THREE.Material) ?? []), m]);
  const merged: THREE.Mesh[] = [], taken: { mesh: THREE.Mesh; parent: THREE.Object3D }[] = [];
  for (const [material, list] of byMaterial) {
    // (A material's pieces whose attributes differ stay as they are: mergeGeometries gives nothing.)
    const geometry = list.length > 1 ? mergeGeometries(list.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld))) : null;
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'still merged'; mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    merged.push(mesh);
    for (const m of list) if (m.parent) taken.push({ mesh: m, parent: m.parent });
  }
  followCpuCut(on => {
    for (const t of taken) { if (on) t.mesh.removeFromParent(); else t.parent.add(t.mesh); }
    for (const mesh of merged) { if (on) scene.add(mesh); else mesh.removeFromParent(); }
  });
}
