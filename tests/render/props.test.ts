/**
 * The video game's tests: the props drawn and wrecked (src/render/props/props.ts).
 *
 * @module
 */
import * as THREE from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import type { PropPlace } from '../../src/render/props/propPlacement';

// A video game's props wrecked where bursts land (src/render/props/props.ts): a prop within a burst's reach shows its
// wreck from the burst's time, the rest stay whole, and a scrub back stands it whole again; every prop on a kit's
// material is one merged mesh, its index made of the shown parts' runs.

/** A kit as the loader gives it: `bale_round` (1.5 m tall) and its wreck (0.4 m tall), one box mesh each, on the kit's
 * one material. */
function fakeKit() {
  const root = new THREE.Group(), material = new THREE.MeshStandardMaterial({ name: 'farm' });
  for (const [name, high] of [['bale_round', 1.5], ['bale_round_wrecked', 0.4]] as const) {
    const node = new THREE.Group();
    node.name = name;
    node.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, high, 1.5).translate(0, high / 2, 0), material));
    root.add(node);
  }
  return { scene: root, animations: [] };
}

vi.mock('../../src/render/core/ktx2', () => ({ createGltfLoader: () => ({ loadAsync: async () => fakeKit() }) }));

/** The tallest drawn vertex over the ground near x (m), of the merged mesh `mesh`: what stands there. */
function standingAt(mesh: THREE.Mesh, x: number): number {
  const g = mesh.geometry, index = g.getIndex()!, pos = g.getAttribute('position'), end = g.drawRange.start + Math.min(g.drawRange.count, index.count);
  let most = -Infinity;
  for (let i = g.drawRange.start; i < end; i++) { const v = index.getX(i); if (Math.abs(pos.getX(v) - x) < 2) most = Math.max(most, pos.getY(v) - 300); }
  return most;
}

test('a prop within a burst\'s reach shows its wreck from the burst\'s time; a scrub back stands it whole', async () => {
  const { createProps } = await import('../../src/render/props/props');
  const places: PropPlace[] = [{ kit: 'farm', piece: 'bale_round', x: 0, y: 0, turn: 0 }, { kit: 'farm', piece: 'bale_round', x: 100, y: 0, turn: 0 }];
  const p = createProps(places, 'packed/props', () => 300);
  await p.ready;
  // (Both bales, whole and wrecked, on the kit's one material: one mesh, one draw.)
  expect(p.group.children.length).toBe(1);
  const mesh = p.group.children[0] as THREE.Mesh;
  // (A burst of 20 m at (10, 0) at t 5: the first bale within its reach, the second far beyond.)
  const bursts = [{ x: 10, y: 0, z: 300, t: 5, radius: 20 }];
  p.update(bursts, 4);
  expect(standingAt(mesh, 0)).toBeCloseTo(1.5);
  expect(standingAt(mesh, 100)).toBeCloseTo(1.5);
  p.update(bursts, 6);
  // (The first bale's wreck where it stood, on the ground; the second whole.)
  expect(standingAt(mesh, 0)).toBeCloseTo(0.4);
  expect(standingAt(mesh, 100)).toBeCloseTo(1.5);
  expect(p.wrecked()).toBe(1);
  p.update(bursts, 2);
  expect(standingAt(mesh, 0)).toBeCloseTo(1.5);
  expect(p.wrecked()).toBe(0);
});

test('draws each prop once: its whole or its wreck, never both, never neither', async () => {
  const { createProps } = await import('../../src/render/props/props');
  const places: PropPlace[] = [0, 1, 2, 3].map(k => ({ kit: 'farm', piece: 'bale_round', x: k * 50, y: 0, turn: 0 }));
  const p = createProps(places, 'packed/props', () => 300);
  await p.ready;
  const mesh = p.group.children[0] as THREE.Mesh;
  // (A box: 12 triangles, 36 indices; four props, one part each.)
  p.update([], 0);
  expect(mesh.geometry.drawRange.count).toBe(4 * 36);
  p.update([{ x: 50, y: 0, z: 300, t: 1, radius: 10 }, { x: 150, y: 0, z: 300, t: 1, radius: 10 }], 2);
  expect(mesh.geometry.drawRange.count).toBe(4 * 36);
  expect(p.wrecked()).toBe(2);
});
