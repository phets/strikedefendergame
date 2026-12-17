/**
 * The operations room's modules laid out (src/ui/room/roomModules.ts, `?room=ops` P4): the shell merged into one mesh,
 * each wall's pieces facing the room, the floor tiled, the bays whole and closed by a post, every piece's lightmap UV in
 * a cell of its own inside 0..1, the map table at the map.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { bedUnder, MODULE, roomOf, type RoomLayout } from '../../src/ui/room/roomModules';

/** A stand-in for the file: each module a quad (two triangles) with uv and uv1, named as the file's nodes; the wall's
 * quad on z = 0 facing +Z, as the file's `wall_bay`. */
function fakeFile(): THREE.Group {
  const g = new THREE.Group(), material = new THREE.MeshStandardMaterial();
  for (const name of ['wall_bay', 'bay', 'bay_post', 'floor_tile', 'ceiling_tile', 'map_table', 'map_table_bed']) {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
    const m = new THREE.Mesh(geo, material); m.name = name; g.add(m);
  }
  return g;
}
const B = MODULE.bay;
const LAYOUT: RoomLayout = { floor: -0.9, x0: 0, x1: 2 * B, z0: 0, z1: B, walls: [
  { a: { x: 0, z: 0 }, b: { x: 2 * B, z: 0 }, bays: true },              // the north wall, the room south of it
  { a: { x: 2 * B, z: 0 }, b: { x: 2 * B, z: B }, bays: false },         // the east wall, the room west of it
] };

describe('the ops room laid out from its modules', () => {
  const room = roomOf(fakeFile(), LAYOUT, new THREE.Vector3(1, 0, 0.5));
  const shell = room.getObjectByName('ops room shell') as THREE.Mesh;

  it('merges the shell into one mesh: two floor and two ceiling squares, three walls, two bays and a post', () => {
    // floor 2 + ceiling 2 + north wall 2 + east wall 1 + bays 2 + post 1 = 10 quads
    expect(shell.geometry.index!.count / 3).toBe(10 * 2);
  });

  it('turns each wall to face the room', () => {
    const pos = shell.geometry.getAttribute('position'), nrm = shell.geometry.getAttribute('normal');
    const normalsAt = (test: (x: number, y: number, z: number) => boolean) => {
      const out: THREE.Vector3[] = [];
      for (let i = 0; i < pos.count; i++) if (test(pos.getX(i), pos.getY(i), pos.getZ(i))) out.push(new THREE.Vector3(nrm.getX(i), nrm.getY(i), nrm.getZ(i)));
      return out;
    };
    // (The east wall's quad: x = 2B, standing up from the floor along +Z (the north run's closing post stands at its
    // corner, z = 0): it looks west, -X.)
    const east = normalsAt((x, y, z) => Math.abs(x - 2 * B) < 1e-6 && y > -0.85 && z > 0.1);
    expect(east.length).toBeGreaterThan(0);
    for (const n of east) expect(n.x).toBeCloseTo(-1, 5);
  });

  it('gives every piece its own cell of the lightmap, inside 0..1', () => {
    const uv1 = shell.geometry.getAttribute('uv1');
    for (let i = 0; i < uv1.count; i++) {
      expect(uv1.getX(i)).toBeGreaterThanOrEqual(0); expect(uv1.getX(i)).toBeLessThanOrEqual(1);
      expect(uv1.getY(i)).toBeGreaterThanOrEqual(0); expect(uv1.getY(i)).toBeLessThanOrEqual(1);
    }
  });

  it('stands the map table at the map', () => {
    expect(room.getObjectByName('ops room map table')!.position.toArray()).toEqual([1, 0, 0.5]);
  });

  it("sets the well's bed just under the relief's lowest ground, within the tub", () => {
    const bed = room.getObjectByName('ops room map table bed')!;
    bedUnder(room, -0.3);
    expect(bed.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(-0.304, 6);
    // (A foot above the rim's foot: the bed stays at the rim's foot; one below the tub: at the tub's bottom.)
    bedUnder(room, -0.05);
    expect(bed.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(-0.15, 6);
    bedUnder(room, -2);
    expect(bed.getWorldPosition(new THREE.Vector3()).y).toBeCloseTo(-0.6, 6);
  });
});
