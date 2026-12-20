/**
 * The stand-in's arrowhead shadow under the aircraft (a video game's picture; src/render/standin/aircraft.ts): drawn
 * only where the arrowhead stands in for a missing model. Under an aircraft drawn by its model it is folded to nothing
 * (it read as a big dark triangle trailing every aircraft and helicopter, the owner, 2026-12-20); the drop line stays.
 *
 * @module
 */
import { expect, test } from 'vitest';
import * as THREE from 'three/webgpu';
import { createAircraftLayer } from '../../src/render/standin/aircraft';
import type { AircraftPose } from '../../src/contract/snapshot';

/** The layer's three instanced meshes, in the order it adds them: the arrowheads, the drop lines, the shadows. */
function layerMeshes(scene: THREE.Scene) {
  const [planes, drops, shadows] = scene.children as THREE.InstancedMesh[];
  return { planes: planes!, drops: drops!, shadows: shadows! };
}

/** How wide an instance is drawn across the ground (its matrix's x and z columns' longer length; the arrowhead is
 * flat in that plane). */
function scaleOf(mesh: THREE.InstancedMesh, k: number): number {
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(k, m);
  const e = m.elements;
  return Math.max(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[8]!, e[9]!, e[10]!));
}

test('an aircraft drawn by its model has no arrowhead shadow, one without a model keeps it', () => {
  const scene = new THREE.Scene(), layer = createAircraftLayer(scene, 1, true);
  const pose = (id: string, x: number) => ({ id, x, y: 0, z: 300, ground: 100, heading: 0, health: 1 }) as unknown as AircraftPose;
  layer.update([pose('modelled', 0), pose('missing', 500)], () => 1, () => 100, a => a.id === 'modelled');
  const { planes, drops, shadows } = layerMeshes(scene);
  expect(shadows.count).toBe(2);
  expect(scaleOf(shadows, 0)).toBe(0);
  expect(scaleOf(planes, 0)).toBe(0);
  expect(scaleOf(shadows, 1)).toBeGreaterThan(0);
  expect(scaleOf(planes, 1)).toBeGreaterThan(0);
  // (The drop line, the height cue, kept for both.)
  expect(scaleOf(drops, 0)).toBeGreaterThan(0);
  expect(scaleOf(drops, 1)).toBeGreaterThan(0);
  layer.dispose();
});

test('no helper of the stand-in casts a shadow into the sun', () => {
  const scene = new THREE.Scene();
  createAircraftLayer(scene, 1, true);
  expect(scene.children.every(o => !o.castShadow)).toBe(true);
});
