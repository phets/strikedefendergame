/**
 * A model's still parts merged (src/render/units/mergeStill.ts), in the strike video game: the parts that never move
 * become one mesh per material, where they stood; what is kept stays as it is.
 *
 * @module
 */

import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { mergeStill } from '../src/render/units/mergeStill';

/** A level of three boxes of one paint (one turned and moved under a group), a store of the same paint, and a glass. */
function level() {
  const paint = new THREE.MeshStandardMaterial(), glass = new THREE.MeshStandardMaterial({ transparent: true });
  const l = new THREE.Group(), arm = new THREE.Group();
  l.name = 'near';
  const a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paint), b = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), paint), c = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 1), paint);
  b.position.set(3, 0, 0);
  arm.position.set(0, 4, 0); arm.rotation.z = Math.PI / 2; arm.add(c);
  const store = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), paint);
  store.userData.weapon = 'mk82';
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), glass);
  l.add(a, b, arm, store, canopy);
  return { l, store, canopy };
}

describe('mergeStill', () => {
  it('makes the still parts of one paint one mesh, where they stood', () => {
    const { l, store, canopy } = level();
    const before = new THREE.Box3().setFromObject(l);
    expect(mergeStill(l, o => !!(o.userData as { weapon?: string }).weapon)).toBe(2);
    const meshes: THREE.Mesh[] = [];
    l.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    expect(meshes).toHaveLength(3);
    expect(meshes).toContain(store);
    expect(meshes).toContain(canopy);
    const after = new THREE.Box3().setFromObject(l);
    expect(after.min.toArray().map(v => +v.toFixed(5))).toEqual(before.min.toArray().map(v => +v.toFixed(5)));
    expect(after.max.toArray().map(v => +v.toFixed(5))).toEqual(before.max.toArray().map(v => +v.toFixed(5)));
  });
  it('keeps a mirrored part as it is', () => {
    const { l } = level();
    const mirrored = l.children[1]!;
    mirrored.scale.x = -1;
    mergeStill(l, () => false);
    expect(mirrored.parent).toBe(l);
  });
});
