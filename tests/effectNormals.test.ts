/**
 * The video game's tests: which effects write the normal buffer (src/render/look/postChain.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { writesNormal } from '../src/render/look/postChain';

describe('writesNormal', () => {
  it('lets solid surfaces and depth-writing layers write their normal', () => {
    expect(writesNormal({ transparent: false, depthWrite: true })).toBe(true);
    expect(writesNormal({ transparent: true, depthWrite: true })).toBe(true);
  });
  it('keeps a transparent effect drawn without depth out (a puff, a trail, a glow)', () => {
    expect(writesNormal({ transparent: true, depthWrite: false })).toBe(false);
  });
});
