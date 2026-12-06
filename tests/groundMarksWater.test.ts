/**
 * No scorch on the water (a video game; src/render/units/groundMarks.ts, the owner's water rule): a hit landed on the
 * water lays no mark; one on land does.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { createGroundMarks } from '../src/render/units/groundMarks';

describe('ground marks on water', () => {
  it('lays a scorch on land and none on the water', () => {
    const scene = new THREE.Scene(), layer = createGroundMarks(scene, () => 0, () => false, x => x > 0);
    const hit = (x: number) => ({ x, y: 0, t: 0, radius: 20 }) as Parameters<typeof layer.update>[2][number];
    layer.update([], [], [hit(-100), hit(100)], 1, () => 1);
    const marks = scene.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
    /** Mark `k`'s width over its own (its matrix's first column's length). */
    const width = (k: number) => { marks.getMatrixAt(k, m); return new THREE.Vector3().setFromMatrixColumn(m, 0).length(); };
    expect(width(0)).toBeGreaterThan(1);
    expect(width(1)).toBe(0);
    layer.dispose();
  });
});
