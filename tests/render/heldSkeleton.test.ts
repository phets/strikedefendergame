/**
 * A collapse piece's skeleton held (src/render/destruction/boneClip.ts holdSkeleton; in the strike video game): three
 * works out every bone's matrix of every skinned mesh each frame, posed or not, and a staged house held at its damaged
 * pose paid it for nothing. Held, the work is done only after a pose, a move or a touch, and what is drawn is the same.
 *
 * @module
 */
import { afterEach, expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { boneClip, holdSkeleton, isHeld, pose, touchSkeleton } from '../../src/render/destruction/boneClip';

/** A one-bone skinned piece under `root`, and its fall: the bone rising 5 m over 1 s. */
function piece() {
  const root = new THREE.Group(), bone = new THREE.Bone();
  bone.name = 'b0';
  root.add(bone);
  const geometry = new THREE.BoxGeometry(1, 1, 1), n = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, k) => (k % 4 === 0 ? 1 : 0)), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicNodeMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([bone]));
  const clip = boneClip(root, new THREE.AnimationClip('collapse', 1, [new THREE.VectorKeyframeTrack('b0.position', [0, 1], [0, 0, 0, 0, 5, 0])]));
  return { root, mesh, clip };
}

afterEach(() => { vi.restoreAllMocks(); });

test('a held skeleton is worked out once, then only after a pose, a move or a touch', () => {
  const work = vi.spyOn(THREE.Skeleton.prototype, 'update');
  const { root, mesh, clip } = piece();
  holdSkeleton(mesh);
  expect(isHeld(mesh.skeleton)).toBe(true);
  expect(clip.skeletons).toEqual([mesh.skeleton]);
  // (Its first frame, then frames with nothing changed.)
  mesh.skeleton.update(); mesh.skeleton.update(); mesh.skeleton.update();
  expect(work).toHaveBeenCalledTimes(1);
  // Posed: worked out once at the pose, which is what is drawn.
  pose(clip, 0.5);
  root.updateMatrixWorld(true);
  mesh.skeleton.update(); mesh.skeleton.update();
  expect(work).toHaveBeenCalledTimes(2);
  expect(mesh.skeleton.boneMatrices![13]).toBeCloseTo(2.5);
  // Moved in the world (stood in its place): worked out again.
  root.position.x = 10;
  root.updateMatrixWorld(true);
  mesh.skeleton.update(); mesh.skeleton.update();
  expect(work).toHaveBeenCalledTimes(3);
  expect(mesh.skeleton.boneMatrices![12]).toBeCloseTo(10);
  // Touched (a settle reads it): worked out again.
  touchSkeleton(mesh.skeleton);
  mesh.skeleton.update();
  expect(work).toHaveBeenCalledTimes(4);
});

test('a skeleton not held is worked out every time, as three does', () => {
  const work = vi.spyOn(THREE.Skeleton.prototype, 'update');
  const { mesh } = piece();
  expect(isHeld(mesh.skeleton)).toBe(false);
  mesh.skeleton.update(); mesh.skeleton.update(); mesh.skeleton.update();
  expect(work).toHaveBeenCalledTimes(3);
});
