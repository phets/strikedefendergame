import { describe, expect, it } from 'vitest';
import { countToward } from '../src/ui/economy';
import { stripLook } from '../src/ui/waveStrip';

// A video game's HUD: the money counter's count-up and the wave's strip, as data apart from the page.
describe('the money counter', () => {
  it('counts up to the money within a second of frames, never past it', () => {
    let shown = 600;
    const seen: number[] = [];
    for (let k = 0; k < 60; k++) { shown = countToward(shown, 1500, 1 / 60); seen.push(shown); }
    expect(seen.every((v, k) => v <= 1500 && v > (seen[k - 1] ?? 600) - 1e-9)).toBe(true);
    expect(shown).toBe(1500);
  });
  it('counts down when money is spent, and stands still when nothing changes', () => {
    expect(countToward(900, 300, 1 / 60)).toBeLessThan(900);
    expect(countToward(900, 300, 1 / 60)).toBeGreaterThanOrEqual(300);
    expect(countToward(300, 300, 1 / 60)).toBe(300);
  });
  it('moves at least one unit a frame, so a small sum does not hang', () => {
    expect(countToward(100, 105, 1e-6)).toBe(101);
  });
});

describe('the wave’s strip', () => {
  const at = { x: 0, y: 0 };
  it('shows the wave’s number and the time to the next', () => {
    expect(stripLook({ wave: 3, next: { at, inS: 42.7, mix: [] } })).toEqual({ wave: 'WAVE 3', to: '0:42', isSoon: false });
  });
  it('shows only the countdown before the first wave, blinking in its last ten seconds', () => {
    expect(stripLook({ wave: 0, next: { at, inS: 9.2, mix: [] } })).toEqual({ wave: '', to: '0:09', isSoon: true });
  });
  it('shows no countdown once the battle is lost', () => {
    expect(stripLook({ wave: 5, next: null })).toEqual({ wave: 'WAVE 5', to: '', isSoon: false });
  });
});
