/**
 * Still meshes of one material drawn together (in the strike video game; src/render/destruction/stillBatch.ts): the
 * fallen houses' ground covers and heaps copied into one mesh a cell, each mesh's own values on its vertices, hidden
 * where it was; taken away, shown again and its cell made again without it.
 *
 * @module
 */
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { createStillBatch } from '../../src/render/destruction/stillBatch';

/** A triangle at `x`, `z` (its corners 1 m apart) with `aIn` per vertex. */
function tri(x: number, z: number, material: THREE.Material): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
  g.setAttribute('aIn', new THREE.Float32BufferAttribute([1, 2, 3], 1));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.position.set(x, 5, z);
  return m;
}

/** The cells' meshes of `group` holding something (not the warm-up's). */
const cellsOf = (group: THREE.Group) => group.children.filter(o => o.name.endsWith(' cell') && o.visible) as THREE.Mesh[];

test('copies each mesh into its cell, in place, with its own values, and hides it', () => {
  const material = new THREE.MeshBasicNodeMaterial(), root = new THREE.Group(), batch = createStillBatch('test', material, { position: 3, normal: 3, aIn: 1, aTint: 3 }, () => ({ aTint: [0.5, 0.25, 1] }));
  const a = tri(10, 10, material), b = tri(20, 30, material);
  root.add(batch.group, a, b);
  batch.add(a); batch.add(b);
  expect(batch.count()).toBe(0);
  batch.update();
  expect(batch.count()).toBe(2);
  expect(a.visible || b.visible).toBe(false);
  const [cell] = cellsOf(batch.group);
  expect(cellsOf(batch.group)).toHaveLength(1);
  expect(cell!.geometry.drawRange.count).toBe(6);
  // (Its vertices where they stood: the cell's place plus the copy.)
  cell!.updateWorldMatrix(true, false);
  const p = new THREE.Vector3().fromBufferAttribute(cell!.geometry.getAttribute('position'), 1).applyMatrix4(cell!.matrixWorld);
  expect(p.toArray()).toEqual([11, 5, 10]);
  expect(Array.from((cell!.geometry.getAttribute('aIn') as THREE.BufferAttribute).array.slice(0, 6))).toEqual([1, 2, 3, 1, 2, 3]);
  expect(Array.from((cell!.geometry.getAttribute('aTint') as THREE.BufferAttribute).array.slice(0, 3))).toEqual([0.5, 0.25, 1]);
});

test('takes a mesh away: it is shown, and its cell made again from the rest', () => {
  const material = new THREE.MeshBasicNodeMaterial(), root = new THREE.Group(), batch = createStillBatch('test', material, { position: 3, normal: 3, aIn: 1 });
  const a = tri(10, 10, material), b = tri(20, 30, material);
  root.add(batch.group, a, b);
  batch.add(a); batch.add(b); batch.update();
  batch.remove([a]);
  expect(a.visible).toBe(true);
  expect(b.visible).toBe(true);
  expect(batch.holds(b)).toBe(false);
  batch.update();
  expect(batch.holds(b)).toBe(true);
  expect(b.visible).toBe(false);
  expect(cellsOf(batch.group)[0]!.geometry.drawRange.count).toBe(3);
  batch.reset();
  expect(b.visible).toBe(true);
  expect(cellsOf(batch.group)).toHaveLength(0);
});

test('a mesh in a far cell goes to a cell of its own; one gone from the scene before its turn is left', () => {
  const material = new THREE.MeshBasicNodeMaterial(), root = new THREE.Group(), batch = createStillBatch('test', material, { position: 3, normal: 3, aIn: 1 });
  const a = tri(10, 10, material), far = tri(1000, -700, material), gone = tri(12, 12, material);
  root.add(batch.group, a, far);
  for (const m of [a, far, gone]) batch.add(m);
  batch.update();
  expect(cellsOf(batch.group)).toHaveLength(2);
  expect(batch.holds(gone)).toBe(false);
  expect(batch.cells()).toBe(2);
});

test('fills a cell in chunks: a full one kept as it is, the next meshes in a new one', () => {
  // (A cell doubled without end was copied whole into new buffers in one frame: settledBatch.ts's 100 to 280 ms frames.)
  const material = new THREE.MeshBasicNodeMaterial(), root = new THREE.Group(), batch = createStillBatch('test', material, { position: 3, normal: 3, aIn: 1 });
  const big = Array.from({ length: 14 }, () => new THREE.Mesh(new THREE.SphereGeometry(1, 99, 99), material));
  root.add(batch.group, ...big);
  for (const m of big) batch.add(m);
  for (let k = 0; k < 7; k++) batch.update();
  expect(big.every(m => !m.visible)).toBe(true);
  // (A chunk's indices, 3 × 131,072, hold six of these spheres (58,212 indices each): fourteen in three chunks.)
  const per = big[0]!.geometry.getIndex()!.count, fit = Math.floor((3 * 131_072) / per), cells = cellsOf(batch.group);
  expect(cells).toHaveLength(Math.ceil(14 / fit));
  expect(cells.map(c => c.geometry.drawRange.count)).toEqual(cells.map((_, k) => Math.min(fit, 14 - k * fit) * per));
  expect(batch.cells()).toBe(cells.length);
});
