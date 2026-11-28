import { describe, expect, it } from 'vitest';
import { countToward } from '../src/ui/economy';
import { watchLook } from '../src/ui/stopwatchLook';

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

describe('the stopwatch’s readout', () => {
  const at = { x: 0, y: 0 };
  it('shows the time, the speed and the wave’s number, and counts the next wave down on the shortest scale', () => {
    expect(watchLook(125.4, 2, false, false, { wave: 3, next: { at, inS: 42.7, mix: [], canCall: false, callBonus: 0 } })).toEqual({ time: '02:05', speed: '×2', isStopped: false, wave: '3', toNext: 42.7, scale: 60, isSoon: false });
  });
  it('shows no wave’s number before the first, and its last five seconds as soon', () => {
    expect(watchLook(20, 0.5, false, false, { wave: 0, next: { at, inS: 4.2, mix: [], canCall: false, callBonus: 0 } })).toMatchObject({ speed: '×½', wave: '', scale: 30, isSoon: true });
  });
  it('counts nothing once no wave is to come, and is not stopped when the battle is lost', () => {
    expect(watchLook(300, 1, true, true, { wave: 5, next: null })).toMatchObject({ toNext: null, isSoon: false, isStopped: false });
    expect(watchLook(300, 1, true, false, { wave: 5, next: null }).isStopped).toBe(true);
  });
});
