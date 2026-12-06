/**
 * The video game's tests: the rows uploaded to the GPU (src/render/uploadUsed.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { uploadRows, wholeData } from '../src/render/uploadUsed';

describe('uploadRows', () => {
  it('sends the whole texture first, then only the rows asked for, and gives the whole numbers back after', () => {
    const data = new Float32Array(8 * 4 * 4), t = new THREE.DataTexture(data, 8, 4, THREE.RGBAFormat, THREE.FloatType);
    uploadRows(t, 1);
    expect(t.image.height).toBe(4);
    t.onUpdate!(t);
    const was = t.version;
    uploadRows(t, 1.5);
    expect(t.version).toBe(was + 1);
    expect(t.image.height).toBe(2);
    expect((t.image.data as Float32Array).buffer).toBe(data.buffer);
    expect((t.image.data as Float32Array).length).toBe(2 * 8 * 4);
    expect(wholeData(t)).toBe(data);
    t.onUpdate!(t);
    expect(t.image.data).toBe(data);
    uploadRows(t, 99);
    expect(t.image.data).toBe(data);
  });
});
