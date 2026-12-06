/**
 * @module
 * A layer of instanced unit quads with a tint each (`aTint`: a colour and an alpha, strength or heat), as the
 * explosions (booms.ts) and the flight effects (flightFx.ts) draw their sprites, streaks and glows. The caller makes
 * the material (its shader reads `aTint`), lays the quads each frame by the mesh's matrices and the tint array, and
 * sets `mesh.count`.
 */
import * as THREE from 'three/webgpu';

/** A quad layer: its mesh, the tint array (4 numbers a quad) and the attribute that sends it. */
interface QuadLayer { mesh: THREE.InstancedMesh; tint: Float32Array; attr: THREE.InstancedBufferAttribute }

/** How a quad layer is laid: lying flat (its quads on the ground, else upright, facing +Z), the quads drawn before
 * the first update (1 keeps one unseen quad, so the loading's warm-up builds its shader), and its draw order. */
interface QuadLayerHow { isFlat?: boolean; count: number; order: number }

/** A layer of at most `max` quads drawn with `material`, added to `scene`. */
export function createQuadLayer(scene: THREE.Scene, max: number, material: THREE.Material, how: QuadLayerHow): QuadLayer {
  const geometry = new THREE.PlaneGeometry(1, 1);
  if (how.isFlat) geometry.rotateX(-Math.PI / 2);
  const tint = new Float32Array(max * 4);
  geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 4).setUsage(THREE.DynamicDrawUsage));
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.frustumCulled = false;
  mesh.count = how.count;
  mesh.renderOrder = how.order;
  scene.add(mesh);
  return { mesh, tint, attr: geometry.getAttribute('aTint') as THREE.InstancedBufferAttribute };
}
