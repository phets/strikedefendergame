/**
 * The video game's tests: the fixed-step clock, its pause and its speed (src/rules/clock.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { frameSteps, newClock, nextSpeed, SPEEDS, STEP, toggledSpeed } from '../src/rules/clock';

describe('the clock', () => {
  it('steps the rules at a fixed step, whatever the frames', () => {
    const c = newClock();
    let n = 0;
    for (let k = 0; k < 60; k++) n += frameSteps(c, 1 / 60);
    expect(n).toBeGreaterThanOrEqual(49);
    expect(n).toBeLessThanOrEqual(50);
    expect(c.time).toBeCloseTo(n * STEP, 9);
  });
  it('takes no step while paused, and four times the steps at x4', () => {
    const c = newClock();
    c.isPaused = true;
    expect(frameSteps(c, 1)).toBe(0);
    c.isPaused = false;
    c.speed = 4;
    expect(frameSteps(c, 0.1)).toBe(20);
  });
  it('has two speeds only, real time and x4', () => {
    expect([...SPEEDS]).toEqual([1, 4]);
  });
  it('moves the speed along its list, held at the ends', () => {
    expect(nextSpeed(1, 1)).toBe(4);
    expect(nextSpeed(4, 1)).toBe(4);
    expect(nextSpeed(1, -1)).toBe(1);
    expect(nextSpeed(4, -1)).toBe(1);
    expect(nextSpeed(2, 1)).toBe(4);
  });
  it('toggles between the two', () => {
    expect(toggledSpeed(1)).toBe(4);
    expect(toggledSpeed(4)).toBe(1);
    expect(toggledSpeed(8)).toBe(1);
  });
});
