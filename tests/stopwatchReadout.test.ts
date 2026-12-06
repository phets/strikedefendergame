/**
 * The video game's tests: the stopwatch's readout (src/ui/stopwatchLook.ts).
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { watchLook } from '../src/ui/stopwatchLook';

// A video game's HUD: the stopwatch's readout, as data apart from the page.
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
