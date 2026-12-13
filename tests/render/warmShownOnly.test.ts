/**
 * A warm-up behind another screen of only part of a scene (in the strike video game; src/render/core/warmUp.ts
 * warmShown's `only`, used for the staged collapses' bakes behind the table, lookView.ts warmLater): every mesh under the
 * part drawn, no other mesh of the scene, and the scene put back as it was after each slice.
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { afterEach, expect, test, vi } from 'vitest';
import { warmShown } from '../../src/render/core/warmUp';

afterEach(() => { vi.unstubAllGlobals(); });

test('only the meshes under the part are drawn, the rest hidden for its slices, all put back', async () => {
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0));
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  const world = new THREE.Mesh(box, material), hiddenWorld = new THREE.Mesh(box, material);
  hiddenWorld.visible = false;
  const part = new THREE.Group(), a = new THREE.Mesh(box, material), b = new THREE.Mesh(box, material);
  part.add(a, b);
  part.visible = false;
  scene.add(world, hiddenWorld, part);
  const drawn = new Set<THREE.Object3D>();
  let entered = 0, left = 0;
  const r = await warmShown(scene, () => {
    for (const m of [world, hiddenWorld, a, b]) {
      let shown = true;
      for (let o: THREE.Object3D | null = m; o; o = o.parent) shown &&= o.visible;
      if (shown) drawn.add(m);
    }
    return Promise.resolve();
  }, new AbortController().signal, { enter: () => { entered++; }, leave: () => { left++; } }, { only: part });
  expect([...drawn].sort((x, y) => x.id - y.id)).toEqual([a, b]);
  expect(r.meshes).toBe(2);
  expect(entered).toBe(left);
  expect([world.visible, hiddenWorld.visible, part.visible]).toEqual([true, false, false]);
});
