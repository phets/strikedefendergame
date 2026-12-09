/**
 * Our M1 (a video game asset; assets/vehicles/m1, 3D Models) as the game draws it beside the T-72 in the moving front's
 * line: its size drawn as every vehicle's (src/render/units/lookUnits.ts scales a model by `size.length`), its tracks
 * running as the T-72's (src/render/units/trackScroll.ts), its turret and gun able to turn and rise with the muzzle at
 * the gun's end, and its middle level, the one seen at battle range, whole.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { NodeIO, type Node as GltfNode } from '@gltf-transform/core';
import * as THREE from 'three/webgpu';
import { linkLength } from '../src/render/units/trackScroll';

const FILE = 'assets/vehicles/m1/m1.glb';
/** The T-72's link tiles' v ranges (t72.json shared rects), which the scroll shader knows a tread face by. */
const TILES_V = [[0.894531, 0.925781], [0.933594, 0.964844], [0.972656, 0.992188]] as const;

const load = async () => (await new NodeIO().read(FILE)).getRoot();
/** The node `name` under level `level`. */
const nodeOf = (level: GltfNode, name: string): GltfNode | undefined => {
  const walk = (n: GltfNode): GltfNode | undefined => (n.getName() === name ? n : n.listChildren().map(walk).find(Boolean));
  return level.listChildren().map(walk).find(Boolean);
};
/** A node's mesh as three's geometry (its positions, uvs and indices). */
const geometryOf = (n: GltfNode): THREE.BufferGeometry[] => n.getMesh()!.listPrimitives().map(p => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.getAttribute('POSITION')!.getArray() as Float32Array, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(p.getAttribute('TEXCOORD_0')!.getArray() as Float32Array, 2));
  g.setIndex(new THREE.BufferAttribute(p.getIndices()!.getArray() as Uint16Array, 1));
  return g;
});
/** A mesh node's surface, m² (its own frame). */
const areaOf = (n: GltfNode): number => geometryOf(n).reduce((sum, g) => {
  const pos = g.getAttribute('position'), idx = g.getIndex()!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < idx.count; t += 3) {
    a.fromBufferAttribute(pos, idx.getX(t)); b.fromBufferAttribute(pos, idx.getX(t + 1)); c.fromBufferAttribute(pos, idx.getX(t + 2));
    sum += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return sum;
}, 0);

describe('our M1 in the line', () => {
  it('is drawn as long as every vehicle: its size gives the hull\'s length', async () => {
    const root = await load(), m1 = root.listScenes()[0]!.listChildren()[0]!;
    expect((m1.getExtras() as { size: { length: number } }).size.length).toBeCloseTo(7.92, 2);
  });

  it('has belts that run on the near and middle levels, a link a face near and three middle, on the T-72\'s tiles', async () => {
    const root = await load(), m1 = root.listScenes()[0]!.listChildren()[0]!;
    const level = (name: string) => m1.listChildren().find(n => n.getName() === name)!;
    for (const [name, links] of [['near', 1], ['middle', 3]] as const) {
      for (const side of ['L', 'R'] as const) {
        const track = nodeOf(level(name), `tracks_${side}`)!;
        expect(track.getParentNode()?.getName()).toBe('hull');
        expect(Math.sign(track.getTranslation()[0])).toBe(side === 'L' ? -1 : 1);
        for (const g of geometryOf(track)) {
          const uv = g.getAttribute('uv');
          for (let k = 0; k < uv.count; k++) expect(TILES_V.some(([v0, v1]) => uv.getY(k) >= v0 - 1e-4 && uv.getY(k) <= v1 + 1e-4)).toBe(true);
          expect(linkLength(g)).toBeCloseTo(0.19 * links, 1);
        }
      }
    }
    expect(nodeOf(level('far'), 'tracks_L')).toBeUndefined();
  });

  it('turns its turret and raises its gun on nodes of their own, the muzzle at the gun\'s end, on every level', async () => {
    const root = await load(), m1 = root.listScenes()[0]!.listChildren()[0]!;
    for (const level of m1.listChildren()) {
      const turret = nodeOf(level, 'turret')!, gun = nodeOf(level, 'gun')!, muzzle = nodeOf(level, 'muzzle')!;
      expect(turret.getParentNode()?.getName()).toBe('hull');
      expect(gun.getParentNode()).toBe(turret);
      expect(muzzle.getParentNode()).toBe(gun);
      const pos = gun.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!;
      expect(Math.abs(pos.getMin([])[2]! - muzzle.getTranslation()[2])).toBeLessThan(0.05);
    }
  });

  it('keeps its middle level whole: its hull nearly as much surface as the near one\'s', async () => {
    const root = await load(), m1 = root.listScenes()[0]!.listChildren()[0]!;
    const hull = (name: string) => nodeOf(m1.listChildren().find(n => n.getName() === name)!, 'hull')!;
    expect(areaOf(hull('middle')) / areaOf(hull('near'))).toBeGreaterThan(0.7);
  });
});
