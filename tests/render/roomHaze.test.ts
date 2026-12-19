/**
 * The ops room's stale smoke (src/ui/room/roomHaze.ts; in the strike video game, the ops-room main screen, the owner's
 * of 2026-12-19: "a thin layer of stale smoke in the room"): denser toward the ceiling, thin at the floor, and its
 * optical depth along a ray the exact integral of its height profile.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { bandRunM, expRise, HAZE, heightDensity, opticalDepth, SMOKE } from '../../src/ui/room/roomHaze';

/** `heightDensity` summed along a ray in small steps. */
function marched(h0: number, dh: number, lengthM: number): number {
  const steps = 20000, dt = lengthM / steps;
  let sum = 0;
  for (let k = 0; k < steps; k++) sum += heightDensity(h0 + dh * (k + 0.5) * dt) * dt;
  return sum;
}

describe('the ops room haze', () => {
  it('lies densest at the ceiling and thins toward the floor', () => {
    expect(heightDensity(1)).toBeCloseTo(1 + HAZE.floor, 9);
    for (let h = 0; h < 1; h += 0.1) expect(heightDensity(h)).toBeLessThan(heightDensity(h + 0.1));
    expect(heightDensity(0)).toBeLessThan(heightDensity(1) / 4);
  });
  it('rises smoothly through zero', () => {
    expect(expRise(0)).toBe(1);
    expect(expRise(1e-5)).toBeCloseTo(expRise(-1e-5), 4);
    expect(expRise(2)).toBeCloseTo(Math.expm1(2) / 2, 12);
  });
  it('integrates its height profile exactly along any ray', () => {
    for (const [h0, dh, l] of [[0.9, -0.12, 7], [0.3, 0.05, 4], [0.6, 0, 9], [0.95, -0.3, 2.5]] as const) {
      expect(opticalDepth(h0, dh, l)).toBeCloseTo(marched(h0, dh, l), 5);
    }
  });
  it('runs a steep ray through the smoke band its profile\'s integral, a level one a finite run', () => {
    const dy = -0.6, dt = 1e-4;
    let sum = 0;
    for (let t = -3; t < 3; t += dt) sum += Math.exp(-(((dy * t) / SMOKE.thickM) ** 2)) * dt;
    expect(bandRunM(dy)).toBeCloseTo(sum, 4);
    expect(bandRunM(0)).toBeCloseTo(bandRunM(SMOKE.minSlope), 9);
    expect(Number.isFinite(bandRunM(0))).toBe(true);
  });
});
