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
