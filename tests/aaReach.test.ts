/**
 * The anti-aircraft's reach shown by its fire (src/render/units/aaReach.ts): every searching tracer and ranging shot
 * ends where the rules' reach ends (its range out, its ceiling up), and the same vehicle at the same time fires the same.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { clumpedAt, createAaReach, reachEnd } from '../src/render/units/aaReach';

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
  it('lays its spurts on the edge of the reach in clumps, as many as an even ring had, each a shape of the puff atlas', () => {
    const r = createAaReach(() => 0);
    let sum = 0, frames = 0;
    for (let t = 20; t < 50; t += 0.37, frames++) {
      r.update([gun], t, () => 1);
      const ground = r.puffs.filter(p => p.z < 60);
      // (On the edge: off it by its scatter, 4 m, and its drift downwind over its life, under 25 m.)
      for (const p of ground) expect(Math.abs(Math.hypot(p.x, p.y) - 700)).toBeLessThan(4 + 25);
      for (const p of r.puffs) expect(p.isShaped).toBe(true);
      sum += ground.length;
    }
    // (A spurt's dust for 6.5 s on the average and its dark kick for 1.6 s, a round every 0.03 s: what the even ring had.)
    expect(sum / frames).toBeGreaterThan(((6.5 + 1.6) / 0.03) * 0.94);
    expect(sum / frames).toBeLessThan(((6.5 + 1.6) / 0.03) * 1.06);
  });
  it('leaves no long bare stretch of the edge between its clumps', () => {
    // (A round every 0.03 s along the sweep. Clumps of 5 pulled toward their middles by at most 0.35: two neighbours at
    // most 1 + 4 × 0.35 = 2.4 rounds apart, against 3.8 at a pull of 0.7.)
    for (const id of ['zsu1', 'zsu2', 'g7']) {
      const at = Array.from({ length: 2000 }, (_, k) => clumpedAt(id, k)).sort((a, b) => a - b);
      let worst = 0;
      for (let i = 1; i < at.length; i++) worst = Math.max(worst, at[i]! - at[i - 1]!);
      expect(worst).toBeLessThanOrEqual(2.4 * 0.03 + 1e-9);
      expect(worst).toBeGreaterThan(1.2 * 0.03);
    }
  });
});
