/**
 * The store opened from an empty stand (a video game): an item open to buy, short of money (unpainted, its price red) or
 * full (unpainted only); the rail's rise eased from sunk to risen.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { lookOf, riseOf } from '../src/ui/shelf/shelfStore';

describe('the store', () => {
  it('looks open, short or full by the money', () => {
    expect(lookOf({ id: 'buy-hog', isAffordable: true, short: 0 })).toBe('open');
    expect(lookOf({ id: 'buy-buff', isAffordable: false, short: 600 })).toBe('short');
    expect(lookOf({ id: 'buy-heavy', isAffordable: false, short: 0 })).toBe('full');
    // (Before the first frame's model: shown open.)
    expect(lookOf(undefined)).toBe('open');
  });
  it('rises eased, held between sunk and risen', () => {
    expect(riseOf(-1)).toBe(0);
    expect(riseOf(0)).toBe(0);
    expect(riseOf(0.5)).toBeCloseTo(0.5);
    expect(riseOf(0.25)).toBeLessThan(0.25);
    expect(riseOf(1)).toBe(1);
    expect(riseOf(2)).toBe(1);
  });
});
