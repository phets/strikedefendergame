// The houses' collapse bakes read as they stand (in the strike video game; assets/destruction/house-collapse): each
// archetype's size from its real file, meshopt and quantised as packed, against 3D Models' table (README.md), so the
// plan never cuts a building by a bake read in quantised units.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { sizeOf } from '../../src/render/destruction/collapse';

/** Each archetype's footprint as its README gives it, m (length × depth over all). */
const TABLE = { house1: [10, 8], house2: [12, 10], house3: [14, 10], houseL: [12, 13], barn: [24, 14], garage: [7, 5], shed: [4, 3] } as const;

test.each(Object.entries(TABLE))('%s stands at its own size', async (name, [length, depth]) => {
  await MeshoptDecoder.ready;
  const bytes = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/collapse_a.glb`);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  const size = sizeOf(gltf.scene);
  // (Within the eaves' and verges' overhang, about a metre a side.)
  expect(size.length).toBeGreaterThan(length - 0.5);
  expect(size.length).toBeLessThan(length + 2.5);
  expect(size.depth).toBeGreaterThan(depth - 0.5);
  expect(size.depth).toBeLessThan(depth + 2.5);
  expect(size.height).toBeGreaterThan(2);
});

test("a bake's own strips found from its faces: house2's plaster and half-timber walls under a clay roof, the barn's boards", async () => {
  const { houseUvs } = await import('../../src/render/destruction/collapse');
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

test.each(Object.keys(TABLE).flatMap(name => ['a', 'b', 'c'].map(v => [name, v] as const)))('%s %s has a far bake laid out as its own, lighter and the same size', async (name, v) => {
  await MeshoptDecoder.ready;
  const read = async (file: string) => { const b = readFileSync(`assets/destruction/house-collapse/archetypes/${name}/${file}.glb`); return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); };
  const [near, far] = await Promise.all([read(`collapse_${v}`), read(`collapse_${v}_far`)]);
  const skinned = (g: THREE.Object3D) => { const out: THREE.SkinnedMesh[] = []; g.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) out.push(o as THREE.SkinnedMesh); }); return out; };
  const triangles = (g: THREE.Object3D) => skinned(g).reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0);
  const [a, b] = [skinned(near.scene), skinned(far.scene)];
  // (One skinned mesh each, the same materials, one clip named collapse; fewer triangles and no more bones.)
  expect(b.length).toBe(a.length);
  expect(b.map(m => (m.material as THREE.Material).name).sort()).toEqual(a.map(m => (m.material as THREE.Material).name).sort());
  expect(far.animations.map(c => c.name)).toContain('collapse');
  expect(triangles(far.scene)).toBeLessThan(triangles(near.scene) * 0.5);
  expect(b[0]!.skeleton.bones.length).toBeLessThanOrEqual(a[0]!.skeleton.bones.length);
  // (Its pile and footprint the same: its standing size within a few centimetres.)
  const [sa, sb] = [sizeOf(near.scene), sizeOf(far.scene)];
  expect(Math.abs(sa.length - sb.length)).toBeLessThan(0.2);
  expect(Math.abs(sa.depth - sb.depth)).toBeLessThan(0.2);
});
