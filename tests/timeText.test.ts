/**
 * The video game's m:ss times (src/ui/timeText.ts): one format, two roundings, each the expression its callers used
 * before they were shared, so no figure on screen changes.
 *
 * @module
 */
import { describe, expect, it } from 'vitest';
import { mmssFloor, mmssRound } from '../src/ui/timeText';

const SAMPLES = [0, 0.4, 0.5, 9.99, 39.2, 59.4, 59.6, 60, 75, 99.5, 119.9, 600.2, 3599.7];

describe('m:ss times', () => {
  it('mmssFloor is the call countdown\'s and the money board\'s old expression', () => {
    for (const s of SAMPLES) expect(mmssFloor(s)).toBe(`${Math.floor(s / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`);
    expect(mmssFloor(0)).toBe('0:00');
    expect(mmssFloor(59.9)).toBe('0:59');
    expect(mmssFloor(125)).toBe('2:05');
  });

  it("mmssRound is the result sheet's: rounded to the nearest second first, then split", () => {
    expect(mmssRound(75.4)).toBe('1:15');
    expect(mmssRound(75.5)).toBe('1:16');
    // The last half second of a minute reads the next minute (it read 0:00 before the fix of 2026-12-06).
    expect(mmssRound(59.6)).toBe('1:00');
    expect(mmssRound(119.5)).toBe('2:00');
    expect(mmssRound(0.4)).toBe('0:00');
    expect(mmssRound(-2)).toBe('0:00');
    for (const s of SAMPLES) expect(mmssRound(s)).toMatch(/^\d+:[0-5]\d$/);
  });

  it('the two agree on whole seconds', () => {
    for (const s of [0, 1, 59, 60, 61, 599, 3600]) expect(new Set([mmssFloor(s), mmssRound(s)]).size).toBe(1);
  });
});
