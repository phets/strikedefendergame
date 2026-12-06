/**
 * The video game's tests: the smoke of a hurt vehicle (src/render/units/hurtSmoke.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import balance from '../src/balance.json';
import { deckAt, HURT, HURT_CUTS, hurtStageOf } from '../src/render/units/hurtSmoke';

describe('hurtStageOf', () => {
  it('smokes once hurt and burns when nearly dead', () => {
    expect(hurtStageOf(1, 'theirs')).toBe('none');
    expect(hurtStageOf(0.995, 'theirs')).toBe('none');
    expect(hurtStageOf(0.8, 'theirs')).toBe('smoking');
    expect(hurtStageOf(0.6, 'theirs')).toBe('smoking');
    expect(hurtStageOf(0.2, undefined)).toBe('burning');
  });
  it('leaves wrecks to their own fire and ours alone', () => {
    expect(hurtStageOf(0, 'theirs')).toBe('none');
    expect(hurtStageOf(0.2, 'ours')).toBe('none');
  });
  it('takes its cut points from the balance', () => {
    const cuts = balance.column.hurt;
    expect(cuts.burnBelow).toBeLessThan(cuts.smokeBelow);
    expect(hurtStageOf(cuts.smokeBelow - 0.01, 'theirs', cuts)).toBe('smoking');
    expect(hurtStageOf(cuts.burnBelow - 0.01, 'theirs', cuts)).toBe('burning');
    expect(HURT_CUTS).toEqual({ smokeBelow: cuts.smokeBelow, burnBelow: cuts.burnBelow });
  });
});

describe('deckAt', () => {
  it('puts a puff behind the vehicle, further the longer ago it drove past', () => {
    const u = { x: 0, y: 0, heading: 0, speed: 10, body: 10 }, out = [0, 0];
    deckAt(u, 0, out);
    expect(out[0]).toBeCloseTo(0);
    expect(out[1]).toBeCloseTo(-3.5);
    deckAt(u, 2, out);
    expect(out[1]).toBeCloseTo(-3.5 - 10 * HURT.trail * 2);
    deckAt({ ...u, heading: Math.PI / 2 }, 0, out);
    expect(out[0]).toBeCloseTo(-3.5);
  });
});
