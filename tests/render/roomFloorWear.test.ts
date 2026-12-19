/**
 * The ops room's carpet worn by feet (src/ui/room/roomModules.ts floorWear, the AAA round of 2026-12-19): the floor's
 * vertex colour lifted on the ring round the map table, darker at the walls' foot, untouched away from both.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { MODULE, roomOf, type RoomLayout } from '../../src/ui/room/roomModules';

const B = MODULE.bay;

/** A stand-in for the file: every module with a white vertex colour (as the file's COLOR_0); the floor a flat grid of
 * 0.23 m cells over its square (x and z 0..B, its top at y = 0), the rest one quad. */
function fakeFile(): THREE.Group {
  const g = new THREE.Group(), material = new THREE.MeshStandardMaterial();
  for (const name of ['wall_bay', 'bay', 'bay_post', 'floor_tile', 'ceiling_tile']) {
    const geo = name === 'floor_tile' ? new THREE.PlaneGeometry(B, B, 10, 10).rotateX(-Math.PI / 2).translate(B / 2, 0, B / 2) : new THREE.PlaneGeometry(1, 1);
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 4).fill(1), 4));
    const m = new THREE.Mesh(geo, material); m.name = name; g.add(m);
  }
  return g;
}
const LAYOUT: RoomLayout = { floor: 0, x0: -3 * B, x1: 3 * B, z0: -2 * B, z1: 3 * B, walls: [] };

describe("the ops room's carpet worn by feet", () => {
  const shell = roomOf(fakeFile(), LAYOUT, new THREE.Vector3(0, 0.9, 0)).getObjectByName('ops room shell') as THREE.Mesh;
  const pos = shell.geometry.getAttribute('position'), col = shell.geometry.getAttribute('color');
  /** The floor's red channel at the vertex nearest (x, z). */
  const redAt = (x: number, z: number) => {
    let best = Infinity, red = NaN;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i)) > 1e-6) continue;
      const d = Math.hypot(pos.getX(i) - x, pos.getZ(i) - z);
      if (d < best) { best = d; red = col.getX(i); }
    }
    return red;
  };

  it('lifts the pile on the ring round the map table', () => {
    expect(redAt(1.72, 0)).toBeGreaterThan(1.1);
  });

  it("darkens the carpet at the walls' foot", () => {
    expect(redAt(-3 * B, 4)).toBeLessThan(0.9);
  });

  it('leaves the carpet away from the paths and the walls as it is', () => {
    expect(redAt(-4.6, 5)).toBeCloseTo(1, 2);
  });
});
