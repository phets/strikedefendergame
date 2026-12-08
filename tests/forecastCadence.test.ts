/**
 * When the orders' forecasts are worked out again (src/game/orderPanel.ts forecastCadence; in the strike video game):
 * for each new drawing at once, at once on a pause, a restart or a new speed, when the time goes back, and while the
 * clock runs every FORECAST_EVERY_S s of battle time (the pass's forecast stepped a copy of the battle every frame:
 * 6 ms a frame on the 3070 with 20 vehicles on the map). Paused, it is the exact moment's.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { STEP } from '../src/rules/clock';
import { FORECAST_EVERY_S, forecastCadence } from '../src/game/orderPanel';

/** A clock to drive, and a cadence on it. */
function driven() {
  const clock = { time: 100, isPaused: false, speed: 1 };
  return { clock, cadence: forecastCadence(() => clock) };
}

describe('forecastCadence', () => {
  it('while the clock runs, works a drawing out at once and then every FORECAST_EVERY_S s of battle time', () => {
    const { clock, cadence } = driven(), due: number[] = [];
    for (let n = 0; n < 2 / STEP; n++) { if (cadence.due('a')) due.push(clock.time - 100); clock.time += STEP; }
    // (At the first step at or past each FORECAST_EVERY_S: 0.26 s at 50 steps a second.)
    const every = Math.ceil(FORECAST_EVERY_S / STEP - 1e-6) * STEP;
    expect(due[0]).toBe(0);
    expect(due.length).toBe(Math.ceil(2 / every - 1e-6));
    for (let k = 1; k < due.length; k++) expect(due[k]! - due[k - 1]!).toBeCloseTo(every, 6);
  });

  it('works a new drawing out at once, and the one before again when it comes back', () => {
    const { clock, cadence } = driven();
    expect(cadence.due('a')).toBe(true);
    clock.time += STEP;
    expect(cadence.due('a')).toBe(false);
    expect(cadence.due('b')).toBe(true);
    clock.time += STEP;
    expect(cadence.due('b')).toBe(false);
    expect(cadence.due('a')).toBe(true);
  });

  it('works it out at once on a pause, and once only while paused, the time standing still', () => {
    const { clock, cadence } = driven();
    cadence.due('a');
    clock.time += STEP;
    clock.isPaused = true;
    expect(cadence.due('a')).toBe(true);
    for (let n = 0; n < 50; n++) expect(cadence.due('a')).toBe(false);
    // (A new drawing while paused: at once, exact.)
    expect(cadence.due('b')).toBe(true);
    expect(cadence.due('b')).toBe(false);
    // (Run again: at once.)
    clock.isPaused = false;
    expect(cadence.due('b')).toBe(true);
  });

  it('works it out at once on a new speed, and when the time goes back (a new battle)', () => {
    const { clock, cadence } = driven();
    cadence.due('a');
    clock.time += STEP;
    clock.speed = 4;
    expect(cadence.due('a')).toBe(true);
    clock.time += STEP;
    expect(cadence.due('a')).toBe(false);
    clock.time = 0;
    expect(cadence.due('a')).toBe(true);
  });
});
