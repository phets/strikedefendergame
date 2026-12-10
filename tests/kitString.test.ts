/**
 * The table kit's string front (in the strike video game; src/ui/kit/frontString.ts): the outline traced from the
 * zones' field, and the pins along it.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { pinsAlong, traceChains, zoneField } from '../src/ui/kit/frontString';

describe('the string front', () => {
  it('traces a lone circle as one closed chain at its radius, and pins it evenly', () => {
    const circles = [{ x: 0, y: 0, r: 100, side: 0 }], cell = 5, n = 61, x0 = -150, field = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) field[j * n + i] = zoneField(circles, x0 + i * cell, x0 + j * cell)[0];
    const chains = traceChains(field, n, n, x0, x0, cell, -10);
    expect(chains).toHaveLength(1);
    const c = chains[0]!;
    expect(Math.hypot(c[0]!.x - c[c.length - 1]!.x, c[0]!.y - c[c.length - 1]!.y)).toBeLessThan(1e-6);
    for (const p of c) expect(Math.abs(Math.hypot(p.x, p.y) - 90)).toBeLessThan(1.5);
    const pins = pinsAlong(c, 100);
    expect(pins.length).toBeGreaterThanOrEqual(6);
    expect(pins.length).toBeLessThanOrEqual(8);
  });
  it('splits two sides along the line halfway between their nearest units', () => {
    const circles = [{ x: -60, y: 0, r: 100, side: 0 }, { x: 60, y: 0, r: 100, side: 1 }];
    const [ours, theirs] = zoneField(circles, 0, 0);
    expect(ours).toBeCloseTo(0, 6); expect(theirs).toBeCloseTo(0, 6);
    expect(zoneField(circles, -10, 0)[0]).toBeLessThan(0);
  });
});
