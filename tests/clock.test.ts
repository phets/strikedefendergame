import { describe, expect, it } from 'vitest';
import { frameSteps, newClock, nextSpeed, STEP } from '../src/rules/clock';

describe('the clock', () => {
  it('steps the rules at a fixed step, whatever the frames', () => {
    const c = newClock();
    let n = 0;
    for (let k = 0; k < 60; k++) n += frameSteps(c, 1 / 60);
    expect(n).toBeGreaterThanOrEqual(49);
    expect(n).toBeLessThanOrEqual(50);
    expect(c.time).toBeCloseTo(n * STEP, 9);
  });
  it('takes no step while paused, and twice the steps at x2', () => {
    const c = newClock();
    c.isPaused = true;
    expect(frameSteps(c, 1)).toBe(0);
    c.isPaused = false;
    c.speed = 2;
    expect(frameSteps(c, 0.2)).toBe(20);
  });
  it('moves the speed along its list, held at the ends', () => {
    expect(nextSpeed(1, 1)).toBe(2);
    expect(nextSpeed(8, 1)).toBe(8);
    expect(nextSpeed(0.5, -1)).toBe(0.5);
  });
});
