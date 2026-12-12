/**
 * The video game's tests: the props' plan (src/render/props/propPlan.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import type { PropPlace } from '../../src/render/props/propPlacement';

// A video game's props wrecked where bursts land (src/render/props/props.ts): a prop within a burst's reach shows its
// wreck from the burst's time, the rest stay whole, and a scrub back stands it whole again.

/** A kit as the loader gives it: `bale_round` and its wreck, one box mesh each. */
function fakeKit() {
  const root = new THREE.Group();
  for (const name of ['bale_round', 'bale_round_wrecked']) {
    const node = new THREE.Group();
    node.name = name;
    node.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.5, 1.5), new THREE.MeshStandardMaterial()));
    root.add(node);
  }
  return { scene: root, animations: [] };
}

vi.mock('../../src/render/core/ktx2', () => ({ createGltfLoader: () => ({ loadAsync: async () => fakeKit() }) }));

test('a prop within a burst\'s reach shows its wreck from the burst\'s time; a scrub back stands it whole', async () => {
  const { createProps } = await import('../../src/render/props/props');
  const places: PropPlace[] = [{ kit: 'farm', piece: 'bale_round', x: 0, y: 0, turn: 0 }, { kit: 'farm', piece: 'bale_round', x: 100, y: 0, turn: 0 }];
  const p = createProps(places, { farm: 'farm_kit.glb', village: 'village_kit.glb', garden: 'garden_kit.glb', border: 'border_kit.glb' }, () => 300);
  await p.ready;
  // (One batch a material: the bale's, then its wreck's; a batch's count its instances shown.)
  const batches = p.group.children as THREE.BatchedMesh[], shownIn = (b: THREE.BatchedMesh) => Array.from({ length: b.instanceCount }, (_, id) => b.getVisibleAt(id)).filter(Boolean).length;
  const draws = (name: 'whole' | 'wrecked') => [{ count: shownIn(batches[name === 'whole' ? 0 : 1]!) }];
  // (A burst of 20 m at (10, 0) at t 5: the first bale within its reach, the second far beyond.)
  const bursts = [{ x: 10, y: 0, z: 300, t: 5, radius: 20 }];
  p.update(bursts, 4);
  expect(draws('whole')[0]!.count).toBe(2);
  expect(draws('wrecked')[0]!.count).toBe(0);
  p.update(bursts, 6);
  expect(draws('whole')[0]!.count).toBe(1);
  expect(draws('wrecked')[0]!.count).toBe(1);
  expect(p.wrecked()).toBe(1);
  // (The wreck stands where the bale stood: its matrix the first bale's, on the ground.)
  const m = new THREE.Matrix4(), at = new THREE.Vector3();
  batches[1]!.getMatrixAt(0, m);
  expect(at.setFromMatrixPosition(m).toArray()).toEqual([0, 300, -0]);
  expect(batches).toHaveLength(2);
  p.update(bursts, 2);
  expect(draws('whole')[0]!.count).toBe(2);
  expect(p.wrecked()).toBe(0);
});
