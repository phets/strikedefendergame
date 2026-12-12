/**
 * The houses' collapse bakes read as they stand (in the strike video game; assets/destruction/house-collapse): each
 * archetype's size from its real file, meshopt and quantised as packed, against 3D Models' table (README.md), so the
 * plan never cuts a building by a bake read in quantised units.
 *
 * @module
 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bakeSizeOf, prepareFrom, SKELETON } from '../../src/render/destruction/collapseBakes';

/** Each archetype's footprint as its README gives it, m (length × depth over all). */
const TABLE = { house1: [10, 8], house2: [12, 10], house3: [14, 10], houseL: [12, 13], barn: [24, 14], garage: [7, 5], shed: [4, 3] } as const;

test.each(Object.entries(TABLE))('%s stands at its own size', async (name, [length, depth]) => {
  await MeshoptDecoder.ready;
  const bytes = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/collapse_a.glb`);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const size = bakeSizeOf(gltf.scene);
  // (Within the eaves' and verges' overhang, about a metre a side.)
  expect(size.length).toBeGreaterThan(length - 0.5);
  expect(size.length).toBeLessThan(length + 2.5);
  expect(size.depth).toBeGreaterThan(depth - 0.5);
  expect(size.depth).toBeLessThan(depth + 2.5);
  expect(size.height).toBeGreaterThan(2);
});

test("a bake's own strips found from its faces: house2's plaster and half-timber walls under a clay roof, the barn's boards", async () => {
  const { houseUvs } = await import('../../src/render/destruction/collapseBakes');
  const { bandsOf } = await import('../../src/render/destruction/collapsePaint');
  const trim = JSON.parse(readFileSync('assets/houses/trim.json', 'utf8')) as { strips: { name: string; v0: number; v1: number }[] };
  const band = (name: string) => { const s = trim.strips.find(q => q.name === name)!; return [s.v0, s.v1]; };
  await MeshoptDecoder.ready;
  const read = async (name: string) => { const b = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/collapse_a.glb`); return (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene; };
  const house2 = bandsOf(trim as never, houseUvs(await read('house2'))), barn = bandsOf(trim as never, houseUvs(await read('barn')));
  expect([house2.wallA, house2.wallB].map(String).sort()).toEqual([band('wall_halftimber'), band('wall_plaster')].map(String).sort());
  expect(house2.roof).toEqual(band('roof_clay'));
  expect(barn.wallA).toEqual(band('wall_barn_boards'));
});

test("the lean sampler poses a real bake as three's mixer does", async () => {
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const { boneClip, pose } = await import('../../src/render/destruction/boneClip');
  await MeshoptDecoder.ready;
  const b = readFileSync('assets/destruction/house-collapse/archetypes/house2/collapse_b.glb');
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  const clip = gltf.animations[0]!, a = clone(gltf.scene), c = clone(gltf.scene), mixer = new THREE.AnimationMixer(a), action = mixer.clipAction(clip), lean = boneClip(c, clip);
  action.play();
  for (const t of [0.4, 1.33, 2.9, 4.7]) {
    action.time = t;
    mixer.update(0);
    pose(lean, t);
    const bones: [THREE.Object3D, THREE.Object3D][] = [];
    a.traverse(o => { if ((o as THREE.Bone).isBone) bones.push([o, c.getObjectByName(o.name)!]); });
    for (const [x, y] of bones.slice(0, 40)) {
      expect(x.position.distanceTo(y.position)).toBeLessThan(1e-4);
      // (Within half a degree: the mixer and the sampler slerp the quantised keys a little differently.)
      expect(Math.abs(x.quaternion.dot(y.quaternion))).toBeGreaterThan(1 - 2e-5);
    }
  }
});

test('every bake and staged bake fits the bone count they are all padded to (one skinned shader for all)', () => {
  for (const name of Object.keys(TABLE)) {
    for (const file of ['collapse_a', 'collapse_b', 'collapse_c', 'staged_f', 'staged_b', 'staged_l', 'staged_r']) {
      const bytes = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/${file}.glb`), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as { skins?: { joints: number[] }[] };
      for (const skin of json.skins ?? []) expect(skin.joints.length, `${name}/${file}`).toBeLessThanOrEqual(SKELETON.bones);
    }
  }
});

test('pads every skeleton with one shared idle bone, in no scene, its slots the identity', () => {
  // (A bone of its own each was some 0.8 GB of garbage in EAST QUARTER's 300 s: the 3070's 100 to 150 ms GC frames.)
  const bone = new THREE.Bone(), geometry = new THREE.BoxGeometry();
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(4 * geometry.getAttribute('position').count), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(4 * geometry.getAttribute('position').count).fill(0.25), 4));
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial()), scene = new THREE.Group();
  mesh.add(bone); mesh.bind(new THREE.Skeleton([bone])); scene.add(mesh);
  bone.name = 'b0';
  const bake = { scene, animations: [new THREE.AnimationClip('collapse', 1, [new THREE.VectorKeyframeTrack('b0.position', [0, 1], [0, 0, 0, 0, 1, 0])])] } as never;
  const mat = new THREE.MeshStandardNodeMaterial(), look = { core: mat, inside: mat, house: mat } as never;
  const skinnedOf = (root: THREE.Object3D) => { let m: THREE.SkinnedMesh | undefined; root.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) m = o as THREE.SkinnedMesh; }); return m!; };
  const a = skinnedOf(prepareFrom(bake, 8, look).root), b = skinnedOf(prepareFrom(bake, 8, look).root);
  expect(a.skeleton.bones).toHaveLength(8);
  expect(a.skeleton.bones[0]).not.toBe(b.skeleton.bones[0]);
  expect(new Set([...a.skeleton.bones.slice(1), ...b.skeleton.bones.slice(1)]).size).toBe(1);
  expect(a.skeleton.bones[1]!.parent).toBeNull();
  a.skeleton.bones[0]!.position.set(3, 0, 0); a.updateMatrixWorld(true); a.skeleton.update();
  expect(Array.from(a.skeleton.boneMatrices!.slice(16, 32))).toEqual(new THREE.Matrix4().toArray());
  expect(a.skeleton.boneMatrices![12]).toBeCloseTo(3);
});
