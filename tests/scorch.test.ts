/**
 * A damaged aircraft scorched on the shelf (a video game): its damage, as the mask reads it, the share of its hit points
 * lost.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { damageOf } from '../src/ui/shelf/scorch';

describe('the shelf\'s scorch', () => {
  it('reads the share of the hit points lost, held between none and all', () => {
    expect(damageOf(undefined)).toBe(0);
    expect(damageOf({ now: 100, max: 100 })).toBe(0);
    expect(damageOf({ now: 40, max: 100 })).toBeCloseTo(0.6);
    expect(damageOf({ now: -5, max: 100 })).toBe(1);
    expect(damageOf({ now: 0, max: 0 })).toBe(0);
  });
});
