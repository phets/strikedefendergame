/**
 * The large geometry buffers sent ahead (in the strike video game; src/render/core/warmUp.ts attributesInSlices): each
 * index and attribute of a mesh 1 MB or more sent once, an index as an index, the small ones and an instanced mesh's
 * own instances left to the draw.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { expect, test } from 'vitest';
import { attributesInSlices } from '../../src/render/core/warmUp';

test('the large buffers are sent once each, the index as an index, the rest left to the draw', async () => {
  const sent: [string, number][] = [];
  const renderer = { _attributes: { update: (a: THREE.BufferAttribute, type: number) => { sent.push([a.name, type]); } } } as unknown as THREE.WebGPURenderer;
  const big = new THREE.BufferGeometry(), n = 100000;
  big.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  big.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  big.setIndex(new THREE.BufferAttribute(new Uint32Array(n * 3), 1));
  big.getAttribute('position').name = 'position'; big.getAttribute('uv').name = 'uv'; big.index!.name = 'index';
  const small = new THREE.BufferGeometry();
  small.setAttribute('position', new THREE.BufferAttribute(new Float32Array(30), 3));
  const trees = new THREE.InstancedMesh(small, new THREE.MeshBasicMaterial(), 100000);
  trees.instanceMatrix.name = 'instances';
  const root = new THREE.Group();
  // (One geometry under two meshes: sent once.)
  root.add(new THREE.Mesh(big), new THREE.Mesh(big), new THREE.Mesh(small), trees);
  const r = await attributesInSlices(renderer, [root]);
  // (The uv, 0.8 MB, left to the draw.)
  expect(sent.sort()).toEqual([['index', 2], ['position', 1]]);
  expect(r.sent).toBe(2);
});
