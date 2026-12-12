/**
 * The video game's tests: the aircraft being hit, shaking on the shelf (src/ui/shelf/hitShake.ts; the owner, 2026-12-12:
 * the hit vignette moved to the shelf).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { SHAKE, shakeEased, shakeOf, tierOf } from '../src/ui/shelf/hitShake';

describe('the hit on the shelf', () => {
  it('takes its tier from the forecast: light under a quarter, heavy under 60 %, severe under all, lost at all or more, of what is left', () => {
    expect([tierOf(10, 100), tierOf(25, 100), tierOf(60, 100), tierOf(99, 100), tierOf(100, 100)]).toEqual(['light', 'heavy', 'severe', 'severe', 'lost']);
    // (A light graze on a wounded aircraft reads lost, as it must.)
    expect(tierOf(10, 8)).toBe('lost');
  });
  it('shakes harder for each worse tier, never past its tier, and comes up and dies away', () => {
    const most = (t: keyof typeof SHAKE) => Math.max(...Array.from({ length: 400 }, (_, k) => { const q = shakeOf(t, 1, k / 400); return Math.abs(q.roll); }));
    const tiers = ['light', 'heavy', 'severe', 'lost'] as const;
    for (let j = 1; j < tiers.length; j++) expect(most(tiers[j]!)).toBeGreaterThan(most(tiers[j - 1]!));
    for (const t of tiers) expect(most(t)).toBeLessThanOrEqual(SHAKE[t].rad + 1e-9);
    expect(Object.values(shakeOf('lost', 0, 0.3)).every(v => v === 0)).toBe(true);
    expect([shakeEased(0, true, 0.06), shakeEased(1, false, 0.06), shakeEased(0.9, true, 1)]).toEqual([0.5, 0.5, 1]);
  });
});
