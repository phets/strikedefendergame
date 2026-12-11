/**
 * The felt tip's ink (a video game; src/render/marks/feltGrain.ts, the owner, 2026-12-11: the projected marks are felt
 * tip on acetate, "they filter light and can only make it darker"): the grain is the same every run and tiles, a
 * stroke is heavier at its rims than in its core, an ink never lets through more than the light, a pale colour is
 * darkened to ink, and the battle's two inks keep their hue.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { GRAIN, INK_MOST, densityOf, feltGrain, grainAt, inkRgb } from '../src/render/marks/feltGrain';
import { GEL } from '../src/render/marks/projector';
import { inkHold } from '../src/render/units/projectedRing';

const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

describe('the felt grain', () => {
  it('is the same every run and has streaks, breaks and a swell', () => {
    const a = feltGrain(), b = feltGrain();
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    for (const ch of [0, 1, 2]) {
      let lo = 255, hi = 0;
      for (let k = 0; k < GRAIN * GRAIN; k++) { lo = Math.min(lo, a[k * 4 + ch]!); hi = Math.max(hi, a[k * 4 + ch]!); }
      expect(hi - lo).toBeGreaterThan(100);
    }
  });
  it('tiles: a read a whole grain along is the same read', () => {
    for (const [u, v] of [[3.4, 7.7], [100.2, 5.5], [-12.6, 64.1]] as const) expect(grainAt(u + GRAIN, v - GRAIN)).toEqual(grainAt(u, v).map(x => expect.closeTo(x, 9)));
  });
  it('lays a stroke heavier at its rims than in its core, never past whole', () => {
    let core = 0, rim = 0;
    for (let k = 0; k < 400; k++) { const g = grainAt(k * 3.7, k * 1.3); core += densityOf(g, 0); rim += densityOf(g, 1); expect(densityOf(g, 1)).toBeLessThanOrEqual(1); }
    expect(rim).toBeGreaterThan(core * 1.2);
    expect(core / 400).toBeGreaterThan(0.35);
  });
});

describe('the ink', () => {
  it('never lets through more than the light, and holds a pale colour to ink', () => {
    for (const c of [[1, 1, 1], [1, 0.82, 0.29], [0.92, 0.96, 1], [0, 0, 0], [0.05, 0.3, 1]]) {
      const ink = inkRgb(c);
      for (const x of ink) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(1); }
      expect(lum(ink)).toBeLessThanOrEqual(INK_MOST + 1e-9);
      for (const h of inkHold(c)) { expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThanOrEqual(1); }
    }
  });
  it('keeps ours a blue and theirs a red-orange', () => {
    const ours = inkRgb(GEL.ours), theirs = inkRgb(GEL.theirs);
    expect(ours[2]).toBeGreaterThan(ours[1]! * 2); expect(ours[2]).toBeGreaterThan(ours[0]! * 5);
    expect(theirs[0]).toBeGreaterThan(theirs[1]! * 2); expect(theirs[1]).toBeGreaterThan(theirs[2]!);
  });
});
