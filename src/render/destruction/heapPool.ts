/**
 * The heaps' rubble, one pool for every fallen building (in the strike video game): #383's rubble kit's pieces and the
 * corner stubs' blocks drawn by a few instanced meshes made once (one a kit piece, one for the blocks), each heap's
 * pieces written into their free rooms as its mound finishes rising (collapseHeap.ts). A heap's own instanced meshes
 * made each heap build its pipelines and bindings again as it first drew (frames of 80 to 200 ms on the 5080); the pool
 * draws no new object when a building falls. Each piece's place on the trim sheet, soot and tint ride on it
 * (aPick: u, v, soot; aTint: its house's wall tint, or none on a roof's).
 *
 * @module
 */

import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, positionWorld, texture, uv, vec3 } from 'three/tsl';
import { KIT } from './ruinPlan';

/** The pool's rooms: a kit piece's, and the stubs' blocks'. */
const ROOM = { piece: 2048, block: 1024 } as const;

/** One piece for the pool: its kind (KIT's index; KIT.length: a stub's block), its place (a matrix, three's axes), its
 * place on the sheet (u, v), its soot (1 clean) and tint (linear ratio; 1 on a roof's piece). */
export interface PoolPiece { kind: number; matrix: THREE.Matrix4; u: number; v: number; soot: number; tint: readonly number[] }

/** The pool: its group (in the scene), `add` (a heap's pieces written into free rooms; those past its room left out),
 * and `reset` (every room free again: a new battle, or the warm-up's done). */
export interface HeapPool { group: THREE.Group; add(pieces: readonly PoolPiece[]): void; reset(): void }

/** The pool of the rubble kit `kit` (KIT's order) on the trim sheet's colour `albedo`. */
export function createHeapPool(kit: readonly THREE.BufferGeometry[], albedo: THREE.Texture): HeapPool {
  const material = poolMaterial(albedo), group = new THREE.Group(), meshes: THREE.InstancedMesh[] = [];
  group.name = 'heap pool';
  for (const [k, shape] of [...kit.slice(0, KIT.length), new THREE.BoxGeometry(1, 1, 1)].entries()) {
    const room = k < KIT.length ? ROOM.piece : ROOM.block, geometry = shape.clone();
    geometry.setAttribute('aPick', new THREE.InstancedBufferAttribute(new Float32Array(4 * room), 4));
    geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(4 * room), 4));
    const mesh = new THREE.InstancedMesh(geometry, material, room);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    meshes.push(mesh);
    group.add(mesh);
  }
  return {
    group,
    add(pieces) {
      const touched = new Set<THREE.InstancedMesh>();
      for (const p of pieces) {
        const mesh = meshes[p.kind];
        if (!mesh || mesh.count >= mesh.instanceMatrix.count) continue;
        const k = mesh.count++, pick = mesh.geometry.getAttribute('aPick') as THREE.InstancedBufferAttribute, tint = mesh.geometry.getAttribute('aTint') as THREE.InstancedBufferAttribute;
        mesh.setMatrixAt(k, p.matrix);
        pick.setXYZW(k, p.u, p.v, p.soot, 1);
        tint.setXYZW(k, p.tint[0]!, p.tint[1]!, p.tint[2]!, 1);
        touched.add(mesh);
      }
      for (const mesh of touched) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.geometry.getAttribute('aPick').needsUpdate = true;
        mesh.geometry.getAttribute('aTint').needsUpdate = true;
      }
    },
    reset() { for (const mesh of meshes) mesh.count = 0; },
  };
}

/** The pool's material: each piece's place on the sheet (a little of its own uvs for its grain), its tint where the
 * sheet allows it, its soot, and soot's patches in the world. */
function poolMaterial(albedo: THREE.Texture): THREE.Material {
  const pick = attribute<'vec4'>('aPick', 'vec4'), tint = attribute<'vec4'>('aTint', 'vec4').xyz, px = texture(albedo, pick.xy.add(uv().sub(0.5).mul(0.02)));
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  material.colorNode = px.rgb.mul(mix(vec3(1, 1, 1), tint, px.a)).mul(pick.z).mul(mx_noise_float(positionWorld.div(3.5)).mul(0.25).add(0.85).clamp(0.55, 1)).mul(float(0.92));
  return material;
}
