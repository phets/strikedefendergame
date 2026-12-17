/**
 * The anti-aircraft guns' fire (src/render/units/aaFire.ts; the owner, 2026-12-17): at rest, short occasional bursts
 * that never reach the edge of the reach (the projector's line shows it, src/ui/reachLines.ts) and nothing on the
 * ground there; while a gun fires at an aircraft, flak round that aircraft; a launcher fires nothing of its own.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { BURST, burstOf, createAaFire } from '../src/render/units/aaFire';
import type { AircraftPose } from '../src/render/view';

const gun = { id: 'v1', x: 0, y: 0, z: 0, kind: 'gun' as const, reach: 700, ceiling: 1500 };
const plane = { id: 'f1', x: 400, y: 200, z: 300 } as AircraftPose;
const mpp = () => 1;

describe('aaFire', () => {
  it('fires in short bursts with long quiet between: most of the time no round flies', () => {
    const f = createAaFire();
    let busy = 0, frames = 0;
    for (let t = 0; t < 600; t += 0.1, frames++) { f.update([gun], [], t, mpp); if (f.extra.rounds.length) busy++; }
    expect(busy / frames).toBeGreaterThan(0.03);
    expect(busy / frames).toBeLessThan(0.25);
  });
  it('keeps every round well inside the reach (it never marks the edge) and lays nothing on the ground there', () => {
    const f = createAaFire();
    for (let t = 0; t < 300; t += 0.05) {
      f.update([gun], [], t, mpp);
      for (const r of f.extra.rounds) expect(Math.hypot(r.to.x, r.to.y)).toBeLessThanOrEqual(BURST.out * gun.reach + 1e-6);
      for (const p of f.puffs) expect(Math.hypot(p.x, p.y)).toBeLessThan(40);
    }
  });
  it('gives every puff a life share inside [0, 1) (past 1 the smoke layer drew it as a white square)', () => {
    const f = createAaFire();
    for (let t = 0; t < 120; t += 0.03) {
      f.update([gun, { ...gun, id: 'v2', firingAt: 'f1' }], [plane], t, mpp);
      for (const p of f.puffs) { expect(p.f).toBeGreaterThanOrEqual(0); expect(p.f).toBeLessThan(1); }
    }
  });
  it('bursts the same for the same gun and slot, and some slots are quiet', () => {
    const bursts = Array.from({ length: 200 }, (_, n) => burstOf('v1', n));
    expect(bursts.map((b, n) => JSON.stringify(b) === JSON.stringify(burstOf('v1', n))).every(Boolean)).toBe(true);
    expect(bursts.some(b => b === null)).toBe(true);
    for (const [n, b] of bursts.entries()) if (b) { expect(b.start).toBeGreaterThanOrEqual(n * BURST.slot); expect(b.start + b.last).toBeLessThanOrEqual((n + 1) * BURST.slot + 1e-9); }
  });
  it('while it fires at an aircraft: no rounds of its own, flak round that aircraft', () => {
    const f = createAaFire();
    for (let t = 10; t < 12; t += 0.05) f.update([{ ...gun, firingAt: 'f1' }], [plane], t, mpp);
    expect(f.extra.rounds).toHaveLength(0);
    const flak = f.puffs.filter(p => p.z > 100);
    expect(flak.length).toBeGreaterThan(3);
    for (const p of flak) expect(Math.hypot(p.x - plane.x, p.y - plane.y)).toBeLessThan(90);
  });
  it('draws nothing for a launcher', () => {
    const f = createAaFire();
    for (let t = 0; t < 60; t += 0.5) {
      f.update([{ ...gun, kind: 'missile', reach: 1250, ceiling: 3500 }], [], t, mpp);
      expect(f.puffs.length + f.extra.rounds.length + f.extra.flashes.length).toBe(0);
    }
  });
});
