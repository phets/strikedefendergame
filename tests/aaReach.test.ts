/**
 * The anti-aircraft's reach shown by its fire (src/render/units/aaReach.ts): every searching tracer and ranging shot
 * ends where the rules' reach ends (its range out, its ceiling up), and the same vehicle at the same time fires the same.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { createAaReach, reachEnd } from '../src/render/units/aaReach';

describe('reachEnd', () => {
  const at = { x: 0, y: 0, z: 100 };
  it('ends a shallow shot at the range, below the ceiling', () => {
    const e = reachEnd(at, 0, 0.2, 700, 1500);
    expect(Math.hypot(e.x, e.y)).toBeCloseTo(700, 5);
    expect(e.z - at.z).toBeLessThan(1500);
  });
  it('ends a steep shot at the ceiling, inside the range', () => {
    const e = reachEnd(at, Math.PI / 2, 1.4, 700, 1500);
    expect(e.z - at.z).toBeCloseTo(1500, 5);
    expect(Math.hypot(e.x, e.y)).toBeLessThan(700);
  });
});

describe('aaReach', () => {
  const gun = { id: 'v1', x: 0, y: 0, z: 0, kind: 'gun' as const, reach: 700, ceiling: 1500 };
  it('keeps every searching burst and flak puff inside the reach', () => {
    const r = createAaReach(() => 0);
    for (let t = 0; t < 30; t += 0.7) {
      r.update([gun], t, () => 1);
      for (const l of r.extra.rounds) expect(Math.hypot(l.to.x, l.to.y)).toBeLessThanOrEqual(700 + 1e-6);
      for (const p of r.puffs) expect(p.z).toBeLessThanOrEqual(3 + 1500 + 1e-6);
    }
  });
  it('gives every puff a life share inside [0, 1) (past 1 the smoke layer drew it as a white square)', () => {
    const r = createAaReach(() => 0);
    for (let t = 0; t < 40; t += 0.01) {
      r.update([gun, { ...gun, id: 'v2', kind: 'missile', reach: 1250, ceiling: 3500 }], t, () => 1);
      for (const p of r.puffs) { expect(p.f).toBeGreaterThanOrEqual(0); expect(p.f).toBeLessThan(1); }
    }
  });
  it('stops searching while the gun fires at an aircraft', () => {
    const r = createAaReach(() => 0);
    r.update([{ ...gun, firingAt: 'f1' }], 0.5, () => 1);
    expect(r.extra.rounds).toHaveLength(0);
  });
  it('keeps a launcher\'s reach shown at all times', () => {
    const r = createAaReach(() => 0);
    for (let t = 0; t < 60; t += 0.5) {
      r.update([{ ...gun, kind: 'missile', reach: 1250, ceiling: 3500 }], t, () => 1);
      expect(r.puffs.length).toBeGreaterThan(0);
    }
  });
});
