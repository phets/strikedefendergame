/**
 * One instance of an instanced mesh hidden and put back (a video game's picture; src/render/hideInstance.ts): a hidden
 * house's chimneys and wall-foot pieces fold to nothing and come back as they were.
 *
 * @module
 */
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { hideInstance } from '../../src/render/hideInstance';
import { HIDE_WIDE, hiddenHouses } from '../../src/render/houses/houseMaterial';

test('an instance folds to nothing and comes back as it was', () => {
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2), m = new THREE.Matrix4().makeTranslation(3, 4, 5);
  inst.setMatrixAt(1, m);
  hideInstance(inst, 1, true);
  hideInstance(inst, 1, true);
  const got = new THREE.Matrix4();
  inst.getMatrixAt(1, got);
  expect(got.elements.every(v => v === 0)).toBe(true);
  hideInstance(inst, 1, false);
  inst.getMatrixAt(1, got);
  expect(got.equals(m)).toBe(true);
});

test('the hidden-houses texture has a texel for every house', () => {
  expect(hiddenHouses(10).image.height).toBe(1);
  expect(hiddenHouses(HIDE_WIDE + 1).image.height).toBe(2);
  expect((hiddenHouses(5).image.data as Uint8Array).every(v => v === 0)).toBe(true);
});
