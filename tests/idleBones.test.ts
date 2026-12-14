/**
 * A held skeleton padded with idle bones (collapseBakes.ts padSkeleton) works out only its own bones once it has been
 * worked out once (boneClip.ts holdSkeleton): its bone matrices stay the same as three's whole Skeleton.update gives,
 * the idle ones the identity, through posing, moving the mesh, and posing again.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { holdSkeleton, markPadded, touchSkeleton } from '../src/render/destruction/boneClip';

/** A chain of `n` bones under a skinned mesh, padded with idle bones to `padded`; held when `isHeld`. */
function padded(n: number, padded: number, isHeld: boolean): { mesh: THREE.SkinnedMesh; bones: THREE.Bone[] } {
  const bones = Array.from({ length: n }, (_, i) => { const b = new THREE.Bone(); b.name = `b${i}`; b.position.set(i * 0.5, 1, -i); return b; });
  for (let i = 1; i < n; i++) bones[i - 1]!.add(bones[i]!);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  mesh.add(bones[0]!);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const idle = Array.from({ length: padded - n }, () => new THREE.Bone());
  mesh.skeleton = new THREE.Skeleton([...bones, ...idle], [...mesh.skeleton.boneInverses, ...idle.map(() => new THREE.Matrix4())]);
  markPadded(mesh.skeleton, n);
  if (isHeld) holdSkeleton(mesh);
  return { mesh, bones };
}

/** Both skeletons' bones posed alike for step `k`. */
function poseBoth(a: THREE.Bone[], b: THREE.Bone[], k: number): void {
  for (let i = 0; i < a.length; i++) {
    for (const bone of [a[i]!, b[i]!]) { bone.position.set(i * 0.5 + Math.sin(k + i), 1 + k * 0.1, -i); bone.quaternion.setFromEuler(new THREE.Euler(k * 0.2, i * 0.1, k * i * 0.01)); }
  }
}

describe('a padded, held skeleton', () => {
  it('gives three\'s own bone matrices while working out only its own bones', () => {
    const held = padded(40, 512, true), plain = padded(40, 512, false);
    for (let k = 0; k < 6; k++) {
      poseBoth(held.bones, plain.bones, k);
      if (k === 3) for (const m of [held.mesh, plain.mesh]) m.position.set(5, 0, -2);
      for (const m of [held.mesh, plain.mesh]) m.updateMatrixWorld(true);
      touchSkeleton(held.mesh.skeleton);
      held.mesh.skeleton.update();
      plain.mesh.skeleton.update();
      expect(Array.from(held.mesh.skeleton.boneMatrices!)).toEqual(Array.from(plain.mesh.skeleton.boneMatrices!));
    }
    // (Its idle bones' matrices: the identity, written by the first whole update.)
    const identity = new THREE.Matrix4().toArray();
    expect(Array.from(held.mesh.skeleton.boneMatrices!.slice(511 * 16, 512 * 16))).toEqual(identity);
  });

  it('works out only its own bones after the first update', () => {
    const { mesh } = padded(10, 512, true);
    mesh.skeleton.update();
    const idle = mesh.skeleton.bones[300]!, reads = { n: 0 };
    const own = idle.matrixWorld;
    Object.defineProperty(idle, 'matrixWorld', { get: () => { reads.n++; return own; } });
    touchSkeleton(mesh.skeleton);
    mesh.skeleton.update();
    expect(reads.n).toBe(0);
  });
});
