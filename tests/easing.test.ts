/**
 * The video game's tests: the easing curves (src/ui/easing.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { easeOutCubic } from '../src/ui/easing';

// A video game's interface: the marks and signs over the sand table ease in by named curves (src/ui/easing.ts).
// The curves are the ones the copies used before they were shared, so nothing on screen moves differently.
describe('easing curves', () => {
  const shares = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

  it('easeOutCubic is the cubic ease-out the marks used', () => {
    for (const t of shares) expect(easeOutCubic(t)).toBe(1 - (1 - t) ** 3);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 12);
  });

  it('rises steadily from 0 to 1', () => {
    for (let i = 1; i <= 100; i++) expect(easeOutCubic(i / 100)).toBeGreaterThan(easeOutCubic((i - 1) / 100));
  });
});
