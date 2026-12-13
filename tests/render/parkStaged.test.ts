/**
 * A staged house's pieces parked while they stand still (src/render/destruction/stagedDamage.ts; in the strike video
 * game): once a stage's clip is done, a piece is drawn as still meshes at its held pose, its skinned meshes hidden and
 * its bones out of three's walks, and skinned again when its stage changes or it falls.
 *
 * @module
 */
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { boneClip } from '../../src/render/destruction/boneClip';
import { firesOf, poseStaged, unparkStaged } from '../../src/render/destruction/stagedDamage';
import type { FirePoint } from '../../src/render/units/houseFlames';
import type { Down } from '../../src/render/destruction/collapseShared';

/** A staged building of one one-bone piece: damaged lifts its bone 5 m over 1 s, burning on to 8 m over 1 s. */
function building() {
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
  const track = (from: number, to: number) => new THREE.VectorKeyframeTrack('b0.position', [0, 1], [0, from, 0, 0, to, 0]);
  const damaged = boneClip(root, new THREE.AnimationClip('damaged', 1, [track(0, 5)]));
  const burning = boneClip(root, new THREE.AnimationClip('burning', 1, [track(5, 8)]));
  const down: Down = { group: new THREE.Group(), burst: null, t: Infinity, shown: -1, staged: { tD: 0, tB: null, hit: null, isFallen: false },
    pieces: [{ clip: damaged, duration: 1, x: 0, y: 0, z: 0, r: 1, delay: 0, shown: -1, root, stages: { damaged, burning, posed: '', posedMs: -1 } }] };
  down.group.add(root);
  return { down, root, mesh, bone };
}

/** The still meshes standing in `root` (its parked piece's). */
const stillOf = (root: THREE.Object3D) => root.children.filter(o => (o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.Mesh[];

test('a staged piece is parked at its held pose once its clip is done, one a frame', () => {
  const { down, root, mesh, bone } = building();
  const can = { park: 1 };
  // Its clip playing: skinned, never parked.
  poseStaged(down, 0.5, can);
  expect(mesh.visible).toBe(true);
  expect(stillOf(root)).toHaveLength(0);
  // Its clip done: posed at its end in this frame, parked in the next that has a park to spare.
  poseStaged(down, 1.2, can);
  expect(stillOf(root)).toHaveLength(0);
  poseStaged(down, 1.3, { park: 0 });
  expect(stillOf(root)).toHaveLength(0);
  poseStaged(down, 1.4, can);
  expect(can.park).toBe(0);
  const [still] = stillOf(root);
  expect(still).toBeDefined();
  still!.geometry.computeBoundingBox();
  expect(still!.geometry.boundingBox!.max.y).toBeCloseTo(5.5);
  expect(mesh.visible).toBe(false);
  // (Its bones taken out of the scene graph, out of every walk.)
  expect(bone.parent).toBeNull();
  // Held on: parked once only.
  poseStaged(down, 5, { park: 1 });
  expect(stillOf(root)).toHaveLength(1);
});

test('a parked piece is skinned again when its stage changes or its house falls', () => {
  const { down, root, mesh, bone } = building();
  poseStaged(down, 1.2, { park: 1 });
  poseStaged(down, 1.3, { park: 1 });
  expect(stillOf(root)).toHaveLength(1);
  // Burning: skinned again and posed in its new clip.
  down.staged!.tB = 2;
  poseStaged(down, 2.5, { park: 1 });
  expect(stillOf(root)).toHaveLength(0);
  expect(mesh.visible).toBe(true);
  // (Its bones back where they were.)
  expect(bone.parent).toBe(root);
  expect(bone.position.y).toBeCloseTo(6.5);
  // Parked again once burning is done, then its fall: skinned again.
  poseStaged(down, 3.2, { park: 1 });
  poseStaged(down, 3.3, { park: 1 });
  expect(stillOf(root)).toHaveLength(1);
  unparkStaged(down);
  expect(stillOf(root)).toHaveLength(0);
  expect(mesh.visible).toBe(true);
});

test("a staged house's fire points follow its pose, worked out again only when it changes", () => {
  // (Its smouldering opening on the piece's bone: lifted with it as the damaged clip plays, held once it is done.)
  const { down, bone } = building(), fire = new THREE.Object3D();
  fire.name = 'fire_2';
  bone.add(fire);
  down.pieces[0]!.fires = [fire];
  const firesAt = (time: number) => { poseStaged(down, time, { park: 0 }); const out: FirePoint[] = []; firesOf(down, time, out); return out.map(f => +f.y.toFixed(3)); };
  expect(firesAt(0.5)).toEqual([2.5]);
  expect(firesAt(0.7)).toEqual([3.5]);
  expect(firesAt(1.2)).toEqual([5]);
  // (Held: the same place, from the last working out.)
  bone.position.y = 99; bone.updateMatrixWorld(true);
  expect(firesAt(1.6)).toEqual([5]);
  // Burning: posed in its new clip, the place worked out again.
  down.staged!.tB = 2;
  expect(firesAt(2.5)).toEqual([6.5]);
});
