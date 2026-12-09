/**
 * The tanks' guns heard at the front (src/audio/gunVoices.ts): the voices capped, the far let go when busy, each tank
 * its own take and pitch.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { GunVoices, gunVoiceOf } from '../src/audio/gunVoices';

describe('gunVoices', () => {
  it('lets at most six reports sound at once, and frees a voice as one ends', () => {
    const v = new GunVoices();
    expect(Array.from({ length: 10 }, () => v.admit(0, 1)).filter(Boolean)).toHaveLength(6);
    expect(v.admit(1, 1)).toBe(false);
    expect(v.admit(2, 1)).toBe(true);
  });
  it('lets a far report go once half the voices sound, never a near one', () => {
    const v = new GunVoices();
    expect(v.admit(0, 0.05)).toBe(true);
    v.admit(0, 1); v.admit(0, 1);
    expect(v.admit(0, 0.05)).toBe(false);
    expect(v.admit(0, 0.8)).toBe(true);
  });
  it('gives each tank the same take and pitch every time, varied across the line', () => {
    expect(gunVoiceOf('o2-1', 3)).toEqual(gunVoiceOf('o2-1', 3));
    const all = Array.from({ length: 15 }, (_, k) => gunVoiceOf(`o${k % 5}-${Math.floor(k / 5)}`, 3));
    expect(new Set(all.map(x => x.take)).size).toBeGreaterThan(1);
    expect(new Set(all.map(x => x.rate)).size).toBeGreaterThan(1);
    for (const x of all) { expect(x.take).toBeLessThan(3); expect(x.rate).toBeGreaterThanOrEqual(1.1); expect(x.rate).toBeLessThanOrEqual(1.3); }
  });
});
