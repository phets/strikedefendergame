/**
 * A packed model missing from a builder's packed/ (a video game's models, not carried by git) does not stop the game:
 * the vehicles layer draws its type as a box (src/render/units/lookUnits.ts boxModel), with its three levels; and
 * pack:assets, without toktx, stops at once with what is missing and the ways to get it (tools/bake/pack.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { boxModel, meshesOf } from '../../src/render/units/lookUnits';
import { NO_TOKTX } from '../../tools/bake/pack';

describe('a missing model', () => {
  it('is drawn as a box of a tank\'s size, its three levels instanced', () => {
    const scene = new THREE.Scene(), m = boxModel();
    expect(m.levels).toHaveLength(3);
    expect(m.real).toBeCloseTo(6.95);
    for (const l of m.levels) expect(l.meshes).toBe(1);
    // (A level one draw and its silhouette's, its node matrices' run after the last level's.)
    meshesOf([m], scene);
    expect(scene.children.filter(o => (o as THREE.InstancedMesh).isInstancedMesh)).toHaveLength(6);
    expect(m.levels.map(l => l.base)).toEqual([0, 1600, 3200]);
  });

  it('packing without toktx says what is missing and how to get it', () => {
    expect(NO_TOKTX).toMatch(/toktx/);
    expect(NO_TOKTX).toMatch(/KTX-Software\/releases/);
    expect(NO_TOKTX).toMatch(/npm run pack:copy/);
  });
});
