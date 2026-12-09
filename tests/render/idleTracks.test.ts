/**
 * A clip's tracks passed over while their bones already hold what they would set (src/render/destruction/boneClip.ts;
 * in the strike video game): a staged house's damaged clip moves about a quarter of its bones at a time, and the
 * staged houses standing up posed 6,000 to 9,000 tracks a frame. What is posed is the same.
 *
 * @module
 */
import { afterEach, expect, test, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { boneClip, holdSkeleton, pose } from '../../src/render/destruction/boneClip';

/** Two bones under `root` in one skinned mesh: b0 rising 0 → 4 m between 0.5 and 1 s of a 2 s clip, b1 never moving. */
function piece(clipOf = (name: string) => new THREE.AnimationClip(name, 2, [
  new THREE.VectorKeyframeTrack('b0.position', [0, 0.5, 1, 2], [0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 4, 0]),
  new THREE.VectorKeyframeTrack('b1.position', [0, 1, 2], [1, 0, 0, 1, 0, 0, 1, 0, 0]),
])) {
  const root = new THREE.Group(), b0 = new THREE.Bone(), b1 = new THREE.Bone();
  b0.name = 'b0'; b1.name = 'b1';
  root.add(b0, b1);
  const geometry = new THREE.BoxGeometry(1, 1, 1), n = geometry.getAttribute('position').count;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: n * 4 }, (_, k) => (k % 4 === 0 ? 1 : 0)), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicNodeMaterial());
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([b0, b1]));
  holdSkeleton(mesh);
  return { root, mesh, b0, b1, clip: boneClip(root, clipOf('damaged')), other: boneClip(root, clipOf('burning')) };
}

afterEach(() => { vi.restoreAllMocks(); });

test('a track is set only while it moves, or when its bone holds another value', () => {
  const work = vi.spyOn(THREE.Skeleton.prototype, 'update');
  const { mesh, b0, b1, clip } = piece();
  const writes = vi.spyOn(b0.position, 'set'), still = vi.spyOn(b1.position, 'set');
  pose(clip, 0.1); mesh.skeleton.update();
  expect(b1.position.x).toBe(1);
  // Before b0's move and after: each set once; b1, which never moves, once in all.
  pose(clip, 0.3); mesh.skeleton.update();
  expect(writes).toHaveBeenCalledTimes(1);
  expect(work).toHaveBeenCalledTimes(1);
  pose(clip, 0.75); mesh.skeleton.update();
  expect(b0.position.y).toBeCloseTo(2);
  pose(clip, 1.5); pose(clip, 1.9); mesh.skeleton.update();
  expect(b0.position.y).toBe(4);
  expect(writes).toHaveBeenCalledTimes(3);
  expect(still).toHaveBeenCalledTimes(1);
  // Nothing moved: the skeleton is not worked out again.
  expect(work).toHaveBeenCalledTimes(3);
});

test('a bone set by another clip, or by hand, is set again by the next pose', () => {
  const { b0, clip, other } = piece();
  pose(clip, 1.5);
  expect(b0.position.y).toBe(4);
  // Another clip on the same bones: its own start set (0), then this clip's end set again.
  pose(other, 0);
  expect(b0.position.y).toBe(0);
  pose(clip, 1.5);
  expect(b0.position.y).toBe(4);
  // Played back from the start: set again.
  pose(clip, 0);
  expect(b0.position.y).toBe(0);
});
