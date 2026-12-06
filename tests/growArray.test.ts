/**
 * A typed array that grows as numbers are pushed (a video game; src/render/growArray.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { GrowArray } from '../src/render/growArray';

describe('GrowArray', () => {
  it('keeps every number pushed, in order, past its first room', () => {
    const g = new GrowArray(Float32Array, 4);
    for (let k = 0; k < 10; k++) g.push3(k, k + 0.5, -k);
    g.push2(7, 8);
    g.push4(1, 2, 3, 4);
    const a = g.done();
    expect(a).toBeInstanceOf(Float32Array);
    expect(a.length).toBe(36);
    expect([...a.slice(27, 30)]).toEqual([9, 9.5, -9]);
    expect([...a.slice(30)]).toEqual([7, 8, 1, 2, 3, 4]);
  });
  it('holds indices whole', () => {
    const g = new GrowArray(Uint32Array, 2);
    g.push3(70000, 70001, 70002);
    expect([...g.done()]).toEqual([70000, 70001, 70002]);
  });
});
