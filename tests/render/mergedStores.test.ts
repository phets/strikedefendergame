/**
 * An aircraft's stores merged into one mesh and hidden by a mask (a video game's aircraft, src/render/units/
 * mergedStores.ts): dropping store k hides exactly k; a reset shows them all; a level's still parts and stores join
 * into one mesh per material, each vertex knowing its store, with what moves, the flash and the glass kept apart.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { allShown, isShown, maskOf, mergeLevel, MOST_STORES } from '../../src/render/units/mergedStores';

describe('the stores mask', () => {
  it('drops store k and hides exactly k', () => {
    for (const count of [1, 4, 12, 24]) for (let k = 0; k < count; k++) {
      const mask = maskOf([...Array(count).keys()].filter(i => i !== k));
      for (let j = 0; j < count; j++) expect(isShown(mask, j)).toBe(j !== k);
    }
  });

  it('shows every store again on a reset', () => {
    let mask = maskOf([0, 2, 5]);
    expect(isShown(mask, 1)).toBe(false);
    mask = allShown(24);
    for (let k = 0; k < 24; k++) expect(isShown(mask, k)).toBe(true);
    expect(allShown(MOST_STORES + 4)).toBe(2 ** MOST_STORES - 1);
  });

  it('drops a stick one store at a time, the rest shown', () => {
    const shown = new Set([...Array(24).keys()]);
    for (let k = 0; k < 24; k++) {
      shown.delete(k);
      const mask = maskOf(shown);
      for (let j = 0; j < 24; j++) expect(isShown(mask, j)).toBe(j > k);
    }
  });
});

describe('a level merged', () => {
  /** A small aircraft's level: a fuselage, a rudder, three bombs on a pylon, a rotor with its disc, a canopy and a
   * muzzle flash. */
  const levelOf = () => {
    const skin = new THREE.MeshStandardMaterial({ name: 'jet' }), glass = new THREE.MeshStandardMaterial({ name: 'jet_glass', transparent: true }), flash = new THREE.MeshStandardMaterial({ name: 'jet_muzzle_flash' });
    const box = () => new THREE.BoxGeometry(1, 1, 1);
    const level = new THREE.Group(); level.name = 'near';
    const fuselage = new THREE.Mesh(box(), skin); fuselage.name = 'fuselage'; level.add(fuselage);
    const rudder = new THREE.Mesh(box(), skin); rudder.name = 'rudder'; rudder.position.set(0, 2, -3); fuselage.add(rudder);
    const pylon = new THREE.Mesh(box(), skin); pylon.name = 'pylon'; pylon.position.set(2, -1, 0); fuselage.add(pylon);
    const stores = [0, 1, 2].map(k => { const b = new THREE.Mesh(box(), skin); b.name = `mk82_${k + 1}`; b.userData = { weapon: 'mk82', round: k + 1 }; b.position.set(0, -1, k); pylon.add(b); return b; });
    const rotor = new THREE.Mesh(box(), skin); rotor.name = 'rotor'; rotor.userData = { spin: { axis: 'y' } }; fuselage.add(rotor);
    const disc = new THREE.Mesh(box(), skin); disc.name = 'disc'; disc.userData = { hiddenByDefault: true }; rotor.add(disc);
    const canopy = new THREE.Mesh(box(), glass); canopy.name = 'canopy'; fuselage.add(canopy);
    const muzzle = new THREE.Mesh(box(), flash); muzzle.name = 'flash'; fuselage.add(muzzle);
    return { level, stores, skin };
  };

  it('joins the still parts and the stores into one mesh, each vertex its store', () => {
    const { level, stores, skin } = levelOf();
    const { meshes } = mergeLevel(level, stores, m => m.name.endsWith('muzzle_flash'));
    expect(meshes.length).toBe(1);
    expect(meshes[0]!.material).toBe(skin);
    const idx = meshes[0]!.geometry.getAttribute('storeIndex');
    const counts = new Map<number, number>();
    for (let i = 0; i < idx.count; i++) counts.set(idx.getX(i), (counts.get(idx.getX(i)) ?? 0) + 1);
    // The fuselage, the rudder and the pylon (0); each bomb its own index (1 to 3), a box's 24 vertices each.
    expect([...counts.keys()].sort()).toEqual([0, 1, 2, 3]);
    expect(counts.get(0)).toBe(3 * 24);
    for (const k of [1, 2, 3]) expect(counts.get(k)).toBe(24);
  });

  it('keeps the rotor, its disc, the glass and the flash apart, and every node in place', () => {
    const { level, stores } = levelOf();
    mergeLevel(level, stores, m => m.name.endsWith('muzzle_flash'));
    const meshes: string[] = [];
    level.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o.name); });
    expect(meshes.sort()).toEqual(['canopy', 'disc', 'flash', 'near_merged_jet', 'rotor'].sort());
    for (const name of ['fuselage', 'rudder', 'pylon', 'mk82_1', 'mk82_2', 'mk82_3']) expect(level.getObjectByName(name)).toBeTruthy();
    expect((level.getObjectByName('mk82_2')!.userData as { round: number }).round).toBe(2);
  });

  it('joins parts whose attributes are packed differently (a quantized uv beside a float one)', () => {
    const { level, stores } = levelOf();
    // (One bomb's uv as normalized 16-bit integers, as a packed model's may be.)
    const g = (stores[1] as THREE.Mesh).geometry, uv = g.getAttribute('uv'), q = new Uint16Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) { q[2 * i] = Math.round(uv.getX(i) * 65535); q[2 * i + 1] = Math.round(uv.getY(i) * 65535); }
    g.setAttribute('uv', new THREE.BufferAttribute(q, 2, true));
    const { meshes } = mergeLevel(level, stores, () => false);
    expect(meshes.length).toBe(1);
    expect(meshes[0]!.geometry.getAttribute('uv').array).toBeInstanceOf(Float32Array);
  });

  it('keeps each part where it stood (the merged positions in the level frame)', () => {
    const { level, stores } = levelOf();
    level.updateMatrixWorld(true);
    const at = new THREE.Vector3().setFromMatrixPosition(stores[2]!.matrixWorld);
    const { meshes } = mergeLevel(level, stores, () => false);
    const g = meshes[0]!.geometry, idx = g.getAttribute('storeIndex'), pos = g.getAttribute('position'), mid = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < idx.count; i++) if (idx.getX(i) === 3) { mid.add(new THREE.Vector3().fromBufferAttribute(pos, i)); n++; }
    expect(mid.divideScalar(n).distanceTo(at)).toBeLessThan(1e-5);
  });
});
