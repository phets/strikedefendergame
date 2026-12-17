/**
 * The operations room's props placed (src/ui/room/roomProps.ts, `?room=ops` P5): the still props merged into one mesh a
 * material, the kept ones (the screens' fabric, the whiteboard's face) meshes of their own by name, each prop turned
 * and stretched at its spot, every still prop's lightmap UV in a cell of its own inside 0..1.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { propsOf, type PropSpot } from '../../src/ui/room/roomProps';

/** A stand-in for the file: each prop a unit quad from x 0 to 1 (two triangles) with uv and uv1, named as the file's
 * nodes; the fabric on a material of its own. */
function fakeFile(): THREE.Group {
  const g = new THREE.Group(), atlas = new THREE.MeshStandardMaterial(), screen = new THREE.MeshStandardMaterial();
  for (const name of ['bin', 'desk', 'gallery_railing', 'roller_screen_fabric']) {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0);
    geo.setAttribute('uv1', geo.getAttribute('uv').clone());
    const m = new THREE.Mesh(geo, name === 'roller_screen_fabric' ? screen : atlas); m.name = name; g.add(m);
  }
  return g;
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SPOTS: PropSpot[] = [
  { prop: 'bin', at: v(1, 0, 0), yaw: 0 },
  { prop: 'desk', at: v(5, 0, 0), yaw: Math.PI / 2 },
  { prop: 'gallery_railing', at: v(0, 2, 0), yaw: 0, stretch: 3 },
  { prop: 'roller_screen_fabric', at: v(0, 3, 0), yaw: 0, keep: 'ops room left screen fabric' },
  { prop: 'no such prop', at: v(0, 0, 0), yaw: 0 },
];

describe('the ops room props set at their spots', () => {
  const props = propsOf(fakeFile(), SPOTS);
  const still = props.getObjectByName('ops room props (still)') as THREE.Mesh;

  it('merges the still props into one mesh and keeps the fabric apart, skipping a prop the file lacks', () => {
    expect(props.children.length).toBe(2);
    expect(still.geometry.index!.count / 3).toBe(3 * 2);
    expect(props.getObjectByName('ops room left screen fabric')).toBeDefined();
  });

  it('turns and stretches each prop at its spot', () => {
    const box = (test: (x: number, y: number) => boolean) => {
      const pos = still.geometry.getAttribute('position'), b = new THREE.Box3();
      for (let i = 0; i < pos.count; i++) if (test(pos.getX(i), pos.getY(i))) b.expandByPoint(v(pos.getX(i), pos.getY(i), pos.getZ(i)));
      return b;
    };
    // (The desk turned a quarter: its x runs toward -z.)
    const desk = box(x => x > 4);
    expect(desk.min.z).toBeCloseTo(-1, 5); expect(desk.max.x).toBeCloseTo(5, 5);
    // (The railing three times its length along x.)
    const rail = box((_, y) => y >= 2);
    expect(rail.max.x - rail.min.x).toBeCloseTo(3, 5);
  });

  it('gives every still prop its own cell of the lightmap, inside 0..1', () => {
    const uv1 = still.geometry.getAttribute('uv1'), cells = new Set<string>();
    for (let i = 0; i < uv1.count; i++) {
      expect(uv1.getX(i)).toBeGreaterThanOrEqual(0); expect(uv1.getX(i)).toBeLessThanOrEqual(1);
      expect(uv1.getY(i)).toBeGreaterThanOrEqual(0); expect(uv1.getY(i)).toBeLessThanOrEqual(1);
      if (i % 4 === 0) cells.add(`${Math.floor(uv1.getX(i) * 2)},${Math.floor(uv1.getY(i) * 2)}`);
    }
    expect(cells.size).toBe(3);
  });
});
