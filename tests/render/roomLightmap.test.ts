/**
 * The operations room's baked bounce (src/ui/room/roomLightmap.ts, roomBakeScene.ts, `?room=ops` P6): each lightmapped
 * mesh's UV2 moved into its region of the one lightmap (on a copy of its geometry, the file's own left alone), a mesh
 * without a region left out; and the bake's export reading it back out of the region, so baking again lands in the
 * same place.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import bake from '../../assets/room/ops-room-bounce.json';
import { layLightmap } from '../../src/ui/room/roomLightmap';
import { bakeSceneOf } from '../../src/ui/room/roomBakeScene';

/** A quad named `name` with its UV2 over 0..1. */
function quad(name: string): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('uv1', g.getAttribute('uv').clone());
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); m.name = name;
  return m;
}

describe('the ops room lightmap', () => {
  const room = new THREE.Group(), shell = quad('ops room shell'), other = quad('a grey box'), file = shell.geometry;
  room.add(shell, other);
  const baked = layLightmap(room);
  const r = bake.regions['ops room shell'];

  it('covers the meshes with a region and leaves the rest', () => {
    expect(baked.has(shell)).toBe(true);
    expect(baked.has(other)).toBe(false);
  });
  it('moves a mesh\'s UV2 into its region, on a copy of its geometry', () => {
    const uv1 = shell.geometry.getAttribute('uv1');
    for (let i = 0; i < uv1.count; i++) {
      expect(uv1.getX(i)).toBeGreaterThanOrEqual(r[0]! - 1e-6); expect(uv1.getX(i)).toBeLessThanOrEqual(r[0]! + r[2]! + 1e-6);
      expect(uv1.getY(i)).toBeGreaterThanOrEqual(r[1]! - 1e-6); expect(uv1.getY(i)).toBeLessThanOrEqual(r[1]! + r[3]! + 1e-6);
    }
    expect(shell.geometry).not.toBe(file);
    expect(file.getAttribute('uv1').getX(1)).toBe(1);
  });
  it('is read back out of its region by the bake\'s export', () => {
    const relief = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1));
    const scene = bakeSceneOf(room, relief), m = scene.meshes.find(x => x.name === 'ops room shell')!;
    const want = file.getAttribute('uv1');
    for (let i = 0; i < want.count; i++) {
      expect(m.uv1![i * 2]).toBeCloseTo(want.getX(i), 5); expect(m.uv1![i * 2 + 1]).toBeCloseTo(want.getY(i), 5);
    }
    expect(scene.emitters.map(e => e.channel)).toEqual([2]);
  });
});
