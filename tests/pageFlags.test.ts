/**
 * The page's switches (src/game/pageFlags.ts) in the strike video game: each read from the address as the game read it
 * before they were gathered in one place.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { flagsOf } from '../src/game/pageFlags';

describe('flagsOf', () => {
  it('asks for nothing on a plain address', () => {
    expect(flagsOf('')).toEqual({ cash: 0, ring: false, noWatch: false, testSpeed: 0, gpuTime: false, mission: null, swap: null, panels: null });
  });
  it('reads every switch', () => {
    expect(flagsOf('?cash=5000&ring=1&nowatch&testSpeed=12&gputime&mission=m3&swap=btr80&panels=whiteboard')).toEqual({ cash: 5000, ring: true, noWatch: true, testSpeed: 12, gpuTime: true, mission: 'm3', swap: 'btr80', panels: 'whiteboard' });
  });
  it('takes the start money from the address before a preview copy\'s', () => {
    expect(flagsOf('?cash=300', 9000).cash).toBe(300);
    expect(flagsOf('', 9000).cash).toBe(9000);
  });
  it('keeps the old ring only for ring=1', () => {
    expect(flagsOf('?ring=0').ring).toBe(false);
    expect(flagsOf('?ring').ring).toBe(false);
  });
  it('reads ?bmp2 as ?swap=bmp2, the named swap first', () => {
    expect(flagsOf('?bmp2').swap).toBe('bmp2');
    expect(flagsOf('?bmp2&swap=btr80').swap).toBe('btr80');
  });
  it('plays at the player\'s speed for a test speed that is not a number', () => {
    expect(flagsOf('?testSpeed=fast').testSpeed).toBe(0);
  });
});
