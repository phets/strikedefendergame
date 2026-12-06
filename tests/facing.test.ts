/**
 * The video game's tests: facing (src/render/facing.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { facingOf, putFacing, putFlat } from '../src/render/facing';

describe('facing', () => {
  it('writes what compose writes, turned to a camera', () => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.7, 0.4, 0.1)), at = new THREE.Vector3(12.5, 40.25, -300);
    const want = new THREE.Matrix4().compose(at, q, new THREE.Vector3(7, 7, 7)).elements;
    const e = new Float32Array(32);
    putFacing(e, 1, facingOf(q, new Float64Array(9)), at.x, at.y, at.z, 7);
    expect([...e.subarray(16)]).toEqual([...new Float32Array(want)]);
  });
  it('writes what compose writes, flat and unturned', () => {
    const want = new THREE.Matrix4().compose(new THREE.Vector3(1, 2, 3), new THREE.Quaternion(), new THREE.Vector3(6, 1, 6)).elements;
    const e = new Float32Array(16);
    putFlat(e, 0, 1, 2, 3, 6, 1);
    expect([...e]).toEqual([...new Float32Array(want)]);
  });
});
