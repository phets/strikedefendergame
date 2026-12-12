/**
 * A landmark's fall until it has a collapse of its own (a video game; src/render/destruction/landmarkFall.ts): it sinks
 * out of sight under its dust and leaves a rubble mound on its footprint; no landmark stands once it has fallen.
 *
 * @module
 */
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { FALL, createLandmarkFalls, rubbleMound } from '../../src/render/destruction/landmarkFall';

const square: [number, number][] = [[0, 0], [12, 0], [12, 12], [0, 12]], flat = () => 100;

test('a rubble mound covers its footprint, highest within it, no higher than asked (and its blocks)', () => {
  const geo = rubbleMound(square, 3, flat), pos = geo.getAttribute('position') as THREE.BufferAttribute;
  let top = -Infinity, inside = 0;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), y = -pos.getZ(k), h = pos.getY(k);
    top = Math.max(top, h);
    if (x > 2 && x < 10 && y > 2 && y < 10) { inside++; expect(h).toBeGreaterThan(100.5); }
    if (x < -0.5 || x > 12.5 || y < -0.5 || y > 12.5) expect(h).toBeLessThanOrEqual(100);
  }
  expect(inside).toBeGreaterThan(0);
  expect(top).toBeLessThanOrEqual(100 + 3 * 1.25 + 1e-6);
  expect(geo.index!.count).toBeGreaterThan(0);
});

test('a fallen landmark is gone, its mound up, its dust over', () => {
  const church = new THREE.Mesh(new THREE.BoxGeometry(12, 20, 12), new THREE.MeshBasicMaterial());
  church.position.set(6, 110, -6);
  const falls = createLandmarkFalls([{ name: 'church', object: church, ring: square }], flat);
  expect(falls.fall('church', 0)).toBe(true);
  expect(falls.fall('nothing', 0)).toBe(false);
  expect(falls.update(0.1)).toEqual([]);
  expect(falls.update(1).length).toBeGreaterThan(0);
  falls.update(FALL.s + 0.01);
  expect(church.visible).toBe(false);
  expect(falls.group.children[0]!.position.y).toBeCloseTo(0, 6);
  expect(falls.update(30)).toEqual([]);
});

test('each mound is made with the falls, shown for the warm-up, hidden from the first update, and kept for the next fall', () => {
  // (Made in the fall, seven landmarks falling together built their materials in play: frames of 480 to 510 ms.)
  const at = (x: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(12, 20, 12), new THREE.MeshBasicMaterial()); m.position.set(x + 6, 110, -6); return m; };
  const ring = (x: number): [number, number][] => square.map(([a, b]) => [a + x, b]);
  const falls = createLandmarkFalls([{ name: 'church', object: at(0), ring: ring(0) }, { name: 'tower', object: at(40), ring: ring(40) }], flat);
  const [church, tower] = falls.group.children;
  expect(falls.group.children.length).toBe(2);
  expect(church!.visible && tower!.visible).toBe(true);
  falls.update(0);
  expect(church!.visible || tower!.visible).toBe(false);
  falls.fall('church', 1);
  falls.update(1 + FALL.s + 0.01);
  expect(church!.visible).toBe(true);
  expect(tower!.visible).toBe(false);
  falls.stand();
  expect(church!.visible).toBe(false);
  expect(falls.group.children).toEqual([church, tower]);
  falls.fall('church', 50);
  expect(falls.group.children.length).toBe(2);
  expect(church!.visible).toBe(true);
});

test("ruins and mounds drawn from one texture share one material each, every piece's place its own attribute", () => {
  const map = new THREE.Texture(), stand = (x: number) => {
    const g = new THREE.BoxGeometry(12, 20, 12), m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map }));
    m.position.set(x + 6, 110, -6);
    return m;
  };
  const kit = [0, 1, 2, 3, 4, 5, 6].map(() => new THREE.BoxGeometry(1, 1, 1)), ring = (x: number): [number, number][] => square.map(([a, b]) => [a + x, b]);
  const falls = createLandmarkFalls([{ name: 'church', object: stand(0), ring: ring(0) }, { name: 'chapel', object: stand(40), ring: ring(40) }], flat, kit);
  const materials = new Set<THREE.Material>(), meshes: THREE.Mesh[] = [];
  falls.group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { meshes.push(m); materials.add(m.material as THREE.Material); } });
  expect(meshes.length).toBeGreaterThan(4);
  expect(materials.size).toBe(2);
  for (const m of meshes) expect(m.geometry.getAttribute('aPick') ?? m.geometry.getAttribute('aPlaces')).toBeTruthy();
  for (const m of meshes) if ((m as THREE.InstancedMesh).isInstancedMesh) expect((m.geometry.getAttribute('aPick') as THREE.InstancedBufferAttribute).isInstancedBufferAttribute).toBe(true);
  // (The kit's own geometry left as it was: every ruin's picks are its own.)
  for (const g of kit) expect(g.getAttribute('aPick')).toBeUndefined();
});
