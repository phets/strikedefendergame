/**
 * The Zarges case's measures (a video game's case chooser, src/ui/table/zargesLayout.ts): the map in the lid behind
 * the hinge, the base before it, the cut-outs along the hinge each under its DYMO label, the money's and the stars'
 * strips at the row's left end, everything inside the case.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { ZARGES, zargesLayout } from '../src/ui/table/zargesLayout';

describe('the case\'s layout', () => {
  const L = zargesLayout(9, -0.42);
  it('opens the lid behind the hinge, the map in it, the base before it', () => {
    expect(L.lidZ).toBe(-0.42);
    expect(L.hingeZ).toBeCloseTo(-0.42 + ZARGES.d / 2, 12);
    expect(L.baseZ).toBeCloseTo(L.hingeZ + ZARGES.d / 2, 12);
    // (The hinge on the base's rim; the map's lid wider than deep, as the real case.)
    expect(L.hingeY).toBeCloseTo(ZARGES.baseH, 12);
    expect(L.innerW / L.innerD).toBeCloseTo(0.78 / 0.58, 1);
  });
  it('lays a cut-out per unit near the hinge, each under its label, in order, inside the base', () => {
    expect(L.pockets).toHaveLength(9);
    for (const [k, q] of L.pockets.entries()) {
      expect(q.label.z).toBeLessThan(q.z - q.d / 2);
      expect(q.label.x).toBe(q.x);
      if (k) expect(q.x).toBeGreaterThan(L.pockets[k - 1]!.x + L.pockets[k - 1]!.w / 2 + q.w / 2 - 1e-9);
      expect(Math.abs(q.x) + q.w / 2).toBeLessThan(L.innerW / 2);
    }
    expect(L.rowTop).toBeGreaterThan(L.hingeZ);
    expect(L.rowFoot).toBeLessThan(L.baseZ + L.innerD / 2);
    expect(L.rowFoot - L.hingeZ).toBeLessThan(ZARGES.d / 2);
  });
  it('keeps the money and the stars at the row\'s left end, clear of the first cut-out', () => {
    const first = L.pockets[0]!;
    expect(L.money.x + L.money.w / 2).toBeLessThan(first.x - first.w / 2);
    expect(L.stars.z).toBeGreaterThan(L.money.z);
  });
});
