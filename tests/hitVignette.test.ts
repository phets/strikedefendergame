/**
 * The video game's tests: the hit vignette (src/ui/hitVignette.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { tierOf } from '../src/ui/hitVignette';

// A video game's aircraft being hit beside the "!" (src/ui/hitVignette.ts): its tier, the forecast's loss over the hit
// points it has left (Gameplay's spec 5).
describe('the hit vignette\'s tier', () => {
  it('is light under a quarter, heavy under 60 %, severe under all, lost at all or more, of what is left', () => {
    expect(tierOf(10, 100)).toBe('light');
    expect(tierOf(25, 100)).toBe('heavy');
    expect(tierOf(60, 100)).toBe('severe');
    expect(tierOf(99, 100)).toBe('severe');
    expect(tierOf(100, 100)).toBe('lost');
    // (A light graze on a wounded aircraft reads lost, as it must.)
    expect(tierOf(10, 8)).toBe('lost');
  });
});
