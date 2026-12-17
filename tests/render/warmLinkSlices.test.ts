/**
 * The try-out link's warm-up in the start's slices (in the strike video game; src/render/core/warmUp.ts warmInSlices'
 * `isStart`, used by lookView.ts warmLink): a page opened straight on a battle is not "starting" (src/game/startup.ts),
 * yet its loading screen stands over nothing else, so its slices are the start's: four meshes first, then doubling,
 * no slice waiting for the last slices' pipelines (they are all waited for at the end).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { afterEach, expect, test, vi } from 'vitest';
import { warmInSlices } from '../../src/render/core/warmUp';

afterEach(() => { vi.unstubAllGlobals(); });

/** A scene of `n` boxes, and a draw that notes how many are shown, each slice's pipelines left waiting until `release`. */
function setUp(n: number) {
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  const meshes = Array.from({ length: n }, () => new THREE.Mesh(box, material));
  scene.add(...meshes);
  const shown: number[] = [], waiting: (() => void)[] = [];
  const draw = () => {
    shown.push(meshes.filter(m => m.visible).length);
    return Promise.resolve({ wait: new Promise<void>(done => { waiting.push(done); }) });
  };
  return { scene, meshes, shown, waiting, draw };
}

test('isStart: the start\'s slices, four first, none waiting for the pipelines before the end', async () => {
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
  const { scene, meshes, shown, waiting, draw } = setUp(80);
  const warm = warmInSlices(scene, draw, undefined, undefined, { isStart: true });
  // (Every slice drawn though none of their pipelines is back: SPREAD would stop at its 4 in flight.)
  await vi.waitFor(() => { expect(shown.reduce((a, b) => a + b, 0)).toBe(80); });
  expect(shown[0]).toBe(4);
  expect(shown.length).toBeGreaterThan(4);
  for (const done of waiting) done();
  expect(await warm).toEqual({ frames: shown.length, meshes: 80 });
  expect(meshes.every(m => m.visible)).toBe(true);
});

test('without it, a page not starting spreads the warm-up: one mesh first', async () => {
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
  const { scene, shown, waiting, draw } = setUp(3);
  const warm = warmInSlices(scene, draw);
  await vi.waitFor(() => { expect(shown.length).toBeGreaterThan(0); });
  expect(shown[0]).toBe(1);
  const release = setInterval(() => { for (const done of waiting.splice(0)) done(); }, 1);
  await warm;
  clearInterval(release);
});
