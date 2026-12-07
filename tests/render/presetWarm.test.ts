/**
 * Which settings' shaders the battle builds ahead (a video game; src/render/core/presetWarm.ts, the preset press fix of
 * 2026-12-07).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { postKey, postVariants } from '../../src/render/core/graphicsSettings';
import { likelyRungs, shaderKey } from '../../src/render/core/presetWarm';
import { RUNGS } from '../../src/render/core/quality';

describe('the settings built ahead', () => {
  it('keys a rung by what changes its shaders, not by its size, its name, its trees\' share or its sun\'s shadows', () => {
    const r = RUNGS[0]!;
    expect(shaderKey({ ...r, scale: 0.5, hiDpi: !r.hiDpi, trees: 0.2, name: 'x', shadows: !r.shadows })).toBe(shaderKey(r));
    expect(shaderKey({ ...r, staticShadows: !r.staticShadows })).not.toBe(shaderKey(r));
    expect(shaderKey({ ...r, bakedFar: !r.bakedFar })).not.toBe(shaderKey(r));
    expect(shaderKey({ ...r, ao: !r.ao })).not.toBe(shaderKey(r));
  });
  it('starts with the start, then the presets nearest it', () => {
    const list = likelyRungs(RUNGS[2]!, 2, RUNGS);
    expect(list[0]).toBe(RUNGS[2]);
    expect(list.slice(1, 3)).toEqual([RUNGS[1], RUNGS[3]]);
  });
  it('builds every preset once, the start\'s post chains after them', () => {
    for (let k = 0; k < RUNGS.length; k++) {
      const list = likelyRungs(RUNGS[k]!, k, RUNGS), keys = list.map(shaderKey);
      expect(new Set(keys).size).toBe(keys.length);
      for (const p of RUNGS) expect(keys).toContain(shaderKey(p));
      for (const v of postVariants(RUNGS[k]!)) expect(keys).toContain(shaderKey(v));
      // (Every preset before the first post chain that is no preset.)
      const presetKeys = new Set(RUNGS.map(shaderKey)), firstPost = keys.findIndex(key => !presetKeys.has(key));
      if (firstPost >= 0) expect(keys.slice(firstPost).every(key => !presetKeys.has(key))).toBe(true);
    }
  });
  it('counts the settings of the player\'s own from the full look down', () => {
    const own = { ...RUNGS[0]!, ao: false };
    const list = likelyRungs(own, -1, RUNGS);
    expect(list[0]).toBe(own);
    expect(list[1]).toBe(RUNGS[0]);
    expect(postKey(list.at(-1)!)).not.toBe(postKey(own));
  });
  it('builds a preset only once when two differ in size alone', () => {
    const keys = likelyRungs(RUNGS[0]!, 0, RUNGS).map(shaderKey);
    const l70 = RUNGS.find(r => r.name === 'L70')!, l100 = RUNGS.find(r => r.name === 'L100')!;
    expect(shaderKey(l70)).toBe(shaderKey(l100));
    expect(keys.filter(k => k === shaderKey(l70))).toHaveLength(1);
  });
});
